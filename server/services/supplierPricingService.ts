import { createHash, randomUUID } from "crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db, storage } from "../storage.js";
import {
  eventCostItems,
  eventQuotes,
  eventRecipes,
  events,
  ingredients,
  inventory,
  recipeIngredients,
  recipes,
  supplierAlertRules,
  supplierCsvMappings,
  supplierImportBatches,
  supplierItemAliases,
  supplierPriceAlerts,
  supplierPriceHistory,
} from "../../shared/schema.js";
import { roundMoney, resolveEffectiveQuoteStatus } from "../../shared/eventCosting.js";
import {
  DEFAULT_ALERT_RULES,
  buildCanonicalBatchPayloadForHash,
  computeNormalizedUnitCost,
  computeSupplierMarginImpact,
  convertUnitQuantity,
  matchCsvItemToIngredients,
  normalizeIngredientMatchKey,
  normalizeUnitName,
  parseCsvNumeric,
  parseCsvText,
  parsePackSpec,
  roundPrice4,
  suggestCsvColumnMapping,
  type AlertRuleConfig,
  type CsvMatchStatus,
  type CsvRowResolutionAction,
  type MarginImpactInputEvent,
  type MarginImpactInputRecipe,
  type SupplierCsvColumnMap,
  type SupplierCsvMappingRecord,
  type SupplierCsvPreviewItem,
  type SupplierMarginImpactSummary,
} from "../../shared/supplierPricing.js";

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function getSupplierAlertRulesConfig(
  organizationId: string
): Promise<AlertRuleConfig> {
  const [row] = await db
    .select()
    .from(supplierAlertRules)
    .where(eq(supplierAlertRules.organizationId, organizationId))
    .limit(1);

  if (!row) {
    return { ...DEFAULT_ALERT_RULES };
  }

  return {
    priceIncreasePctThreshold:
      Number(row.priceIncreasePctThreshold) ||
      DEFAULT_ALERT_RULES.priceIncreasePctThreshold,
    criticalIncreasePctThreshold:
      Number(row.criticalIncreasePctThreshold) ||
      DEFAULT_ALERT_RULES.criticalIncreasePctThreshold,
    minMarginPctThreshold:
      Number(row.minMarginPctThreshold) || DEFAULT_ALERT_RULES.minMarginPctThreshold,
    marginDropPctThreshold:
      Number(row.marginDropPctThreshold) || DEFAULT_ALERT_RULES.marginDropPctThreshold,
    alertOnDecrease: Boolean(row.alertOnDecrease),
  };
}

export async function upsertSupplierAlertRulesConfig(
  organizationId: string,
  input: Partial<AlertRuleConfig>
): Promise<AlertRuleConfig> {
  const current = await getSupplierAlertRulesConfig(organizationId);
  const next: AlertRuleConfig = {
    priceIncreasePctThreshold:
      input.priceIncreasePctThreshold !== undefined
        ? Math.max(0.1, Number(input.priceIncreasePctThreshold) || 5)
        : current.priceIncreasePctThreshold,
    criticalIncreasePctThreshold:
      input.criticalIncreasePctThreshold !== undefined
        ? Math.max(0.5, Number(input.criticalIncreasePctThreshold) || 12)
        : current.criticalIncreasePctThreshold,
    minMarginPctThreshold:
      input.minMarginPctThreshold !== undefined
        ? Math.max(0, Math.min(99, Number(input.minMarginPctThreshold) || 60))
        : current.minMarginPctThreshold,
    marginDropPctThreshold:
      input.marginDropPctThreshold !== undefined
        ? Math.max(0.1, Number(input.marginDropPctThreshold) || 2)
        : current.marginDropPctThreshold,
    alertOnDecrease:
      input.alertOnDecrease !== undefined
        ? Boolean(input.alertOnDecrease)
        : current.alertOnDecrease,
  };

  if (next.criticalIncreasePctThreshold < next.priceIncreasePctThreshold) {
    next.criticalIncreasePctThreshold = next.priceIncreasePctThreshold;
  }

  const [existing] = await db
    .select({ id: supplierAlertRules.id })
    .from(supplierAlertRules)
    .where(eq(supplierAlertRules.organizationId, organizationId))
    .limit(1);

  if (existing) {
    await db
      .update(supplierAlertRules)
      .set({
        priceIncreasePctThreshold: next.priceIncreasePctThreshold.toFixed(2),
        criticalIncreasePctThreshold: next.criticalIncreasePctThreshold.toFixed(2),
        minMarginPctThreshold: next.minMarginPctThreshold.toFixed(2),
        marginDropPctThreshold: next.marginDropPctThreshold.toFixed(2),
        alertOnDecrease: next.alertOnDecrease,
        updatedAt: new Date(),
      } as any)
      .where(eq(supplierAlertRules.organizationId, organizationId));
  } else {
    await db.insert(supplierAlertRules).values({
      organizationId,
      priceIncreasePctThreshold: next.priceIncreasePctThreshold.toFixed(2),
      criticalIncreasePctThreshold: next.criticalIncreasePctThreshold.toFixed(2),
      minMarginPctThreshold: next.minMarginPctThreshold.toFixed(2),
      marginDropPctThreshold: next.marginDropPctThreshold.toFixed(2),
      alertOnDecrease: next.alertOnDecrease,
    } as any);
  }

  return next;
}

export async function listSupplierCsvMappings(
  organizationId: string
): Promise<SupplierCsvMappingRecord[]> {
  const rows = await db
    .select()
    .from(supplierCsvMappings)
    .where(eq(supplierCsvMappings.organizationId, organizationId))
    .orderBy(desc(supplierCsvMappings.updatedAt));

  return rows.map((r) => ({
    id: r.id,
    supplierName: r.supplierName,
    mappingName: r.mappingName,
    delimiter: r.delimiter,
    hasHeaderRow: r.hasHeaderRow,
    columnMap: parseJsonSafe<SupplierCsvColumnMap>(r.columnMapJson, {
      itemName: "Item",
    }),
    defaultUnit: r.defaultUnit,
    lastUsedAt: r.lastUsedAt ? r.lastUsedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function saveSupplierCsvMapping(
  organizationId: string,
  payload: {
    id?: string;
    supplierName: string;
    mappingName: string;
    delimiter?: string;
    hasHeaderRow?: boolean;
    columnMap: SupplierCsvColumnMap;
    defaultUnit?: string | null;
  }
): Promise<SupplierCsvMappingRecord> {
  const now = new Date();
  if (payload.id) {
    const [updated] = await db
      .update(supplierCsvMappings)
      .set({
        supplierName: payload.supplierName.trim(),
        mappingName: payload.mappingName.trim(),
        delimiter: payload.delimiter || ",",
        hasHeaderRow: payload.hasHeaderRow !== false,
        columnMapJson: JSON.stringify(payload.columnMap),
        defaultUnit: payload.defaultUnit || null,
        lastUsedAt: now,
        updatedAt: now,
      } as any)
      .where(
        and(
          eq(supplierCsvMappings.id, payload.id),
          eq(supplierCsvMappings.organizationId, organizationId)
        )
      )
      .returning();

    if (updated) {
      return {
        id: updated.id,
        supplierName: updated.supplierName,
        mappingName: updated.mappingName,
        delimiter: updated.delimiter,
        hasHeaderRow: updated.hasHeaderRow,
        columnMap: payload.columnMap,
        defaultUnit: updated.defaultUnit,
        lastUsedAt: updated.lastUsedAt ? updated.lastUsedAt.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      };
    }
  }

  const [created] = await db
    .insert(supplierCsvMappings)
    .values({
      organizationId,
      supplierName: payload.supplierName.trim(),
      mappingName: payload.mappingName.trim(),
      delimiter: payload.delimiter || ",",
      hasHeaderRow: payload.hasHeaderRow !== false,
      columnMapJson: JSON.stringify(payload.columnMap),
      defaultUnit: payload.defaultUnit || null,
      lastUsedAt: now,
    } as any)
    .returning();

  return {
    id: created.id,
    supplierName: created.supplierName,
    mappingName: created.mappingName,
    delimiter: created.delimiter,
    hasHeaderRow: created.hasHeaderRow,
    columnMap: payload.columnMap,
    defaultUnit: created.defaultUnit,
    lastUsedAt: created.lastUsedAt ? created.lastUsedAt.toISOString() : null,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function deleteSupplierCsvMapping(
  id: string,
  organizationId: string
): Promise<boolean> {
  const res = await db
    .delete(supplierCsvMappings)
    .where(
      and(
        eq(supplierCsvMappings.id, id),
        eq(supplierCsvMappings.organizationId, organizationId)
      )
    );
  return ((res as any)?.rowCount ?? 0) > 0;
}

async function syncMatchingInventoryPrice(params: {
  organizationId: string;
  ingredientName: string;
  newUnitCostInDefaultUnit: number;
  defaultUnit: string;
  supplierName: string;
}) {
  const targetKey = normalizeIngredientMatchKey(params.ingredientName);
  if (!targetKey) return;

  const invRows = await db
    .select()
    .from(inventory)
    .where(eq(inventory.organizationId, params.organizationId));

  for (const inv of invRows) {
    if (normalizeIngredientMatchKey(inv.name) !== targetKey) continue;
    const invUnit = normalizeUnitName(inv.unit || params.defaultUnit);
    const conv = convertUnitQuantity(1, invUnit, params.defaultUnit);
    const invUnitPrice = conv.ok
      ? roundPrice4(params.newUnitCostInDefaultUnit * conv.quantity)
      : roundPrice4(params.newUnitCostInDefaultUnit);

    await db
      .update(inventory)
      .set({
        pricePerUnit: invUnitPrice.toFixed(4),
        supplier: params.supplierName,
        updatedAt: new Date(),
      } as any)
      .where(
        and(
          eq(inventory.id, inv.id),
          eq(inventory.organizationId, params.organizationId)
        )
      );
  }
}

export async function buildOrganizationCostContext(
  organizationId: string
): Promise<{
  ingredientRows: any[];
  recipesInput: MarginImpactInputRecipe[];
  eventsInput: MarginImpactInputEvent[];
  alertRules: AlertRuleConfig;
}> {
  const [ingRows, invRows, recipeRows, eventRows, quoteRows, costItemRows, alertRules] =
    await Promise.all([
      db
        .select()
        .from(ingredients)
        .where(eq(ingredients.organizationId, organizationId))
        .orderBy(asc(ingredients.name)),
      db.select().from(inventory).where(eq(inventory.organizationId, organizationId)),
      db.select().from(recipes).where(eq(recipes.organizationId, organizationId)),
      db
        .select()
        .from(events)
        .where(eq(events.organizationId, organizationId))
        .orderBy(asc(events.eventDate)),
      db
        .select()
        .from(eventQuotes)
        .where(eq(eventQuotes.organizationId, organizationId))
        .orderBy(desc(eventQuotes.version)),
      db
        .select()
        .from(eventCostItems)
        .where(eq(eventCostItems.organizationId, organizationId)),
      getSupplierAlertRulesConfig(organizationId),
    ]);

  const invByName = new Map<string, any>();
  for (const inv of invRows) {
    const k = normalizeIngredientMatchKey(inv.name);
    if (k) invByName.set(k, inv);
  }

  const ingById = new Map<string, any>();
  for (const ing of ingRows) {
    ingById.set(ing.id, ing);
  }

  const recipeIds = recipeRows.map((r) => r.id);
  const riRows =
    recipeIds.length > 0
      ? await db
          .select()
          .from(recipeIngredients)
          .where(inArray(recipeIngredients.recipeId, recipeIds))
      : [];

  const eventIds = eventRows.map((e) => e.id);
  const erRows =
    eventIds.length > 0
      ? await db
          .select()
          .from(eventRecipes)
          .where(inArray(eventRecipes.eventId, eventIds))
      : [];

  const riByRecipe = new Map<string, any[]>();
  for (const ri of riRows) {
    const arr = riByRecipe.get(ri.recipeId) || [];
    arr.push(ri);
    riByRecipe.set(ri.recipeId, arr);
  }

  const recipesInput: MarginImpactInputRecipe[] = recipeRows.map((rec) => {
    const linked = riByRecipe.get(rec.id) || [];
    return {
      id: rec.id,
      name: rec.name,
      servings: Math.max(1, Number(rec.servings) || 1),
      ingredients: linked
        .map((ri) => {
          const ing = ingById.get(ri.ingredientId);
          if (!ing) return null;
          const defaultUnit = normalizeUnitName(ing.defaultUnit);
          let currentUnitCost = Number(ing.costPerUnit) || 0;
          const inv = invByName.get(normalizeIngredientMatchKey(ing.name));
          const invPrice = Number(inv?.pricePerUnit ?? 0) || 0;
          if (inv && invPrice > 0) {
            const conv = convertUnitQuantity(
              1,
              defaultUnit,
              normalizeUnitName(inv.unit || defaultUnit)
            );
            currentUnitCost = conv.ok ? roundPrice4(invPrice * conv.quantity) : invPrice;
          }
          return {
            ingredientId: ing.id,
            ingredientName: ing.name,
            quantity: Number(ri.quantity) || 0,
            unit: ri.unit || defaultUnit,
            currentUnitCost,
            defaultUnit,
          };
        })
        .filter(Boolean) as MarginImpactInputRecipe["ingredients"],
    };
  });

  const erByEvent = new Map<string, any[]>();
  for (const er of erRows) {
    const arr = erByEvent.get(er.eventId) || [];
    arr.push(er);
    erByEvent.set(er.eventId, arr);
  }

  const quotesByEvent = new Map<string, any[]>();
  for (const q of quoteRows) {
    const arr = quotesByEvent.get(q.eventId) || [];
    arr.push(q);
    quotesByEvent.set(q.eventId, arr);
  }

  const costItemsByEvent = new Map<string, any[]>();
  for (const ci of costItemRows) {
    const arr = costItemsByEvent.get(ci.eventId) || [];
    arr.push(ci);
    costItemsByEvent.set(ci.eventId, arr);
  }

  const eventsInput: MarginImpactInputEvent[] = eventRows.map((ev) => {
    const budgetPct = Math.max(0, Math.min(100, Number(ev.budgetPercentage) || 0));
    const coverageRatio = budgetPct > 0 ? budgetPct / 100 : 0;
    const evCostItems = costItemsByEvent.get(ev.id) || [];

    let nonFoodInternalCost = 0;
    let nonFoodClientCharge = 0;
    for (const ci of evCostItems) {
      const qty = Math.max(0, Number(ci.quantity) || 0);
      const internal = qty * Math.max(0, Number(ci.internalUnitCost) || 0);
      nonFoodInternalCost += internal;
      if (ci.pricingMode === "margin") {
        nonFoodClientCharge += coverageRatio > 0 ? internal / coverageRatio : internal;
      } else {
        nonFoodClientCharge += qty * Math.max(0, Number(ci.clientUnitPrice) || 0);
      }
    }

    const evQuotes = (quotesByEvent.get(ev.id) || []).map((q) => ({
      id: q.id,
      quoteNumber: q.quoteNumber,
      version: Number(q.version) || 1,
      status: resolveEffectiveQuoteStatus({
        status: q.status,
        validUntil: q.validUntil,
        acceptedAt: q.acceptedAt,
      }),
      clientName: q.clientName,
      subtotalExclGst: Number(q.subtotalExclGst) || 0,
      totalInclGst: Number(q.totalInclGst) || 0,
      acceptedAt: q.acceptedAt ? new Date(q.acceptedAt).toISOString() : null,
      acceptedByName: q.acceptedByName || null,
      internalCostSnapshot: parseJsonSafe(q.internalCostSnapshotJson, null),
    }));

    return {
      id: ev.id,
      name: ev.name,
      eventDate:
        ev.eventDate instanceof Date
          ? ev.eventDate.toISOString()
          : new Date(ev.eventDate).toISOString(),
      status: ev.status || "planning",
      guestCount: Number(ev.guestCount) || 0,
      budgetPercentage: budgetPct,
      recipes: (erByEvent.get(ev.id) || []).map((er) => ({
        recipeId: er.recipeId,
        plannedServings: Number(er.plannedServings) || Number(ev.guestCount) || 1,
      })),
      nonFoodInternalCost: roundMoney(nonFoodInternalCost),
      nonFoodClientCharge: roundMoney(nonFoodClientCharge),
      quotes: evQuotes,
    };
  });

  return { ingredientRows: ingRows, recipesInput, eventsInput, alertRules };
}

async function persistAlertsFromImpact(params: {
  organizationId: string;
  impact: SupplierMarginImpactSummary;
  priceHistoryByIngredientId?: Map<string, string>;
  importBatchId?: string | null;
}) {
  const createdAlerts: any[] = [];
  for (const alert of params.impact.projectedAlerts) {
    const historyId = alert.ingredientId
      ? params.priceHistoryByIngredientId?.get(alert.ingredientId) || null
      : null;

    const [inserted] = await db
      .insert(supplierPriceAlerts)
      .values({
        organizationId: params.organizationId,
        ingredientId: alert.ingredientId,
        ingredientName: alert.ingredientName,
        supplierName: alert.supplierName,
        priceHistoryId: historyId,
        importBatchId: params.importBatchId || null,
        alertType: alert.alertType,
        severity: alert.severity,
        title: alert.title,
        detail: alert.detail,
        oldValue: roundPrice4(alert.oldValue).toFixed(4),
        newValue: roundPrice4(alert.newValue).toFixed(4),
        deltaPct: roundMoney(alert.deltaPct).toFixed(2),
        affectedDraftQuoteIdsJson: JSON.stringify(alert.affectedDraftQuoteIds),
        affectedConfirmedEventIdsJson: JSON.stringify(alert.affectedConfirmedEventIds),
        status: "open",
      } as any)
      .returning();

    if (inserted) {
      createdAlerts.push(formatAlertRow(inserted));
    }
  }
  return createdAlerts;
}

function formatAlertRow(row: any) {
  return {
    id: row.id,
    ingredientId: row.ingredientId || null,
    ingredientName: row.ingredientName,
    supplierName: row.supplierName,
    priceHistoryId: row.priceHistoryId || null,
    importBatchId: row.importBatchId || null,
    alertType: row.alertType,
    severity: row.severity,
    title: row.title,
    detail: row.detail,
    oldValue: Number(row.oldValue) || 0,
    newValue: Number(row.newValue) || 0,
    deltaPct: Number(row.deltaPct) || 0,
    affectedDraftQuoteIds: parseJsonSafe<string[]>(row.affectedDraftQuoteIdsJson, []),
    affectedConfirmedEventIds: parseJsonSafe<string[]>(
      row.affectedConfirmedEventIdsJson,
      []
    ),
    status: row.status,
    acknowledgedByName: row.acknowledgedByName || null,
    acknowledgedAt: row.acknowledgedAt ? new Date(row.acknowledgedAt).toISOString() : null,
    createdAt: row.createdAt
      ? new Date(row.createdAt).toISOString()
      : new Date().toISOString(),
  };
}

export async function recordManualSupplierPriceChange(params: {
  organizationId: string;
  ingredientId: string;
  supplierName: string;
  packSize: number;
  packUnit: string;
  effectiveDate?: string | Date | null;
  oldPackPrice?: number | null;
  newPackPrice: number;
  notes?: string | null;
  changedByUserId?: string | null;
  changedByName?: string | null;
  evaluateAlerts?: boolean;
}) {
  const [ing] = await db
    .select()
    .from(ingredients)
    .where(
      and(
        eq(ingredients.id, params.ingredientId),
        eq(ingredients.organizationId, params.organizationId)
      )
    )
    .limit(1);

  if (!ing) return null;

  const targetUnit = normalizeUnitName(ing.defaultUnit);
  const packQty = Math.max(0.0001, Number(params.packSize) || 1);
  const packUnit = normalizeUnitName(params.packUnit || targetUnit);

  const unitConv = computeNormalizedUnitCost({
    packPrice: Number(params.newPackPrice) || 0,
    packQuantity: packQty,
    packUnit,
    targetUnit,
  });
  if (!unitConv.ok) {
    return {
      error:
        unitConv.reason || "Unit mismatch between pack unit and ingredient default unit",
      code: 400 as const,
    };
  }

  const oldUnitPrice = roundPrice4(Number(ing.costPerUnit) || 0);
  const newUnitPrice = unitConv.normalizedUnitCost;
  const oldPackPrice =
    params.oldPackPrice !== undefined && params.oldPackPrice !== null
      ? roundPrice4(Number(params.oldPackPrice))
      : ing.packSize && Number(ing.packSize) > 0
        ? roundPrice4(
            oldUnitPrice *
              (convertUnitQuantity(
                Number(ing.packSize),
                ing.packUnit || targetUnit,
                targetUnit
              ).ok
                ? (convertUnitQuantity(
                    Number(ing.packSize),
                    ing.packUnit || targetUnit,
                    targetUnit
                  ) as any).quantity
                : Number(ing.packSize))
          )
        : roundPrice4(oldUnitPrice * packQty);

  const newPackPrice = roundPrice4(Number(params.newPackPrice) || 0);
  const changeAmount = roundPrice4(newUnitPrice - oldUnitPrice);
  const changePercentage =
    oldUnitPrice > 0
      ? roundMoney((changeAmount / oldUnitPrice) * 100)
      : newUnitPrice > 0
        ? 100
        : 0;

  const effectiveDate = params.effectiveDate ? new Date(params.effectiveDate) : new Date();
  const safeEffectiveDate = Number.isNaN(effectiveDate.getTime()) ? new Date() : effectiveDate;
  const cleanSupplier = params.supplierName.trim() || ing.supplier || "Manual Supplier";

  const context = await buildOrganizationCostContext(params.organizationId);
  const impact = computeSupplierMarginImpact({
    proposedChanges: [
      {
        ingredientId: ing.id,
        ingredientName: ing.name,
        unit: targetUnit,
        oldUnitCost: oldUnitPrice,
        newUnitCost: newUnitPrice,
        supplierName: cleanSupplier,
      },
    ],
    recipes: context.recipesInput,
    events: context.eventsInput,
    alertRules: context.alertRules,
  });

  const [updatedIng] = await db
    .update(ingredients)
    .set({
      costPerUnit: newUnitPrice.toFixed(4),
      supplier: cleanSupplier,
      packSize: packQty.toFixed(4),
      packUnit,
      lastPriceDate: safeEffectiveDate,
      updatedAt: new Date(),
    } as any)
    .where(
      and(
        eq(ingredients.id, ing.id),
        eq(ingredients.organizationId, params.organizationId)
      )
    )
    .returning();

  await syncMatchingInventoryPrice({
    organizationId: params.organizationId,
    ingredientName: ing.name,
    newUnitCostInDefaultUnit: newUnitPrice,
    defaultUnit: targetUnit,
    supplierName: cleanSupplier,
  });

  const [historyRow] = await db
    .insert(supplierPriceHistory)
    .values({
      organizationId: params.organizationId,
      ingredientId: ing.id,
      itemName: ing.name,
      supplierName: cleanSupplier,
      packSize: packQty.toFixed(4),
      packUnit,
      normalizedUnit: targetUnit,
      oldPackPrice: oldPackPrice.toFixed(4),
      newPackPrice: newPackPrice.toFixed(4),
      oldUnitPrice: oldUnitPrice.toFixed(4),
      newUnitPrice: newUnitPrice.toFixed(4),
      changeAmount: changeAmount.toFixed(4),
      changePercentage: changePercentage.toFixed(2),
      effectiveDate: safeEffectiveDate,
      source: "manual",
      notes: params.notes?.trim() || null,
      changedByUserId: params.changedByUserId || null,
      changedByName: params.changedByName || null,
    } as any)
    .returning();

  let alertsCreated: any[] = [];
  if (params.evaluateAlerts !== false && Math.abs(changeAmount) >= 0.0001) {
    const map = new Map<string, string>();
    map.set(ing.id, historyRow.id);
    alertsCreated = await persistAlertsFromImpact({
      organizationId: params.organizationId,
      impact,
      priceHistoryByIngredientId: map,
    });
  }

  return {
    ingredient: updatedIng,
    historyEntry: formatHistoryRow(historyRow),
    impact,
    alertsCreated,
  };
}

function formatHistoryRow(r: any) {
  return {
    id: r.id,
    ingredientId: r.ingredientId || null,
    inventoryId: r.inventoryId || null,
    itemName: r.itemName,
    supplierName: r.supplierName,
    packSize: Number(r.packSize) || 1,
    packUnit: r.packUnit,
    normalizedUnit: r.normalizedUnit,
    oldPackPrice:
      r.oldPackPrice !== null && r.oldPackPrice !== undefined
        ? Number(r.oldPackPrice)
        : null,
    newPackPrice:
      r.newPackPrice !== null && r.newPackPrice !== undefined
        ? Number(r.newPackPrice)
        : null,
    oldUnitPrice: Number(r.oldUnitPrice) || 0,
    newUnitPrice: Number(r.newUnitPrice) || 0,
    changeAmount: Number(r.changeAmount) || 0,
    changePercentage: Number(r.changePercentage) || 0,
    effectiveDate: r.effectiveDate
      ? new Date(r.effectiveDate).toISOString()
      : new Date().toISOString(),
    source: r.source,
    importBatchId: r.importBatchId || null,
    notes: r.notes || null,
    changedByName: r.changedByName || null,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
  };
}

export async function listSupplierPriceHistory(
  organizationId: string,
  filters?: { ingredientId?: string; supplierName?: string; limit?: number }
) {
  const conditions = [eq(supplierPriceHistory.organizationId, organizationId)];
  if (filters?.ingredientId) {
    conditions.push(eq(supplierPriceHistory.ingredientId, filters.ingredientId));
  }
  if (filters?.supplierName) {
    conditions.push(eq(supplierPriceHistory.supplierName, filters.supplierName));
  }

  const rows = await db
    .select()
    .from(supplierPriceHistory)
    .where(and(...conditions))
    .orderBy(desc(supplierPriceHistory.effectiveDate), desc(supplierPriceHistory.createdAt))
    .limit(Math.min(250, Math.max(1, filters?.limit || 100)));

  return rows.map(formatHistoryRow);
}

export async function previewSupplierCsvImport(params: {
  organizationId: string;
  supplierName: string;
  filename?: string;
  csvText: string;
  mappingId?: string | null;
  columnMap?: Partial<SupplierCsvColumnMap> | null;
  delimiter?: string;
  hasHeaderRow?: boolean;
  effectiveDate?: string | null;
  saveMappingName?: string | null;
  uploadedByUserId?: string | null;
  uploadedByName?: string | null;
}) {
  let savedMapping: SupplierCsvMappingRecord | null = null;
  if (params.mappingId) {
    const all = await listSupplierCsvMappings(params.organizationId);
    savedMapping = all.find((m) => m.id === params.mappingId) || null;
  }

  const parsed = parseCsvText(params.csvText, {
    delimiter: params.delimiter || savedMapping?.delimiter,
    hasHeaderRow: params.hasHeaderRow ?? savedMapping?.hasHeaderRow ?? true,
  });

  if (parsed.rows.length === 0) {
    return { error: "CSV contains no data rows", code: 400 as const };
  }
  if (parsed.rows.length > 2000) {
    return { error: "CSV exceeds 2,000 rows per import batch", code: 400 as const };
  }

  const suggested = suggestCsvColumnMapping(parsed.headers);
  const columnMap: SupplierCsvColumnMap = {
    ...suggested,
    ...(savedMapping?.columnMap || {}),
    ...(params.columnMap || {}),
    itemName:
      params.columnMap?.itemName || savedMapping?.columnMap?.itemName || suggested.itemName,
  };

  let activeMappingId = savedMapping?.id || null;
  if (params.saveMappingName?.trim()) {
    const saved = await saveSupplierCsvMapping(params.organizationId, {
      id: savedMapping?.id,
      supplierName: params.supplierName,
      mappingName: params.saveMappingName.trim(),
      delimiter: parsed.delimiter,
      hasHeaderRow: params.hasHeaderRow ?? true,
      columnMap,
    });
    activeMappingId = saved.id;
  }

  const context = await buildOrganizationCostContext(params.organizationId);
  const aliasRows = await db
    .select()
    .from(supplierItemAliases)
    .where(eq(supplierItemAliases.organizationId, params.organizationId));

  const supplierAliases = aliasRows.filter(
    (a) =>
      normalizeIngredientMatchKey(a.supplierName) ===
      normalizeIngredientMatchKey(params.supplierName)
  );

  const defaultEffDate = params.effectiveDate ? new Date(params.effectiveDate) : new Date();
  const safeDefaultEffDate = Number.isNaN(defaultEffDate.getTime()) ? new Date() : defaultEffDate;

  const previewItems: SupplierCsvPreviewItem[] = [];
  const hashInputRows: Array<{
    supplierItemName: string;
    supplierSku?: string | null;
    packQuantity: number;
    packUnit: string;
    packPrice: number;
    effectiveDate?: string | null;
  }> = [];

  for (let i = 0; i < parsed.rows.length; i++) {
    const rawRow = parsed.rows[i];
    const supplierItemName = String(rawRow[columnMap.itemName] || "").trim();
    if (!supplierItemName) continue;

    const supplierSku = columnMap.supplierSku
      ? String(rawRow[columnMap.supplierSku] || "").trim() || null
      : null;
    const rowSupplier = columnMap.supplierName
      ? String(rawRow[columnMap.supplierName] || "").trim() || params.supplierName.trim()
      : params.supplierName.trim();
    const category = columnMap.category
      ? String(rawRow[columnMap.category] || "").trim() || null
      : null;

    const rawDateStr = columnMap.effectiveDate
      ? String(rawRow[columnMap.effectiveDate] || "").trim()
      : "";
    const parsedRowDate = rawDateStr ? new Date(rawDateStr) : safeDefaultEffDate;
    const rowEffDate = Number.isNaN(parsedRowDate.getTime())
      ? safeDefaultEffDate.toISOString().slice(0, 10)
      : parsedRowDate.toISOString().slice(0, 10);

    const rawPack = columnMap.packSize ? rawRow[columnMap.packSize] : undefined;
    const rawUnit = columnMap.unit
      ? rawRow[columnMap.unit]
      : savedMapping?.defaultUnit || undefined;
    const packSpec = parsePackSpec(rawPack, rawUnit);

    const parsedPackPrice = columnMap.packPrice
      ? parseCsvNumeric(rawRow[columnMap.packPrice])
      : null;
    const parsedUnitPrice = columnMap.unitPrice
      ? parseCsvNumeric(rawRow[columnMap.unitPrice])
      : null;

    let effectivePackPrice = 0;
    if (parsedPackPrice !== null && parsedPackPrice >= 0) {
      effectivePackPrice = parsedPackPrice;
    } else if (parsedUnitPrice !== null && parsedUnitPrice >= 0) {
      effectivePackPrice = roundPrice4(parsedUnitPrice * packSpec.packQuantity);
    }

    const supplierUnitPrice =
      packSpec.packQuantity > 0
        ? roundPrice4(effectivePackPrice / packSpec.packQuantity)
        : 0;

    hashInputRows.push({
      supplierItemName,
      supplierSku,
      packQuantity: packSpec.packQuantity,
      packUnit: packSpec.packUnit,
      packPrice: effectivePackPrice,
      effectiveDate: rowEffDate,
    });

    const match = matchCsvItemToIngredients({
      supplierItemName,
      supplierSku,
      ingredients: context.ingredientRows,
      aliases: supplierAliases,
    });

    let matchStatus: CsvMatchStatus = match.status;
    let matchReason = match.reason;
    let resolvedAction: CsvRowResolutionAction = match.status === "matched" ? "apply" : "skip";
    let oldUnitPrice: number | null = null;
    let newUnitPrice: number | null = null;
    let priceDelta: number | null = null;
    let priceDeltaPct: number | null = null;
    let isUnchanged = false;
    let unitConversionNote: string | null = null;

    if (match.matched) {
      oldUnitPrice = roundPrice4(Number(match.matched.costPerUnit) || 0);
      const conv = computeNormalizedUnitCost({
        packPrice: effectivePackPrice,
        packQuantity: packSpec.packQuantity,
        packUnit: packSpec.packUnit,
        targetUnit: match.matched.defaultUnit,
        gstInclusive: Boolean(columnMap.gstInclusive),
      });

      if (!conv.ok) {
        matchStatus = "unit_mismatch";
        matchReason = conv.reason || "Incompatible unit";
        resolvedAction = "skip";
      } else {
        newUnitPrice = conv.normalizedUnitCost;
        priceDelta = roundPrice4(newUnitPrice - oldUnitPrice);
        priceDeltaPct =
          oldUnitPrice > 0
            ? roundMoney((priceDelta / oldUnitPrice) * 100)
            : newUnitPrice > 0
              ? 100
              : 0;
        isUnchanged = Math.abs(priceDelta) < 0.0001;
        if (
          packSpec.packUnit !== normalizeUnitName(match.matched.defaultUnit) ||
          packSpec.packQuantity !== 1
        ) {
          unitConversionNote = `${packSpec.displayPack} @ $${effectivePackPrice.toFixed(
            2
          )} -> $${newUnitPrice.toFixed(4)}/${match.matched.defaultUnit}`;
        }
      }
    }

    previewItems.push({
      rowIndex: i + 1,
      rawRow,
      supplierName: rowSupplier,
      supplierSku,
      supplierItemName,
      category,
      effectiveDate: rowEffDate,
      packQuantity: packSpec.packQuantity,
      packUnit: packSpec.packUnit,
      packPrice: roundPrice4(effectivePackPrice),
      supplierUnitPrice,
      matchStatus,
      matchReason,
      resolvedAction,
      matchedIngredientId: match.matched?.id || null,
      matchedIngredientName: match.matched?.name || null,
      matchedIngredientUnit: match.matched?.defaultUnit || null,
      candidates: match.candidates,
      oldUnitPrice,
      newUnitPrice,
      priceDelta,
      priceDeltaPct,
      isUnchanged,
      unitConversionNote,
    });
  }

  const canonicalPayload = buildCanonicalBatchPayloadForHash({
    supplierName: params.supplierName,
    rows: hashInputRows,
  });
  const contentHash = sha256Hex(canonicalPayload);

  const priorBatches = await db
    .select()
    .from(supplierImportBatches)
    .where(
      and(
        eq(supplierImportBatches.organizationId, params.organizationId),
        eq(supplierImportBatches.contentHash, contentHash),
        eq(supplierImportBatches.status, "applied")
      )
    )
    .orderBy(desc(supplierImportBatches.approvedAt))
    .limit(1);

  const previouslyAppliedBatch = priorBatches[0] || null;

  const impact = computeBatchPreviewImpact(previewItems, context);

  const matchedCount = previewItems.filter((r) => r.matchStatus === "matched").length;
  const ambiguousCount = previewItems.filter((r) => r.matchStatus === "ambiguous").length;
  const unmatchedCount = previewItems.filter(
    (r) => r.matchStatus === "unmatched" || r.matchStatus === "unit_mismatch"
  ).length;
  const unchangedCount = previewItems.filter((r) => r.isUnchanged).length;

  const [batch] = await db
    .insert(supplierImportBatches)
    .values({
      organizationId: params.organizationId,
      supplierName: params.supplierName.trim(),
      filename: (params.filename || "supplier-price-list.csv").trim(),
      contentHash,
      mappingId: activeMappingId,
      effectiveDate: safeDefaultEffDate,
      status: "pending_review",
      rowCount: previewItems.length,
      matchedCount,
      ambiguousCount,
      unmatchedCount,
      unchangedCount,
      appliedCount: 0,
      alertCount: impact.projectedAlerts.length,
      previewSnapshotJson: JSON.stringify({
        headers: parsed.headers,
        delimiter: parsed.delimiter,
        columnMap,
        items: previewItems,
      }),
      impactSnapshotJson: JSON.stringify(impact),
      uploadedByUserId: params.uploadedByUserId || null,
      uploadedByName: params.uploadedByName || null,
    } as any)
    .returning();

  return {
    batch: formatImportBatch(batch),
    headers: parsed.headers,
    delimiter: parsed.delimiter,
    columnMap,
    items: previewItems,
    impact,
    duplicateWarning: previouslyAppliedBatch
      ? {
          alreadyAppliedBatchId: previouslyAppliedBatch.id,
          approvedAt: previouslyAppliedBatch.approvedAt
            ? new Date(previouslyAppliedBatch.approvedAt).toISOString()
            : null,
          message:
            "This exact supplier price file was already applied earlier. Approving again will create no duplicate changes.",
        }
      : null,
  };
}

function computeBatchPreviewImpact(
  items: SupplierCsvPreviewItem[],
  context: Awaited<ReturnType<typeof buildOrganizationCostContext>>
): SupplierMarginImpactSummary {
  const proposedChanges = items
    .filter(
      (it) =>
        it.resolvedAction === "apply" &&
        it.matchedIngredientId &&
        it.newUnitPrice !== null &&
        it.oldUnitPrice !== null &&
        !it.isUnchanged
    )
    .map((it) => ({
      ingredientId: it.matchedIngredientId!,
      ingredientName: it.matchedIngredientName || it.supplierItemName,
      unit: it.matchedIngredientUnit || it.packUnit,
      oldUnitCost: it.oldUnitPrice!,
      newUnitCost: it.newUnitPrice!,
      supplierName: it.supplierName,
    }));

  return computeSupplierMarginImpact({
    proposedChanges,
    recipes: context.recipesInput,
    events: context.eventsInput,
    alertRules: context.alertRules,
  });
}

function formatImportBatch(row: any) {
  const preview = parseJsonSafe<{
    headers?: string[];
    delimiter?: string;
    columnMap?: SupplierCsvColumnMap;
    items?: SupplierCsvPreviewItem[];
  }>(row.previewSnapshotJson, {});

  return {
    id: row.id,
    supplierName: row.supplierName,
    filename: row.filename,
    contentHash: row.contentHash,
    mappingId: row.mappingId || null,
    effectiveDate: row.effectiveDate ? new Date(row.effectiveDate).toISOString() : null,
    status: row.status,
    rowCount: Number(row.rowCount) || 0,
    matchedCount: Number(row.matchedCount) || 0,
    ambiguousCount: Number(row.ambiguousCount) || 0,
    unmatchedCount: Number(row.unmatchedCount) || 0,
    unchangedCount: Number(row.unchangedCount) || 0,
    appliedCount: Number(row.appliedCount) || 0,
    alertCount: Number(row.alertCount) || 0,
    headers: preview.headers || [],
    delimiter: preview.delimiter || ",",
    columnMap: preview.columnMap || null,
    items: preview.items || [],
    impact: parseJsonSafe<SupplierMarginImpactSummary | null>(row.impactSnapshotJson, null),
    uploadedByName: row.uploadedByName || null,
    approvedByName: row.approvedByName || null,
    approvedAt: row.approvedAt ? new Date(row.approvedAt).toISOString() : null,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

export async function updateBatchItemResolutions(params: {
  batchId: string;
  organizationId: string;
  resolutions: Array<{
    rowIndex: number;
    resolvedAction: CsvRowResolutionAction;
    matchedIngredientId?: string | null;
    packQuantity?: number;
    packUnit?: string;
    rememberMapping?: boolean;
  }>;
}) {
  const [batch] = await db
    .select()
    .from(supplierImportBatches)
    .where(
      and(
        eq(supplierImportBatches.id, params.batchId),
        eq(supplierImportBatches.organizationId, params.organizationId)
      )
    )
    .limit(1);

  if (!batch) return { error: "Import batch not found", code: 404 as const };
  if (batch.status !== "pending_review") {
    return {
      error: `Batch cannot be edited once ${batch.status}`,
      code: 409 as const,
    };
  }

  const preview = parseJsonSafe<{
    headers: string[];
    delimiter: string;
    columnMap: SupplierCsvColumnMap;
    items: SupplierCsvPreviewItem[];
  }>(batch.previewSnapshotJson, {
    headers: [],
    delimiter: ",",
    columnMap: { itemName: "Item" },
    items: [],
  });

  const context = await buildOrganizationCostContext(params.organizationId);
  const ingById = new Map<string, any>();
  for (const ing of context.ingredientRows) {
    ingById.set(ing.id, ing);
  }

  const resByIdx = new Map<number, (typeof params.resolutions)[number]>();
  for (const r of params.resolutions) {
    resByIdx.set(r.rowIndex, r);
  }

  for (const item of preview.items) {
    const res = resByIdx.get(item.rowIndex);
    if (!res) continue;

    if (res.packQuantity !== undefined && res.packQuantity > 0) {
      item.packQuantity = roundPrice4(res.packQuantity);
      item.supplierUnitPrice = roundPrice4(item.packPrice / item.packQuantity);
    }
    if (res.packUnit) {
      item.packUnit = normalizeUnitName(res.packUnit);
    }

    item.resolvedAction = res.resolvedAction;

    if (res.resolvedAction === "skip") {
      item.unitConversionNote = "Skipped by staff";
      continue;
    }

    if (res.resolvedAction === "create_new") {
      item.matchedIngredientId = null;
      item.matchedIngredientName = item.supplierItemName;
      item.matchedIngredientUnit = item.packUnit;
      item.oldUnitPrice = 0;
      item.newUnitPrice = item.supplierUnitPrice;
      item.priceDelta = item.supplierUnitPrice;
      item.priceDeltaPct = 100;
      item.isUnchanged = false;
      item.matchStatus = "matched";
      item.matchReason = "Will create new ingredient on approval";
      continue;
    }

    const targetIngId = res.matchedIngredientId || item.matchedIngredientId;
    const ing = targetIngId ? ingById.get(targetIngId) : null;
    if (!ing) {
      item.matchStatus = "unmatched";
      item.resolvedAction = "skip";
      item.matchReason = "Selected ingredient not found";
      continue;
    }

    const conv = computeNormalizedUnitCost({
      packPrice: item.packPrice,
      packQuantity: item.packQuantity,
      packUnit: item.packUnit,
      targetUnit: ing.defaultUnit,
      gstInclusive: Boolean(preview.columnMap?.gstInclusive),
    });

    if (!conv.ok) {
      item.matchStatus = "unit_mismatch";
      item.resolvedAction = "skip";
      item.matchReason = conv.reason || "Unit mismatch";
      continue;
    }

    item.matchedIngredientId = ing.id;
    item.matchedIngredientName = ing.name;
    item.matchedIngredientUnit = normalizeUnitName(ing.defaultUnit);
    item.oldUnitPrice = roundPrice4(Number(ing.costPerUnit) || 0);
    item.newUnitPrice = conv.normalizedUnitCost;
    item.priceDelta = roundPrice4(item.newUnitPrice - item.oldUnitPrice);
    item.priceDeltaPct =
      item.oldUnitPrice > 0
        ? roundMoney((item.priceDelta / item.oldUnitPrice) * 100)
        : item.newUnitPrice > 0
          ? 100
          : 0;
    item.isUnchanged = Math.abs(item.priceDelta) < 0.0001;
    item.matchStatus = "matched";
    item.matchReason = "Resolved by staff";
    item.unitConversionNote =
      item.packUnit !== item.matchedIngredientUnit || item.packQuantity !== 1
        ? `${item.packQuantity} ${item.packUnit} @ $${item.packPrice.toFixed(
            2
          )} -> $${item.newUnitPrice.toFixed(4)}/${item.matchedIngredientUnit}`
        : null;

    if (res.rememberMapping) {
      await upsertSupplierItemAlias({
        organizationId: params.organizationId,
        supplierName: item.supplierName,
        supplierSku: item.supplierSku,
        supplierItemName: item.supplierItemName,
        ingredientId: ing.id,
      });
    }
  }

  const impact = computeBatchPreviewImpact(preview.items, context);
  const matchedCount = preview.items.filter((r) => r.matchStatus === "matched").length;
  const ambiguousCount = preview.items.filter((r) => r.matchStatus === "ambiguous").length;
  const unmatchedCount = preview.items.filter(
    (r) => r.matchStatus === "unmatched" || r.matchStatus === "unit_mismatch"
  ).length;
  const unchangedCount = preview.items.filter((r) => r.isUnchanged).length;

  const [updated] = await db
    .update(supplierImportBatches)
    .set({
      matchedCount,
      ambiguousCount,
      unmatchedCount,
      unchangedCount,
      alertCount: impact.projectedAlerts.length,
      previewSnapshotJson: JSON.stringify(preview),
      impactSnapshotJson: JSON.stringify(impact),
      updatedAt: new Date(),
    } as any)
    .where(eq(supplierImportBatches.id, batch.id))
    .returning();

  return { batch: formatImportBatch(updated), items: preview.items, impact };
}

async function upsertSupplierItemAlias(params: {
  organizationId: string;
  supplierName: string;
  supplierSku?: string | null;
  supplierItemName: string;
  ingredientId: string;
}) {
  const existing = await db
    .select()
    .from(supplierItemAliases)
    .where(
      and(
        eq(supplierItemAliases.organizationId, params.organizationId),
        eq(supplierItemAliases.supplierName, params.supplierName)
      )
    );

  const match = existing.find((e) => {
    if (params.supplierSku && e.supplierSku) {
      return e.supplierSku.trim().toLowerCase() === params.supplierSku.trim().toLowerCase();
    }
    return (
      normalizeIngredientMatchKey(e.supplierItemName) ===
      normalizeIngredientMatchKey(params.supplierItemName)
    );
  });

  if (match) {
    await db
      .update(supplierItemAliases)
      .set({ ingredientId: params.ingredientId, updatedAt: new Date() } as any)
      .where(eq(supplierItemAliases.id, match.id));
  } else {
    await db.insert(supplierItemAliases).values({
      organizationId: params.organizationId,
      supplierName: params.supplierName,
      supplierSku: params.supplierSku || null,
      supplierItemName: params.supplierItemName,
      ingredientId: params.ingredientId,
    } as any);
  }
}

export async function applySupplierImportBatch(params: {
  batchId: string;
  organizationId: string;
  approvedByUserId?: string | null;
  approvedByName?: string | null;
}) {
  const [batch] = await db
    .select()
    .from(supplierImportBatches)
    .where(
      and(
        eq(supplierImportBatches.id, params.batchId),
        eq(supplierImportBatches.organizationId, params.organizationId)
      )
    )
    .limit(1);

  if (!batch) return { error: "Import batch not found", code: 404 as const };

  if (batch.status === "applied") {
    return {
      batch: formatImportBatch(batch),
      alreadyApplied: true,
      duplicatePrevented: true,
      appliedCount: 0,
      skippedCount: batch.rowCount,
      historyEntries: [],
      alertsCreated: [],
    };
  }

  if (batch.status === "cancelled") {
    return { error: "Cancelled batches cannot be applied", code: 409 as const };
  }

  const priorSameHash = await db
    .select()
    .from(supplierImportBatches)
    .where(
      and(
        eq(supplierImportBatches.organizationId, params.organizationId),
        eq(supplierImportBatches.contentHash, batch.contentHash),
        eq(supplierImportBatches.status, "applied")
      )
    )
    .limit(1);

  const preview = parseJsonSafe<{
    headers: string[];
    delimiter: string;
    columnMap: SupplierCsvColumnMap;
    items: SupplierCsvPreviewItem[];
  }>(batch.previewSnapshotJson, {
    headers: [],
    delimiter: ",",
    columnMap: { itemName: "Item" },
    items: [],
  });

  const context = await buildOrganizationCostContext(params.organizationId);
  const ingById = new Map<string, any>();
  for (const ing of context.ingredientRows) {
    ingById.set(ing.id, ing);
  }

  const recentHistory = await db
    .select()
    .from(supplierPriceHistory)
    .where(eq(supplierPriceHistory.organizationId, params.organizationId))
    .orderBy(desc(supplierPriceHistory.createdAt))
    .limit(500);

  const historyEntries: any[] = [];
  const appliedProposedChanges: Array<{
    ingredientId: string;
    ingredientName: string;
    unit: string;
    oldUnitCost: number;
    newUnitCost: number;
    supplierName: string;
  }> = [];
  const historyIdByIng = new Map<string, string>();
  let skippedCount = 0;
  const isExactHashReapply = priorSameHash.length > 0;

  for (const item of preview.items) {
    if (item.resolvedAction === "skip") {
      skippedCount++;
      continue;
    }

    let targetIng = item.matchedIngredientId ? ingById.get(item.matchedIngredientId) : null;

    if (item.resolvedAction === "create_new" && !targetIng) {
      if (isExactHashReapply) {
        const existingByName = context.ingredientRows.find(
          (g) =>
            normalizeIngredientMatchKey(g.name) ===
            normalizeIngredientMatchKey(item.supplierItemName)
        );
        if (existingByName) {
          targetIng = existingByName;
        }
      }
      if (!targetIng) {
        const [createdIng] = await db
          .insert(ingredients)
          .values({
            organizationId: params.organizationId,
            name: item.supplierItemName,
            defaultUnit: item.packUnit,
            costPerUnit: (item.newUnitPrice ?? item.supplierUnitPrice ?? 0).toFixed(4),
            category: item.category || "other",
            supplier: item.supplierName,
            packSize: item.packQuantity.toFixed(4),
            packUnit: item.packUnit,
            lastPriceDate: new Date(item.effectiveDate || batch.effectiveDate || Date.now()),
          } as any)
          .returning();
        targetIng = createdIng;
        ingById.set(createdIng.id, createdIng);
        item.matchedIngredientId = createdIng.id;
        item.matchedIngredientName = createdIng.name;
        item.matchedIngredientUnit = createdIng.defaultUnit;
      }
    }

    if (!targetIng) {
      skippedCount++;
      continue;
    }

    const conv = computeNormalizedUnitCost({
      packPrice: item.packPrice,
      packQuantity: item.packQuantity,
      packUnit: item.packUnit,
      targetUnit: targetIng.defaultUnit,
      gstInclusive: Boolean(preview.columnMap?.gstInclusive),
    });

    if (!conv.ok) {
      skippedCount++;
      continue;
    }

    const oldUnitPrice = roundPrice4(Number(targetIng.costPerUnit) || 0);
    const newUnitPrice = conv.normalizedUnitCost;
    const targetUnit = normalizeUnitName(targetIng.defaultUnit);
    const effDate = new Date(item.effectiveDate || batch.effectiveDate || Date.now());
    const effDay = Number.isNaN(effDate.getTime())
      ? new Date().toISOString().slice(0, 10)
      : effDate.toISOString().slice(0, 10);

    const priceDiff = Math.abs(newUnitPrice - oldUnitPrice);
    const sameSupplier =
      normalizeIngredientMatchKey(targetIng.supplier || "") ===
      normalizeIngredientMatchKey(item.supplierName);
    const duplicateHistoryExists = recentHistory.some(
      (h) =>
        h.ingredientId === targetIng.id &&
        normalizeIngredientMatchKey(h.supplierName) ===
          normalizeIngredientMatchKey(item.supplierName) &&
        Math.abs(Number(h.newUnitPrice) - newUnitPrice) < 0.0001 &&
        new Date(h.effectiveDate).toISOString().slice(0, 10) === effDay
    );

    if (
      (priceDiff < 0.0001 && sameSupplier) ||
      (isExactHashReapply && priceDiff < 0.0001) ||
      duplicateHistoryExists
    ) {
      skippedCount++;
      continue;
    }

    const changeAmount = roundPrice4(newUnitPrice - oldUnitPrice);
    const changePercentage =
      oldUnitPrice > 0
        ? roundMoney((changeAmount / oldUnitPrice) * 100)
        : newUnitPrice > 0
          ? 100
          : 0;

    const oldPackPrice = roundPrice4(
      oldUnitPrice *
        (convertUnitQuantity(item.packQuantity, item.packUnit, targetUnit).ok
          ? (convertUnitQuantity(item.packQuantity, item.packUnit, targetUnit) as any).quantity
          : item.packQuantity)
    );

    appliedProposedChanges.push({
      ingredientId: targetIng.id,
      ingredientName: targetIng.name,
      unit: targetUnit,
      oldUnitCost: oldUnitPrice,
      newUnitCost: newUnitPrice,
      supplierName: item.supplierName,
    });

    await db
      .update(ingredients)
      .set({
        costPerUnit: newUnitPrice.toFixed(4),
        supplier: item.supplierName,
        packSize: item.packQuantity.toFixed(4),
        packUnit: item.packUnit,
        lastPriceDate: Number.isNaN(effDate.getTime()) ? new Date() : effDate,
        updatedAt: new Date(),
      } as any)
      .where(
        and(
          eq(ingredients.id, targetIng.id),
          eq(ingredients.organizationId, params.organizationId)
        )
      );

    await syncMatchingInventoryPrice({
      organizationId: params.organizationId,
      ingredientName: targetIng.name,
      newUnitCostInDefaultUnit: newUnitPrice,
      defaultUnit: targetUnit,
      supplierName: item.supplierName,
    });

    const [hist] = await db
      .insert(supplierPriceHistory)
      .values({
        organizationId: params.organizationId,
        ingredientId: targetIng.id,
        itemName: targetIng.name,
        supplierName: item.supplierName,
        packSize: item.packQuantity.toFixed(4),
        packUnit: item.packUnit,
        normalizedUnit: targetUnit,
        oldPackPrice: oldPackPrice.toFixed(4),
        newPackPrice: item.packPrice.toFixed(4),
        oldUnitPrice: oldUnitPrice.toFixed(4),
        newUnitPrice: newUnitPrice.toFixed(4),
        changeAmount: changeAmount.toFixed(4),
        changePercentage: changePercentage.toFixed(2),
        effectiveDate: Number.isNaN(effDate.getTime()) ? new Date() : effDate,
        source: "csv_import",
        importBatchId: batch.id,
        notes: `CSV batch (${batch.filename})`,
        changedByUserId: params.approvedByUserId || null,
        changedByName: params.approvedByName || null,
      } as any)
      .returning();

    if (hist) {
      historyEntries.push(formatHistoryRow(hist));
      historyIdByIng.set(targetIng.id, hist.id);
    }

    await upsertSupplierItemAlias({
      organizationId: params.organizationId,
      supplierName: item.supplierName,
      supplierSku: item.supplierSku,
      supplierItemName: item.supplierItemName,
      ingredientId: targetIng.id,
    });
  }

  const finalImpact = computeSupplierMarginImpact({
    proposedChanges: appliedProposedChanges,
    recipes: context.recipesInput,
    events: context.eventsInput,
    alertRules: context.alertRules,
  });

  const alertsCreated =
    appliedProposedChanges.length > 0
      ? await persistAlertsFromImpact({
          organizationId: params.organizationId,
          impact: finalImpact,
          priceHistoryByIngredientId: historyIdByIng,
          importBatchId: batch.id,
        })
      : [];

  const [updatedBatch] = await db
    .update(supplierImportBatches)
    .set({
      status: "applied",
      appliedCount: historyEntries.length,
      alertCount: alertsCreated.length,
      previewSnapshotJson: JSON.stringify(preview),
      impactSnapshotJson: JSON.stringify(finalImpact),
      approvedByUserId: params.approvedByUserId || null,
      approvedByName: params.approvedByName || null,
      approvedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(eq(supplierImportBatches.id, batch.id))
    .returning();

  return {
    batch: formatImportBatch(updatedBatch),
    alreadyApplied: isExactHashReapply && historyEntries.length === 0,
    duplicatePrevented: isExactHashReapply && historyEntries.length === 0,
    appliedCount: historyEntries.length,
    skippedCount,
    historyEntries,
    alertsCreated,
    impact: finalImpact,
  };
}

export async function listSupplierImportBatches(organizationId: string) {
  const rows = await db
    .select()
    .from(supplierImportBatches)
    .where(eq(supplierImportBatches.organizationId, organizationId))
    .orderBy(desc(supplierImportBatches.createdAt))
    .limit(50);

  return rows.map((r) => ({
    id: r.id,
    supplierName: r.supplierName,
    filename: r.filename,
    contentHash: r.contentHash,
    effectiveDate: r.effectiveDate ? new Date(r.effectiveDate).toISOString() : null,
    status: r.status,
    rowCount: Number(r.rowCount) || 0,
    matchedCount: Number(r.matchedCount) || 0,
    ambiguousCount: Number(r.ambiguousCount) || 0,
    unmatchedCount: Number(r.unmatchedCount) || 0,
    unchangedCount: Number(r.unchangedCount) || 0,
    appliedCount: Number(r.appliedCount) || 0,
    alertCount: Number(r.alertCount) || 0,
    uploadedByName: r.uploadedByName || null,
    approvedByName: r.approvedByName || null,
    approvedAt: r.approvedAt ? new Date(r.approvedAt).toISOString() : null,
    createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
    impact: parseJsonSafe<SupplierMarginImpactSummary | null>(r.impactSnapshotJson, null),
  }));
}

export async function getSupplierImportBatchById(batchId: string, organizationId: string) {
  const [row] = await db
    .select()
    .from(supplierImportBatches)
    .where(
      and(
        eq(supplierImportBatches.id, batchId),
        eq(supplierImportBatches.organizationId, organizationId)
      )
    )
    .limit(1);

  return row ? formatImportBatch(row) : null;
}

export async function listSupplierAlerts(organizationId: string, status?: string | null) {
  const conditions = [eq(supplierPriceAlerts.organizationId, organizationId)];
  if (status && status !== "all") {
    conditions.push(eq(supplierPriceAlerts.status, status));
  }
  const rows = await db
    .select()
    .from(supplierPriceAlerts)
    .where(and(...conditions))
    .orderBy(desc(supplierPriceAlerts.createdAt))
    .limit(100);

  return rows.map(formatAlertRow);
}

export async function updateSupplierAlertStatus(params: {
  alertId: string;
  organizationId: string;
  status: "open" | "acknowledged" | "resolved";
  actorName?: string | null;
}) {
  const [updated] = await db
    .update(supplierPriceAlerts)
    .set({
      status: params.status,
      acknowledgedByName: params.status === "open" ? null : params.actorName || "Staff",
      acknowledgedAt: params.status === "open" ? null : new Date(),
    } as any)
    .where(
      and(
        eq(supplierPriceAlerts.id, params.alertId),
        eq(supplierPriceAlerts.organizationId, params.organizationId)
      )
    )
    .returning();

  return updated ? formatAlertRow(updated) : null;
}

export async function getLiveMarginImpactOverview(organizationId: string) {
  const context = await buildOrganizationCostContext(organizationId);
  const recentHistory = await listSupplierPriceHistory(organizationId, { limit: 50 });

  const latestChangeByIng = new Map<string, ReturnType<typeof formatHistoryRow>>();
  for (const h of recentHistory) {
    if (h.ingredientId && !latestChangeByIng.has(h.ingredientId)) {
      latestChangeByIng.set(h.ingredientId, h);
    }
  }

  const recipeLiveCostMap = new Map<
    string,
    {
      recipe: MarginImpactInputRecipe;
      currentCost: number;
      baselineCostBeforeLatestChange: number;
    }
  >();

  for (const rec of context.recipesInput) {
    let currentCost = 0;
    let baselineCost = 0;
    for (const ri of rec.ingredients) {
      const qtyConv = convertUnitQuantity(ri.quantity, ri.unit || ri.defaultUnit, ri.defaultUnit);
      const effectiveQty = qtyConv.ok ? qtyConv.quantity : ri.quantity;
      currentCost += effectiveQty * ri.currentUnitCost;
      const latest = latestChangeByIng.get(ri.ingredientId);
      const prevUnitCost = latest ? latest.oldUnitPrice : ri.currentUnitCost;
      baselineCost += effectiveQty * prevUnitCost;
    }
    recipeLiveCostMap.set(rec.id, {
      recipe: rec,
      currentCost: roundMoney(currentCost),
      baselineCostBeforeLatestChange: roundMoney(baselineCost),
    });
  }

  const draftQuotesNeedingReview: SupplierMarginImpactSummary["draftQuotesNeedingReview"] = [];
  const confirmedEventsImpact: SupplierMarginImpactSummary["confirmedEventsImpact"] = [];
  const rules = context.alertRules;

  for (const ev of context.eventsInput) {
    let liveFoodCost = 0;
    for (const er of ev.recipes) {
      const rInfo = recipeLiveCostMap.get(er.recipeId);
      if (!rInfo) continue;
      const recServings = Math.max(1, rInfo.recipe.servings);
      const scale = (er.plannedServings || ev.guestCount || 1) / recServings;
      liveFoodCost += rInfo.currentCost * scale;
    }
    liveFoodCost = roundMoney(liveFoodCost);
    const liveTotalCost = roundMoney(liveFoodCost + ev.nonFoodInternalCost);

    const acceptedQuote = ev.quotes.find((q) => q.status === "accepted") || null;
    for (const q of ev.quotes.filter((x) => x.status === "draft" || x.status === "issued")) {
      const snapshotTotalCost =
        q.internalCostSnapshot?.totalInternalCost !== undefined
          ? roundMoney(Number(q.internalCostSnapshot.totalInternalCost))
          : liveTotalCost;
      const costDelta = roundMoney(liveTotalCost - snapshotTotalCost);
      const quotedSubtotal = roundMoney(q.subtotalExclGst);
      const oldMarginAmount = roundMoney(quotedSubtotal - snapshotTotalCost);
      const projectedMarginAmount = roundMoney(quotedSubtotal - liveTotalCost);
      const oldMarginPct =
        quotedSubtotal > 0 ? roundMoney((oldMarginAmount / quotedSubtotal) * 100) : 0;
      const projectedMarginPct =
        quotedSubtotal > 0 ? roundMoney((projectedMarginAmount / quotedSubtotal) * 100) : 0;
      const marginDeltaPct = roundMoney(projectedMarginPct - oldMarginPct);

      const belowFloor = quotedSubtotal > 0 && projectedMarginPct < rules.minMarginPctThreshold;
      const significantDrop = marginDeltaPct <= -Math.abs(rules.marginDropPctThreshold);
      const needsReview = costDelta > 0.01 || belowFloor || significantDrop;

      if (needsReview || q.status === "draft") {
        draftQuotesNeedingReview.push({
          quoteId: q.id,
          quoteNumber: q.quoteNumber,
          version: q.version,
          status: q.status === "issued" ? "issued" : "draft",
          eventId: ev.id,
          eventName: ev.name,
          eventDate: ev.eventDate,
          guestCount: ev.guestCount,
          clientName: q.clientName,
          quotedSubtotalExclGst: quotedSubtotal,
          oldInternalCost: snapshotTotalCost,
          projectedInternalCost: liveTotalCost,
          costDelta,
          oldMarginAmount,
          projectedMarginAmount,
          oldMarginPct,
          projectedMarginPct,
          marginDeltaPct,
          needsReview,
          reviewReason:
            costDelta > 0.01
              ? `Live cost +$${costDelta.toFixed(2)} above quote snapshot`
              : belowFloor
                ? `Margin ${projectedMarginPct.toFixed(1)}% below ${rules.minMarginPctThreshold}% floor`
                : "Up to date",
        });
      }
    }

    if (acceptedQuote) {
      const lockedExcl = roundMoney(acceptedQuote.subtotalExclGst);
      const lockedIncl = roundMoney(acceptedQuote.totalInclGst);
      const origCost =
        acceptedQuote.internalCostSnapshot?.totalInternalCost !== undefined
          ? roundMoney(Number(acceptedQuote.internalCostSnapshot.totalInternalCost))
          : liveTotalCost;
      const origProfit =
        acceptedQuote.internalCostSnapshot?.projectedProfit !== undefined
          ? roundMoney(Number(acceptedQuote.internalCostSnapshot.projectedProfit))
          : roundMoney(lockedExcl - origCost);
      const origMarginPct =
        acceptedQuote.internalCostSnapshot?.projectedMarginPercentage !== undefined
          ? roundMoney(Number(acceptedQuote.internalCostSnapshot.projectedMarginPercentage))
          : lockedExcl > 0
            ? roundMoney((origProfit / lockedExcl) * 100)
            : 0;

      const projectedProfit = roundMoney(lockedExcl - liveTotalCost);
      const projectedMarginPct = lockedExcl > 0 ? roundMoney((projectedProfit / lockedExcl) * 100) : 0;
      const costDelta = roundMoney(liveTotalCost - origCost);
      const marginDeltaAmount = roundMoney(projectedProfit - origProfit);
      const marginDeltaPct = roundMoney(projectedMarginPct - origMarginPct);

      confirmedEventsImpact.push({
        eventId: ev.id,
        eventName: ev.name,
        eventDate: ev.eventDate,
        eventStatus: ev.status,
        guestCount: ev.guestCount,
        clientName: acceptedQuote.clientName,
        quoteId: acceptedQuote.id,
        quoteNumber: acceptedQuote.quoteNumber,
        quoteVersion: acceptedQuote.version,
        acceptedAt: acceptedQuote.acceptedAt,
        acceptedByName: acceptedQuote.acceptedByName,
        lockedQuoteTotalExclGst: lockedExcl,
        lockedQuoteTotalInclGst: lockedIncl,
        originalInternalCost: origCost,
        originalProfitAmount: origProfit,
        originalMarginPct: origMarginPct,
        projectedInternalCost: liveTotalCost,
        projectedProfitAmount: projectedProfit,
        projectedMarginPct,
        costDelta,
        marginDeltaAmount,
        marginDeltaPct,
        acceptedPriceIntact: true,
        originalSnapshotIntact: true,
        needsReview:
          costDelta > 0.01 &&
          (projectedMarginPct < rules.minMarginPctThreshold ||
            Math.abs(marginDeltaPct) >= rules.marginDropPctThreshold),
      });
    }
  }

  return {
    draftQuotesNeedingReview,
    confirmedEventsImpact,
    recentHistory: recentHistory.slice(0, 15),
    alertRules: rules,
  };
}

export async function recordIngredientPriceMutationIfChanged(params: {
  organizationId: string;
  before: any;
  after: any;
  supplierName?: string | null;
  packSize?: number | null;
  packUnit?: string | null;
  effectiveDate?: Date | null;
  notes?: string | null;
  changedByUserId?: string | null;
  changedByName?: string | null;
  source?: "manual" | "inventory_edit";
}) {
  const oldUnitPrice = roundPrice4(Number(params.before?.costPerUnit ?? 0));
  const newUnitPrice = roundPrice4(Number(params.after?.costPerUnit ?? 0));
  if (Math.abs(newUnitPrice - oldUnitPrice) < 0.0001) return null;

  const targetUnit = normalizeUnitName(
    params.after?.defaultUnit || params.before?.defaultUnit || "unit"
  );
  const packSize = Math.max(0.0001, Number(params.packSize ?? params.after?.packSize ?? 1) || 1);
  const packUnit = normalizeUnitName(params.packUnit || params.after?.packUnit || targetUnit);
  const conv = convertUnitQuantity(packSize, packUnit, targetUnit);
  const factor = conv.ok ? conv.quantity : packSize;
  const oldPackPrice = roundPrice4(oldUnitPrice * factor);
  const newPackPrice = roundPrice4(newUnitPrice * factor);
  const changeAmount = roundPrice4(newUnitPrice - oldUnitPrice);
  const changePercentage =
    oldUnitPrice > 0
      ? roundMoney((changeAmount / oldUnitPrice) * 100)
      : newUnitPrice > 0
        ? 100
        : 0;
  const supplierName = String(
    params.supplierName || params.after?.supplier || params.before?.supplier || "Manual Update"
  ).trim();

  const [row] = await db
    .insert(supplierPriceHistory)
    .values({
      organizationId: params.organizationId,
      ingredientId: params.after.id,
      itemName: params.after.name,
      supplierName,
      packSize: packSize.toFixed(4),
      packUnit,
      normalizedUnit: targetUnit,
      oldPackPrice: oldPackPrice.toFixed(4),
      newPackPrice: newPackPrice.toFixed(4),
      oldUnitPrice: oldUnitPrice.toFixed(4),
      newUnitPrice: newUnitPrice.toFixed(4),
      changeAmount: changeAmount.toFixed(4),
      changePercentage: changePercentage.toFixed(2),
      effectiveDate: params.effectiveDate || new Date(),
      source: params.source || "manual",
      notes: params.notes || null,
      changedByUserId: params.changedByUserId || null,
      changedByName: params.changedByName || null,
    } as any)
    .returning();

  await syncMatchingInventoryPrice({
    organizationId: params.organizationId,
    ingredientName: params.after.name,
    newUnitCostInDefaultUnit: newUnitPrice,
    defaultUnit: targetUnit,
    supplierName,
  });

  const context = await buildOrganizationCostContext(params.organizationId);
  const impact = computeSupplierMarginImpact({
    proposedChanges: [
      {
        ingredientId: params.after.id,
        ingredientName: params.after.name,
        unit: targetUnit,
        oldUnitCost: oldUnitPrice,
        newUnitCost: newUnitPrice,
        supplierName,
      },
    ],
    recipes: context.recipesInput,
    events: context.eventsInput,
    alertRules: context.alertRules,
  });

  const map = new Map<string, string>();
  map.set(params.after.id, row.id);
  const alertsCreated = await persistAlertsFromImpact({
    organizationId: params.organizationId,
    impact,
    priceHistoryByIngredientId: map,
  });

  return { historyEntry: formatHistoryRow(row), impact, alertsCreated };
}

export async function recordInventoryManualPriceChange(params: {
  organizationId: string;
  before: any;
  after: any;
  changedByUserId?: string | null;
  changedByName?: string | null;
}) {
  const oldPrice = roundPrice4(Number(params.before?.pricePerUnit ?? 0));
  const newPrice = roundPrice4(Number(params.after?.pricePerUnit ?? 0));
  if (Math.abs(newPrice - oldPrice) < 0.0001) return null;

  const unit = normalizeUnitName(params.after?.unit || params.before?.unit || "unit");
  const supplierName = String(
    params.after?.supplier || params.before?.supplier || "Inventory Price Edit"
  ).trim();
  const changeAmount = roundPrice4(newPrice - oldPrice);
  const changePercentage =
    oldPrice > 0 ? roundMoney((changeAmount / oldPrice) * 100) : newPrice > 0 ? 100 : 0;

  const orgIngredients = await db
    .select()
    .from(ingredients)
    .where(eq(ingredients.organizationId, params.organizationId));
  const matchedIng = orgIngredients.find(
    (ing) =>
      normalizeIngredientMatchKey(ing.name) ===
      normalizeIngredientMatchKey(params.after?.name || "")
  );

  if (matchedIng) {
    const conv = convertUnitQuantity(1, normalizeUnitName(matchedIng.defaultUnit), unit);
    const unitCostInIngDefault = conv.ok ? roundPrice4(newPrice * conv.quantity) : newPrice;
    await db
      .update(ingredients)
      .set({
        costPerUnit: unitCostInIngDefault.toFixed(4),
        supplier: supplierName,
        lastPriceDate: new Date(),
        updatedAt: new Date(),
      } as any)
      .where(eq(ingredients.id, matchedIng.id));
  }

  const [row] = await db
    .insert(supplierPriceHistory)
    .values({
      organizationId: params.organizationId,
      ingredientId: matchedIng?.id || null,
      inventoryId: params.after.id,
      itemName: params.after.name,
      supplierName,
      packSize: "1.0000",
      packUnit: unit,
      normalizedUnit: unit,
      oldPackPrice: oldPrice.toFixed(4),
      newPackPrice: newPrice.toFixed(4),
      oldUnitPrice: oldPrice.toFixed(4),
      newUnitPrice: newPrice.toFixed(4),
      changeAmount: changeAmount.toFixed(4),
      changePercentage: changePercentage.toFixed(2),
      effectiveDate: new Date(),
      source: "inventory_edit",
      notes: "Updated from inventory master",
      changedByUserId: params.changedByUserId || null,
      changedByName: params.changedByName || null,
    } as any)
    .returning();

  return formatHistoryRow(row);
}

void randomUUID;
void storage;
