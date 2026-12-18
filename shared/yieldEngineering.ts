/**
 * Shared EP/AP yield engineering math and validation.
 * Used by Tools UI and server persistence (results recalculated on save).
 */

export type YieldSource = "measured" | "estimated";
export type CostEntryMode = "total" | "per_kg";
export type WeightUnit = "g" | "kg";

export interface YieldInput {
  ingredientName: string;
  preparationLabel?: string | null;
  purchasedWeight: number;
  purchasedWeightUnit: WeightUnit;
  costMode: CostEntryMode;
  /** Total purchase price when costMode=total; price per kg when costMode=per_kg */
  costValue: number;
  currency?: string;
  yieldMode: YieldSource;
  /** Usable weight when measured; ignored when estimated */
  usableWeight?: number | null;
  usableWeightUnit?: WeightUnit;
  /** Yield % 0–100 when estimated */
  yieldPercent?: number | null;
  portionSizeGrams?: number | null;
  batchDate?: string | Date | null;
}

export interface YieldComputation {
  purchasedWeightG: number;
  purchasedWeightKg: number;
  usableWeightG: number;
  usableWeightKg: number;
  lossWeightG: number;
  lossWeightKg: number;
  yieldPercent: number;
  lossPercent: number;
  purchaseCost: number;
  currency: string;
  costPerUsableKg: number | null;
  portionCost: number | null;
  portionSizeGrams: number | null;
  zeroUsable: boolean;
  yieldSource: YieldSource;
}

export interface YieldValidationError {
  error: string;
  field?: string;
}

function toGrams(weight: number, unit: WeightUnit): number {
  return unit === "kg" ? weight * 1000 : weight;
}

export function computeYield(input: YieldInput): YieldComputation | YieldValidationError {
  const name = (input.ingredientName || "").trim();
  if (!name) return { error: "Ingredient name is required.", field: "ingredientName" };

  if (!Number.isFinite(input.purchasedWeight) || input.purchasedWeight <= 0) {
    return { error: "Purchased weight must be greater than zero.", field: "purchasedWeight" };
  }

  if (!Number.isFinite(input.costValue) || input.costValue < 0) {
    return { error: "Cost must be zero or a positive number.", field: "costValue" };
  }

  const purchasedWeightG = toGrams(input.purchasedWeight, input.purchasedWeightUnit);
  const purchasedWeightKg = purchasedWeightG / 1000;
  const purchaseCost =
    input.costMode === "per_kg" ? input.costValue * purchasedWeightKg : input.costValue;
  const currency = input.currency || "NZD";

  let usableWeightG: number;
  let yieldPercent: number;

  if (input.yieldMode === "measured") {
    if (
      input.usableWeight == null ||
      !Number.isFinite(input.usableWeight) ||
      input.usableWeight < 0
    ) {
      return { error: "Enter measured usable weight (0 or greater).", field: "usableWeight" };
    }
    usableWeightG = toGrams(input.usableWeight, input.usableWeightUnit || "kg");
    if (usableWeightG > purchasedWeightG) {
      return {
        error: "Usable weight cannot exceed purchased weight.",
        field: "usableWeight",
      };
    }
    yieldPercent = purchasedWeightG > 0 ? (usableWeightG / purchasedWeightG) * 100 : 0;
  } else {
    if (
      input.yieldPercent == null ||
      !Number.isFinite(input.yieldPercent) ||
      input.yieldPercent < 0 ||
      input.yieldPercent > 100
    ) {
      return {
        error: "Estimated yield % must be between 0 and 100.",
        field: "yieldPercent",
      };
    }
    yieldPercent = input.yieldPercent;
    usableWeightG = purchasedWeightG * (yieldPercent / 100);
  }

  const lossWeightG = purchasedWeightG - usableWeightG;
  const lossPercent = purchasedWeightG > 0 ? (lossWeightG / purchasedWeightG) * 100 : 0;
  const zeroUsable = usableWeightG <= 0;
  const costPerUsableKg = zeroUsable ? null : purchaseCost / (usableWeightG / 1000);

  let portionSizeGrams: number | null = null;
  let portionCost: number | null = null;
  if (
    input.portionSizeGrams != null &&
    Number.isFinite(input.portionSizeGrams) &&
    input.portionSizeGrams > 0
  ) {
    portionSizeGrams = input.portionSizeGrams;
    portionCost =
      costPerUsableKg == null ? null : (portionSizeGrams / 1000) * costPerUsableKg;
  }

  return {
    purchasedWeightG,
    purchasedWeightKg,
    usableWeightG,
    usableWeightKg: usableWeightG / 1000,
    lossWeightG,
    lossWeightKg: lossWeightG / 1000,
    yieldPercent,
    lossPercent,
    purchaseCost,
    currency,
    costPerUsableKg,
    portionCost,
    portionSizeGrams,
    zeroUsable,
    yieldSource: input.yieldMode,
  };
}

export function aggregateMeasuredYields(
  rows: Array<{
    purchasedWeightG: number;
    usableWeightG: number;
    purchaseCost: number;
    currency: string;
  }>
): {
  totalPurchasedG: number;
  totalUsableG: number;
  totalPurchaseCost: number;
  aggregateYieldPercent: number | null;
  aggregateEdibleCostPerKg: number | null;
  currency: string | null;
  currencyMismatch: boolean;
} {
  if (!rows.length) {
    return {
      totalPurchasedG: 0,
      totalUsableG: 0,
      totalPurchaseCost: 0,
      aggregateYieldPercent: null,
      aggregateEdibleCostPerKg: null,
      currency: null,
      currencyMismatch: false,
    };
  }

  const currencies = new Set(rows.map((r) => r.currency || "NZD"));
  const currencyMismatch = currencies.size > 1;
  const currency = currencyMismatch ? null : [...currencies][0];

  const totalPurchasedG = rows.reduce((s, r) => s + r.purchasedWeightG, 0);
  const totalUsableG = rows.reduce((s, r) => s + r.usableWeightG, 0);
  const totalPurchaseCost = rows.reduce((s, r) => s + r.purchaseCost, 0);

  return {
    totalPurchasedG,
    totalUsableG,
    totalPurchaseCost,
    aggregateYieldPercent:
      totalPurchasedG > 0 ? (totalUsableG / totalPurchasedG) * 100 : null,
    aggregateEdibleCostPerKg:
      !currencyMismatch && totalUsableG > 0
        ? totalPurchaseCost / (totalUsableG / 1000)
        : null,
    currency,
    currencyMismatch,
  };
}

export function yieldHistoryCsv(
  rows: Array<{
    ingredientName: string;
    preparationLabel?: string | null;
    batchDate: string;
    yieldSource: string;
    purchasedWeightG: number;
    usableWeightG: number;
    yieldPercent: number;
    lossPercent: number;
    purchaseCost: number;
    currency: string;
    costPerUsableKg: number | null;
    portionCost: number | null;
  }>
): string {
  const header = [
    "ingredient",
    "preparation",
    "batch_date",
    "yield_source",
    "purchased_weight_g",
    "usable_weight_g",
    "yield_percent",
    "loss_percent",
    "purchase_cost",
    "currency",
    "edible_cost_per_kg",
    "portion_cost",
  ];

  const escape = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };

  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        escape(r.ingredientName),
        escape(r.preparationLabel ?? ""),
        escape(r.batchDate),
        escape(r.yieldSource),
        escape(r.purchasedWeightG),
        escape(r.usableWeightG),
        escape(Number(r.yieldPercent.toFixed(4))),
        escape(Number(r.lossPercent.toFixed(4))),
        escape(r.purchaseCost),
        escape(r.currency),
        escape(r.costPerUsableKg == null ? "" : Number(r.costPerUsableKg.toFixed(6))),
        escape(r.portionCost == null ? "" : Number(r.portionCost.toFixed(6))),
      ].join(",")
    );
  }
  return lines.join("\n");
}
