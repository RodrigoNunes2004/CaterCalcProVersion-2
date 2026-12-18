/** Shared unit normalization for prep lists, AI recipe validation, and costing. */

export const UNIT_CONVERSIONS: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  oz: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
  cup: 236.588,
  cups: 236.588,
  tbsp: 14.7868,
  tablespoon: 14.7868,
  tablespoons: 14.7868,
  tsp: 4.92892,
  teaspoon: 4.92892,
  teaspoons: 4.92892,
  "fl oz": 29.5735,
  pint: 473.176,
  quart: 946.353,
  gallon: 3785.41,
  piece: 1,
  pieces: 1,
  each: 1,
  whole: 1,
  item: 1,
  items: 1,
};

export const WEIGHT_UNITS = new Set([
  "g",
  "gram",
  "grams",
  "kg",
  "kilogram",
  "kilograms",
  "oz",
  "ounce",
  "ounces",
  "lb",
  "lbs",
  "pound",
  "pounds",
]);

export const VOLUME_UNITS = new Set([
  "ml",
  "milliliter",
  "milliliters",
  "l",
  "liter",
  "liters",
  "cup",
  "cups",
  "tbsp",
  "tablespoon",
  "tablespoons",
  "tsp",
  "teaspoon",
  "teaspoons",
  "fl oz",
  "pint",
  "quart",
  "gallon",
]);

export function normalizeUnit(unit: string): string {
  return unit.toLowerCase().trim();
}

export function isSupportedUnit(unit: string): boolean {
  const u = normalizeUnit(unit);
  return Boolean(UNIT_CONVERSIONS[u]) || u === "pcs" || u.length > 0;
}

export function convertToBaseUnit(
  quantity: number,
  unit: string
): { quantity: number; baseUnit: string } {
  const normalizedUnit = normalizeUnit(unit);
  const conversion = UNIT_CONVERSIONS[normalizedUnit];

  if (conversion) {
    if (WEIGHT_UNITS.has(normalizedUnit)) {
      return { quantity: quantity * conversion, baseUnit: "g" };
    }
    if (VOLUME_UNITS.has(normalizedUnit)) {
      return { quantity: quantity * conversion, baseUnit: "ml" };
    }
    return { quantity, baseUnit: "pcs" };
  }

  return { quantity, baseUnit: normalizedUnit || "pcs" };
}

export function convertFromBaseUnit(
  quantity: number,
  baseUnit: string,
  targetUnit: string
): number {
  const normalizedTarget = normalizeUnit(targetUnit);
  const conversion = UNIT_CONVERSIONS[normalizedTarget];
  if (!conversion) return quantity;

  if (baseUnit === "g" && WEIGHT_UNITS.has(normalizedTarget)) {
    return quantity / conversion;
  }
  if (baseUnit === "ml" && VOLUME_UNITS.has(normalizedTarget)) {
    return quantity / conversion;
  }
  return quantity;
}

export function canConvertBetween(baseA: string, baseB: string): boolean {
  return baseA === baseB;
}