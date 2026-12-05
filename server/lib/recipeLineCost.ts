import {
  UNIT_CONVERSIONS,
  WEIGHT_UNITS,
  VOLUME_UNITS,
  canConvertBetween,
  convertFromBaseUnit,
  convertToBaseUnit,
  normalizeUnit,
} from "./measurementUnits.js";

export type ConversionStatus =
  | "ok"
  | "incompatible_units"
  | "unsupported_unit"
  | "missing_price"
  | "missing_price_unit"
  | "invalid_quantity"
  | "ambiguous_price_unit";

export type IngredientLineCostInput = {
  quantity: number;
  recipeUnit: string;
  unitPrice: number;
  priceUnit: string;
  /** When set, allows volume ↔ weight conversion using g/ml density. */
  densityGramsPerMl?: number | null;
  /** Treat unitPrice === 0 as intentionally free (rare). Default: unpriced. */
  explicitZeroCost?: boolean;
};

export type IngredientLineCostResult = {
  originalQuantity: number;
  originalUnit: string;
  convertedQuantityInPriceUnit: number | null;
  priceUnit: string;
  unitPrice: number;
  lineCost: number | null;
  priced: boolean;
  conversionStatus: ConversionStatus;
  warning: string | null;
};

function isCountUnit(unit: string): boolean {
  const u = normalizeUnit(unit);
  return u === "pcs" || u === "piece" || u === "pieces" || u === "each" || u === "whole" || u === "item" || u === "items";
}

function baseFamily(baseUnit: string): "weight" | "volume" | "count" | "unknown" {
  if (baseUnit === "g") return "weight";
  if (baseUnit === "ml") return "volume";
  if (baseUnit === "pcs") return "count";
  return "unknown";
}

function unitFamily(unit: string): "weight" | "volume" | "count" | "unknown" {
  const n = normalizeUnit(unit);
  if (WEIGHT_UNITS.has(n)) return "weight";
  if (VOLUME_UNITS.has(n)) return "volume";
  if (isCountUnit(n)) return "count";
  if (UNIT_CONVERSIONS[n]) return "unknown";
  return "unknown";
}

function quantityInPriceUnit(params: {
  quantity: number;
  recipeUnit: string;
  priceUnit: string;
  densityGramsPerMl?: number | null;
}): { value: number | null; status: ConversionStatus; warning: string | null } {
  const recipeUnitNorm = normalizeUnit(params.recipeUnit || "");
  const priceUnitNorm = normalizeUnit(params.priceUnit || "");

  if (!priceUnitNorm) {
    return { value: null, status: "missing_price_unit", warning: "Ingredient pricing unit is not set." };
  }
  if (!recipeUnitNorm) {
    return { value: null, status: "unsupported_unit", warning: "Recipe line unit is missing." };
  }

  if (recipeUnitNorm === priceUnitNorm) {
    return { value: params.quantity, status: "ok", warning: null };
  }

  const recipeKnown = Boolean(UNIT_CONVERSIONS[recipeUnitNorm]) || isCountUnit(recipeUnitNorm);
  const priceKnown = Boolean(UNIT_CONVERSIONS[priceUnitNorm]) || isCountUnit(priceUnitNorm);

  if (!recipeKnown || !priceKnown) {
    return {
      value: null,
      status: "ambiguous_price_unit",
      warning: `Cannot convert between "${params.recipeUnit}" and "${params.priceUnit}" without a defined unit or pack basis.`,
    };
  }

  const fromBase = convertToBaseUnit(params.quantity, params.recipeUnit);
  const toBase = convertToBaseUnit(1, params.priceUnit);

  if (canConvertBetween(fromBase.baseUnit, toBase.baseUnit)) {
    const qtyInPriceUnits = convertFromBaseUnit(fromBase.quantity, fromBase.baseUnit, params.priceUnit);
    return { value: qtyInPriceUnits, status: "ok", warning: null };
  }

  const density = params.densityGramsPerMl;
  const recipeFam = unitFamily(params.recipeUnit);
  const priceFam = unitFamily(params.priceUnit);

  if (
    density != null &&
    Number.isFinite(density) &&
    density > 0 &&
    ((recipeFam === "weight" && priceFam === "volume") || (recipeFam === "volume" && priceFam === "weight"))
  ) {
    let grams: number;
    if (recipeFam === "weight") {
      grams = convertToBaseUnit(params.quantity, params.recipeUnit).quantity;
    } else {
      const ml = convertToBaseUnit(params.quantity, params.recipeUnit).quantity;
      grams = ml * density;
    }

    let priceUnitGramsOrMl: number;
    if (priceFam === "weight") {
      priceUnitGramsOrMl = convertToBaseUnit(1, params.priceUnit).quantity;
      const qtyInPriceUnits = grams / priceUnitGramsOrMl;
      return { value: qtyInPriceUnits, status: "ok", warning: null };
    }
    const ml = grams / density;
    const mlPerPriceUnit = convertToBaseUnit(1, params.priceUnit).quantity;
    return { value: ml / mlPerPriceUnit, status: "ok", warning: null };
  }

  if (baseFamily(fromBase.baseUnit) !== "unknown" && baseFamily(toBase.baseUnit) !== "unknown") {
    return {
      value: null,
      status: "incompatible_units",
      warning: `Recipe unit "${params.recipeUnit}" cannot be converted to pricing unit "${params.priceUnit}".`,
    };
  }

  return {
    value: null,
    status: "unsupported_unit",
    warning: `Unsupported unit conversion: "${params.recipeUnit}" to "${params.priceUnit}".`,
  };
}

/**
 * Computes line cost with unit conversion. Preserves full precision until callers round for display.
 */
export function computeIngredientLineCost(input: IngredientLineCostInput): IngredientLineCostResult {
  const originalQuantity = input.quantity;
  const originalUnit = String(input.recipeUnit || "").trim();
  const priceUnit = String(input.priceUnit || "").trim();
  const unitPrice = Number(input.unitPrice);

  if (!Number.isFinite(originalQuantity) || originalQuantity < 0) {
    return {
      originalQuantity,
      originalUnit,
      convertedQuantityInPriceUnit: null,
      priceUnit,
      unitPrice,
      lineCost: null,
      priced: false,
      conversionStatus: "invalid_quantity",
      warning: "Ingredient quantity is invalid.",
    };
  }

  if (!Number.isFinite(unitPrice)) {
    return {
      originalQuantity,
      originalUnit,
      convertedQuantityInPriceUnit: null,
      priceUnit,
      unitPrice: NaN,
      lineCost: null,
      priced: false,
      conversionStatus: "missing_price",
      warning: "Ingredient unit price is missing.",
    };
  }

  if (unitPrice === 0 && !input.explicitZeroCost) {
    return {
      originalQuantity,
      originalUnit,
      convertedQuantityInPriceUnit: null,
      priceUnit,
      unitPrice: 0,
      lineCost: null,
      priced: false,
      conversionStatus: "missing_price",
      warning: "Ingredient has no supplier price on record.",
    };
  }

  if (unitPrice < 0) {
    return {
      originalQuantity,
      originalUnit,
      convertedQuantityInPriceUnit: null,
      priceUnit,
      unitPrice,
      lineCost: null,
      priced: false,
      conversionStatus: "missing_price",
      warning: "Ingredient unit price is invalid.",
    };
  }

  const converted = quantityInPriceUnit({
    quantity: originalQuantity,
    recipeUnit: originalUnit,
    priceUnit,
    densityGramsPerMl: input.densityGramsPerMl,
  });

  if (converted.value == null || converted.status !== "ok") {
    return {
      originalQuantity,
      originalUnit,
      convertedQuantityInPriceUnit: null,
      priceUnit,
      unitPrice,
      lineCost: null,
      priced: true,
      conversionStatus: converted.status,
      warning: converted.warning,
    };
  }

  const lineCost = converted.value * unitPrice;

  return {
    originalQuantity,
    originalUnit,
    convertedQuantityInPriceUnit: converted.value,
    priceUnit,
    unitPrice,
    lineCost,
    priced: true,
    conversionStatus: "ok",
    warning: null,
  };
}

export type RecipeCostIntegritySummary = {
  costingComplete: boolean;
  knownSubtotal: number;
  pricedIngredientCount: number;
  unpricedIngredientCount: number;
  conversionErrorCount: number;
  costingStatus: "complete" | "partial" | "incomplete";
};

export function summarizeLineCostResults(
  lines: Array<Pick<IngredientLineCostResult, "lineCost" | "priced" | "conversionStatus">>
): RecipeCostIntegritySummary {
  let knownSubtotal = 0;
  let pricedIngredientCount = 0;
  let unpricedIngredientCount = 0;
  let conversionErrorCount = 0;

  for (const line of lines) {
    const conversionFailed =
      line.priced && line.conversionStatus !== "ok" && line.conversionStatus !== "missing_price";
    const unpriced = !line.priced || line.conversionStatus === "missing_price";

    if (conversionFailed) {
      conversionErrorCount += 1;
    }
    if (unpriced && !conversionFailed) {
      unpricedIngredientCount += 1;
    }
    if (line.priced && line.conversionStatus === "ok" && line.lineCost != null) {
      pricedIngredientCount += 1;
      knownSubtotal += line.lineCost;
    }
  }

  const totalLines = lines.length;
  const costingComplete =
    totalLines > 0 &&
    unpricedIngredientCount === 0 &&
    conversionErrorCount === 0 &&
    pricedIngredientCount === totalLines;

  let costingStatus: RecipeCostIntegritySummary["costingStatus"] = "complete";
  if (totalLines === 0 || pricedIngredientCount === 0) {
    costingStatus = "incomplete";
  } else if (!costingComplete) {
    costingStatus = "partial";
  }

  return {
    costingComplete,
    knownSubtotal,
    pricedIngredientCount,
    unpricedIngredientCount,
    conversionErrorCount,
    costingStatus,
  };
}

/** Round to cents for display / API currency fields only. */
export function roundMoney2(value: number): number {
  return Math.round(value * 100) / 100;
}