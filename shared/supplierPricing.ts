export type CsvMatchStatus = "matched" | "ambiguous" | "unmatched" | "unit_mismatch";
export type CsvRowResolutionAction = "apply" | "skip" | "create_new" | "ignore";

export interface SupplierCsvColumnMap {
  supplierSku?: string;
  supplierName?: string;
  itemName: string;
  category?: string;
  packSize?: string;
  unit?: string;
  packPrice?: string;
  unitPrice?: string;
  effectiveDate?: string;
  gstInclusive?: string;
}

export interface SupplierCsvMappingRecord {
  id: string;
  supplierName: string;
  mappingName: string;
  delimiter: string;
  hasHeaderRow: boolean;
  columnMap: SupplierCsvColumnMap;
  defaultUnit?: string | null;
  lastUsedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierCsvPreviewItem {
  rowIndex: number;
  rawRow?: Record<string, any>;
  supplierName: string;
  supplierSku?: string | null;
  supplierItemName: string;
  category?: string | null;
  effectiveDate?: string | null;
  packQuantity: number;
  packUnit: string;
  packPrice: number;
  supplierUnitPrice?: number;
  normalizedUnit?: string;
  matchStatus: CsvMatchStatus;
  matchReason?: string;
  resolvedAction: CsvRowResolutionAction;
  matchedIngredientId?: string | null;
  matchedIngredientName?: string | null;
  matchedIngredientUnit?: string | null;
  candidates?: Array<{ id: string; name: string; score: number }>;
  oldUnitPrice?: number | null;
  newUnitPrice?: number | null;
  priceDelta?: number | null;
  priceDeltaPct?: number | null;
  isUnchanged?: boolean;
  unitConversionNote?: string | null;
}

export interface AlertRuleConfig {
  priceIncreasePctThreshold: number;
  criticalIncreasePctThreshold: number;
  minMarginPctThreshold: number;
  marginDropPctThreshold: number;
  alertOnDecrease: boolean;
}

export const DEFAULT_ALERT_RULES: AlertRuleConfig = {
  priceIncreasePctThreshold: 5,
  criticalIncreasePctThreshold: 12,
  minMarginPctThreshold: 60,
  marginDropPctThreshold: 2,
  alertOnDecrease: false,
};

export interface MarginImpactInputRecipe {
  id: string;
  name: string;
  servings: number;
  ingredients: Array<{
    ingredientId: string;
    ingredientName: string;
    quantity: number;
    unit: string;
    currentUnitCost: number;
    defaultUnit: string;
  }>;
}

export interface MarginImpactInputEvent {
  id: string;
  name: string;
  eventDate: string;
  status: string;
  guestCount: number;
  budgetPercentage: number;
  recipes: Array<{ recipeId: string; plannedServings: number }>;
  nonFoodInternalCost: number;
  nonFoodClientCharge: number;
  quotes: Array<{
    id: string;
    quoteNumber: string;
    version: number;
    status: string;
    clientName: string;
    subtotalExclGst: number;
    totalInclGst: number;
    acceptedAt?: string | null;
    acceptedByName?: string | null;
    internalCostSnapshot?: any;
  }>;
}

export interface SupplierMarginImpactSummary {
  proposedChangesCount: number;
  estimatedCostDelta: number;
  draftQuotesNeedingReview: Array<{
    quoteId: string;
    quoteNumber: string;
    version: number;
    status: string;
    eventId: string;
    eventName: string;
    eventDate: string;
    guestCount: number;
    clientName: string;
    quotedSubtotalExclGst: number;
    oldInternalCost: number;
    projectedInternalCost: number;
    costDelta: number;
    oldMarginAmount: number;
    projectedMarginAmount: number;
    oldMarginPct: number;
    projectedMarginPct: number;
    marginDeltaPct: number;
    needsReview: boolean;
    reviewReason: string;
  }>;
  confirmedEventsImpact: Array<{
    eventId: string;
    eventName: string;
    eventDate: string;
    eventStatus: string;
    guestCount: number;
    clientName: string;
    quoteId: string;
    quoteNumber: string;
    quoteVersion: number;
    acceptedAt?: string | null;
    acceptedByName?: string | null;
    lockedQuoteTotalExclGst: number;
    lockedQuoteTotalInclGst: number;
    originalInternalCost: number;
    originalProfitAmount: number;
    originalMarginPct: number;
    projectedInternalCost: number;
    projectedProfitAmount: number;
    projectedMarginPct: number;
    costDelta: number;
    marginDeltaAmount: number;
    marginDeltaPct: number;
    acceptedPriceIntact: boolean;
    originalSnapshotIntact: boolean;
    needsReview: boolean;
  }>;
  projectedAlerts: Array<{
    ingredientId?: string | null;
    ingredientName: string;
    supplierName: string;
    alertType: "price_increase" | "price_decrease" | "margin_floor_breach";
    severity: "warning" | "critical";
    title: string;
    detail: string;
    oldValue: number;
    newValue: number;
    deltaPct: number;
    affectedDraftQuoteIds: string[];
    affectedConfirmedEventIds: string[];
  }>;
}

export function roundPrice4(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 10000) / 10000;
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function normalizeIngredientMatchKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUnitName(unit: string): string {
  const u = String(unit || "").toLowerCase().trim();
  if (!u) return "unit";
  if (["gram", "grams", "g"].includes(u)) return "g";
  if (["kilogram", "kilograms", "kg", "kgs"].includes(u)) return "kg";
  if (["milliliter", "millilitre", "milliliters", "millilitres", "ml"].includes(u)) return "ml";
  if (["liter", "litre", "liters", "litres", "l"].includes(u)) return "l";
  if (["each", "ea", "unit", "units"].includes(u)) return "unit";
  return u;
}

const WEIGHT_TO_G: Record<string, number> = { g: 1, kg: 1000 };
const VOLUME_TO_ML: Record<string, number> = { ml: 1, l: 1000 };

export function convertUnitQuantity(quantity: number, fromUnit: string, toUnit: string) {
  const from = normalizeUnitName(fromUnit);
  const to = normalizeUnitName(toUnit);
  const qty = Number(quantity) || 0;
  if (from === to) return { ok: true as const, quantity: qty };
  if (WEIGHT_TO_G[from] && WEIGHT_TO_G[to]) {
    return { ok: true as const, quantity: (qty * WEIGHT_TO_G[from]) / WEIGHT_TO_G[to] };
  }
  if (VOLUME_TO_ML[from] && VOLUME_TO_ML[to]) {
    return { ok: true as const, quantity: (qty * VOLUME_TO_ML[from]) / VOLUME_TO_ML[to] };
  }
  return { ok: false as const, quantity: qty, reason: `Cannot convert ${from} to ${to}` };
}

export function computeNormalizedUnitCost(params: {
  packPrice: number;
  packQuantity: number;
  packUnit: string;
  targetUnit: string;
  gstInclusive?: boolean;
}) {
  const packQty = Math.max(0, Number(params.packQuantity) || 0);
  if (packQty <= 0) return { ok: false as const, reason: "Pack quantity must be greater than zero" };
  const conv = convertUnitQuantity(packQty, params.packUnit, params.targetUnit);
  if (!conv.ok || conv.quantity <= 0) {
    return { ok: false as const, reason: conv.reason || "Unit conversion failed" };
  }
  const packPrice = Math.max(0, Number(params.packPrice) || 0);
  return {
    ok: true as const,
    normalizedUnitCost: roundPrice4(packPrice / conv.quantity),
  };
}

export function parseCsvNumeric(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const raw = String(value).replace(/[$,\s]/g, "").trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseCsvText(csvText: string, options?: { delimiter?: string; hasHeaderRow?: boolean }) {
  const delimiter = options?.delimiter || ",";
  const lines = String(csvText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return { headers: [], rows: [] as Array<Record<string, string>>, delimiter };
  const splitLine = (line: string) => line.split(delimiter).map((x) => x.trim());
  const hasHeaderRow = options?.hasHeaderRow !== false;
  const firstCells = splitLine(lines[0]);
  const headers = hasHeaderRow
    ? firstCells.map((h, i) => h || `Column${i + 1}`)
    : firstCells.map((_, i) => `Column${i + 1}`);
  const startIndex = hasHeaderRow ? 1 : 0;
  const rows: Array<Record<string, string>> = [];
  for (let i = startIndex; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] ?? "";
    });
    rows.push(row);
  }
  return { headers, rows, delimiter };
}

export function parsePackSpec(rawPack: unknown, rawUnit: unknown) {
  const rawPackStr = String(rawPack ?? "").trim();
  let quantity = parseCsvNumeric(rawPackStr) || 1;
  let unit = normalizeUnitName(String(rawUnit ?? "").trim() || "unit");
  const inline = rawPackStr.match(/(\d+(?:\.\d+)?)\s*([a-zA-Z]+)/);
  if (inline) {
    quantity = parseFloat(inline[1]);
    unit = normalizeUnitName(inline[2]);
  }
  if (!Number.isFinite(quantity) || quantity <= 0) quantity = 1;
  return {
    packQuantity: roundPrice4(quantity),
    packUnit: unit,
    displayPack: `${roundPrice4(quantity)} ${unit}`,
  };
}

export function suggestCsvColumnMapping(headers: string[]): SupplierCsvColumnMap {
  const lookup = headers.map((h) => ({ raw: h, key: normalizeIngredientMatchKey(h) }));
  const find = (keys: string[]) => lookup.find((l) => keys.some((k) => l.key.includes(k)))?.raw;
  return {
    supplierSku: find(["sku", "code", "item id"]),
    supplierName: find(["supplier"]),
    itemName: find(["item", "product", "description", "name"]) || headers[0] || "Item",
    category: find(["category", "group"]),
    packSize: find(["pack", "size", "qty", "quantity"]),
    unit: find(["unit", "uom"]),
    packPrice: find(["pack price", "total price", "price"]),
    unitPrice: find(["unit price", "price per"]),
    effectiveDate: find(["effective", "date"]),
    gstInclusive: find(["gst", "tax"]),
  };
}

export function buildCanonicalBatchPayloadForHash(input: {
  supplierName: string;
  rows: Array<{
    supplierItemName: string;
    supplierSku?: string | null;
    packQuantity: number;
    packUnit: string;
    packPrice: number;
    effectiveDate?: string | null;
  }>;
}): string {
  const normalizedRows = input.rows.map((r) => ({
    supplierItemName: normalizeIngredientMatchKey(r.supplierItemName),
    supplierSku: normalizeIngredientMatchKey(r.supplierSku || ""),
    packQuantity: roundPrice4(r.packQuantity),
    packUnit: normalizeUnitName(r.packUnit),
    packPrice: roundPrice4(r.packPrice),
    effectiveDate: r.effectiveDate || "",
  }));
  normalizedRows.sort((a, b) =>
    `${a.supplierSku}|${a.supplierItemName}`.localeCompare(`${b.supplierSku}|${b.supplierItemName}`)
  );
  return JSON.stringify({
    supplierName: normalizeIngredientMatchKey(input.supplierName),
    rows: normalizedRows,
  });
}

export function matchCsvItemToIngredients(input: {
  supplierItemName: string;
  supplierSku?: string | null;
  supplierName?: string;
  ingredients: any[];
  aliases?: any[];
}) {
  const supplierNameKey = normalizeIngredientMatchKey(input.supplierName || "");
  const itemKey = normalizeIngredientMatchKey(input.supplierItemName);
  const skuKey = normalizeIngredientMatchKey(input.supplierSku || "");
  const aliases = input.aliases || [];

  const aliasHit = aliases.find((a: any) => {
    const sameSupplier =
      !supplierNameKey || normalizeIngredientMatchKey(a.supplierName || "") === supplierNameKey;
    if (!sameSupplier) return false;
    if (skuKey && normalizeIngredientMatchKey(a.supplierSku || "") === skuKey) return true;
    return normalizeIngredientMatchKey(a.supplierItemName || "") === itemKey;
  });

  if (aliasHit) {
    const matched = input.ingredients.find((i: any) => i.id === aliasHit.ingredientId);
    if (matched) {
      return {
        status: "matched" as const,
        reason: "Matched by alias",
        matched,
        matchedIngredient: matched,
        candidates: [{ id: matched.id, name: matched.name, score: 1 }],
      };
    }
  }

  const candidates = input.ingredients
    .map((ing: any) => {
      const nameKey = normalizeIngredientMatchKey(ing.name || "");
      let score = 0;
      if (nameKey === itemKey) score = 1;
      else if (nameKey.includes(itemKey) || itemKey.includes(nameKey)) score = 0.8;
      else {
        const itemWords = new Set(itemKey.split(" "));
        const ingWords = new Set(nameKey.split(" "));
        const shared = [...itemWords].filter((w) => ingWords.has(w)).length;
        score = shared >= 2 ? 0.65 : 0;
      }
      return { ing, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (candidates.length === 0) {
    return {
      status: "unmatched" as const,
      reason: "No ingredient match",
      matched: null,
      matchedIngredient: null,
      candidates: [],
    };
  }
  if (candidates.length > 1 && candidates[0].score === candidates[1].score) {
    return {
      status: "ambiguous" as const,
      reason: "Multiple close ingredient matches",
      matched: null,
      matchedIngredient: null,
      candidates: candidates.slice(0, 5).map((c) => ({ id: c.ing.id, name: c.ing.name, score: c.score })),
    };
  }

  const matched = candidates[0].ing;
  return {
    status: "matched" as const,
    reason: "Matched by name",
    matched,
    matchedIngredient: matched,
    candidates: candidates.slice(0, 5).map((c) => ({ id: c.ing.id, name: c.ing.name, score: c.score })),
  };
}

export function computeSupplierMarginImpact(input: {
  proposedChanges: Array<{
    ingredientId: string;
    ingredientName: string;
    unit: string;
    oldUnitCost: number;
    newUnitCost: number;
    supplierName: string;
  }>;
  recipes: MarginImpactInputRecipe[];
  events: MarginImpactInputEvent[];
  alertRules: AlertRuleConfig;
}): SupplierMarginImpactSummary {
  const changeByIngredient = new Map(input.proposedChanges.map((c) => [c.ingredientId, c]));
  let estimatedCostDelta = 0;

  const recipeDeltaById = new Map<string, number>();
  for (const rec of input.recipes) {
    let delta = 0;
    for (const ri of rec.ingredients) {
      const change = changeByIngredient.get(ri.ingredientId);
      if (!change) continue;
      const qtyConv = convertUnitQuantity(ri.quantity, ri.unit || ri.defaultUnit, ri.defaultUnit);
      const q = qtyConv.ok ? qtyConv.quantity : ri.quantity;
      delta += q * (change.newUnitCost - change.oldUnitCost);
    }
    recipeDeltaById.set(rec.id, roundMoney(delta));
  }

  const draftQuotesNeedingReview: SupplierMarginImpactSummary["draftQuotesNeedingReview"] = [];
  const confirmedEventsImpact: SupplierMarginImpactSummary["confirmedEventsImpact"] = [];
  const projectedAlerts: SupplierMarginImpactSummary["projectedAlerts"] = [];

  for (const ev of input.events) {
    const foodDelta = ev.recipes.reduce((acc, er) => {
      const recipe = input.recipes.find((r) => r.id === er.recipeId);
      const recDelta = recipeDeltaById.get(er.recipeId) || 0;
      if (!recipe) return acc + recDelta;
      const scale = (er.plannedServings || ev.guestCount || 1) / Math.max(1, recipe.servings);
      return acc + recDelta * scale;
    }, 0);
    const eventDelta = roundMoney(foodDelta);
    if (Math.abs(eventDelta) > 0.001) estimatedCostDelta += eventDelta;

    for (const q of ev.quotes) {
      const oldCost =
        Number(q.internalCostSnapshot?.totalInternalCost) ||
        roundMoney(Math.max(0, q.subtotalExclGst * (1 - ev.budgetPercentage / 100)));
      const projectedCost = roundMoney(oldCost + eventDelta);
      const oldMarginAmount = roundMoney(q.subtotalExclGst - oldCost);
      const projectedMarginAmount = roundMoney(q.subtotalExclGst - projectedCost);
      const oldMarginPct = q.subtotalExclGst > 0 ? roundMoney((oldMarginAmount / q.subtotalExclGst) * 100) : 0;
      const projectedMarginPct =
        q.subtotalExclGst > 0 ? roundMoney((projectedMarginAmount / q.subtotalExclGst) * 100) : 0;
      const marginDeltaPct = roundMoney(projectedMarginPct - oldMarginPct);

      if (q.status === "draft" || q.status === "issued") {
        const needsReview = Math.abs(eventDelta) > 0.01 || projectedMarginPct < input.alertRules.minMarginPctThreshold;
        draftQuotesNeedingReview.push({
          quoteId: q.id,
          quoteNumber: q.quoteNumber,
          version: q.version,
          status: q.status,
          eventId: ev.id,
          eventName: ev.name,
          eventDate: ev.eventDate,
          guestCount: ev.guestCount,
          clientName: q.clientName,
          quotedSubtotalExclGst: roundMoney(q.subtotalExclGst),
          oldInternalCost: oldCost,
          projectedInternalCost: projectedCost,
          costDelta: eventDelta,
          oldMarginAmount,
          projectedMarginAmount,
          oldMarginPct,
          projectedMarginPct,
          marginDeltaPct,
          needsReview,
          reviewReason: needsReview ? "Projected cost/margin changed from supplier pricing updates." : "No review needed",
        });
      }

      if (q.status === "accepted") {
        confirmedEventsImpact.push({
          eventId: ev.id,
          eventName: ev.name,
          eventDate: ev.eventDate,
          eventStatus: ev.status,
          guestCount: ev.guestCount,
          clientName: q.clientName,
          quoteId: q.id,
          quoteNumber: q.quoteNumber,
          quoteVersion: q.version,
          acceptedAt: q.acceptedAt || null,
          acceptedByName: q.acceptedByName || null,
          lockedQuoteTotalExclGst: roundMoney(q.subtotalExclGst),
          lockedQuoteTotalInclGst: roundMoney(q.totalInclGst),
          originalInternalCost: oldCost,
          originalProfitAmount: oldMarginAmount,
          originalMarginPct: oldMarginPct,
          projectedInternalCost: projectedCost,
          projectedProfitAmount: projectedMarginAmount,
          projectedMarginPct,
          costDelta: eventDelta,
          marginDeltaAmount: roundMoney(projectedMarginAmount - oldMarginAmount),
          marginDeltaPct,
          acceptedPriceIntact: true,
          originalSnapshotIntact: true,
          needsReview:
            projectedMarginPct < input.alertRules.minMarginPctThreshold ||
            Math.abs(marginDeltaPct) >= input.alertRules.marginDropPctThreshold,
        });
      }
    }
  }

  for (const c of input.proposedChanges) {
    const deltaPct = c.oldUnitCost > 0 ? roundMoney(((c.newUnitCost - c.oldUnitCost) / c.oldUnitCost) * 100) : 100;
    if (deltaPct >= input.alertRules.priceIncreasePctThreshold) {
      projectedAlerts.push({
        ingredientId: c.ingredientId,
        ingredientName: c.ingredientName,
        supplierName: c.supplierName,
        alertType: "price_increase",
        severity: deltaPct >= input.alertRules.criticalIncreasePctThreshold ? "critical" : "warning",
        title: `${c.ingredientName} supplier price increased`,
        detail: `Unit cost increased by ${deltaPct.toFixed(2)}%.`,
        oldValue: roundPrice4(c.oldUnitCost),
        newValue: roundPrice4(c.newUnitCost),
        deltaPct,
        affectedDraftQuoteIds: draftQuotesNeedingReview.map((q) => q.quoteId),
        affectedConfirmedEventIds: confirmedEventsImpact.map((e) => e.eventId),
      });
    } else if (deltaPct < 0 && input.alertRules.alertOnDecrease) {
      projectedAlerts.push({
        ingredientId: c.ingredientId,
        ingredientName: c.ingredientName,
        supplierName: c.supplierName,
        alertType: "price_decrease",
        severity: "warning",
        title: `${c.ingredientName} supplier price decreased`,
        detail: `Unit cost decreased by ${Math.abs(deltaPct).toFixed(2)}%.`,
        oldValue: roundPrice4(c.oldUnitCost),
        newValue: roundPrice4(c.newUnitCost),
        deltaPct,
        affectedDraftQuoteIds: draftQuotesNeedingReview.map((q) => q.quoteId),
        affectedConfirmedEventIds: confirmedEventsImpact.map((e) => e.eventId),
      });
    }
  }

  return {
    proposedChangesCount: input.proposedChanges.length,
    estimatedCostDelta: roundMoney(estimatedCostDelta),
    draftQuotesNeedingReview,
    confirmedEventsImpact,
    projectedAlerts,
  };
}
