import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import "../env.js";
import { db } from "../storage.js";
import {
  corporateOrderLines,
  corporateOrders,
  corporatePortalAccounts,
  dispatchManifests,
  enterpriseExtensionMetrics,
  enterpriseExtensions,
  enterpriseFeatureFlags,
  ingredients,
  inventory,
  inventoryTransactions,
  locations,
  organizations,
  posConnections,
  posDepletionLogs,
  posDepletionMappings,
  posSalesEvents,
  recipeIngredients,
  recipes,
  supplierInvoiceLines,
  supplierInvoices,
  supplierPoDispatchAttempts,
  supplierPurchaseOrderLines,
  supplierPurchaseOrders,
  supplierReceiptEvents,
  users,
  xeroConnections,
  xeroCreditNotes,
  xeroInvoiceSyncs,
  xeroSyncAttempts,
} from "../../shared/schema.js";

function argValue(name: string): string | null {
  const idx = process.argv.findIndex((a) => a === name);
  if (idx < 0 || idx + 1 >= process.argv.length) return null;
  return String(process.argv[idx + 1] || "").trim() || null;
}

async function targetOrganizationId(): Promise<{ id: string; name: string }> {
  const byEmail = argValue("--user-email");
  if (byEmail) {
    const [user] = await db
      .select({ organizationId: users.organizationId })
      .from(users)
      .where(eq(users.email, byEmail))
      .limit(1);
    if (user?.organizationId) {
      const [org] = await db.select().from(organizations).where(eq(organizations.id, user.organizationId)).limit(1);
      if (org) return { id: org.id, name: org.name };
    }
  }

  const byOrgName = argValue("--org-name");
  if (byOrgName) {
    const [org] = await db
      .select()
      .from(organizations)
      .where(sql`LOWER(${organizations.name}) = LOWER(${byOrgName})`)
      .limit(1);
    if (org) return { id: org.id, name: org.name };
  }

  const [latest] = await db.select().from(organizations).orderBy(desc(organizations.createdAt)).limit(1);
  if (!latest) throw new Error("No organizations found. Register at least one user first.");
  return { id: latest.id, name: latest.name };
}

async function ensureLocation(organizationId: string): Promise<string> {
  const [existing] = await db
    .select()
    .from(locations)
    .where(and(eq(locations.organizationId, organizationId), eq(locations.code, "HQ")))
    .limit(1);
  if (existing) return existing.id;
  const [created] = await db
    .insert(locations)
    .values({
      organizationId,
      code: "HQ",
      name: "Main Kitchen",
      timezone: "Pacific/Auckland",
      currency: "NZD",
      defaultGstRate: "0.1500",
      isActive: true,
    } as any)
    .returning();
  return created.id;
}

async function ensureIngredientAndStock(params: {
  organizationId: string;
  supplier: string;
  name: string;
  unit: string;
  unitCost: number;
  currentStock: number;
  minimumStock: number;
}): Promise<{ ingredientId: string; inventoryId: string }> {
  const [ingredient] = await db
    .select()
    .from(ingredients)
    .where(and(eq(ingredients.organizationId, params.organizationId), sql`LOWER(${ingredients.name}) = LOWER(${params.name})`))
    .limit(1);
  let ingredientId: string;
  if (ingredient) {
    ingredientId = ingredient.id;
    await db
      .update(ingredients)
      .set({
        defaultUnit: params.unit,
        costPerUnit: params.unitCost.toFixed(4),
        supplier: params.supplier,
        updatedAt: new Date(),
      } as any)
      .where(eq(ingredients.id, ingredient.id));
  } else {
    const [created] = await db
      .insert(ingredients)
      .values({
        organizationId: params.organizationId,
        name: params.name,
        defaultUnit: params.unit,
        costPerUnit: params.unitCost.toFixed(4),
        category: "demo",
        supplier: params.supplier,
      } as any)
      .returning();
    ingredientId = created.id;
  }

  const [stock] = await db
    .select()
    .from(inventory)
    .where(and(eq(inventory.organizationId, params.organizationId), sql`LOWER(${inventory.name}) = LOWER(${params.name})`))
    .limit(1);
  let inventoryId: string;
  if (stock) {
    inventoryId = stock.id;
    await db
      .update(inventory)
      .set({
        currentStock: params.currentStock.toFixed(4),
        minimumStock: params.minimumStock.toFixed(4),
        unit: params.unit,
        pricePerUnit: params.unitCost.toFixed(4),
        supplier: params.supplier,
        updatedAt: new Date(),
      } as any)
      .where(eq(inventory.id, stock.id));
  } else {
    const [createdStock] = await db
      .insert(inventory)
      .values({
        organizationId: params.organizationId,
        name: params.name,
        category: "demo",
        currentStock: params.currentStock.toFixed(4),
        minimumStock: params.minimumStock.toFixed(4),
        unit: params.unit,
        pricePerUnit: params.unitCost.toFixed(4),
        supplier: params.supplier,
      } as any)
      .returning();
    inventoryId = createdStock.id;
  }

  return { ingredientId, inventoryId };
}

async function ensureRecipeWithIngredients(params: {
  organizationId: string;
  recipeName: string;
  lines: Array<{ ingredientId: string; qty: number; unit: string }>;
}): Promise<string> {
  const [existing] = await db
    .select()
    .from(recipes)
    .where(and(eq(recipes.organizationId, params.organizationId), eq(recipes.name, params.recipeName)))
    .limit(1);
  let recipeId: string;
  if (existing) {
    recipeId = existing.id;
  } else {
    const [created] = await db
      .insert(recipes)
      .values({
        organizationId: params.organizationId,
        name: params.recipeName,
        description: "Enterprise demo recipe",
        servings: 1,
        category: "main",
      } as any)
      .returning();
    recipeId = created.id;
  }

  await db.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeId));
  for (const line of params.lines) {
    await db.insert(recipeIngredients).values({
      recipeId,
      ingredientId: line.ingredientId,
      quantity: line.qty.toFixed(4),
      unit: line.unit,
    } as any);
  }

  return recipeId;
}

async function main() {
  const org = await targetOrganizationId();
  const organizationId = org.id;
  const locationId = await ensureLocation(organizationId);

  await db
    .update(organizations)
    .set({
      plan: "enterprise",
      planTier: "enterprise",
      subscriptionStatus: "active",
      updatedAt: new Date(),
    } as any)
    .where(eq(organizations.id, organizationId));

  const stockA = await ensureIngredientAndStock({
    organizationId,
    supplier: "Bidfood New Zealand",
    name: "Prime Angus Ribeye Steak (300g)",
    unit: "portion",
    unitCost: 19.5,
    currentStock: 26,
    minimumStock: 20,
  });
  const stockB = await ensureIngredientAndStock({
    organizationId,
    supplier: "Bidfood New Zealand",
    name: "Seasonal Greens",
    unit: "kg",
    unitCost: 6.2,
    currentStock: 18,
    minimumStock: 10,
  });
  const stockC = await ensureIngredientAndStock({
    organizationId,
    supplier: "Bidfood New Zealand",
    name: "Butter",
    unit: "block",
    unitCost: 7.2,
    currentStock: 12,
    minimumStock: 8,
  });

  const recipeId = await ensureRecipeWithIngredients({
    organizationId,
    recipeName: "Prime Angus Ribeye Steak (300g)",
    lines: [
      { ingredientId: stockA.ingredientId, qty: 1, unit: "portion" },
      { ingredientId: stockB.ingredientId, qty: 0.08, unit: "kg" },
      { ingredientId: stockC.ingredientId, qty: 0.02, unit: "block" },
    ],
  });

  const poNumber = "PO-DEMO-001";
  const [existingPo] = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(and(eq(supplierPurchaseOrders.organizationId, organizationId), eq(supplierPurchaseOrders.poNumber, poNumber)))
    .limit(1);
  const po =
    existingPo ||
    (
      await db
        .insert(supplierPurchaseOrders)
        .values({
          organizationId,
          locationId,
          supplierName: "Bidfood New Zealand",
          poNumber,
          status: "partial_received",
          currency: "NZD",
          subtotal: "320.00",
          gstAmount: "48.00",
          total: "368.00",
          requiredBy: new Date(Date.now() + 86400000),
          notes: "Demo PO for video capture",
        } as any)
        .returning()
    )[0];

  await db.delete(supplierPurchaseOrderLines).where(eq(supplierPurchaseOrderLines.purchaseOrderId, po.id));
  const [poLine1] = await db
    .insert(supplierPurchaseOrderLines)
    .values({
      purchaseOrderId: po.id,
      ingredientId: stockA.ingredientId,
      sku: "BF-6012",
      itemName: "Prime Angus Ribeye Steak (300g)",
      packSize: "1",
      packUnit: "portion",
      orderedQty: "15.0000",
      receivedQty: "10.0000",
      unitCost: "19.5000",
      lineTotal: "292.50",
      status: "partial",
    } as any)
    .returning();
  const [poLine2] = await db
    .insert(supplierPurchaseOrderLines)
    .values({
      purchaseOrderId: po.id,
      ingredientId: stockB.ingredientId,
      sku: "BF-4491",
      itemName: "Seasonal Greens",
      packSize: "1",
      packUnit: "kg",
      orderedQty: "5.0000",
      receivedQty: "5.0000",
      unitCost: "5.5000",
      lineTotal: "27.50",
      status: "received",
    } as any)
    .returning();

  const dispatchUnknownKey = "dispatch-demo-unknown";
  const [unknownAttempt] = await db
    .select()
    .from(supplierPoDispatchAttempts)
    .where(
      and(
        eq(supplierPoDispatchAttempts.purchaseOrderId, po.id),
        eq(supplierPoDispatchAttempts.idempotencyKey, dispatchUnknownKey)
      )
    )
    .limit(1);
  if (!unknownAttempt) {
    await db.insert(supplierPoDispatchAttempts).values({
      organizationId,
      purchaseOrderId: po.id,
      idempotencyKey: dispatchUnknownKey,
      outcome: "unknown",
      attemptedAt: new Date(Date.now() - 3600000),
      resolvedAt: null,
      transport: "email",
      detailsJson: JSON.stringify({ provider: "sandbox", providerStatus: "status_pending" }),
    } as any);
  }
  const dispatchSuccessKey = "dispatch-demo-success";
  const [successAttempt] = await db
    .select()
    .from(supplierPoDispatchAttempts)
    .where(
      and(
        eq(supplierPoDispatchAttempts.purchaseOrderId, po.id),
        eq(supplierPoDispatchAttempts.idempotencyKey, dispatchSuccessKey)
      )
    )
    .limit(1);
  if (!successAttempt) {
    await db.insert(supplierPoDispatchAttempts).values({
      organizationId,
      purchaseOrderId: po.id,
      idempotencyKey: dispatchSuccessKey,
      outcome: "succeeded",
      attemptedAt: new Date(Date.now() - 1800000),
      resolvedAt: new Date(Date.now() - 1790000),
      externalDispatchRef: "sbx_po_demo_001",
      transport: "email",
      detailsJson: JSON.stringify({ provider: "sandbox", providerStatus: "delivered" }),
    } as any);
  }

  const sourceHash = createHash("sha256").update(`${organizationId}:INV-DEMO-001`).digest("hex");
  const [existingInvoice] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.organizationId, organizationId), eq(supplierInvoices.sourceHash, sourceHash)))
    .limit(1);
  const invoice =
    existingInvoice ||
    (
      await db
        .insert(supplierInvoices)
        .values({
          organizationId,
          locationId,
          supplierName: "Bidfood New Zealand",
          invoiceNumber: "INV-DEMO-001",
          sourceHash,
          status: "partial_received",
          currency: "NZD",
          taxRate: "0.1500",
          subtotal: "320.00",
          gstAmount: "48.00",
          total: "368.00",
          invoiceDate: new Date(),
          matchedPurchaseOrderId: po.id,
          reconciliationJson: JSON.stringify({
            poNumber,
            unmatched: [],
            shortShipments: ["Prime Angus Ribeye Steak (300g)"],
            substitutions: [],
            priceDiscrepancies: ["Seasonal Greens"],
            pilotFormat: "bidfood_nz_v1",
          }),
          rawExtractedJson: JSON.stringify({ source: "demo_seed" }),
        } as any)
        .returning()
    )[0];

  await db.delete(supplierInvoiceLines).where(eq(supplierInvoiceLines.invoiceId, invoice.id));
  await db.insert(supplierInvoiceLines).values([
    {
      invoiceId: invoice.id,
      purchaseOrderLineId: poLine1.id,
      sku: "BF-6012",
      itemName: "Prime Angus Ribeye Steak (300g)",
      qty: "10.0000",
      unit: "portion",
      unitCost: "19.5000",
      gstAmount: "29.25",
      lineTotal: "224.25",
      matchStatus: "short_shipment",
    },
    {
      invoiceId: invoice.id,
      purchaseOrderLineId: poLine2.id,
      sku: "BF-4491",
      itemName: "Seasonal Greens",
      qty: "5.0000",
      unit: "kg",
      unitCost: "6.2000",
      gstAmount: "18.75",
      lineTotal: "143.75",
      matchStatus: "price_discrepancy",
    },
  ] as any);

  const receiptKey = "receipt-demo-001";
  const [receipt] = await db
    .select()
    .from(supplierReceiptEvents)
    .where(and(eq(supplierReceiptEvents.invoiceId, invoice.id), eq(supplierReceiptEvents.idempotencyKey, receiptKey)))
    .limit(1);
  if (!receipt) {
    await db.insert(supplierReceiptEvents).values({
      organizationId,
      invoiceId: invoice.id,
      idempotencyKey: receiptKey,
      status: "posted",
      postedAt: new Date(Date.now() - 600000),
      notes: "Demo receipt posting",
    } as any);
    await db.insert(inventoryTransactions).values({
      organizationId,
      inventoryId: stockA.inventoryId,
      quantityChange: "10.0000",
      reason: "restock",
      referenceId: invoice.id,
    } as any);
  }

  const [posConn] = await db
    .select()
    .from(posConnections)
    .where(
      and(
        eq(posConnections.organizationId, organizationId),
        eq(posConnections.locationId, locationId),
        eq(posConnections.provider, "lightspeed"),
        eq(posConnections.externalLocationId, "LS-HQ-001")
      )
    )
    .limit(1);
  const posConnection =
    posConn ||
    (
      await db
        .insert(posConnections)
        .values({
          organizationId,
          locationId,
          provider: "lightspeed",
          externalLocationId: "LS-HQ-001",
          status: "active",
          credentialsRef: "vault://demo/lightspeed/hq",
          settingsJson: JSON.stringify({ mode: "sandbox" }),
        } as any)
        .returning()
    )[0];

  const [existingMap] = await db
    .select()
    .from(posDepletionMappings)
    .where(
      and(
        eq(posDepletionMappings.organizationId, organizationId),
        eq(posDepletionMappings.locationId, locationId),
        eq(posDepletionMappings.menuItemKey, "prime angus ribeye steak 300g")
      )
    )
    .limit(1);
  if (existingMap) {
    await db
      .update(posDepletionMappings)
      .set({ recipeId, menuItemName: "Prime Angus Ribeye Steak (300g)", isActive: true, updatedAt: new Date() } as any)
      .where(eq(posDepletionMappings.id, existingMap.id));
  } else {
    await db.insert(posDepletionMappings).values({
      organizationId,
      locationId,
      menuItemKey: "prime angus ribeye steak 300g",
      menuItemName: "Prime Angus Ribeye Steak (300g)",
      recipeId,
      yieldRatio: "1.0000",
      isActive: true,
    } as any);
  }

  const [existingEvent] = await db
    .select()
    .from(posSalesEvents)
    .where(and(eq(posSalesEvents.organizationId, organizationId), eq(posSalesEvents.externalEventId, "DEMO-POS-EVT-001")))
    .limit(1);
  const posEvent =
    existingEvent ||
    (
      await db
        .insert(posSalesEvents)
        .values({
          organizationId,
          locationId,
          connectionId: posConnection.id,
          externalTicketId: "POS-DEMO-001",
          externalEventId: "DEMO-POS-EVT-001",
          soldAt: new Date(Date.now() - 300000),
          status: "exception",
          rawEventJson: JSON.stringify({ menuItemName: "Prime Angus Ribeye Steak (300g)", quantity: 4 }),
        } as any)
        .returning()
    )[0];

  const [logAny] = await db
    .select()
    .from(posDepletionLogs)
    .where(eq(posDepletionLogs.salesEventId, posEvent.id))
    .limit(1);
  if (!logAny) {
    await db.insert(posDepletionLogs).values([
      {
        organizationId,
        locationId,
        salesEventId: posEvent.id,
        ingredientId: stockA.ingredientId,
        ingredientName: "Prime Angus Ribeye Steak (300g)",
        quantityChange: "-4.0000",
        unit: "portion",
        status: "processed",
        reason: "POS sale: Prime Angus Ribeye Steak (300g)",
      },
      {
        organizationId,
        locationId,
        salesEventId: posEvent.id,
        ingredientName: "Butter",
        quantityChange: "0.0000",
        unit: "block",
        status: "unmapped",
        reason: "No active depletion mapping for key 'butter add-on'",
      },
    ] as any);
  }

  const accountEmail = "corporate.demo@client.com";
  const [portalAccount] = await db
    .select()
    .from(corporatePortalAccounts)
    .where(and(eq(corporatePortalAccounts.organizationId, organizationId), eq(corporatePortalAccounts.clientEmail, accountEmail)))
    .limit(1);
  const account =
    portalAccount ||
    (
      await db
        .insert(corporatePortalAccounts)
        .values({
          organizationId,
          clientName: "Demo Corporate Client",
          clientEmail: accountEmail,
          companyName: "Demo Events Ltd",
          status: "active",
          defaultLocationId: locationId,
          preferencesJson: JSON.stringify({ invoiceTerms: "14d" }),
        } as any)
        .returning()
    )[0];

  const [portalOrder] = await db
    .select()
    .from(corporateOrders)
    .where(and(eq(corporateOrders.organizationId, organizationId), eq(corporateOrders.orderNumber, "CORP-DEMO-001")))
    .limit(1);
  const order =
    portalOrder ||
    (
      await db
        .insert(corporateOrders)
        .values({
          organizationId,
          portalAccountId: account.id,
          orderNumber: "CORP-DEMO-001",
          locationId,
          eventDate: new Date(Date.now() + 3 * 86400000),
          cutoffAt: new Date(Date.now() + 2 * 86400000),
          status: "acknowledged",
          requestedByName: "Procurement Team",
          requestedByEmail: accountEmail,
          acknowledgedAt: new Date(),
        } as any)
        .returning()
    )[0];

  const [orderLine] = await db.select().from(corporateOrderLines).where(eq(corporateOrderLines.orderId, order.id)).limit(1);
  if (!orderLine) {
    await db.insert(corporateOrderLines).values({
      orderId: order.id,
      itemName: "Executive Lunch Pack",
      recipeId,
      quantity: "25.0000",
      unit: "pack",
    } as any);
  }

  const [manifest] = await db
    .select()
    .from(dispatchManifests)
    .where(and(eq(dispatchManifests.organizationId, organizationId), eq(dispatchManifests.trackingRef, "DSP-DEMO-001")))
    .limit(1);
  if (!manifest) {
    await db.insert(dispatchManifests).values({
      organizationId,
      locationId,
      orderId: order.id,
      status: "delivered",
      scheduledAt: new Date(Date.now() + 2 * 86400000),
      dispatchedAt: new Date(Date.now() - 600000),
      deliveredAt: new Date(Date.now() - 300000),
      trackingRef: "DSP-DEMO-001",
      notes: "Demo dispatch manifest",
    } as any);
  }

  const [extension] = await db
    .select()
    .from(enterpriseExtensions)
    .where(and(eq(enterpriseExtensions.organizationId, organizationId), eq(enterpriseExtensions.extensionKey, "demand_forecast_ai")))
    .limit(1);
  const ext =
    extension ||
    (
      await db
        .insert(enterpriseExtensions)
        .values({
          organizationId,
          extensionKey: "demand_forecast_ai",
          displayName: "Demand Forecast AI",
          status: "pilot",
          configJson: JSON.stringify({ model: "baseline-v1", cadence: "daily" }),
          successMetric: "forecast_accuracy",
          ownerName: "Ops Lead",
        } as any)
        .returning()
    )[0];

  const [flag] = await db
    .select()
    .from(enterpriseFeatureFlags)
    .where(and(eq(enterpriseFeatureFlags.organizationId, organizationId), eq(enterpriseFeatureFlags.flagKey, "demand_forecast_ai_enabled")))
    .limit(1);
  if (!flag) {
    await db.insert(enterpriseFeatureFlags).values({
      organizationId,
      flagKey: "demand_forecast_ai_enabled",
      status: "enabled",
      rolloutPct: 60,
      targetLocationsJson: JSON.stringify([locationId]),
    } as any);
  } else {
    await db
      .update(enterpriseFeatureFlags)
      .set({
        status: "enabled",
        rolloutPct: 60,
        targetLocationsJson: JSON.stringify([locationId]),
        updatedAt: new Date(),
      } as any)
      .where(eq(enterpriseFeatureFlags.id, flag.id));
  }

  const metricTime = new Date(Date.now() - 3600000);
  const [metric] = await db
    .select()
    .from(enterpriseExtensionMetrics)
    .where(
      and(
        eq(enterpriseExtensionMetrics.organizationId, organizationId),
        eq(enterpriseExtensionMetrics.extensionId, ext.id),
        eq(enterpriseExtensionMetrics.metricKey, "forecast_accuracy"),
        eq(enterpriseExtensionMetrics.measuredAt, metricTime)
      )
    )
    .limit(1);
  if (!metric) {
    await db.insert(enterpriseExtensionMetrics).values({
      organizationId,
      extensionId: ext.id,
      metricKey: "forecast_accuracy",
      metricValue: "0.9230",
      measuredAt: metricTime,
      detailsJson: JSON.stringify({ locationId, source: "demo_seed" }),
    } as any);
  }

  const [xeroConn] = await db
    .select()
    .from(xeroConnections)
    .where(eq(xeroConnections.organizationId, organizationId))
    .limit(1);
  const connection =
    xeroConn ||
    (
      await db
        .insert(xeroConnections)
        .values({
          organizationId,
          status: "connected",
          tenantId: "demo-tenant-001",
          tenantName: "Demo Xero Org",
          tenantType: "ORGANISATION",
          scopes: "offline_access accounting.transactions",
          tokenEncrypted: null,
          tokenExpiresAt: null,
          connectedByUserId: null,
          lastSyncAt: new Date(Date.now() - 3600000),
        } as any)
        .returning()
    )[0];

  const xeroRefs = [
    { ref: "CCP-DEMO-INV-001", status: "synced", invoiceNo: "CCP-INV-001", xeroInvoiceId: "xero-inv-demo-001", err: null },
    { ref: "CCP-DEMO-INV-002", status: "failed", invoiceNo: "CCP-INV-002", xeroInvoiceId: null, err: "Tax mapping missing for selected location." },
    { ref: "CCP-DEMO-INV-003", status: "reconcile_required", invoiceNo: "CCP-INV-003", xeroInvoiceId: null, err: "Provider timeout during create. Reconcile before retry." },
  ] as const;

  const syncRows: Array<any> = [];
  for (const row of xeroRefs) {
    const [existing] = await db
      .select()
      .from(xeroInvoiceSyncs)
      .where(and(eq(xeroInvoiceSyncs.organizationId, organizationId), eq(xeroInvoiceSyncs.externalReference, row.ref)))
      .limit(1);
    if (existing) {
      await db
        .update(xeroInvoiceSyncs)
        .set({
          status: row.status,
          localInvoiceNumber: row.invoiceNo,
          xeroInvoiceId: row.xeroInvoiceId,
          xeroInvoiceNumber: row.xeroInvoiceId ? `X-${row.invoiceNo}` : null,
          lastError: row.err,
          updatedAt: new Date(),
        } as any)
        .where(eq(xeroInvoiceSyncs.id, existing.id));
      syncRows.push(existing);
    } else {
      const [created] = await db
        .insert(xeroInvoiceSyncs)
        .values({
          organizationId,
          connectionId: connection.id,
          locationId,
          eventId: null,
          quoteId: null,
          localInvoiceId: null,
          localInvoiceNumber: row.invoiceNo,
          externalReference: row.ref,
          xeroInvoiceId: row.xeroInvoiceId,
          xeroInvoiceNumber: row.xeroInvoiceId ? `X-${row.invoiceNo}` : null,
          status: row.status,
          syncAttempts: row.status === "synced" ? 1 : 2,
          lastHttpStatus: row.status === "synced" ? 200 : 400,
          lastError: row.err,
          payloadHash: createHash("sha1").update(row.ref).digest("hex"),
          idempotencyKey: `idem-${createHash("sha1").update(row.ref).digest("hex").slice(0, 20)}`,
          payloadJson: JSON.stringify({ demo: true, ref: row.ref }),
          resultJson: JSON.stringify({ demo: true, status: row.status }),
          syncedAt: row.status === "synced" ? new Date(Date.now() - 1800000) : null,
        } as any)
        .returning();
      syncRows.push(created);
    }
  }

  for (const sync of syncRows) {
    const [attempt] = await db
      .select()
      .from(xeroSyncAttempts)
      .where(and(eq(xeroSyncAttempts.syncId, sync.id), eq(xeroSyncAttempts.attemptNumber, 1)))
      .limit(1);
    if (!attempt) {
      await db.insert(xeroSyncAttempts).values({
        syncId: sync.id,
        attemptNumber: 1,
        idempotencyKey: sync.idempotencyKey || randomUUID(),
        requestUrl: "/Invoices",
        method: "POST",
        status: sync.status === "synced" ? "succeeded" : sync.status === "reconcile_required" ? "unknown" : "failed",
        httpStatus: sync.lastHttpStatus,
        errorMessage: sync.lastError,
        requestJson: sync.payloadJson || "{}",
        responseJson: sync.resultJson || "{}",
        startedAt: new Date(Date.now() - 3500000),
        completedAt: new Date(Date.now() - 3400000),
      } as any);
    }
  }

  const syncedRow = syncRows.find((r) => r.status === "synced");
  if (syncedRow) {
    const [credit] = await db
      .select()
      .from(xeroCreditNotes)
      .where(and(eq(xeroCreditNotes.organizationId, organizationId), eq(xeroCreditNotes.syncId, syncedRow.id)))
      .limit(1);
    if (!credit) {
      await db.insert(xeroCreditNotes).values({
        organizationId,
        syncId: syncedRow.id,
        locationId,
        status: "synced",
        reason: "Demo customer adjustment",
        amount: "45.00",
        currency: "NZD",
        creditDate: new Date(Date.now() - 1200000),
        xeroCreditNoteId: "xero-cn-demo-001",
        xeroCreditNoteNumber: "CN-DEMO-001",
        allocationStatus: "allocated",
        allocationJson: JSON.stringify({ allocated: true }),
        reviewedByUserId: null,
        reviewedAt: new Date(Date.now() - 1100000),
      } as any);
    }
  }

  console.log(
    JSON.stringify(
      {
        seeded: true,
        organizationId,
        organizationName: org.name,
        locationId,
        demoRefs: {
          purchaseOrder: poNumber,
          supplierInvoice: "INV-DEMO-001",
          posExternalEventId: "DEMO-POS-EVT-001",
          corporateOrder: "CORP-DEMO-001",
          dispatchTrackingRef: "DSP-DEMO-001",
          extensionKey: "demand_forecast_ai",
          featureFlagKey: "demand_forecast_ai_enabled",
          xeroTenantName: "Demo Xero Org",
        },
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
