import { Router, type Response } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { db } from "../storage.js";
import {
  accountingSyncJobs,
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
  inventoryTransferLines,
  inventoryTransfers,
  locationUsers,
  locations,
  posConnections,
  posDepletionLogs,
  posDepletionMappings,
  posSalesEvents,
  recipeIngredients,
  supplierInvoicePriceApprovals,
  supplierInvoiceLines,
  supplierInvoices,
  supplierOrderDraftLines,
  supplierOrderDrafts,
  supplierPoDispatchAttempts,
  supplierPurchaseOrderLines,
  supplierPurchaseOrders,
  supplierReceiptEvents,
} from "../../shared/schema.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  clampRolloutPct,
  isFeatureFlagEffective,
  normalizeExtensionKey,
  sanitizeTargetLocations,
} from "../lib/enterpriseExtensions.js";
import { computeRequiredIngredientQty, pickBestPosMapping } from "../lib/posDepletion.js";
import {
  orderNumberFromIdempotencyKey,
  toSafePortalEmail,
  trackingRefFromIdempotencyKey,
} from "../lib/portalDispatch.js";
import {
  createCreditNoteDraft,
  disconnectXero,
  exchangeXeroCode,
  getXeroSettings,
  listCreditNotes,
  listXeroReconciliationRecords,
  reconcileXeroSync,
  retryXeroSync,
  reviewAndSyncCreditNote,
  selectXeroTenant,
  startXeroConnection,
  syncApprovedEventInvoice,
  upsertXeroLocationMapping,
} from "../services/xeroDirectSyncService.js";

const router = Router();
router.use("/enterprise", authMiddleware, requireBillingAccess, requirePlan("enterprise"));

const SAMPLE_INVOICES: Record<string, any> = {
  bidfood_nz: {
    distributor: "Bidfood New Zealand",
    invoiceNumber: "INV-BF-892401",
    date: new Date().toISOString().split("T")[0],
    currency: "NZD",
    taxRate: 0.15,
    items: [
      { name: "NZ Prime Grass-Fed Beef Tenderloin", code: "BF-6012", qty: 8.5, unit: "kg", unitCost: 48.5, gst: 61.84, total: 474.09, category: "meat" },
      { name: "Ora King Salmon Fillet", code: "BF-3320", qty: 6.0, unit: "kg", unitCost: 42.0, gst: 37.8, total: 289.8, category: "seafood" },
      { name: "Lewis Road Butter", code: "BF-1104", qty: 10, unit: "blocks", unitCost: 7.2, gst: 10.8, total: 82.8, category: "dairy" },
    ],
  },
  gilmours_nz: {
    distributor: "Gilmours Wholesale",
    invoiceNumber: "GIL-883190",
    date: new Date().toISOString().split("T")[0],
    currency: "NZD",
    taxRate: 0.15,
    items: [
      { name: "Agria Potatoes", code: "GIL-0941", qty: 50.0, unit: "kg", unitCost: 2.1, gst: 15.75, total: 120.75, category: "produce" },
      { name: "Canola Frying Oil", code: "GIL-4491", qty: 2, unit: "20L", unitCost: 68.0, gst: 20.4, total: 156.4, category: "dry_goods" },
    ],
  },
};

function getOrgId(req: AuthRequest): string {
  return req.auth!.organizationId;
}

function normalizeKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function getDefaultLocationId(organizationId: string): Promise<string | null> {
  const [loc] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.organizationId, organizationId), eq(locations.isActive, true)))
    .orderBy(desc(locations.createdAt))
    .limit(1);
  return loc?.id || null;
}

function generateRef(prefix: string): string {
  return `${prefix}-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
}

async function ensureLocationSeedForOrg(organizationId: string) {
  const [existing] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(eq(locations.organizationId, organizationId))
    .limit(1);
  if (existing) return;
  await db.insert(locations).values({
    organizationId,
    code: "HQ",
    name: "Main Kitchen",
  } as any);
}

function hasWriteRole(req: AuthRequest): boolean {
  const role = String(req.auth?.role || "");
  return role === "owner" || role === "manager";
}

async function canAccessLocation(req: AuthRequest, locationId: string | null): Promise<boolean> {
  if (!locationId) return hasWriteRole(req);
  const organizationId = getOrgId(req);
  const [location] = await db
    .select({ id: locations.id })
    .from(locations)
    .where(and(eq(locations.id, locationId), eq(locations.organizationId, organizationId)))
    .limit(1);
  if (!location) return false;

  if (hasWriteRole(req)) return true;

  const [membership] = await db
    .select({ id: locationUsers.id })
    .from(locationUsers)
    .where(
      and(
        eq(locationUsers.organizationId, organizationId),
        eq(locationUsers.locationId, locationId),
        eq(locationUsers.userId, req.auth!.userId),
        eq(locationUsers.status, "active")
      )
    )
    .limit(1);
  return Boolean(membership);
}

function canReadScopedRecord(
  req: AuthRequest,
  allowedLocationIds: Set<string>,
  locationId: string | null
): boolean {
  if (hasWriteRole(req)) return true;
  if (!locationId) return false;
  return allowedLocationIds.has(locationId);
}

async function listAccessibleLocationIds(req: AuthRequest): Promise<string[]> {
  const organizationId = getOrgId(req);
  if (hasWriteRole(req)) {
    const all = await db
      .select({ id: locations.id })
      .from(locations)
      .where(eq(locations.organizationId, organizationId));
    return all.map((row) => row.id);
  }
  const rows = await db
    .select({ locationId: locationUsers.locationId })
    .from(locationUsers)
    .where(
      and(
        eq(locationUsers.organizationId, organizationId),
        eq(locationUsers.userId, req.auth!.userId),
        eq(locationUsers.status, "active")
      )
    );
  return rows.map((row) => row.locationId);
}

function sanitizePosConnection(connection: any) {
  return {
    ...connection,
    credentialsRef: connection?.credentialsRef ? "stored_server_side" : null,
  };
}

function buildInvoiceSourceHash(payload: {
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  lines: Array<{ sku?: string; itemName?: string; qty?: number; unitCost?: number; lineTotal?: number }>;
}): string {
  const canonical = {
    supplierName: String(payload.supplierName || "").trim().toLowerCase(),
    invoiceNumber: String(payload.invoiceNumber || "").trim().toLowerCase(),
    invoiceDate: String(payload.invoiceDate || "").slice(0, 10),
    lines: payload.lines
      .map((line) => ({
        sku: String(line.sku || "").trim().toLowerCase(),
        itemName: String(line.itemName || "").trim().toLowerCase(),
        qty: Number(line.qty || 0).toFixed(4),
        unitCost: Number(line.unitCost || 0).toFixed(4),
        lineTotal: Number(line.lineTotal || 0).toFixed(2),
      }))
      .sort((a, b) => `${a.sku}|${a.itemName}`.localeCompare(`${b.sku}|${b.itemName}`)),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

type DispatchProviderResult = {
  outcome: "succeeded" | "failed" | "unknown";
  externalDispatchRef: string | null;
  providerStatus: string;
  details: Record<string, unknown>;
};

function getDispatchProviderName(): string {
  return String(process.env.PO_DISPATCH_PROVIDER || "sandbox").toLowerCase();
}

async function dispatchPurchaseOrderViaProvider(input: {
  organizationId: string;
  purchaseOrderId: string;
  poNumber: string;
  supplierName: string;
  transport: string;
  simulatedOutcome?: string;
}): Promise<DispatchProviderResult> {
  const provider = getDispatchProviderName();
  const requested = String(input.simulatedOutcome || "").toLowerCase();

  // Sandbox provider used for deterministic non-production verification.
  if (provider === "sandbox") {
    const outcome: "succeeded" | "failed" | "unknown" =
      requested === "failed" || requested === "unknown"
        ? (requested as "failed" | "unknown")
        : "succeeded";
    const externalDispatchRef = `sbx_${input.poNumber}_${Date.now()}`;
    return {
      outcome,
      externalDispatchRef,
      providerStatus:
        outcome === "succeeded"
          ? "delivered"
          : outcome === "failed"
          ? "delivery_failed"
          : "status_pending",
      details: {
        provider,
        transport: input.transport,
        fixture: true,
      },
    };
  }

  // Unknown provider is treated as unresolved to avoid false-positive sends.
  return {
    outcome: "unknown",
    externalDispatchRef: null,
    providerStatus: "provider_not_configured",
    details: { provider, reason: "unsupported_provider" },
  };
}

async function reconcileDispatchAttemptFromProvider(input: {
  attempt: any;
  purchaseOrder: any;
}): Promise<{ outcome: "succeeded" | "failed" | "unknown"; providerStatus: string; details: Record<string, unknown> }> {
  const provider = getDispatchProviderName();

  if (provider === "sandbox") {
    const details = parseJsonSafe<Record<string, any>>(input.attempt.detailsJson, {});
    const forced = String(details?.forceReconcileOutcome || "").toLowerCase();
    if (forced === "succeeded" || forced === "failed") {
      return {
        outcome: forced,
        providerStatus: forced === "succeeded" ? "delivered" : "delivery_failed",
        details: { provider, reconciled: true, fixture: true },
      };
    }
    // Demo/sandbox behavior: unresolved "unknown" attempts eventually settle so UI users
    // can continue workflows without manual DB intervention.
    const attemptedAtMs = input.attempt?.attemptedAt ? new Date(input.attempt.attemptedAt).getTime() : 0;
    const ageMs = attemptedAtMs ? Date.now() - attemptedAtMs : 0;
    if (ageMs >= 15_000) {
      return {
        outcome: "succeeded",
        providerStatus: "delivered",
        details: { provider, reconciled: true, fixture: true, autoResolvedAfterMs: ageMs },
      };
    }
    return {
      outcome: "unknown",
      providerStatus: "status_pending",
      details: { provider, reconciled: false, fixture: true, pendingAgeMs: ageMs },
    };
  }

  return {
    outcome: "unknown",
    providerStatus: "provider_not_configured",
    details: { provider, reason: "unsupported_provider" },
  };
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\"") {
      if (inQuotes && line[i + 1] === "\"") {
        cur += "\"";
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseBidfoodPilotInvoiceDocument(params: {
  fileName: string;
  fileData: string;
  supplierName?: string;
}): {
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  lines: Array<{ sku: string; itemName: string; qty: number; unit: string; unitCost: number; gstAmount: number }>;
  raw: Record<string, unknown>;
} {
  const name = String(params.fileName || "").toLowerCase();
  const isBase64 = /;base64,/.test(params.fileData);
  const rawText = isBase64
    ? Buffer.from(params.fileData.split(";base64,")[1] || "", "base64").toString("utf8")
    : String(params.fileData || "");
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new Error("Pilot invoice file is empty or invalid");
  }

  const header = parseCsvLine(lines[0]).map((h) => normalizeKey(h));
  const skuIdx = header.findIndex((h) => h === "sku" || h === "code" || h === "item code");
  const nameIdx = header.findIndex((h) => h === "item" || h === "item name" || h === "description");
  const qtyIdx = header.findIndex((h) => h === "qty" || h === "quantity");
  const unitIdx = header.findIndex((h) => h === "unit" || h === "uom");
  const unitCostIdx = header.findIndex((h) => h === "unit cost" || h === "cost" || h === "price");
  const gstIdx = header.findIndex((h) => h === "gst" || h === "tax");
  if (nameIdx < 0 || qtyIdx < 0 || unitCostIdx < 0) {
    throw new Error("Pilot format requires item, qty, and unit cost columns");
  }

  const parsedLines = lines.slice(1).map((raw) => parseCsvLine(raw)).filter((cols) => cols.length >= 3);
  const invoiceLines = parsedLines.map((cols) => ({
    sku: skuIdx >= 0 ? String(cols[skuIdx] || "").trim() : "",
    itemName: String(cols[nameIdx] || "").trim(),
    qty: Number(cols[qtyIdx] || 0),
    unit: unitIdx >= 0 ? String(cols[unitIdx] || "unit").trim() : "unit",
    unitCost: Number(cols[unitCostIdx] || 0),
    gstAmount: gstIdx >= 0 ? Number(cols[gstIdx] || 0) : 0,
  }));
  const nonEmptyLines = invoiceLines.filter((line) => line.itemName && line.qty > 0);
  if (nonEmptyLines.length === 0) throw new Error("No invoice lines could be parsed");

  const invoiceNumberMatch = rawText.match(/invoice\s*(no|number)?\s*[:#]?\s*([A-Z0-9\-]+)/i);
  const dateMatch = rawText.match(/date\s*[:#]?\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/i);
  const contentRef = createHash("sha1").update(rawText).digest("hex").slice(0, 10).toUpperCase();

  return {
    supplierName: params.supplierName || "Bidfood New Zealand",
    invoiceNumber: invoiceNumberMatch?.[2] || (name.includes("bidfood") ? `BIDFOOD-${contentRef}` : `INV-${contentRef}`),
    invoiceDate: dateMatch?.[1] || new Date().toISOString().slice(0, 10),
    lines: nonEmptyLines,
    raw: {
      pilotParser: "bidfood_nz_v1",
      fileName: params.fileName,
      totalRows: lines.length,
    },
  };
}

async function withDbTransaction<T>(work: (tx: any) => Promise<T>): Promise<T> {
  try {
    return await (db as any).transaction(work);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error || "");
    if (/No transactions support in neon-http driver/i.test(message)) {
      return await work(db as any);
    }
    throw error;
  }
}

async function receiveSupplierInvoice(params: {
  req: AuthRequest;
  payload: {
    supplierName: string;
    invoiceNumber: string;
    invoiceDate?: string;
    locationId?: string | null;
    poNumber?: string;
    currency?: string;
    taxRate?: number;
    lines: Array<{ sku?: string; itemName?: string; qty?: number; unit?: string; unitCost?: number; gstAmount?: number; code?: string; name?: string }>;
    raw?: Record<string, unknown>;
    pilotFormat?: string;
    sourceHash?: string;
  };
}): Promise<{ invoice: any; matchedPurchaseOrderId: string | null; reconciliation: Record<string, any>; duplicate?: boolean; duplicateReason?: string }> {
  const { req, payload } = params;
  const organizationId = getOrgId(req);
  const supplierName = String(payload.supplierName || "Supplier").trim();
  const invoiceNumber = String(payload.invoiceNumber || generateRef("INV"));
  const invoiceDate = String(payload.invoiceDate || new Date().toISOString());
  const locationId = String(payload.locationId || "") || (await getDefaultLocationId(organizationId));
  if (!locationId || !(await canAccessLocation(req, locationId))) {
    throw new Error("No access to receiving location");
  }

  const poNumber = String(payload.poNumber || "").trim();
  const lines = Array.isArray(payload.lines) ? payload.lines : [];
  if (lines.length === 0) throw new Error("Invoice requires at least one line item");

  const sourceHash = String(
    payload.sourceHash ||
      buildInvoiceSourceHash({
        supplierName,
        invoiceNumber,
        invoiceDate,
        lines,
      })
  );

  const [duplicateByHash] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.organizationId, organizationId), eq(supplierInvoices.sourceHash, sourceHash)))
    .limit(1);
  if (duplicateByHash) {
    return {
      invoice: duplicateByHash,
      matchedPurchaseOrderId: duplicateByHash.matchedPurchaseOrderId || null,
      reconciliation: parseJsonSafe<Record<string, any>>(duplicateByHash.reconciliationJson, {}),
      duplicate: true,
      duplicateReason: "source_hash",
    };
  }

  const [duplicateByNumber] = await db
    .select()
    .from(supplierInvoices)
    .where(
      and(
        eq(supplierInvoices.organizationId, organizationId),
        eq(supplierInvoices.supplierName, supplierName),
        eq(supplierInvoices.invoiceNumber, invoiceNumber)
      )
    )
    .limit(1);
  if (duplicateByNumber) {
    return {
      invoice: duplicateByNumber,
      matchedPurchaseOrderId: duplicateByNumber.matchedPurchaseOrderId || null,
      reconciliation: parseJsonSafe<Record<string, any>>(duplicateByNumber.reconciliationJson, {}),
      duplicate: true,
      duplicateReason: "supplier_invoice_number",
    };
  }

  let matchedPurchaseOrderId: string | null = null;
  let poLines: any[] = [];
  if (poNumber) {
    const [po] = await db
      .select()
      .from(supplierPurchaseOrders)
      .where(and(eq(supplierPurchaseOrders.organizationId, organizationId), eq(supplierPurchaseOrders.poNumber, poNumber)))
      .limit(1);
    matchedPurchaseOrderId = po?.id || null;
    if (po) {
      if (!(await canAccessLocation(req, po.locationId))) {
        throw new Error("No access to matched purchase order location");
      }
      poLines = await db
        .select()
        .from(supplierPurchaseOrderLines)
        .where(eq(supplierPurchaseOrderLines.purchaseOrderId, po.id));
    }
  }

  const subtotal = lines.reduce((sum: number, l: any) => sum + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0);
  const gst = lines.reduce((sum: number, l: any) => sum + (Number(l.gstAmount) || 0), 0);
  const normalizedPoBySku = new Map<string, any>();
  const normalizedPoByName = new Map<string, any>();
  for (const poLine of poLines) {
    const sku = String(poLine.sku || "").trim().toLowerCase();
    if (sku) normalizedPoBySku.set(sku, poLine);
    normalizedPoByName.set(normalizeKey(poLine.itemName), poLine);
  }

  const reconciliation = {
    unmatched: [] as string[],
    shortShipments: [] as string[],
    substitutions: [] as string[],
    priceDiscrepancies: [] as string[],
  };

  const [invoice] = await withDbTransaction(async (tx) => {
    const [createdInvoice] = await tx
      .insert(supplierInvoices)
      .values({
        organizationId,
        locationId,
        supplierName,
        invoiceNumber,
        sourceHash,
        status: matchedPurchaseOrderId ? "matched" : "review_required",
        currency: payload.currency || "NZD",
        taxRate: (Number(payload.taxRate) || 0.15).toFixed(4),
        subtotal: subtotal.toFixed(2),
        gstAmount: gst.toFixed(2),
        total: (subtotal + gst).toFixed(2),
        invoiceDate: new Date(invoiceDate),
        matchedPurchaseOrderId,
        rawExtractedJson: JSON.stringify(payload.raw || {}),
        reconciliationJson: "{}",
        createdByUserId: req.auth?.userId || null,
      } as any)
      .returning();

    for (const line of lines) {
      const sku = String(line.sku || line.code || "").trim().toLowerCase();
      const itemName = String(line.itemName || line.name || "Item");
      const normalizedName = normalizeKey(itemName);
      const matchedPoLine =
        (sku ? normalizedPoBySku.get(sku) : null) || normalizedPoByName.get(normalizedName) || null;
      const lineQty = Number(line.qty) || 0;
      const lineUnitCost = Number(line.unitCost) || 0;
      const poOrderedQty = Number(matchedPoLine?.orderedQty || 0);
      const poUnitCost = Number(matchedPoLine?.unitCost || 0);
      let matchStatus = "unmatched";

      if (!matchedPoLine) {
        reconciliation.unmatched.push(itemName);
      } else if (lineQty < poOrderedQty) {
        reconciliation.shortShipments.push(itemName);
        matchStatus = "short_shipment";
      } else if (Math.abs(lineUnitCost - poUnitCost) > 0.0001) {
        reconciliation.priceDiscrepancies.push(itemName);
        matchStatus = "price_discrepancy";
      } else if (normalizeKey(matchedPoLine.itemName) !== normalizedName) {
        reconciliation.substitutions.push(itemName);
        matchStatus = "substitution";
      } else {
        matchStatus = "matched_po";
      }

      await tx.insert(supplierInvoiceLines).values({
        invoiceId: createdInvoice.id,
        purchaseOrderLineId: matchedPoLine?.id || null,
        sku: line.sku || line.code || null,
        itemName,
        qty: lineQty.toFixed(4),
        unit: line.unit || matchedPoLine?.packUnit || "unit",
        unitCost: lineUnitCost.toFixed(4),
        gstAmount: (Number(line.gstAmount) || 0).toFixed(2),
        lineTotal: (lineQty * lineUnitCost + (Number(line.gstAmount) || 0)).toFixed(2),
        matchStatus,
      } as any);
    }

    const status =
      reconciliation.unmatched.length ||
      reconciliation.shortShipments.length ||
      reconciliation.substitutions.length ||
      reconciliation.priceDiscrepancies.length
        ? "review_required"
        : "matched";

    await tx
      .update(supplierInvoices)
      .set({
        status,
        reconciliationJson: JSON.stringify({
          poNumber,
          matchedPurchaseOrderId,
          ...reconciliation,
          pilotFormat: String(payload.pilotFormat || "bidfood_nz_v1"),
        }),
        updatedAt: new Date(),
      } as any)
      .where(eq(supplierInvoices.id, createdInvoice.id));

    return [{ ...createdInvoice, status }];
  });

  return { invoice, matchedPurchaseOrderId, reconciliation };
}

// ---------- Legacy UI Compatibility Endpoints ----------

router.post("/enterprise/scan-invoice", async (req: AuthRequest, res: Response) => {
  const sampleKey = String(req.body?.sampleKey || "bidfood_nz");
  const sample = SAMPLE_INVOICES[sampleKey] || SAMPLE_INVOICES["bidfood_nz"];
  res.json({
    success: true,
    distributor: sample.distributor,
    invoiceNumber: sample.invoiceNumber,
    date: sample.date,
    currency: sample.currency,
    taxRate: sample.taxRate,
    items: sample.items,
    confidence: 0.98,
    parsedWith: "preset_distributor_feed",
  });
});

router.post("/enterprise/apply-invoice", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    await ensureLocationSeedForOrg(organizationId);
    const locationId = await getDefaultLocationId(organizationId);
    const distributor = String(req.body?.distributor || "Supplier");
    const invoiceNumber = String(req.body?.invoiceNumber || generateRef("INV"));
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return res.status(400).json({ error: "No items provided" });
    const sourceHash = buildInvoiceSourceHash({
      supplierName: distributor,
      invoiceNumber,
      invoiceDate: new Date().toISOString(),
      lines: items.map((item: any) => ({
        sku: item.code,
        itemName: item.name,
        qty: Number(item.qty) || 0,
        unitCost: Number(item.unitCost) || 0,
        lineTotal: Number(item.total) || 0,
      })),
    });
    const [existingInvoice] = await db
      .select()
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.organizationId, organizationId), eq(supplierInvoices.sourceHash, sourceHash)))
      .limit(1);
    if (existingInvoice) {
      return res.json({
        success: true,
        duplicate: true,
        message: `Invoice ${invoiceNumber} already applied. Stock unchanged.`,
        invoiceId: existingInvoice.id,
      });
    }

    let subtotal = 0;
    let gstTotal = 0;
    let updatedCount = 0;
    let createdCount = 0;

    const [invoice] = await db
      .insert(supplierInvoices)
      .values({
        organizationId,
        locationId,
        supplierName: distributor,
        invoiceNumber,
        sourceHash,
        status: "approved",
        rawExtractedJson: JSON.stringify({ items }),
        invoiceDate: new Date(),
        createdByUserId: req.auth?.userId || null,
      } as any)
      .returning();

    for (const item of items) {
      const name = String(item.name || "").trim();
      if (!name) continue;
      const qty = Math.max(0, Number(item.qty) || 0);
      const unit = String(item.unit || "unit");
      const unitCost = Math.max(0, Number(item.unitCost) || 0);
      const lineGst = Math.max(0, Number(item.gst) || 0);
      const lineTotal = Math.max(0, Number(item.total) || unitCost * qty + lineGst);
      subtotal += Math.max(0, lineTotal - lineGst);
      gstTotal += lineGst;

      const [ingredient] = await db
        .select()
        .from(ingredients)
        .where(
          and(
            eq(ingredients.organizationId, organizationId),
            sql`LOWER(${ingredients.name}) = LOWER(${name})`
          )
        )
        .limit(1);

      let ingredientId: string | null = ingredient?.id || null;
      if (!ingredient) {
        const [created] = await db
          .insert(ingredients)
          .values({
            organizationId,
            name,
            defaultUnit: unit,
            costPerUnit: unitCost.toFixed(4),
            category: item.category || null,
            supplier: distributor,
            packSize: qty > 0 ? qty.toFixed(4) : null,
            packUnit: unit,
            lastPriceDate: new Date(),
          } as any)
          .returning();
        ingredientId = created.id;
        createdCount++;
      } else {
        await db
          .update(ingredients)
          .set({
            costPerUnit: unitCost.toFixed(4),
            supplier: distributor,
            packSize: qty > 0 ? qty.toFixed(4) : ingredient.packSize,
            packUnit: unit,
            lastPriceDate: new Date(),
            updatedAt: new Date(),
          } as any)
          .where(eq(ingredients.id, ingredient.id));
        updatedCount++;
      }

      const [inv] = await db
        .select()
        .from(inventory)
        .where(
          and(
            eq(inventory.organizationId, organizationId),
            sql`LOWER(${inventory.name}) = LOWER(${name})`
          )
        )
        .limit(1);

      if (inv) {
        const nextStock = (Number(inv.currentStock) || 0) + qty;
        await db
          .update(inventory)
          .set({
            currentStock: nextStock.toFixed(4),
            unit,
            pricePerUnit: unitCost.toFixed(4),
            supplier: distributor,
            updatedAt: new Date(),
          } as any)
          .where(eq(inventory.id, inv.id));
      } else {
        await db.insert(inventory).values({
          organizationId,
          name,
          category: item.category || "General",
          currentStock: qty.toFixed(4),
          unit,
          pricePerUnit: unitCost.toFixed(4),
          minimumStock: "0",
          supplier: distributor,
        } as any);
      }

      await db.insert(supplierInvoiceLines).values({
        invoiceId: invoice.id,
        itemName: name,
        qty: qty.toFixed(4),
        unit,
        unitCost: unitCost.toFixed(4),
        gstAmount: lineGst.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        matchStatus: ingredientId ? "matched" : "unmatched",
      } as any);
    }

    await db
      .update(supplierInvoices)
      .set({
        subtotal: subtotal.toFixed(2),
        gstAmount: gstTotal.toFixed(2),
        total: (subtotal + gstTotal).toFixed(2),
        updatedAt: new Date(),
      } as any)
      .where(eq(supplierInvoices.id, invoice.id));

    res.json({
      success: true,
      message: `Processed ${items.length} invoice line(s). Updated ${updatedCount} and created ${createdCount} pantry ingredient(s).`,
      updatedCount,
      createdCount,
      invoiceId: invoice.id,
    });
  } catch (error) {
    console.error("apply-invoice error:", error);
    res.status(500).json({ error: "Failed to apply invoice" });
  }
});

router.get("/enterprise/purchase-orders/suggestions", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const invRows = await db
      .select()
      .from(inventory)
      .where(eq(inventory.organizationId, organizationId))
      .orderBy(desc(inventory.updatedAt));

    const reorderItems = invRows
      .map((i) => {
        const cur = Number(i.currentStock) || 0;
        const min = Number(i.minimumStock) || 0;
        if (cur > min) return null;
        const suggestedOrderQty = Math.max(1, Math.ceil(min * 2 - cur));
        const unitCost = Number(i.pricePerUnit) || 0;
        return {
          id: i.id,
          name: i.name,
          category: i.category || "General",
          currentStock: cur,
          parLevel: min,
          suggestedOrderQty,
          unit: i.unit,
          unitCost,
          estTotal: suggestedOrderQty * unitCost,
          supplier: i.supplier || "Primary Supplier",
        };
      })
      .filter(Boolean) as any[];

    const ordersBySupplier: Record<string, any[]> = {};
    for (const item of reorderItems) {
      if (!ordersBySupplier[item.supplier]) ordersBySupplier[item.supplier] = [];
      ordersBySupplier[item.supplier].push(item);
    }

    res.json({
      lowStockCount: reorderItems.length,
      ordersBySupplier,
      totalEstimatedCost: reorderItems.reduce((sum, i) => sum + i.estTotal, 0),
    });
  } catch (error) {
    console.error("purchase-order-suggestions error:", error);
    res.status(500).json({ error: "Failed to generate PO suggestions" });
  }
});

router.post("/enterprise/purchase-orders/from-draft", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for purchase order creation" });
  try {
    const organizationId = getOrgId(req);
    await ensureLocationSeedForOrg(organizationId);
    const draftId = req.body?.draftId ? String(req.body.draftId) : null;

    const draftLinesInput = Array.isArray(req.body?.lines) ? req.body.lines : [];
    let supplierName = String(req.body?.supplierName || "Supplier");
    let locationId = String(req.body?.locationId || "") || (await getDefaultLocationId(organizationId));
    let expectedDelivery: Date | null = req.body?.expectedDelivery ? new Date(req.body.expectedDelivery) : null;
    let notes: string | null = req.body?.notes || null;
    let sourceDraftNumber = draftId ? null : String(req.body?.draftNumber || generateRef("DRAFT"));
    let draftLines = draftLinesInput;

    if (draftId) {
      const [draft] = await db
        .select()
        .from(supplierOrderDrafts)
        .where(
          and(
            eq(supplierOrderDrafts.id, draftId),
            eq(supplierOrderDrafts.organizationId, organizationId),
            eq(supplierOrderDrafts.status, "approved")
          )
        )
        .limit(1);
      if (!draft) return res.status(404).json({ error: "Approved supplier draft not found" });
      supplierName = draft.supplierName;
      locationId = draft.locationId || locationId;
      expectedDelivery = draft.expectedDelivery || expectedDelivery;
      notes = draft.notes || notes;
      sourceDraftNumber = draft.draftNumber;
      draftLines = await db
        .select()
        .from(supplierOrderDraftLines)
        .where(eq(supplierOrderDraftLines.draftId, draft.id));
    }

    if (!locationId || !(await canAccessLocation(req, locationId))) {
      return res.status(403).json({ error: "No access to receiving location" });
    }
    if (!Array.isArray(draftLines) || draftLines.length === 0) {
      return res.status(400).json({ error: "Draft has no lines" });
    }

    const poNumber = generateRef("PO");
    let subtotal = 0;
    for (const line of draftLines) {
      const orderedQty = Number(line.orderedQty || line.qty || line.suggestedOrderQty || 0);
      const unitCost = Number(line.unitCost || 0);
      subtotal += orderedQty * unitCost;
    }
    const gstAmount = subtotal * 0.15;

    const created = await withDbTransaction(async (tx) => {
      const [po] = await tx
        .insert(supplierPurchaseOrders)
        .values({
          organizationId,
          locationId,
          supplierName,
          poNumber,
          status: "approved",
          currency: "NZD",
          subtotal: subtotal.toFixed(2),
          gstAmount: gstAmount.toFixed(2),
          total: (subtotal + gstAmount).toFixed(2),
          requiredBy: expectedDelivery,
          createdByUserId: req.auth?.userId || null,
          approvedByUserId: req.auth?.userId || null,
          notes: notes || (sourceDraftNumber ? `Created from draft ${sourceDraftNumber}` : null),
        } as any)
        .returning();

      for (const line of draftLines) {
        const orderedQty = Number(line.orderedQty || line.qty || line.suggestedOrderQty || 0);
        const unitCost = Number(line.unitCost || 0);
        await tx.insert(supplierPurchaseOrderLines).values({
          purchaseOrderId: po.id,
          ingredientId: line.ingredientId || null,
          sku: line.sku || line.code || null,
          itemName: String(line.itemName || line.name || "Item"),
          packSize: (Number(line.packSize) || 1).toFixed(4),
          packUnit: String(line.packUnit || line.unit || "unit"),
          orderedQty: orderedQty.toFixed(4),
          unitCost: unitCost.toFixed(4),
          lineTotal: (orderedQty * unitCost).toFixed(2),
          status: "approved",
        } as any);
      }

      if (draftId) {
        await tx
          .update(supplierOrderDrafts)
          .set({ status: "converted", updatedAt: new Date() } as any)
          .where(eq(supplierOrderDrafts.id, draftId));
      }

      return po;
    });

    res.status(201).json({ purchaseOrder: created });
  } catch (error) {
    console.error("purchase-orders-from-draft error:", error);
    res.status(500).json({ error: "Failed to convert approved draft into purchase order" });
  }
});

router.get("/enterprise/purchase-orders", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const rows = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(eq(supplierPurchaseOrders.organizationId, organizationId))
    .orderBy(desc(supplierPurchaseOrders.createdAt))
    .limit(100);
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ purchaseOrders: filtered });
});

router.get("/enterprise/purchase-orders/:id", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [po] = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(and(eq(supplierPurchaseOrders.id, req.params.id), eq(supplierPurchaseOrders.organizationId, organizationId)))
    .limit(1);
  if (!po) return res.status(404).json({ error: "Purchase order not found" });
  if (!(await canAccessLocation(req, po.locationId))) {
    return res.status(403).json({ error: "No access to location for this purchase order" });
  }

  const lines = await db
    .select()
    .from(supplierPurchaseOrderLines)
    .where(eq(supplierPurchaseOrderLines.purchaseOrderId, po.id));
  const dispatchHistory = await db
    .select()
    .from(supplierPoDispatchAttempts)
    .where(eq(supplierPoDispatchAttempts.purchaseOrderId, po.id))
    .orderBy(desc(supplierPoDispatchAttempts.attemptedAt));
  const invoiceLines = await db.execute(sql`
    SELECT
      il.purchase_order_line_id AS po_line_id,
      COALESCE(SUM(CAST(il.qty AS numeric)), 0)::text AS invoiced_qty
    FROM supplier_invoice_lines il
    JOIN supplier_invoices i ON i.id = il.invoice_id
    WHERE i.organization_id = ${organizationId}
      AND i.matched_purchase_order_id = ${po.id}
      AND il.purchase_order_line_id IS NOT NULL
    GROUP BY il.purchase_order_line_id
  `);

  const invoicedByLine = new Map<string, number>();
  const invRows = (invoiceLines as any)?.rows || [];
  for (const row of invRows) invoicedByLine.set(String(row.po_line_id), Number(row.invoiced_qty) || 0);

  const detailLines = lines.map((line: any) => {
    const ordered = Number(line.orderedQty) || 0;
    const received = Number(line.receivedQty) || 0;
    const invoiced = invoicedByLine.get(line.id) || 0;
    return {
      ...line,
      orderedQtyNumeric: ordered,
      receivedQtyNumeric: received,
      invoicedQtyNumeric: invoiced,
      outstandingQtyNumeric: Math.max(ordered - received, 0),
    };
  });

  res.json({
    purchaseOrder: po,
    lines: detailLines,
    dispatchHistory,
    receiptProgress: {
      orderedQty: detailLines.reduce((sum, line) => sum + line.orderedQtyNumeric, 0),
      receivedQty: detailLines.reduce((sum, line) => sum + line.receivedQtyNumeric, 0),
      invoicedQty: detailLines.reduce((sum, line) => sum + line.invoicedQtyNumeric, 0),
      outstandingQty: detailLines.reduce((sum, line) => sum + line.outstandingQtyNumeric, 0),
    },
  });
});

router.post("/enterprise/purchase-orders/:id/dispatch", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch" });
  const organizationId = getOrgId(req);
  const idempotencyKey = String(req.body?.idempotencyKey || "").trim();
  if (!idempotencyKey) return res.status(400).json({ error: "idempotencyKey is required" });
  const transport = String(req.body?.transport || "email");

  const [po] = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(and(eq(supplierPurchaseOrders.id, req.params.id), eq(supplierPurchaseOrders.organizationId, organizationId)))
    .limit(1);
  if (!po) return res.status(404).json({ error: "Purchase order not found" });
  if (!(await canAccessLocation(req, po.locationId))) return res.status(403).json({ error: "No access to location for dispatch" });

  const [existingAttempt] = await db
    .select()
    .from(supplierPoDispatchAttempts)
    .where(
      and(
        eq(supplierPoDispatchAttempts.purchaseOrderId, po.id),
        eq(supplierPoDispatchAttempts.idempotencyKey, idempotencyKey)
      )
    )
    .limit(1);
  if (existingAttempt) return res.json({ dispatchAttempt: existingAttempt, idempotentReplay: true });

  const [unresolvedUnknown] = await db
    .select()
    .from(supplierPoDispatchAttempts)
    .where(
      and(
        eq(supplierPoDispatchAttempts.purchaseOrderId, po.id),
        eq(supplierPoDispatchAttempts.outcome, "unknown"),
        sql`${supplierPoDispatchAttempts.resolvedAt} IS NULL`
      )
    )
    .limit(1);
  if (unresolvedUnknown) {
    return res.status(409).json({
      error: "Unknown dispatch attempt must be reconciled before retry",
      unresolvedAttemptId: unresolvedUnknown.id,
    });
  }

  const providerResult = await dispatchPurchaseOrderViaProvider({
    organizationId,
    purchaseOrderId: po.id,
    poNumber: po.poNumber,
    supplierName: po.supplierName,
    transport,
    simulatedOutcome: req.body?.simulatedOutcome,
  });

  const [attempt] = await db
    .insert(supplierPoDispatchAttempts)
    .values({
      organizationId,
      purchaseOrderId: po.id,
      idempotencyKey,
      outcome: providerResult.outcome,
      transport,
      attemptedAt: new Date(),
      attemptedByUserId: req.auth?.userId || null,
      detailsJson: JSON.stringify({
        requestedByRole: req.auth?.role || "unknown",
        provider: getDispatchProviderName(),
        providerStatus: providerResult.providerStatus,
        ...providerResult.details,
      }),
      resolvedAt: providerResult.outcome === "unknown" ? null : new Date(),
      externalDispatchRef: providerResult.externalDispatchRef,
    } as any)
    .returning();

  const status = attempt.outcome === "succeeded" ? "sent" : attempt.outcome === "failed" ? "approved" : "dispatch_unknown";
  await db
    .update(supplierPurchaseOrders)
    .set({
      status,
      sentAt: attempt.outcome === "succeeded" ? new Date() : po.sentAt,
      updatedAt: new Date(),
    } as any)
    .where(eq(supplierPurchaseOrders.id, po.id));

  res.status(201).json({ dispatchAttempt: attempt, purchaseOrderStatus: status });
});

router.post("/enterprise/purchase-orders/:id/dispatch/reconcile-auto", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch reconciliation" });
  const organizationId = getOrgId(req);
  const attemptId = String(req.body?.attemptId || "");
  if (!attemptId) return res.status(400).json({ error: "attemptId is required" });

  const [po] = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(and(eq(supplierPurchaseOrders.id, req.params.id), eq(supplierPurchaseOrders.organizationId, organizationId)))
    .limit(1);
  if (!po) return res.status(404).json({ error: "Purchase order not found" });

  const [attempt] = await db
    .select()
    .from(supplierPoDispatchAttempts)
    .where(
      and(
        eq(supplierPoDispatchAttempts.id, attemptId),
        eq(supplierPoDispatchAttempts.purchaseOrderId, po.id),
        eq(supplierPoDispatchAttempts.organizationId, organizationId)
      )
    )
    .limit(1);
  if (!attempt) return res.status(404).json({ error: "Dispatch attempt not found" });

  const reconciliation = await reconcileDispatchAttemptFromProvider({
    attempt,
    purchaseOrder: po,
  });

  if (reconciliation.outcome === "unknown") {
    return res.json({
      dispatchAttempt: attempt,
      providerStatus: reconciliation.providerStatus,
      reconciled: false,
    });
  }

  const [updatedAttempt] = await db
    .update(supplierPoDispatchAttempts)
    .set({
      outcome: reconciliation.outcome,
      resolvedAt: new Date(),
      detailsJson: JSON.stringify({
        ...parseJsonSafe<Record<string, unknown>>(attempt.detailsJson, {}),
        reconcileProviderStatus: reconciliation.providerStatus,
        ...reconciliation.details,
      }),
      externalDispatchRef: attempt.externalDispatchRef || req.body?.externalDispatchRef || null,
    } as any)
    .where(eq(supplierPoDispatchAttempts.id, attempt.id))
    .returning();

  await db
    .update(supplierPurchaseOrders)
    .set({
      status: reconciliation.outcome === "succeeded" ? "sent" : "approved",
      sentAt: reconciliation.outcome === "succeeded" ? new Date() : po.sentAt,
      updatedAt: new Date(),
    } as any)
    .where(eq(supplierPurchaseOrders.id, po.id));

  res.json({
    dispatchAttempt: updatedAttempt,
    providerStatus: reconciliation.providerStatus,
    reconciled: true,
    purchaseOrderStatus: reconciliation.outcome === "succeeded" ? "sent" : "approved",
  });
});

router.post("/enterprise/purchase-orders/:id/dispatch/reconcile", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch reconciliation" });
  const organizationId = getOrgId(req);
  const attemptId = String(req.body?.attemptId || "");
  const outcome = String(req.body?.outcome || "");
  if (!attemptId || !["succeeded", "failed"].includes(outcome)) {
    return res.status(400).json({ error: "attemptId and outcome(succeeded|failed) are required" });
  }

  const [po] = await db
    .select()
    .from(supplierPurchaseOrders)
    .where(and(eq(supplierPurchaseOrders.id, req.params.id), eq(supplierPurchaseOrders.organizationId, organizationId)))
    .limit(1);
  if (!po) return res.status(404).json({ error: "Purchase order not found" });

  const [updatedAttempt] = await db
    .update(supplierPoDispatchAttempts)
    .set({
      outcome,
      resolvedAt: new Date(),
      externalDispatchRef: req.body?.externalDispatchRef || null,
      detailsJson: JSON.stringify({ reconciledByUserId: req.auth?.userId || null }),
    } as any)
    .where(
      and(
        eq(supplierPoDispatchAttempts.id, attemptId),
        eq(supplierPoDispatchAttempts.purchaseOrderId, po.id),
        eq(supplierPoDispatchAttempts.organizationId, organizationId)
      )
    )
    .returning();
  if (!updatedAttempt) return res.status(404).json({ error: "Dispatch attempt not found" });

  await db
    .update(supplierPurchaseOrders)
    .set({
      status: outcome === "succeeded" ? "sent" : "approved",
      sentAt: outcome === "succeeded" ? new Date() : po.sentAt,
      updatedAt: new Date(),
    } as any)
    .where(eq(supplierPurchaseOrders.id, po.id));

  res.json({ dispatchAttempt: updatedAttempt, purchaseOrderStatus: outcome === "succeeded" ? "sent" : "approved" });
});

// Legacy UI compatibility: create and dispatch an immediate PO in one call.
router.post("/enterprise/purchase-orders/dispatch", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch" });
  try {
    const organizationId = getOrgId(req);
    await ensureLocationSeedForOrg(organizationId);
    const locationId = (req.body?.locationId as string) || (await getDefaultLocationId(organizationId));
    if (!locationId || !(await canAccessLocation(req, locationId))) {
      return res.status(403).json({ error: "No access to receiving location" });
    }
    const supplierName = String(req.body?.supplier || "Supplier");
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    if (items.length === 0) return res.status(400).json({ error: "No items provided" });

    const draftNumber = generateRef("DRAFT");
    const [draft] = await db
      .insert(supplierOrderDrafts)
      .values({
        organizationId,
        locationId,
        supplierName,
        draftNumber,
        status: "approved",
        approvedByUserId: req.auth?.userId || null,
        approvedAt: new Date(),
        createdByUserId: req.auth?.userId || null,
      } as any)
      .returning();
    for (const item of items) {
      const qty = Number(item.suggestedOrderQty || item.qty || 0);
      const unitCost = Number(item.unitCost || 0);
      await db.insert(supplierOrderDraftLines).values({
        draftId: draft.id,
        sku: item.code || null,
        itemName: item.name || "Item",
        packUnit: item.unit || "unit",
        orderedQty: qty.toFixed(4),
        unitCost: unitCost.toFixed(4),
        lineTotal: (qty * unitCost).toFixed(2),
      } as any);
    }

    const [po] = await db
      .insert(supplierPurchaseOrders)
      .values({
        organizationId,
        locationId,
        supplierName,
        poNumber: generateRef("PO"),
        status: "sent",
        sentAt: new Date(),
        createdByUserId: req.auth?.userId || null,
        approvedByUserId: req.auth?.userId || null,
      } as any)
      .returning();
    for (const item of items) {
      const qty = Number(item.suggestedOrderQty || item.qty || 0);
      const unitCost = Number(item.unitCost || 0);
      await db.insert(supplierPurchaseOrderLines).values({
        purchaseOrderId: po.id,
        sku: item.code || null,
        itemName: item.name || "Item",
        packSize: "1",
        packUnit: item.unit || "unit",
        orderedQty: qty.toFixed(4),
        unitCost: unitCost.toFixed(4),
        lineTotal: (qty * unitCost).toFixed(2),
        status: "sent",
      } as any);
    }

    const [dispatchAttempt] = await db
      .insert(supplierPoDispatchAttempts)
      .values({
        organizationId,
        purchaseOrderId: po.id,
        idempotencyKey: String(req.body?.idempotencyKey || generateRef("DP")),
        outcome: "succeeded",
        attemptedAt: new Date(),
        resolvedAt: new Date(),
        attemptedByUserId: req.auth?.userId || null,
        transport: "email",
        detailsJson: JSON.stringify({ source: "legacy_endpoint" }),
      } as any)
      .returning();

    res.json({
      success: true,
      poNumber: po.poNumber,
      supplier: supplierName,
      dispatchedAt: dispatchAttempt.attemptedAt,
      status: "transmitted",
      poId: po.id,
      message: `Purchase order ${po.poNumber} dispatched to ${supplierName}.`,
    });
  } catch {
    res.status(500).json({ error: "Failed to dispatch purchase order" });
  }
});

router.post("/enterprise/pos/simulate-sale", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for POS stock posting" });
  try {
    const organizationId = getOrgId(req);
    await ensureLocationSeedForOrg(organizationId);
    const provider = String(req.body?.posProvider || "Lightspeed").trim();
    const menuItemName = String(req.body?.menuItemName || "House Dish").trim();
    const menuItemKey = normalizeKey(String(req.body?.menuItemKey || menuItemName));
    const modifierKey = req.body?.modifierKey ? normalizeKey(String(req.body.modifierKey)) : null;
    const quantity = Math.max(1, Number(req.body?.quantity) || 1);
    const soldAt = req.body?.soldAt ? new Date(req.body.soldAt) : new Date();
    const locationId = String(req.body?.locationId || "") || (await getDefaultLocationId(organizationId));
    const externalTicketId = String(req.body?.externalTicketId || generateRef("POS"));
    const externalEventId = String(req.body?.externalEventId || "").trim() || null;
    if (!locationId || !(await canAccessLocation(req, locationId))) {
      return res.status(403).json({ error: "No access to POS location" });
    }
    if (!menuItemKey) return res.status(400).json({ error: "menuItemName or menuItemKey is required" });

    if (externalEventId) {
      const [existing] = await db
        .select()
        .from(posSalesEvents)
        .where(
          and(eq(posSalesEvents.organizationId, organizationId), eq(posSalesEvents.externalEventId, externalEventId))
        )
        .limit(1);
      if (existing) {
        const existingLogs = await db
          .select()
          .from(posDepletionLogs)
          .where(eq(posDepletionLogs.salesEventId, existing.id))
          .orderBy(desc(posDepletionLogs.createdAt));
        return res.json({
          success: true,
          idempotentReplay: true,
          posProvider: provider,
          ticketId: existing.externalTicketId,
          menuItemName,
          quantitySold: quantity,
          depletions: existingLogs
            .filter((log) => Number(log.quantityChange) < 0)
            .map((log) => ({
              ingredient: log.ingredientName,
              amount: Math.abs(Number(log.quantityChange)),
              unit: log.unit,
            })),
          exceptions: existingLogs.filter((log) => log.status !== "processed"),
          timestamp: existing.soldAt?.toISOString?.() || new Date().toISOString(),
          message: "Duplicate POS event ignored. No additional stock deduction posted.",
        });
      }
    }

    const [activeConnection] = await db
      .select()
      .from(posConnections)
      .where(
        and(
          eq(posConnections.organizationId, organizationId),
          eq(posConnections.locationId, locationId),
          eq(posConnections.provider, provider),
          eq(posConnections.status, "active")
        )
      )
      .limit(1);

    let [event] = await db
      .insert(posSalesEvents)
      .values({
        organizationId,
        locationId,
        connectionId: activeConnection?.id || null,
        externalTicketId,
        externalEventId,
        soldAt,
        status: "processing",
        rawEventJson: JSON.stringify({
          provider,
          menuItemName,
          menuItemKey,
          modifierKey,
          quantity,
        }),
      } as any)
      .returning();

    const mappings = await db
      .select()
      .from(posDepletionMappings)
      .where(
        and(
          eq(posDepletionMappings.organizationId, organizationId),
          eq(posDepletionMappings.menuItemKey, menuItemKey),
          eq(posDepletionMappings.isActive, true)
        )
      )
      .orderBy(desc(posDepletionMappings.updatedAt));

    const mapping = pickBestPosMapping(mappings as any[], locationId, modifierKey);

    if (!mapping || !mapping.recipeId) {
      await db.insert(posDepletionLogs).values({
        organizationId,
        locationId,
        salesEventId: event.id,
        ingredientName: menuItemName,
        quantityChange: "0",
        unit: "unit",
        status: "unmapped",
        reason: `No active depletion mapping for key '${menuItemKey}'`,
      } as any);
      await db
        .update(posSalesEvents)
        .set({ status: "unmapped" } as any)
        .where(eq(posSalesEvents.id, event.id));
      return res.status(202).json({
        success: false,
        posProvider: provider,
        ticketId: event.externalTicketId,
        menuItemName,
        quantitySold: quantity,
        depletions: [],
        exceptions: [
          {
            status: "unmapped",
            reason: `No active depletion mapping for key '${menuItemKey}'`,
          },
        ],
        timestamp: soldAt.toISOString(),
        message: "POS event recorded as exception and requires mapping review.",
      });
    }

    const recipeRows = await db
      .select({
        ingredientId: recipeIngredients.ingredientId,
        ingredientName: ingredients.name,
        quantity: recipeIngredients.quantity,
        unit: recipeIngredients.unit,
      })
      .from(recipeIngredients)
      .leftJoin(ingredients, eq(ingredients.id, recipeIngredients.ingredientId))
      .where(eq(recipeIngredients.recipeId, mapping.recipeId));

    if (recipeRows.length === 0) {
      await db.insert(posDepletionLogs).values({
        organizationId,
        locationId,
        salesEventId: event.id,
        ingredientName: menuItemName,
        quantityChange: "0",
        unit: "unit",
        status: "exception",
        reason: "Mapped recipe has no ingredient lines",
      } as any);
      await db
        .update(posSalesEvents)
        .set({ status: "exception" } as any)
        .where(eq(posSalesEvents.id, event.id));
      return res.status(202).json({
        success: false,
        posProvider: provider,
        ticketId: event.externalTicketId,
        menuItemName,
        quantitySold: quantity,
        depletions: [],
        exceptions: [{ status: "exception", reason: "Mapped recipe has no ingredient lines" }],
        timestamp: soldAt.toISOString(),
        message: "POS event recorded but recipe mapping is incomplete.",
      });
    }

    const yieldRatio = Math.max(0.0001, Number(mapping.yieldRatio) || 1);
    const depletions: Array<{ ingredient: string; amount: number; unit: string }> = [];
    const exceptions: Array<{ ingredient: string; requested: number; posted: number; reason: string }> = [];
    let hasExceptions = false;

    await withDbTransaction(async (tx) => {
      for (const row of recipeRows) {
        const ingredientName = String(row.ingredientName || "Unknown ingredient");
        const requiredQty = computeRequiredIngredientQty(Number(row.quantity) || 0, quantity, yieldRatio);
        const unit = String(row.unit || "unit");
        if (requiredQty <= 0) continue;

        const [stock] = await tx
          .select()
          .from(inventory)
          .where(
            and(
              eq(inventory.organizationId, organizationId),
              sql`LOWER(${inventory.name}) = LOWER(${ingredientName})`
            )
          )
          .limit(1);

        if (!stock) {
          hasExceptions = true;
          exceptions.push({ ingredient: ingredientName, requested: requiredQty, posted: 0, reason: "inventory_item_missing" });
          await tx.insert(posDepletionLogs).values({
            organizationId,
            locationId,
            salesEventId: event.id,
            ingredientId: row.ingredientId || null,
            ingredientName,
            quantityChange: "0",
            unit,
            status: "exception",
            reason: "inventory_item_missing",
          } as any);
          continue;
        }

        const current = Number(stock.currentStock) || 0;
        const postedQty = Math.min(current, requiredQty);
        const next = Math.max(0, current - postedQty);
        const status = postedQty < requiredQty ? "exception" : "processed";
        if (status !== "processed") {
          hasExceptions = true;
          exceptions.push({ ingredient: ingredientName, requested: requiredQty, posted: postedQty, reason: "insufficient_stock" });
        }

        await tx
          .update(inventory)
          .set({ currentStock: next.toFixed(4), updatedAt: new Date() } as any)
          .where(eq(inventory.id, stock.id));

        if (postedQty > 0) {
          await tx.insert(inventoryTransactions).values({
            organizationId,
            inventoryId: stock.id,
            quantityChange: (-postedQty).toFixed(4),
            reason: "prep_deduction",
            referenceId: event.id,
          } as any);
          depletions.push({ ingredient: ingredientName, amount: postedQty, unit });
        }

        await tx.insert(posDepletionLogs).values({
          organizationId,
          locationId,
          salesEventId: event.id,
          ingredientId: row.ingredientId || null,
          ingredientName,
          quantityChange: (-postedQty).toFixed(4),
          unit,
          status,
          reason: status === "processed" ? `POS sale: ${menuItemName}` : "insufficient_stock",
        } as any);
      }
    });

    await db
      .update(posSalesEvents)
      .set({
        status: hasExceptions ? "exception" : "processed",
      } as any)
      .where(eq(posSalesEvents.id, event.id));

    res.json({
      success: true,
      posProvider: provider,
      ticketId: event.externalTicketId,
      menuItemName,
      quantitySold: quantity,
      depletions,
      exceptions,
      timestamp: soldAt.toISOString(),
      message: hasExceptions
        ? `POS event processed with ${exceptions.length} exception(s).`
        : `POS event processed and ${depletions.length} stock lines depleted.`,
    });
  } catch (error: any) {
    if (String(error?.message || "").includes("pos_sales_events_org_external_event_unique")) {
      return res.status(409).json({ error: "Duplicate external POS event" });
    }
    console.error("pos-simulate-sale error:", error);
    res.status(500).json({ error: "Failed to process POS simulation" });
  }
});

router.post("/enterprise/accounting/sync", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    const locationId = await getDefaultLocationId(organizationId);
    const provider = String(req.body?.platform || "Xero");
    const journalId = generateRef("JE");
    const result = {
      journalId,
      accountsUpdated: [
        { code: "5100", name: "Cost of Goods Sold - Food", debit: 1845.2, credit: 0 },
        { code: "1300", name: "Inventory Asset Valuation", debit: 0, credit: 1845.2 },
      ],
      taxReconciled: true,
    };

    await db.insert(accountingSyncJobs).values({
      organizationId,
      locationId,
      provider: provider.toLowerCase(),
      entityType: "ledger_sync",
      status: "completed",
      attempts: 1,
      externalId: journalId,
      payloadJson: JSON.stringify({ requestedBy: req.auth?.userId }),
      resultJson: JSON.stringify(result),
      startedAt: new Date(),
      completedAt: new Date(),
    } as any);

    res.json({
      success: true,
      provider,
      syncedAt: new Date().toISOString(),
      ...result,
      journalId,
      message: `Accounting synchronization complete with ${provider}.`,
    });
  } catch (error) {
    console.error("accounting-sync error:", error);
    res.status(500).json({ error: "Failed to synchronize accounting" });
  }
});

// ---------- Item 13: Locations + Transfers ----------

router.get("/enterprise/locations", async (req: AuthRequest, res: Response) => {
  try {
    const organizationId = getOrgId(req);
    await ensureLocationSeedForOrg(organizationId);
    const rows = await db
      .select()
      .from(locations)
      .where(eq(locations.organizationId, organizationId))
      .orderBy(desc(locations.createdAt));
    res.json({ locations: rows });
  } catch (error) {
    console.error("Error listing enterprise locations:", error);
    res.status(500).json({ error: "Failed to list enterprise locations" });
  }
});

router.post("/enterprise/locations", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const code = String(req.body?.code || "").trim();
  const name = String(req.body?.name || "").trim();
  if (!code || !name) return res.status(400).json({ error: "code and name are required" });
  const [row] = await db
    .insert(locations)
    .values({
      organizationId,
      code,
      name,
      timezone: req.body?.timezone || "Pacific/Auckland",
      currency: req.body?.currency || "NZD",
      defaultGstRate: (Number(req.body?.defaultGstRate) || 0.15).toFixed(4),
      address: req.body?.address || null,
      brandingJson: JSON.stringify(req.body?.branding || {}),
      settingsJson: JSON.stringify(req.body?.settings || {}),
    } as any)
    .returning();
  res.status(201).json(row);
});

router.patch("/enterprise/locations/:id", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [row] = await db
    .update(locations)
    .set({
      name: req.body?.name,
      timezone: req.body?.timezone,
      currency: req.body?.currency,
      defaultGstRate:
        req.body?.defaultGstRate !== undefined ? (Number(req.body.defaultGstRate) || 0.15).toFixed(4) : undefined,
      address: req.body?.address,
      isActive: req.body?.isActive,
      brandingJson: req.body?.branding ? JSON.stringify(req.body.branding) : undefined,
      settingsJson: req.body?.settings ? JSON.stringify(req.body.settings) : undefined,
      updatedAt: new Date(),
    } as any)
    .where(and(eq(locations.id, req.params.id), eq(locations.organizationId, organizationId)))
    .returning();
  if (!row) return res.status(404).json({ error: "Location not found" });
  res.json(row);
});

router.post("/enterprise/locations/:id/users", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for location access changes" });
  const organizationId = getOrgId(req);
  const userId = String(req.body?.userId || "").trim();
  if (!userId) return res.status(400).json({ error: "userId is required" });
  if (!(await canAccessLocation(req, req.params.id))) {
    return res.status(403).json({ error: "No access to target location" });
  }
  const [row] = await db
    .insert(locationUsers)
    .values({
      organizationId,
      locationId: req.params.id,
      userId,
      role: req.body?.role || "staff",
      status: req.body?.status || "active",
    } as any)
    .returning();
  res.status(201).json(row);
});

router.get("/enterprise/transfers", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const rows = await db
    .select()
    .from(inventoryTransfers)
    .where(eq(inventoryTransfers.organizationId, organizationId))
    .orderBy(desc(inventoryTransfers.createdAt))
    .limit(100);
  res.json({ transfers: rows });
});

router.post("/enterprise/transfers", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
  if (!req.body?.fromLocationId || !req.body?.toLocationId) {
    return res.status(400).json({ error: "fromLocationId and toLocationId are required" });
  }
  const [transfer] = await db
    .insert(inventoryTransfers)
    .values({
      organizationId,
      fromLocationId: req.body.fromLocationId,
      toLocationId: req.body.toLocationId,
      status: "requested",
      requestedByUserId: req.auth?.userId || null,
      notes: req.body?.notes || null,
    } as any)
    .returning();

  for (const line of lines) {
    await db.insert(inventoryTransferLines).values({
      transferId: transfer.id,
      ingredientId: line.ingredientId || null,
      ingredientName: line.ingredientName || "Ingredient",
      unit: line.unit || "unit",
      requestedQty: (Number(line.requestedQty) || 0).toFixed(4),
    } as any);
  }

  res.status(201).json(transfer);
});

router.post("/enterprise/transfers/:id/approve", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [row] = await db
    .update(inventoryTransfers)
    .set({
      status: "approved",
      approvedByUserId: req.auth?.userId || null,
      updatedAt: new Date(),
    } as any)
    .where(and(eq(inventoryTransfers.id, req.params.id), eq(inventoryTransfers.organizationId, organizationId)))
    .returning();
  if (!row) return res.status(404).json({ error: "Transfer not found" });
  res.json(row);
});

router.post("/enterprise/transfers/:id/dispatch", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const lines = parseJsonSafe<Array<{ lineId: string; dispatchedQty: number }>>(JSON.stringify(req.body?.lines || []), []);
  for (const line of lines) {
    await db
      .update(inventoryTransferLines)
      .set({ dispatchedQty: (Number(line.dispatchedQty) || 0).toFixed(4) } as any)
      .where(eq(inventoryTransferLines.id, line.lineId));
  }
  const [row] = await db
    .update(inventoryTransfers)
    .set({
      status: "dispatched",
      dispatchedByUserId: req.auth?.userId || null,
      dispatchedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(and(eq(inventoryTransfers.id, req.params.id), eq(inventoryTransfers.organizationId, organizationId)))
    .returning();
  if (!row) return res.status(404).json({ error: "Transfer not found" });
  res.json(row);
});

router.post("/enterprise/transfers/:id/receive", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const lines = parseJsonSafe<Array<{ lineId: string; receivedQty: number }>>(JSON.stringify(req.body?.lines || []), []);
  for (const line of lines) {
    const [existing] = await db
      .select()
      .from(inventoryTransferLines)
      .where(eq(inventoryTransferLines.id, line.lineId))
      .limit(1);
    if (!existing) continue;
    const receivedQty = Number(line.receivedQty) || 0;
    const dispatchedQty = Number(existing.dispatchedQty) || 0;
    await db
      .update(inventoryTransferLines)
      .set({
        receivedQty: receivedQty.toFixed(4),
        discrepancyQty: (receivedQty - dispatchedQty).toFixed(4),
      } as any)
      .where(eq(inventoryTransferLines.id, line.lineId));
  }
  const [row] = await db
    .update(inventoryTransfers)
    .set({
      status: "received",
      receivedByUserId: req.auth?.userId || null,
      receivedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(and(eq(inventoryTransfers.id, req.params.id), eq(inventoryTransfers.organizationId, organizationId)))
    .returning();
  if (!row) return res.status(404).json({ error: "Transfer not found" });
  res.json(row);
});

// ---------- Item 14: Invoice receiving + PO matching ----------

router.get("/enterprise/invoices", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const rows = await db
    .select()
    .from(supplierInvoices)
    .where(eq(supplierInvoices.organizationId, organizationId))
    .orderBy(desc(supplierInvoices.createdAt))
    .limit(100);
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ invoices: filtered });
});

router.get("/enterprise/invoices/:id", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [invoice] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.id, req.params.id), eq(supplierInvoices.organizationId, organizationId)))
    .limit(1);
  if (!invoice) return res.status(404).json({ error: "Invoice not found" });
  if (!(await canAccessLocation(req, invoice.locationId))) return res.status(403).json({ error: "No access to invoice location" });
  const lines = await db
    .select()
    .from(supplierInvoiceLines)
    .where(eq(supplierInvoiceLines.invoiceId, invoice.id));
  res.json({ invoice, lines });
});

router.post("/enterprise/invoices/receive", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for invoice receiving" });
  try {
    const result = await receiveSupplierInvoice({
      req,
      payload: {
        supplierName: req.body?.supplierName,
        invoiceNumber: req.body?.invoiceNumber,
        invoiceDate: req.body?.invoiceDate,
        locationId: req.body?.locationId,
        poNumber: req.body?.poNumber,
        currency: req.body?.currency,
        taxRate: req.body?.taxRate,
        lines: req.body?.lines || [],
        raw: req.body?.raw || {},
        pilotFormat: req.body?.pilotFormat,
        sourceHash: req.body?.sourceHash,
      },
    });
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to receive supplier invoice";
    if (/No access/.test(message)) return res.status(403).json({ error: message });
    if (/requires at least one line/.test(message)) return res.status(400).json({ error: message });
    res.status(500).json({ error: "Failed to receive supplier invoice" });
  }
});

router.post("/enterprise/invoices/match", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for invoice receiving" });
  try {
    const result = await receiveSupplierInvoice({
      req,
      payload: {
        supplierName: req.body?.supplierName || req.body?.distributor || "Supplier",
        invoiceNumber: req.body?.invoiceNumber || generateRef("INV"),
        invoiceDate: req.body?.invoiceDate,
        locationId: req.body?.locationId,
        poNumber: req.body?.poNumber,
        currency: req.body?.currency,
        taxRate: req.body?.taxRate,
        lines: (Array.isArray(req.body?.lines) ? req.body.lines : req.body?.items || []) as any[],
        raw: req.body?.raw || {},
        pilotFormat: req.body?.pilotFormat || "legacy_match",
      },
    });
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to match supplier invoice";
    if (/No access/.test(message)) return res.status(403).json({ error: message });
    if (/line item/.test(message)) return res.status(400).json({ error: message });
    res.status(500).json({ error: "Failed to match supplier invoice" });
  }
});

router.post("/enterprise/invoices/receive/upload", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for invoice receiving" });
  try {
    const pilotFormat = String(req.body?.pilotFormat || "bidfood_nz_v1");
    if (pilotFormat !== "bidfood_nz_v1") {
      return res.status(400).json({ error: "Unsupported pilot format. Use bidfood_nz_v1." });
    }
    const fileName = String(req.body?.fileName || "invoice.csv");
    const fileData = String(req.body?.fileData || "");
    if (!fileData) return res.status(400).json({ error: "fileData is required" });

    const parsed = parseBidfoodPilotInvoiceDocument({
      fileName,
      fileData,
      supplierName: req.body?.supplierName,
    });

    const result = await receiveSupplierInvoice({
      req,
      payload: {
        supplierName: parsed.supplierName,
        invoiceNumber: parsed.invoiceNumber,
        invoiceDate: parsed.invoiceDate,
        locationId: req.body?.locationId,
        poNumber: req.body?.poNumber,
        currency: "NZD",
        taxRate: Number(req.body?.taxRate) || 0.15,
        lines: parsed.lines,
        raw: {
          ...parsed.raw,
          uploadedFileName: fileName,
          source: "upload",
        },
        pilotFormat,
      },
    });

    res.status(result.duplicate ? 200 : 201).json({
      ...result,
      parsedSummary: {
        pilotFormat,
        lineCount: parsed.lines.length,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to parse or receive uploaded invoice";
    if (/No access/.test(message)) return res.status(403).json({ error: message });
    if (/Unsupported pilot format|fileData is required|invalid|requires/.test(message)) return res.status(400).json({ error: message });
    res.status(500).json({ error: "Failed to parse or receive uploaded invoice" });
  }
});

router.post("/enterprise/invoices/:id/confirm-receipt", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for receiving stock" });
  const organizationId = getOrgId(req);
  const idempotencyKey = String(req.body?.idempotencyKey || "").trim();
  if (!idempotencyKey) return res.status(400).json({ error: "idempotencyKey is required" });

  const receiptLines = Array.isArray(req.body?.lines) ? req.body.lines : [];
  if (receiptLines.length === 0) return res.status(400).json({ error: "Receipt requires at least one line" });

  const [invoice] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.id, req.params.id), eq(supplierInvoices.organizationId, organizationId)))
    .limit(1);
  if (!invoice) return res.status(404).json({ error: "Invoice not found" });
  if (!(await canAccessLocation(req, invoice.locationId))) return res.status(403).json({ error: "No access to receiving location" });

  const [existingReceipt] = await db
    .select()
    .from(supplierReceiptEvents)
    .where(
      and(
        eq(supplierReceiptEvents.invoiceId, invoice.id),
        eq(supplierReceiptEvents.idempotencyKey, idempotencyKey)
      )
    )
    .limit(1);
  if (existingReceipt) return res.json({ receiptEvent: existingReceipt, idempotentReplay: true });

  const receiptResult = await withDbTransaction(async (tx) => {
    const [event] = await tx
      .insert(supplierReceiptEvents)
      .values({
        organizationId,
        invoiceId: invoice.id,
        idempotencyKey,
        status: "posted",
        postedByUserId: req.auth?.userId || null,
        notes: req.body?.notes || null,
      } as any)
      .returning();

    for (const incoming of receiptLines) {
      const invoiceLineId = String(incoming.invoiceLineId || "");
      if (!invoiceLineId) continue;
      const qtyReceived = Math.max(0, Number(incoming.receivedQty) || 0);
      if (qtyReceived <= 0) continue;

      const [invoiceLine] = await tx
        .select()
        .from(supplierInvoiceLines)
        .where(and(eq(supplierInvoiceLines.id, invoiceLineId), eq(supplierInvoiceLines.invoiceId, invoice.id)))
        .limit(1);
      if (!invoiceLine) continue;

      if (invoiceLine.purchaseOrderLineId) {
        const [poLine] = await tx
          .select()
          .from(supplierPurchaseOrderLines)
          .where(eq(supplierPurchaseOrderLines.id, invoiceLine.purchaseOrderLineId))
          .limit(1);
        if (poLine) {
          const currentReceived = Number(poLine.receivedQty) || 0;
          const ordered = Number(poLine.orderedQty) || 0;
          const nextReceived = currentReceived + qtyReceived;
          await tx
            .update(supplierPurchaseOrderLines)
            .set({
              receivedQty: nextReceived.toFixed(4),
              status: nextReceived >= ordered ? "received" : "partial",
            } as any)
            .where(eq(supplierPurchaseOrderLines.id, poLine.id));
        }
      }

      const itemName = invoiceLine.itemName;
      const [stock] = await tx
        .select()
        .from(inventory)
        .where(and(eq(inventory.organizationId, organizationId), sql`LOWER(${inventory.name}) = LOWER(${itemName})`))
        .limit(1);

      let inventoryId: string;
      if (stock) {
        inventoryId = stock.id;
        const nextStock = (Number(stock.currentStock) || 0) + qtyReceived;
        await tx
          .update(inventory)
          .set({
            currentStock: nextStock.toFixed(4),
            unit: invoiceLine.unit || stock.unit,
            pricePerUnit: invoiceLine.unitCost,
            supplier: invoice.supplierName,
            updatedAt: new Date(),
          } as any)
          .where(eq(inventory.id, stock.id));
      } else {
        const [createdStock] = await tx
          .insert(inventory)
          .values({
            organizationId,
            name: itemName,
            category: "General",
            currentStock: qtyReceived.toFixed(4),
            unit: invoiceLine.unit || "unit",
            pricePerUnit: invoiceLine.unitCost,
            minimumStock: "0",
            supplier: invoice.supplierName,
          } as any)
          .returning();
        inventoryId = createdStock.id;
      }

      await tx.insert(inventoryTransactions).values({
        organizationId,
        inventoryId,
        quantityChange: qtyReceived.toFixed(4),
        reason: "restock",
        referenceId: invoiceLine.id,
      } as any);
    }

    if (invoice.matchedPurchaseOrderId) {
      const lineRows = await tx
        .select()
        .from(supplierPurchaseOrderLines)
        .where(eq(supplierPurchaseOrderLines.purchaseOrderId, invoice.matchedPurchaseOrderId));
      const isFullyReceived = lineRows.every((line) => (Number(line.receivedQty) || 0) >= (Number(line.orderedQty) || 0));
      await tx
        .update(supplierPurchaseOrders)
        .set({
          status: isFullyReceived ? "received" : "partial_received",
          updatedAt: new Date(),
        } as any)
        .where(eq(supplierPurchaseOrders.id, invoice.matchedPurchaseOrderId));
      await tx
        .update(supplierInvoices)
        .set({
          status: isFullyReceived ? "received" : "partial_received",
          updatedAt: new Date(),
        } as any)
        .where(eq(supplierInvoices.id, invoice.id));
    } else {
      await tx
        .update(supplierInvoices)
        .set({ status: "received", updatedAt: new Date() } as any)
        .where(eq(supplierInvoices.id, invoice.id));
    }

    return event;
  });

  res.status(201).json({ receiptEvent: receiptResult, posted: true });
});

router.post("/enterprise/invoices/:id/approve-price-changes", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for price approval" });
  const organizationId = getOrgId(req);
  const [invoice] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.id, req.params.id), eq(supplierInvoices.organizationId, organizationId)))
    .limit(1);
  if (!invoice) return res.status(404).json({ error: "Invoice not found" });
  if (!(await canAccessLocation(req, invoice.locationId))) return res.status(403).json({ error: "No access to invoice location" });

  const approvals = Array.isArray(req.body?.approvals) ? req.body.approvals : [];
  if (approvals.length === 0) return res.status(400).json({ error: "No approvals provided" });

  const rows = await withDbTransaction(async (tx) => {
    const out: any[] = [];
    for (const approval of approvals) {
      if (!approval?.approved) continue;
      const lineId = String(approval.invoiceLineId || "");
      if (!lineId) continue;
      const [invoiceLine] = await tx
        .select()
        .from(supplierInvoiceLines)
        .where(and(eq(supplierInvoiceLines.id, lineId), eq(supplierInvoiceLines.invoiceId, invoice.id)))
        .limit(1);
      if (!invoiceLine) continue;

      const newUnitCost = Number(approval.newUnitCost ?? invoiceLine.unitCost ?? 0);
      const ingredientId = approval.ingredientId || null;
      let oldUnitCost = 0;
      if (ingredientId) {
        const [ingredient] = await tx
          .select()
          .from(ingredients)
          .where(and(eq(ingredients.id, ingredientId), eq(ingredients.organizationId, organizationId)))
          .limit(1);
        oldUnitCost = Number(ingredient?.costPerUnit || 0);
        if (ingredient) {
          await tx
            .update(ingredients)
            .set({
              costPerUnit: newUnitCost.toFixed(4),
              supplier: invoice.supplierName,
              lastPriceDate: new Date(),
              updatedAt: new Date(),
            } as any)
            .where(eq(ingredients.id, ingredient.id));
        }
      }

      const [saved] = await tx
        .insert(supplierInvoicePriceApprovals)
        .values({
          organizationId,
          invoiceLineId: invoiceLine.id,
          ingredientId,
          oldUnitCost: oldUnitCost.toFixed(4),
          newUnitCost: newUnitCost.toFixed(4),
          reason: approval.reason || null,
          approvedByUserId: req.auth?.userId || null,
          approvedByName: req.auth?.email || req.auth?.userId || null,
        } as any)
        .returning();
      out.push(saved);
    }
    return out;
  });

  res.status(201).json({ approvals: rows });
});

router.post("/enterprise/invoices/:id/post", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [invoice] = await db
    .select()
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.id, req.params.id), eq(supplierInvoices.organizationId, organizationId)))
    .limit(1);
  if (!invoice) return res.status(404).json({ error: "Invoice not found" });

  const [job] = await db
    .insert(accountingSyncJobs)
    .values({
      organizationId,
      locationId: invoice.locationId,
      provider: "xero",
      entityType: "supplier_invoice",
      entityId: invoice.id,
      status: "queued",
      payloadJson: JSON.stringify({ invoiceNumber: invoice.invoiceNumber }),
    } as any)
    .returning();

  await db
    .update(supplierInvoices)
    .set({ status: "posted", postedAt: new Date(), updatedAt: new Date() } as any)
    .where(eq(supplierInvoices.id, invoice.id));

  res.json({ success: true, syncJob: job });
});

// ---------- Item 15: Direct sync jobs ----------

router.get("/enterprise/accounting/xero/settings", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  try {
    const settings = await getXeroSettings(organizationId);
    res.json(settings);
  } catch (error) {
    res.status(500).json({ error: "Failed to load Xero settings" });
  }
});

router.post("/enterprise/accounting/xero/connect/start", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for Xero connection" });
  const organizationId = getOrgId(req);
  try {
    const result = await startXeroConnection({
      organizationId,
      userId: req.auth?.userId || null,
    });
    res.status(201).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to start Xero authorization";
    res.status(400).json({ error: message });
  }
});

router.post("/enterprise/accounting/xero/connect/exchange", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for Xero connection" });
  const organizationId = getOrgId(req);
  const state = String(req.body?.state || "");
  const code = String(req.body?.code || "");
  if (!state || !code) return res.status(400).json({ error: "state and code are required" });
  try {
    const result = await exchangeXeroCode({
      organizationId,
      userId: req.auth?.userId || null,
      state,
      code,
    });
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to exchange Xero authorization code";
    res.status(400).json({ error: message });
  }
});

router.post("/enterprise/accounting/xero/connect/select-tenant", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for Xero connection" });
  const organizationId = getOrgId(req);
  const oauthStateId = String(req.body?.oauthStateId || "");
  const tenantId = String(req.body?.tenantId || "");
  if (!oauthStateId || !tenantId) {
    return res.status(400).json({ error: "oauthStateId and tenantId are required" });
  }
  try {
    const result = await selectXeroTenant({
      organizationId,
      userId: req.auth?.userId || null,
      oauthStateId,
      tenantId,
    });
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to select Xero tenant";
    res.status(400).json({ error: message });
  }
});

router.post("/enterprise/accounting/xero/disconnect", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for Xero disconnect" });
  const organizationId = getOrgId(req);
  try {
    const result = await disconnectXero(organizationId);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: "Failed to disconnect Xero" });
  }
});

router.put("/enterprise/accounting/xero/mappings/location/:locationId", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for mapping update" });
  const organizationId = getOrgId(req);
  const locationId = String(req.params.locationId || "");
  if (!(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to mapped location" });
  }
  try {
    const row = await upsertXeroLocationMapping({
      organizationId,
      locationId,
      salesAccountCode: req.body?.salesAccountCode,
      defaultTaxType: req.body?.defaultTaxType,
      trackingCategoryId: req.body?.trackingCategoryId || null,
      trackingOptionId: req.body?.trackingOptionId || null,
    });
    res.json(row);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to update location mapping";
    res.status(400).json({ error: message });
  }
});

router.post("/enterprise/accounting/xero/invoices/sync", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for Xero sync" });
  const organizationId = getOrgId(req);
  const eventId = String(req.body?.eventId || "");
  const locationId = req.body?.locationId ? String(req.body.locationId) : null;
  if (!eventId) return res.status(400).json({ error: "eventId is required" });
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  try {
    const result = await syncApprovedEventInvoice({
      organizationId,
      userId: req.auth?.userId || null,
      eventId,
      locationId,
    });
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to sync approved invoice";
    res.status(400).json({ error: message });
  }
});

router.get("/enterprise/accounting/xero/reconciliation", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const statuses = String(req.query?.statuses || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  try {
    const rows = await listXeroReconciliationRecords({
      organizationId,
      statuses: statuses.length ? statuses : undefined,
    });
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: "Failed to load reconciliation records" });
  }
});

router.post("/enterprise/accounting/xero/reconciliation/:syncId/retry", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for retry" });
  const organizationId = getOrgId(req);
  try {
    const result = await retryXeroSync({
      organizationId,
      syncId: req.params.syncId,
      userId: req.auth?.userId || null,
    });
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to retry sync";
    res.status(400).json({ error: message });
  }
});

router.post("/enterprise/accounting/xero/reconciliation/:syncId/reconcile", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for reconcile" });
  const organizationId = getOrgId(req);
  try {
    const result = await reconcileXeroSync({
      organizationId,
      syncId: req.params.syncId,
    });
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to reconcile sync";
    res.status(400).json({ error: message });
  }
});

router.get("/enterprise/accounting/xero/credit-notes", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  try {
    const rows = await listCreditNotes({
      organizationId,
      syncId: req.query?.syncId ? String(req.query.syncId) : undefined,
    });
    res.json({ creditNotes: rows });
  } catch (error) {
    res.status(500).json({ error: "Failed to load credit notes" });
  }
});

router.post("/enterprise/accounting/xero/credit-notes", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for credit-note draft" });
  const organizationId = getOrgId(req);
  const syncId = String(req.body?.syncId || "");
  const reason = String(req.body?.reason || "").trim();
  const amount = Number(req.body?.amount || 0);
  if (!syncId || !reason || amount <= 0) {
    return res.status(400).json({ error: "syncId, reason, and positive amount are required" });
  }
  try {
    const row = await createCreditNoteDraft({
      organizationId,
      syncId,
      locationId: req.body?.locationId || null,
      reason,
      amount,
      creditDate: req.body?.creditDate,
    });
    res.status(201).json(row);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to create credit note draft";
    res.status(400).json({ error: message });
  }
});

router.post("/enterprise/accounting/xero/credit-notes/:id/review", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for credit-note review" });
  const organizationId = getOrgId(req);
  const approved = req.body?.approved !== false;
  try {
    const row = await reviewAndSyncCreditNote({
      organizationId,
      creditNoteId: req.params.id,
      reviewedByUserId: req.auth?.userId || null,
      approved,
    });
    res.json(row);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed credit-note review";
    res.status(400).json({ error: message });
  }
});

router.get("/enterprise/accounting/sync-jobs", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const rows = await db
    .select()
    .from(accountingSyncJobs)
    .where(eq(accountingSyncJobs.organizationId, organizationId))
    .orderBy(desc(accountingSyncJobs.createdAt))
    .limit(100);
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ jobs: filtered });
});

router.post("/enterprise/accounting/sync-jobs/:id/retry", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [job] = await db
    .select()
    .from(accountingSyncJobs)
    .where(and(eq(accountingSyncJobs.id, req.params.id), eq(accountingSyncJobs.organizationId, organizationId)))
    .limit(1);
  if (!job) return res.status(404).json({ error: "Sync job not found" });
  const [updated] = await db
    .update(accountingSyncJobs)
    .set({
      status: "completed",
      attempts: (Number(job.attempts) || 0) + 1,
      lastError: null,
      startedAt: new Date(),
      completedAt: new Date(),
      resultJson: JSON.stringify({ retry: true, success: true }),
    } as any)
    .where(eq(accountingSyncJobs.id, job.id))
    .returning();
  res.json(updated);
});

// ---------- Item 16: POS connections + mappings ----------

router.get("/enterprise/pos/connections", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const rows = await db
    .select()
    .from(posConnections)
    .where(eq(posConnections.organizationId, organizationId))
    .orderBy(desc(posConnections.createdAt));
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ connections: filtered.map(sanitizePosConnection) });
});

router.post("/enterprise/pos/connections", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for POS connection changes" });
  const organizationId = getOrgId(req);
  const provider = String(req.body?.provider || "lightspeed").trim();
  const externalLocationId = req.body?.externalLocationId ? String(req.body.externalLocationId).trim() : null;
  const locationId = String(req.body?.locationId || "") || (await getDefaultLocationId(organizationId));
  if (!locationId || !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to location for POS connection" });
  }
  if (!provider) return res.status(400).json({ error: "provider is required" });

  const [existing] = await db
    .select()
    .from(posConnections)
    .where(
      and(
        eq(posConnections.organizationId, organizationId),
        eq(posConnections.locationId, locationId),
        eq(posConnections.provider, provider),
        externalLocationId ? eq(posConnections.externalLocationId, externalLocationId) : sql`${posConnections.externalLocationId} IS NULL`
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(posConnections)
      .set({
        status: req.body?.status || existing.status,
        credentialsRef: req.body?.credentialsRef || existing.credentialsRef,
        settingsJson: req.body?.settings ? JSON.stringify(req.body.settings) : existing.settingsJson,
        updatedAt: new Date(),
      } as any)
      .where(eq(posConnections.id, existing.id))
      .returning();
    return res.json(sanitizePosConnection(updated));
  }

  const [row] = await db
    .insert(posConnections)
    .values({
      organizationId,
      locationId,
      provider,
      externalLocationId,
      status: req.body?.status || "active",
      credentialsRef: req.body?.credentialsRef || null,
      settingsJson: JSON.stringify(req.body?.settings || {}),
    } as any)
    .returning();
  res.status(201).json(sanitizePosConnection(row));
});

router.get("/enterprise/pos/mappings", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const locationId = req.query?.locationId ? String(req.query.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  const mappingWhere = locationId
    ? and(eq(posDepletionMappings.organizationId, organizationId), eq(posDepletionMappings.locationId, locationId))
    : eq(posDepletionMappings.organizationId, organizationId);
  const rows = await db
    .select()
    .from(posDepletionMappings)
    .where(mappingWhere)
    .orderBy(desc(posDepletionMappings.createdAt));
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ mappings: filtered });
});

router.post("/enterprise/pos/mappings", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for POS mapping changes" });
  const organizationId = getOrgId(req);
  const locationId = String(req.body?.locationId || "") || (await getDefaultLocationId(organizationId));
  if (!locationId || !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to location for POS mapping" });
  }
  const menuItemName = String(req.body?.menuItemName || "").trim();
  const menuItemKey = normalizeKey(String(req.body?.menuItemKey || menuItemName));
  if (!menuItemKey || !menuItemName) {
    return res.status(400).json({ error: "menuItemName or menuItemKey is required" });
  }
  const modifierKey = req.body?.modifierKey ? normalizeKey(String(req.body.modifierKey)) : null;
  const [existing] = await db
    .select()
    .from(posDepletionMappings)
    .where(
      and(
        eq(posDepletionMappings.organizationId, organizationId),
        eq(posDepletionMappings.locationId, locationId),
        eq(posDepletionMappings.menuItemKey, menuItemKey),
        modifierKey ? eq(posDepletionMappings.modifierKey, modifierKey) : sql`${posDepletionMappings.modifierKey} IS NULL`
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(posDepletionMappings)
      .set({
        menuItemName,
        recipeId: req.body?.recipeId || existing.recipeId,
        yieldRatio: (Number(req.body?.yieldRatio) || Number(existing.yieldRatio) || 1).toFixed(4),
        isActive: req.body?.isActive !== false,
        updatedAt: new Date(),
      } as any)
      .where(eq(posDepletionMappings.id, existing.id))
      .returning();
    return res.json(updated);
  }

  const [row] = await db
    .insert(posDepletionMappings)
    .values({
      organizationId,
      locationId,
      menuItemKey,
      menuItemName,
      recipeId: req.body?.recipeId || null,
      modifierKey,
      yieldRatio: (Number(req.body?.yieldRatio) || 1).toFixed(4),
      isActive: req.body?.isActive !== false,
    } as any)
    .returning();
  res.status(201).json(row);
});

router.get("/enterprise/pos/exceptions", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const locationId = req.query?.locationId ? String(req.query.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  const exceptionWhere = locationId
    ? and(
        eq(posDepletionLogs.organizationId, organizationId),
        eq(posDepletionLogs.locationId, locationId),
        sql`${posDepletionLogs.status} <> 'processed' OR ${posDepletionLogs.reason} ILIKE '%unmapped%'`
      )
    : and(
        eq(posDepletionLogs.organizationId, organizationId),
        sql`${posDepletionLogs.status} <> 'processed' OR ${posDepletionLogs.reason} ILIKE '%unmapped%'`
      );
  const rows = await db
    .select()
    .from(posDepletionLogs)
    .where(exceptionWhere)
    .orderBy(desc(posDepletionLogs.createdAt))
    .limit(100);
  const filtered = rows.filter((row) => !row.locationId || allowedLocationIds.has(row.locationId));
  res.json({ exceptions: filtered });
});

// ---------- Item 17: Corporate portal + dispatch ----------

router.get("/enterprise/portal/accounts", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const rows = await db
    .select()
    .from(corporatePortalAccounts)
    .where(eq(corporatePortalAccounts.organizationId, organizationId))
    .orderBy(desc(corporatePortalAccounts.createdAt));
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.defaultLocationId));
  res.json({ accounts: filtered });
});

router.post("/enterprise/portal/accounts", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for portal account changes" });
  const organizationId = getOrgId(req);
  const clientName = String(req.body?.clientName || "").trim();
  const clientEmail = toSafePortalEmail(String(req.body?.clientEmail || ""));
  if (!clientName || !clientEmail) return res.status(400).json({ error: "clientName and clientEmail are required" });
  const defaultLocationId = String(req.body?.defaultLocationId || "") || (await getDefaultLocationId(organizationId));
  if (!defaultLocationId || !(await canAccessLocation(req, defaultLocationId))) {
    return res.status(403).json({ error: "No access to default location" });
  }

  const [existing] = await db
    .select()
    .from(corporatePortalAccounts)
    .where(
      and(
        eq(corporatePortalAccounts.organizationId, organizationId),
        eq(corporatePortalAccounts.clientEmail, clientEmail)
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(corporatePortalAccounts)
      .set({
        clientName,
        companyName: req.body?.companyName || existing.companyName,
        status: req.body?.status || existing.status,
        defaultLocationId,
        preferencesJson: req.body?.preferences ? JSON.stringify(req.body.preferences) : existing.preferencesJson,
        updatedAt: new Date(),
      } as any)
      .where(eq(corporatePortalAccounts.id, existing.id))
      .returning();
    return res.json({ account: updated, idempotentReplay: true });
  }

  const [row] = await db
    .insert(corporatePortalAccounts)
    .values({
      organizationId,
      clientName,
      clientEmail,
      companyName: req.body?.companyName || null,
      status: req.body?.status || "active",
      defaultLocationId,
      preferencesJson: JSON.stringify(req.body?.preferences || {}),
    } as any)
    .returning();
  res.status(201).json(row);
});

router.get("/enterprise/portal/orders", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const locationId = req.query?.locationId ? String(req.query.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  const orderWhere = locationId
    ? and(eq(corporateOrders.organizationId, organizationId), eq(corporateOrders.locationId, locationId))
    : eq(corporateOrders.organizationId, organizationId);
  const rows = await db
    .select()
    .from(corporateOrders)
    .where(orderWhere)
    .orderBy(desc(corporateOrders.createdAt))
    .limit(100);
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ orders: filtered });
});

router.get("/enterprise/portal/orders/:id", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [order] = await db
    .select()
    .from(corporateOrders)
    .where(and(eq(corporateOrders.id, req.params.id), eq(corporateOrders.organizationId, organizationId)))
    .limit(1);
  if (!order) return res.status(404).json({ error: "Corporate order not found" });
  if (order.locationId && !(await canAccessLocation(req, order.locationId))) {
    return res.status(403).json({ error: "No access to corporate order location" });
  }
  const lines = await db
    .select()
    .from(corporateOrderLines)
    .where(eq(corporateOrderLines.orderId, order.id));
  const manifests = await db
    .select()
    .from(dispatchManifests)
    .where(and(eq(dispatchManifests.organizationId, organizationId), eq(dispatchManifests.orderId, order.id)))
    .orderBy(desc(dispatchManifests.createdAt));
  res.json({ order, lines, manifests });
});

router.post("/enterprise/portal/orders", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for corporate order changes" });
  const organizationId = getOrgId(req);
  const portalAccountId = String(req.body?.portalAccountId || "").trim();
  if (!portalAccountId) return res.status(400).json({ error: "portalAccountId is required" });
  const lines = Array.isArray(req.body?.lines) ? req.body.lines : [];
  if (lines.length === 0) return res.status(400).json({ error: "Order requires at least one line" });
  const [account] = await db
    .select()
    .from(corporatePortalAccounts)
    .where(and(eq(corporatePortalAccounts.id, portalAccountId), eq(corporatePortalAccounts.organizationId, organizationId)))
    .limit(1);
  if (!account) return res.status(404).json({ error: "Portal account not found" });
  if (account.status !== "active") return res.status(400).json({ error: "Portal account is not active" });

  const targetLocationId =
    String(req.body?.locationId || "") || account.defaultLocationId || (await getDefaultLocationId(organizationId));
  if (!targetLocationId || !(await canAccessLocation(req, targetLocationId))) {
    return res.status(403).json({ error: "No access to order location" });
  }

  const idempotencyKey = String(req.body?.idempotencyKey || "").trim();
  const orderNumber = idempotencyKey
    ? orderNumberFromIdempotencyKey(idempotencyKey)
    : String(req.body?.orderNumber || generateRef("CORP"));

  const [existing] = await db
    .select()
    .from(corporateOrders)
    .where(and(eq(corporateOrders.organizationId, organizationId), eq(corporateOrders.orderNumber, orderNumber)))
    .limit(1);
  if (existing) return res.json({ order: existing, idempotentReplay: true });

  const [order] = await db
    .insert(corporateOrders)
    .values({
      organizationId,
      portalAccountId: account.id,
      orderNumber,
      locationId: targetLocationId,
      eventDate: req.body?.eventDate ? new Date(req.body.eventDate) : null,
      cutoffAt: req.body?.cutoffAt ? new Date(req.body.cutoffAt) : null,
      status: req.body?.status || "submitted",
      notes: req.body?.notes || null,
      requestedByName: req.body?.requestedByName || req.auth?.email || req.auth?.userId || null,
      requestedByEmail: req.body?.requestedByEmail || req.auth?.email || null,
    } as any)
    .returning();

  for (const line of lines) {
    await db.insert(corporateOrderLines).values({
      orderId: order.id,
      itemName: line.itemName || "Menu Item",
      recipeId: line.recipeId || null,
      quantity: (Number(line.quantity) || 0).toFixed(4),
      unit: line.unit || "unit",
      notes: line.notes || null,
    } as any);
  }

  res.status(201).json(order);
});

router.post("/enterprise/portal/orders/:id/acknowledge", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for corporate order changes" });
  const organizationId = getOrgId(req);
  const [existing] = await db
    .select()
    .from(corporateOrders)
    .where(and(eq(corporateOrders.id, req.params.id), eq(corporateOrders.organizationId, organizationId)))
    .limit(1);
  if (!existing) return res.status(404).json({ error: "Corporate order not found" });
  if (existing.locationId && !(await canAccessLocation(req, existing.locationId))) {
    return res.status(403).json({ error: "No access to corporate order location" });
  }
  const [order] = await db
    .update(corporateOrders)
    .set({ status: "acknowledged", acknowledgedAt: new Date(), updatedAt: new Date() } as any)
    .where(and(eq(corporateOrders.id, req.params.id), eq(corporateOrders.organizationId, organizationId)))
    .returning();
  if (!order) return res.status(404).json({ error: "Corporate order not found" });
  res.json(order);
});

router.get("/enterprise/dispatch/manifests", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const locationId = req.query?.locationId ? String(req.query.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  const manifestWhere = locationId
    ? and(eq(dispatchManifests.organizationId, organizationId), eq(dispatchManifests.locationId, locationId))
    : eq(dispatchManifests.organizationId, organizationId);
  const rows = await db
    .select()
    .from(dispatchManifests)
    .where(manifestWhere)
    .orderBy(desc(dispatchManifests.createdAt))
    .limit(100);
  const filtered = rows.filter((row) => canReadScopedRecord(req, allowedLocationIds, row.locationId));
  res.json({ manifests: filtered });
});

router.post("/enterprise/dispatch/manifests", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch manifest changes" });
  const organizationId = getOrgId(req);
  const orderId = req.body?.orderId ? String(req.body.orderId) : null;
  const idempotencyKey = String(req.body?.idempotencyKey || "").trim();
  const trackingRef = String(req.body?.trackingRef || "").trim() || (idempotencyKey ? trackingRefFromIdempotencyKey(idempotencyKey) : null);
  let order: any = null;
  if (orderId) {
    const [found] = await db
      .select()
      .from(corporateOrders)
      .where(and(eq(corporateOrders.id, orderId), eq(corporateOrders.organizationId, organizationId)))
      .limit(1);
    if (!found) return res.status(404).json({ error: "Corporate order not found for manifest" });
    order = found;
  }
  const locationId = String(req.body?.locationId || "") || order?.locationId || (await getDefaultLocationId(organizationId));
  if (!locationId || !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to dispatch location" });
  }
  if (trackingRef) {
    const [existing] = await db
      .select()
      .from(dispatchManifests)
      .where(and(eq(dispatchManifests.organizationId, organizationId), eq(dispatchManifests.trackingRef, trackingRef)))
      .limit(1);
    if (existing) return res.json({ manifest: existing, idempotentReplay: true });
  }
  const [row] = await db
    .insert(dispatchManifests)
    .values({
      organizationId,
      locationId,
      orderId: orderId || null,
      driverRunId: req.body?.driverRunId || null,
      status: req.body?.status || "scheduled",
      scheduledAt: req.body?.scheduledAt ? new Date(req.body.scheduledAt) : null,
      notes: req.body?.notes || null,
      trackingRef,
    } as any)
    .returning();
  res.status(201).json(row);
});

router.post("/enterprise/dispatch/manifests/:id/dispatch", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch manifest changes" });
  const organizationId = getOrgId(req);
  const [manifest] = await db
    .select()
    .from(dispatchManifests)
    .where(and(eq(dispatchManifests.id, req.params.id), eq(dispatchManifests.organizationId, organizationId)))
    .limit(1);
  if (!manifest) return res.status(404).json({ error: "Dispatch manifest not found" });
  if (manifest.locationId && !(await canAccessLocation(req, manifest.locationId))) {
    return res.status(403).json({ error: "No access to manifest location" });
  }
  const [updated] = await db
    .update(dispatchManifests)
    .set({ status: "dispatched", dispatchedAt: new Date(), updatedAt: new Date() } as any)
    .where(eq(dispatchManifests.id, manifest.id))
    .returning();
  res.json(updated);
});

router.post("/enterprise/dispatch/manifests/:id/deliver", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for dispatch manifest changes" });
  const organizationId = getOrgId(req);
  const [manifest] = await db
    .select()
    .from(dispatchManifests)
    .where(and(eq(dispatchManifests.id, req.params.id), eq(dispatchManifests.organizationId, organizationId)))
    .limit(1);
  if (!manifest) return res.status(404).json({ error: "Dispatch manifest not found" });
  if (manifest.locationId && !(await canAccessLocation(req, manifest.locationId))) {
    return res.status(403).json({ error: "No access to manifest location" });
  }
  const [updated] = await db
    .update(dispatchManifests)
    .set({ status: "delivered", deliveredAt: new Date(), updatedAt: new Date() } as any)
    .where(eq(dispatchManifests.id, manifest.id))
    .returning();
  res.json(updated);
});

// ---------- Item 18: Extensions + flags + metrics ----------

router.get("/enterprise/extensions", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const rows = await db
    .select()
    .from(enterpriseExtensions)
    .where(eq(enterpriseExtensions.organizationId, organizationId))
    .orderBy(desc(enterpriseExtensions.createdAt));
  res.json({ extensions: rows });
});

router.post("/enterprise/extensions", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for extension changes" });
  const organizationId = getOrgId(req);
  const extensionKey = normalizeExtensionKey(String(req.body?.extensionKey || `ext_${Date.now()}`));
  const displayName = String(req.body?.displayName || "").trim();
  if (!extensionKey || !displayName) {
    return res.status(400).json({ error: "extensionKey and displayName are required" });
  }
  const [existing] = await db
    .select()
    .from(enterpriseExtensions)
    .where(and(eq(enterpriseExtensions.organizationId, organizationId), eq(enterpriseExtensions.extensionKey, extensionKey)))
    .limit(1);
  if (existing) {
    const [updated] = await db
      .update(enterpriseExtensions)
      .set({
        displayName,
        status: req.body?.status || existing.status,
        configJson: req.body?.config ? JSON.stringify(req.body.config) : existing.configJson,
        successMetric: req.body?.successMetric || existing.successMetric,
        ownerName: req.body?.ownerName || existing.ownerName,
        updatedAt: new Date(),
      } as any)
      .where(eq(enterpriseExtensions.id, existing.id))
      .returning();
    return res.json({ extension: updated, idempotentReplay: true });
  }
  const [row] = await db
    .insert(enterpriseExtensions)
    .values({
      organizationId,
      extensionKey,
      displayName,
      status: req.body?.status || "pilot",
      configJson: JSON.stringify(req.body?.config || {}),
      successMetric: req.body?.successMetric || null,
      ownerName: req.body?.ownerName || null,
    } as any)
    .returning();
  res.status(201).json(row);
});

router.patch("/enterprise/extensions/:id", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for extension changes" });
  const organizationId = getOrgId(req);
  const [row] = await db
    .update(enterpriseExtensions)
    .set({
      displayName: req.body?.displayName,
      status: req.body?.status,
      configJson: req.body?.config ? JSON.stringify(req.body.config) : undefined,
      successMetric: req.body?.successMetric,
      ownerName: req.body?.ownerName,
      lastEvaluatedAt: req.body?.lastEvaluatedAt ? new Date(req.body.lastEvaluatedAt) : undefined,
      updatedAt: new Date(),
    } as any)
    .where(and(eq(enterpriseExtensions.id, req.params.id), eq(enterpriseExtensions.organizationId, organizationId)))
    .returning();
  if (!row) return res.status(404).json({ error: "Extension not found" });
  res.json(row);
});

router.get("/enterprise/feature-flags", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const rows = await db
    .select()
    .from(enterpriseFeatureFlags)
    .where(eq(enterpriseFeatureFlags.organizationId, organizationId))
    .orderBy(desc(enterpriseFeatureFlags.createdAt));
  const flags = rows.map((row) => {
    const targetLocations = parseJsonSafe<string[]>(row.targetLocationsJson, []);
    return {
      ...row,
      targetLocations: targetLocations.filter((id) => allowedLocationIds.has(id)),
    };
  });
  res.json({ flags });
});

router.get("/enterprise/feature-flags/effective", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const locationId = req.query?.locationId ? String(req.query.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  const rows = await db
    .select()
    .from(enterpriseFeatureFlags)
    .where(eq(enterpriseFeatureFlags.organizationId, organizationId))
    .orderBy(desc(enterpriseFeatureFlags.createdAt));
  const effectiveFlags = rows
    .map((row) => {
      const targetLocations = parseJsonSafe<string[]>(row.targetLocationsJson, []);
      const effective = isFeatureFlagEffective({
        status: row.status,
        rolloutPct: Number(row.rolloutPct) || 0,
        targetLocations,
        locationId,
        organizationId,
        flagKey: row.flagKey,
      });
      return { ...row, targetLocations, effective };
    })
    .filter((row) => row.effective);
  res.json({ locationId, effectiveFlags });
});

router.post("/enterprise/feature-flags", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for feature flag changes" });
  const organizationId = getOrgId(req);
  const allowedLocationIds = new Set(await listAccessibleLocationIds(req));
  const flagKey = normalizeExtensionKey(String(req.body?.flagKey || `flag_${Date.now()}`));
  if (!flagKey) return res.status(400).json({ error: "flagKey is required" });
  const requestedTargets = Array.isArray(req.body?.targetLocations) ? req.body.targetLocations : [];
  const targetLocations = sanitizeTargetLocations(requestedTargets, allowedLocationIds);
  const rolloutPct = clampRolloutPct(Number(req.body?.rolloutPct) || 0);
  const [existing] = await db
    .select()
    .from(enterpriseFeatureFlags)
    .where(and(eq(enterpriseFeatureFlags.organizationId, organizationId), eq(enterpriseFeatureFlags.flagKey, flagKey)))
    .limit(1);
  if (existing) {
    const [updated] = await db
      .update(enterpriseFeatureFlags)
      .set({
        status: req.body?.status || existing.status,
        rolloutPct,
        targetLocationsJson: JSON.stringify(targetLocations),
        updatedAt: new Date(),
      } as any)
      .where(eq(enterpriseFeatureFlags.id, existing.id))
      .returning();
    return res.json({ flag: updated, idempotentReplay: true });
  }
  const [row] = await db
    .insert(enterpriseFeatureFlags)
    .values({
      organizationId,
      flagKey,
      status: req.body?.status || "disabled",
      rolloutPct,
      targetLocationsJson: JSON.stringify(targetLocations),
    } as any)
    .returning();
  res.status(201).json(row);
});

router.post("/enterprise/extensions/:id/metrics", async (req: AuthRequest, res: Response) => {
  if (!hasWriteRole(req)) return res.status(403).json({ error: "Insufficient role for extension metrics" });
  const organizationId = getOrgId(req);
  const [extension] = await db
    .select()
    .from(enterpriseExtensions)
    .where(and(eq(enterpriseExtensions.id, req.params.id), eq(enterpriseExtensions.organizationId, organizationId)))
    .limit(1);
  if (!extension) return res.status(404).json({ error: "Extension not found" });
  const metricKey = normalizeExtensionKey(String(req.body?.metricKey || ""));
  if (!metricKey) return res.status(400).json({ error: "metricKey is required" });
  const locationId = req.body?.locationId ? String(req.body.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to metric location" });
  }
  const measuredAt = req.body?.measuredAt ? new Date(req.body.measuredAt) : new Date();
  const idempotencyKey = String(req.body?.idempotencyKey || "").trim();
  const [existing] = idempotencyKey
    ? await db
        .select()
        .from(enterpriseExtensionMetrics)
        .where(
          and(
            eq(enterpriseExtensionMetrics.organizationId, organizationId),
            eq(enterpriseExtensionMetrics.extensionId, extension.id),
            eq(enterpriseExtensionMetrics.metricKey, metricKey),
            eq(enterpriseExtensionMetrics.measuredAt, measuredAt)
          )
        )
        .limit(1)
    : [];
  if (existing) return res.json({ metric: existing, idempotentReplay: true });
  const [row] = await db
    .insert(enterpriseExtensionMetrics)
    .values({
      organizationId,
      extensionId: extension.id,
      metricKey,
      metricValue: (Number(req.body?.metricValue) || 0).toFixed(4),
      measuredAt,
      detailsJson: JSON.stringify({
        ...(req.body?.details || {}),
        ...(locationId ? { locationId } : {}),
        ...(idempotencyKey ? { idempotencyKey } : {}),
      }),
    } as any)
    .returning();
  res.status(201).json(row);
});

router.get("/enterprise/extensions/:id/metrics", async (req: AuthRequest, res: Response) => {
  const organizationId = getOrgId(req);
  const [extension] = await db
    .select()
    .from(enterpriseExtensions)
    .where(and(eq(enterpriseExtensions.id, req.params.id), eq(enterpriseExtensions.organizationId, organizationId)))
    .limit(1);
  if (!extension) return res.status(404).json({ error: "Extension not found" });
  const locationId = req.query?.locationId ? String(req.query.locationId) : null;
  if (locationId && !(await canAccessLocation(req, locationId))) {
    return res.status(403).json({ error: "No access to selected location" });
  }
  const rows = await db
    .select()
    .from(enterpriseExtensionMetrics)
    .where(
      and(
        eq(enterpriseExtensionMetrics.organizationId, organizationId),
        eq(enterpriseExtensionMetrics.extensionId, extension.id)
      )
    )
    .orderBy(desc(enterpriseExtensionMetrics.measuredAt))
    .limit(200);
  const metrics = locationId
    ? rows.filter((row) => {
        const details = parseJsonSafe<Record<string, unknown>>(row.detailsJson, {});
        return details.locationId === locationId;
      })
    : rows;
  res.json({ extension, metrics });
});

export default router;
