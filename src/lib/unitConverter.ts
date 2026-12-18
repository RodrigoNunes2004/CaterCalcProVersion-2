/**
 * Culinary unit conversion and purchase costing.
 *
 * Cup definition: US customary cup = 240 ml (labeled in UI when used).
 * Mass↔volume and count↔mass/volume require an explicit ingredient factor
 * (auto-suggested when known, but required before costing).
 */

export const CUP_DEFINITION_ML = 240;
export const CUP_DEFINITION_LABEL = "US cup = 240 ml";

export type UnitKind = "mass" | "volume" | "count";

export interface IngredientDensity {
  name: string;
  /** Grams per cup when unit is g/cup; g/ml when unit is g/ml */
  density: number;
  unit: "g/ml" | "g/cup";
}

export interface ConversionFactorInput {
  /** Grams per cup, grams per each, ml per each, etc. */
  value: number;
  /** How the factor is expressed */
  basis: "g_per_cup" | "g_per_ml" | "g_per_each" | "ml_per_each";
}

export interface ConversionError {
  error: string;
  suggestion?: string;
  code?:
    | "missing_fields"
    | "invalid_number"
    | "incompatible_units"
    | "missing_factor"
    | "zero_quantity";
}

export interface PurchaseCostResult {
  targetQuantity: number;
  targetUnit: string;
  /** Target quantity expressed in shared base unit (g, ml, or each). */
  targetBaseQuantity: number;
  purchaseBaseQuantity: number;
  baseUnit: "g" | "ml" | "each";
  pricePerBaseUnit: number;
  targetPrice: number;
  conversionSummary: string;
  factorUsed?: {
    label: string;
    value: number;
    unit: string;
    cupDefinition?: string;
  };
  /** Human-scale unit price, e.g. NZ$5.399/kg */
  unitPriceDisplay: { amount: number; perUnit: string };
  currency: "NZD";
}

export interface QuantityConvertResult {
  quantity: number;
  unit: string;
  baseQuantity: number;
  baseUnit: "g" | "ml" | "each";
  conversionSummary: string;
  factorUsed?: PurchaseCostResult["factorUsed"];
}

export interface PurchaseHandoff {
  ingredientName: string;
  purchasedWeightKg: number;
  purchasedWeightG: number;
  purchaseCost: number;
  currency: "NZD";
}

export interface RatioPart {
  name: string;
  parts: number;
}

export interface RatioResult {
  basis: "volume" | "weight";
  basisUnit: string;
  amounts: Array<{ name: string; parts: number; amount: number; unit: string }>;
  total: number;
}

const MASS_TO_G: Record<string, number> = {
  kg: 1000,
  g: 1,
  lb: 453.592,
  lbs: 453.592,
  oz: 28.3495,
};

const VOLUME_TO_ML: Record<string, number> = {
  L: 1000,
  l: 1000,
  ml: 1,
  cup: CUP_DEFINITION_ML,
  cups: CUP_DEFINITION_ML,
  tbsp: 15,
  tsp: 5,
  "fl oz": 29.5735,
  pint: 473.176,
  quart: 946.353,
  gallon: 3785.41,
};

const COUNT_UNITS = new Set(["each", "piece", "item", "pieces", "whole"]);

/** Known culinary factors used to suggest g/cup or g/ml. */
export const INGREDIENT_DENSITIES: IngredientDensity[] = [
  { name: "flour", density: 120, unit: "g/cup" },
  { name: "all-purpose flour", density: 120, unit: "g/cup" },
  { name: "bread flour", density: 136, unit: "g/cup" },
  { name: "cake flour", density: 100, unit: "g/cup" },
  { name: "whole wheat flour", density: 120, unit: "g/cup" },
  { name: "rice", density: 185, unit: "g/cup" },
  { name: "brown rice", density: 195, unit: "g/cup" },
  { name: "oats", density: 80, unit: "g/cup" },
  { name: "quinoa", density: 170, unit: "g/cup" },
  { name: "sugar", density: 200, unit: "g/cup" },
  { name: "brown sugar", density: 220, unit: "g/cup" },
  { name: "powdered sugar", density: 120, unit: "g/cup" },
  { name: "water", density: 1, unit: "g/ml" },
  { name: "milk", density: 1.03, unit: "g/ml" },
  { name: "cream", density: 1.01, unit: "g/ml" },
  { name: "oil", density: 0.92, unit: "g/ml" },
  { name: "olive oil", density: 0.92, unit: "g/ml" },
  { name: "vegetable oil", density: 0.92, unit: "g/ml" },
  { name: "honey", density: 1.4, unit: "g/ml" },
  { name: "maple syrup", density: 1.33, unit: "g/ml" },
  { name: "vinegar", density: 1.01, unit: "g/ml" },
  { name: "butter", density: 227, unit: "g/cup" },
  { name: "salt", density: 292, unit: "g/cup" },
  { name: "onions", density: 160, unit: "g/cup" },
  { name: "carrots", density: 128, unit: "g/cup" },
  { name: "potatoes", density: 150, unit: "g/cup" },
  { name: "tomatoes", density: 180, unit: "g/cup" },
];

function normalizeUnit(unit: string): string {
  return unit.trim();
}

export function getUnitKind(unit: string): UnitKind | null {
  const u = normalizeUnit(unit);
  if (MASS_TO_G[u] != null || MASS_TO_G[u.toLowerCase()] != null) return "mass";
  if (VOLUME_TO_ML[u] != null || VOLUME_TO_ML[u.toLowerCase()] != null) return "volume";
  if (COUNT_UNITS.has(u.toLowerCase())) return "count";
  return null;
}

function massFactor(unit: string): number | null {
  const u = normalizeUnit(unit);
  return MASS_TO_G[u] ?? MASS_TO_G[u.toLowerCase()] ?? null;
}

function volumeFactor(unit: string): number | null {
  const u = normalizeUnit(unit);
  return VOLUME_TO_ML[u] ?? VOLUME_TO_ML[u.toLowerCase()] ?? null;
}

export function findIngredientDensity(ingredientName: string): IngredientDensity | null {
  const searchName = ingredientName.toLowerCase().trim();
  if (!searchName) return null;
  const exact = INGREDIENT_DENSITIES.find((d) => d.name === searchName);
  if (exact) return exact;
  return (
    INGREDIENT_DENSITIES.find(
      (d) => searchName.includes(d.name) || d.name.includes(searchName)
    ) ?? null
  );
}

/** Suggest a factor for mass↔volume based on known densities (does not auto-apply silently in costing). */
export function suggestConversionFactor(
  ingredientName: string,
  fromUnit: string,
  toUnit: string
): ConversionFactorInput | null {
  const fromKind = getUnitKind(fromUnit);
  const toKind = getUnitKind(toUnit);
  if (!fromKind || !toKind) return null;
  if (fromKind === toKind) return null;

  const density = findIngredientDensity(ingredientName);
  if (!density) return null;

  if (
    (fromKind === "mass" && toKind === "volume") ||
    (fromKind === "volume" && toKind === "mass")
  ) {
    if (density.unit === "g/cup") {
      return { value: density.density, basis: "g_per_cup" };
    }
    return { value: density.density, basis: "g_per_ml" };
  }

  if (fromKind === "count" || toKind === "count") {
    // No reliable default for count conversions
    return null;
  }
  return null;
}

function parsePositiveNumber(value: number, allowZero = false): ConversionError | null {
  if (!Number.isFinite(value)) {
    return { error: "Enter valid numeric quantities.", code: "invalid_number" };
  }
  if (allowZero ? value < 0 : value <= 0) {
    return {
      error: allowZero ? "Quantities cannot be negative." : "Quantities must be greater than zero.",
      code: "zero_quantity",
    };
  }
  return null;
}

/**
 * Convert a quantity into a shared base, optionally using an ingredient factor
 * when crossing mass/volume/count.
 */
export function convertQuantityToBase(
  quantity: number,
  unit: string,
  targetKind: UnitKind,
  factor?: ConversionFactorInput | null
): { quantity: number; baseUnit: "g" | "ml" | "each" } | ConversionError {
  const kind = getUnitKind(unit);
  if (!kind) {
    return { error: `Unknown unit "${unit}".`, code: "incompatible_units" };
  }

  if (kind === targetKind) {
    if (targetKind === "mass") {
      const f = massFactor(unit);
      if (f == null) return { error: `Unknown mass unit "${unit}".`, code: "incompatible_units" };
      return { quantity: quantity * f, baseUnit: "g" };
    }
    if (targetKind === "volume") {
      const f = volumeFactor(unit);
      if (f == null) return { error: `Unknown volume unit "${unit}".`, code: "incompatible_units" };
      return { quantity: quantity * f, baseUnit: "ml" };
    }
    return { quantity, baseUnit: "each" };
  }

  if (!factor || !Number.isFinite(factor.value) || factor.value <= 0) {
    return {
      error:
        "Mass and volume (or count) conversions need an ingredient-specific factor, such as grams per cup.",
      suggestion: `Enter a factor and confirm cup size (${CUP_DEFINITION_LABEL}) when using cups.`,
      code: "missing_factor",
    };
  }

  // Convert source → grams or ml using factor, then to targetKind base
  if (kind === "volume" && targetKind === "mass") {
    const ml = quantity * (volumeFactor(unit) ?? 0);
    if (!ml && volumeFactor(unit) == null) {
      return { error: `Unknown volume unit "${unit}".`, code: "incompatible_units" };
    }
    let grams: number;
    if (factor.basis === "g_per_cup") {
      const cups = ml / CUP_DEFINITION_ML;
      grams = cups * factor.value;
    } else if (factor.basis === "g_per_ml") {
      grams = ml * factor.value;
    } else {
      return {
        error: "Use grams per cup or grams per ml for volume-to-weight conversion.",
        code: "missing_factor",
      };
    }
    return { quantity: grams, baseUnit: "g" };
  }

  if (kind === "mass" && targetKind === "volume") {
    const grams = quantity * (massFactor(unit) ?? 0);
    if (massFactor(unit) == null) {
      return { error: `Unknown mass unit "${unit}".`, code: "incompatible_units" };
    }
    let ml: number;
    if (factor.basis === "g_per_cup") {
      const cups = grams / factor.value;
      ml = cups * CUP_DEFINITION_ML;
    } else if (factor.basis === "g_per_ml") {
      ml = grams / factor.value;
    } else {
      return {
        error: "Use grams per cup or grams per ml for weight-to-volume conversion.",
        code: "missing_factor",
      };
    }
    return { quantity: ml, baseUnit: "ml" };
  }

  if (kind === "count" && targetKind === "mass") {
    if (factor.basis !== "g_per_each") {
      return {
        error: "Count-to-weight conversion needs grams per each/piece.",
        code: "missing_factor",
      };
    }
    return { quantity: quantity * factor.value, baseUnit: "g" };
  }

  if (kind === "mass" && targetKind === "count") {
    if (factor.basis !== "g_per_each") {
      return {
        error: "Weight-to-count conversion needs grams per each/piece.",
        code: "missing_factor",
      };
    }
    return { quantity: (quantity * (massFactor(unit) ?? 1)) / factor.value, baseUnit: "each" };
  }

  if (kind === "count" && targetKind === "volume") {
    if (factor.basis !== "ml_per_each") {
      return {
        error: "Count-to-volume conversion needs millilitres per each/piece.",
        code: "missing_factor",
      };
    }
    return { quantity: quantity * factor.value, baseUnit: "ml" };
  }

  if (kind === "volume" && targetKind === "count") {
    if (factor.basis !== "ml_per_each") {
      return {
        error: "Volume-to-count conversion needs millilitres per each/piece.",
        code: "missing_factor",
      };
    }
    const ml = quantity * (volumeFactor(unit) ?? 1);
    return { quantity: ml / factor.value, baseUnit: "each" };
  }

  return {
    error: `Cannot convert from ${unit} to ${targetKind}.`,
    code: "incompatible_units",
  };
}

function chooseSharedKind(fromUnit: string, toUnit: string): UnitKind | ConversionError {
  const fromKind = getUnitKind(fromUnit);
  const toKind = getUnitKind(toUnit);
  if (!fromKind || !toKind) {
    return {
      error: `Unsupported unit pair (${fromUnit} → ${toUnit}).`,
      code: "incompatible_units",
    };
  }
  if (fromKind === toKind) return fromKind;
  // Prefer mass when crossing mass↔volume (costing is usually by weight)
  if (
    (fromKind === "mass" && toKind === "volume") ||
    (fromKind === "volume" && toKind === "mass")
  ) {
    return "mass";
  }
  if (fromKind === "count" || toKind === "count") {
    if (fromKind === "mass" || toKind === "mass") return "mass";
    return "volume";
  }
  return fromKind;
}

function factorLabel(factor: ConversionFactorInput): PurchaseCostResult["factorUsed"] {
  const map = {
    g_per_cup: { label: "Ingredient factor", unit: "g/cup", cupDefinition: CUP_DEFINITION_LABEL },
    g_per_ml: { label: "Ingredient density", unit: "g/ml" },
    g_per_each: { label: "Weight per piece", unit: "g/each" },
    ml_per_each: { label: "Volume per piece", unit: "ml/each" },
  } as const;
  const meta = map[factor.basis];
  return {
    label: meta.label,
    value: factor.value,
    unit: meta.unit,
    cupDefinition: "cupDefinition" in meta ? meta.cupDefinition : undefined,
  };
}

function formatSummary(
  targetQty: number,
  targetUnit: string,
  baseQty: number,
  baseUnit: string,
  factor?: PurchaseCostResult["factorUsed"]
): string {
  const base =
    baseUnit === "g" && baseQty >= 1000
      ? `${trimNum(baseQty / 1000)} kg`
      : `${trimNum(baseQty)} ${baseUnit}`;
  let summary = `${trimNum(targetQty)} ${targetUnit} = ${base}`;
  if (factor) {
    summary += ` using ${trimNum(factor.value)} ${factor.unit}`;
    if (factor.cupDefinition) summary += ` (${factor.cupDefinition})`;
  }
  return summary;
}

function trimNum(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const digits = abs >= 100 ? 2 : abs >= 1 ? 4 : 6;
  return Number(n.toFixed(digits)).toString();
}

export function pickUsefulUnitPrice(
  pricePerGram: number
): { amount: number; perUnit: string } {
  // Prefer per-kg when it reads cleanly; otherwise show per-g with more precision
  const perKg = pricePerGram * 1000;
  if (perKg >= 0.01) {
    return { amount: perKg, perUnit: "kg" };
  }
  return { amount: pricePerGram, perUnit: "g" };
}

/**
 * Convert purchase + target into a target cost.
 * purchasePrice is the total paid for the purchase quantity (zero is allowed).
 */
export function calculatePurchaseCost(input: {
  ingredientName: string;
  purchaseQuantity: number;
  purchaseUnit: string;
  purchasePrice: number;
  targetQuantity: number;
  targetUnit: string;
  factor?: ConversionFactorInput | null;
}): PurchaseCostResult | ConversionError {
  const {
    purchaseQuantity,
    purchaseUnit,
    purchasePrice,
    targetQuantity,
    targetUnit,
    factor,
  } = input;

  const pq = parsePositiveNumber(purchaseQuantity);
  if (pq) return pq;
  const tq = parsePositiveNumber(targetQuantity);
  if (tq) return tq;
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
    return { error: "Purchase price must be zero or a positive number.", code: "invalid_number" };
  }

  const shared = chooseSharedKind(purchaseUnit, targetUnit);
  if (typeof shared !== "string") return shared;

  const purchaseBase = convertQuantityToBase(purchaseQuantity, purchaseUnit, shared, factor);
  if ("error" in purchaseBase) return purchaseBase;
  const targetBase = convertQuantityToBase(targetQuantity, targetUnit, shared, factor);
  if ("error" in targetBase) return targetBase;

  if (purchaseBase.baseUnit !== targetBase.baseUnit) {
    return {
      error: "Purchase and target could not be expressed in the same base unit.",
      code: "incompatible_units",
    };
  }

  const pricePerBaseUnit = purchasePrice / purchaseBase.quantity;
  const targetPrice = targetBase.quantity * pricePerBaseUnit;
  const usedFactor =
    getUnitKind(purchaseUnit) !== getUnitKind(targetUnit) && factor
      ? factorLabel(factor)
      : undefined;

  const unitPriceDisplay =
    purchaseBase.baseUnit === "g"
      ? pickUsefulUnitPrice(pricePerBaseUnit)
      : purchaseBase.baseUnit === "ml"
        ? {
            amount: pricePerBaseUnit * 1000,
            perUnit: "L",
          }
        : { amount: pricePerBaseUnit, perUnit: "each" };

  return {
    targetQuantity,
    targetUnit,
    targetBaseQuantity: targetBase.quantity,
    purchaseBaseQuantity: purchaseBase.quantity,
    baseUnit: purchaseBase.baseUnit,
    pricePerBaseUnit,
    targetPrice,
    conversionSummary: formatSummary(
      targetQuantity,
      targetUnit,
      targetBase.quantity,
      targetBase.baseUnit,
      usedFactor
    ),
    factorUsed: usedFactor,
    unitPriceDisplay,
    currency: "NZD",
  };
}

/** Quantity-only conversion (no purchase price required). */
export function convertQuantityOnly(input: {
  ingredientName?: string;
  quantity: number;
  fromUnit: string;
  toUnit: string;
  factor?: ConversionFactorInput | null;
}): QuantityConvertResult | ConversionError {
  const { quantity, fromUnit, toUnit, factor } = input;
  const qErr = parsePositiveNumber(quantity);
  if (qErr) return qErr;

  const fromKind = getUnitKind(fromUnit);
  const toKind = getUnitKind(toUnit);
  if (!fromKind || !toKind) {
    return {
      error: `Unsupported unit pair (${fromUnit} → ${toUnit}).`,
      code: "incompatible_units",
    };
  }

  if (fromKind === toKind) {
    if (fromKind === "mass") {
      const g = quantity * (massFactor(fromUnit) ?? 0);
      const out = g / (massFactor(toUnit) ?? 1);
      return {
        quantity: out,
        unit: toUnit,
        baseQuantity: g,
        baseUnit: "g",
        conversionSummary: `${trimNum(quantity)} ${fromUnit} = ${trimNum(out)} ${toUnit}`,
      };
    }
    if (fromKind === "volume") {
      const ml = quantity * (volumeFactor(fromUnit) ?? 0);
      const out = ml / (volumeFactor(toUnit) ?? 1);
      return {
        quantity: out,
        unit: toUnit,
        baseQuantity: ml,
        baseUnit: "ml",
        conversionSummary: `${trimNum(quantity)} ${fromUnit} = ${trimNum(out)} ${toUnit}`,
      };
    }
    return {
      quantity,
      unit: toUnit,
      baseQuantity: quantity,
      baseUnit: "each",
      conversionSummary: `${trimNum(quantity)} ${fromUnit} = ${trimNum(quantity)} ${toUnit}`,
    };
  }

  // Cross-dimension: convert via shared base then to target unit
  const shared = chooseSharedKind(fromUnit, toUnit);
  if (typeof shared !== "string") return shared;
  const base = convertQuantityToBase(quantity, fromUnit, shared, factor);
  if ("error" in base) return base;

  let outQty: number;
  if (toKind === "mass") {
    outQty = base.quantity / (massFactor(toUnit) ?? 1);
  } else if (toKind === "volume") {
    // base is grams when shared is mass
    if (shared === "mass") {
      if (!factor || factor.value <= 0) {
        return {
          error:
            "Mass and volume conversions need an ingredient-specific factor, such as grams per cup.",
          code: "missing_factor",
        };
      }
      const volBase = convertQuantityToBase(base.quantity, "g", "volume", factor);
      if ("error" in volBase) return volBase;
      outQty = volBase.quantity / (volumeFactor(toUnit) ?? 1);
    } else {
      outQty = base.quantity / (volumeFactor(toUnit) ?? 1);
    }
  } else {
    outQty = base.quantity;
  }

  // Simpler path for volume→mass or mass→volume already in mass grams:
  if (fromKind === "volume" && toKind === "mass") {
    outQty = base.quantity / (massFactor(toUnit) ?? 1);
  }
  if (fromKind === "mass" && toKind === "volume") {
    const asVol = convertQuantityToBase(quantity, fromUnit, "volume", factor);
    if ("error" in asVol) return asVol;
    outQty = asVol.quantity / (volumeFactor(toUnit) ?? 1);
  }

  const used = factor ? factorLabel(factor) : undefined;
  return {
    quantity: outQty,
    unit: toUnit,
    baseQuantity: base.quantity,
    baseUnit: base.baseUnit,
    conversionSummary: formatSummary(outQty, toUnit, base.quantity, base.baseUnit, used),
    factorUsed: used,
  };
}

/** Resolve purchase inputs into kg + total cost for yield handoff. */
export function resolvePurchaseHandoff(input: {
  ingredientName: string;
  purchaseQuantity: number;
  purchaseUnit: string;
  purchasePrice: number;
  factor?: ConversionFactorInput | null;
}): PurchaseHandoff | ConversionError {
  const { ingredientName, purchaseQuantity, purchaseUnit, purchasePrice, factor } = input;
  if (!ingredientName.trim()) {
    return { error: "Ingredient name is required for yield handoff.", code: "missing_fields" };
  }
  const pq = parsePositiveNumber(purchaseQuantity);
  if (pq) return pq;
  if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
    return { error: "Purchase price must be zero or a positive number.", code: "invalid_number" };
  }

  const kind = getUnitKind(purchaseUnit);
  if (kind === "mass") {
    const g = purchaseQuantity * (massFactor(purchaseUnit) ?? 0);
    return {
      ingredientName: ingredientName.trim(),
      purchasedWeightKg: g / 1000,
      purchasedWeightG: g,
      purchaseCost: purchasePrice,
      currency: "NZD",
    };
  }

  if (kind === "volume" || kind === "count") {
    const asMass = convertQuantityToBase(purchaseQuantity, purchaseUnit, "mass", factor);
    if ("error" in asMass) {
      return {
        error:
          "Purchase unit must resolve to a weight for yield handoff. Enter a mass unit or a conversion factor.",
        suggestion: asMass.suggestion,
        code: asMass.code ?? "missing_factor",
      };
    }
    return {
      ingredientName: ingredientName.trim(),
      purchasedWeightKg: asMass.quantity / 1000,
      purchasedWeightG: asMass.quantity,
      purchaseCost: purchasePrice,
      currency: "NZD",
    };
  }

  return {
    error: "Purchase unit is not supported for yield handoff.",
    code: "incompatible_units",
  };
}

/** Scale ingredient lines by servings or batch multiplier. Preserves non-numeric notes. */
export function scaleRecipeLines(
  lines: Array<{ name: string; quantity: number | string; unit: string }>,
  multiplier: number
): Array<{ name: string; quantity: number | string; unit: string; scaled: number | string }> {
  return lines.map((line) => {
    if (typeof line.quantity === "string") {
      const trimmed = line.quantity.trim().toLowerCase();
      if (!trimmed || Number.isNaN(Number(trimmed)) || /taste|pinch|as needed|tt\b/.test(trimmed)) {
        return { ...line, scaled: line.quantity };
      }
      const n = Number(trimmed);
      return { ...line, scaled: n * multiplier };
    }
    return { ...line, scaled: line.quantity * multiplier };
  });
}

export function servingsMultiplier(originalServings: number, targetServings: number): number {
  if (!(originalServings > 0) || !(targetServings > 0)) {
    throw new Error("Servings must be greater than zero.");
  }
  return targetServings / originalServings;
}

/**
 * Multiplier from original → target batch size when units are compatible
 * (mass↔mass or volume↔volume). Cross-dimension batch sizes are rejected.
 */
export function batchSizeMultiplier(
  originalQuantity: number,
  originalUnit: string,
  targetQuantity: number,
  targetUnit: string
): number | ConversionError {
  if (!(originalQuantity > 0) || !(targetQuantity > 0)) {
    return {
      error: "Batch sizes must be greater than zero.",
      code: "zero_quantity",
    };
  }
  const fromKind = getUnitKind(originalUnit);
  const toKind = getUnitKind(targetUnit);
  if (!fromKind || !toKind) {
    return {
      error: `Unsupported batch unit pair (${originalUnit} → ${targetUnit}).`,
      code: "incompatible_units",
    };
  }
  if (fromKind !== toKind) {
    return {
      error: "Batch sizes must use compatible units (both mass or both volume).",
      suggestion: "Convert one batch size to match the other unit first.",
      code: "incompatible_units",
    };
  }
  if (fromKind === "count") {
    return targetQuantity / originalQuantity;
  }
  const originalBase = convertQuantityToBase(originalQuantity, originalUnit, fromKind, null);
  if ("error" in originalBase) return originalBase;
  const targetBase = convertQuantityToBase(targetQuantity, targetUnit, toKind, null);
  if ("error" in targetBase) return targetBase;
  return targetBase.quantity / originalBase.quantity;
}

export function calculatePartsRatio(input: {
  parts: RatioPart[];
  basis: "volume" | "weight";
  basisUnit: string;
  mode: "total" | "known";
  totalAmount?: number;
  knownName?: string;
  knownAmount?: number;
}): RatioResult | ConversionError {
  const { parts, basis, basisUnit, mode } = input;
  if (!parts.length || parts.some((p) => !(p.parts > 0))) {
    return { error: "Enter a valid parts ratio with positive parts.", code: "invalid_number" };
  }
  const totalParts = parts.reduce((s, p) => s + p.parts, 0);

  let total: number;
  if (mode === "total") {
    if (!(input.totalAmount! > 0)) {
      return { error: "Enter a positive target total.", code: "invalid_number" };
    }
    total = input.totalAmount!;
  } else {
    const known = parts.find((p) => p.name === input.knownName);
    if (!known || !(input.knownAmount! > 0)) {
      return { error: "Enter a known amount for one ratio ingredient.", code: "missing_fields" };
    }
    total = (input.knownAmount! / known.parts) * totalParts;
  }

  return {
    basis,
    basisUnit,
    total,
    amounts: parts.map((p) => ({
      name: p.name,
      parts: p.parts,
      amount: (p.parts / totalParts) * total,
      unit: basisUnit,
    })),
  };
}

/** @deprecated Use calculatePurchaseCost. Kept for call-site compatibility during migration. */
export type ConversionResult = PurchaseCostResult;

export class UnitConverter {
  convert(
    ingredientName: string,
    purchaseQuantity: number,
    purchaseUnit: string,
    purchasePrice: number,
    targetQuantity: number,
    targetUnit: string,
    factor?: ConversionFactorInput | null
  ): PurchaseCostResult | ConversionError {
    const suggested =
      factor ??
      suggestConversionFactor(ingredientName, purchaseUnit, targetUnit);
    // Only auto-apply suggestion when same-kind; for cross-kind require explicit factor
    const fromKind = getUnitKind(purchaseUnit);
    const toKind = getUnitKind(targetUnit);
    const effectiveFactor =
      fromKind && toKind && fromKind !== toKind ? factor ?? null : suggested;

    return calculatePurchaseCost({
      ingredientName,
      purchaseQuantity,
      purchaseUnit,
      purchasePrice,
      targetQuantity,
      targetUnit,
      factor: effectiveFactor,
    });
  }

  getAvailableDensities(): IngredientDensity[] {
    return [...INGREDIENT_DENSITIES];
  }

  searchIngredients(query: string): IngredientDensity[] {
    const q = query.toLowerCase();
    return INGREDIENT_DENSITIES.filter((d) => d.name.includes(q));
  }
}

export const unitConverter = new UnitConverter();

export function convertUnit(
  ingredientName: string,
  purchaseQuantity: number,
  purchaseUnit: string,
  purchasePrice: number,
  targetQuantity: number,
  targetUnit: string,
  factor?: ConversionFactorInput | null
): PurchaseCostResult | ConversionError {
  return unitConverter.convert(
    ingredientName,
    purchaseQuantity,
    purchaseUnit,
    purchasePrice,
    targetQuantity,
    targetUnit,
    factor
  );
}
