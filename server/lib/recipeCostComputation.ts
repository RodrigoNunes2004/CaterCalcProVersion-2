import {
  computeIngredientLineCost,
  roundMoney2,
  summarizeLineCostResults,
  type ConversionStatus,
} from "./recipeLineCost.js";

export type RecipeIngredientLineInput = {
  ingredientId?: string;
  quantity: string | number;
  unit: string;
  notes?: string;
  ingredient?: {
    id?: string;
    name?: string;
    costPerUnit?: string | number;
    defaultUnit?: string;
    density?: string | number | null;
  } | null;
};

export type RecipeCostComputationResult = {
  originalCost: number;
  scaledCost: number;
  totalCost: number;
  knownSubtotal: number;
  costPerServing: number | null;
  costingComplete: boolean;
  costingStatus: "complete" | "partial" | "incomplete";
  pricedIngredientCount: number;
  unpricedIngredientCount: number;
  conversionErrorCount: number;
  scaleFactor: number;
  originalServings: number;
  targetServings: number;
  ingredients: Array<{
    id: string;
    name: string;
    originalQuantity: number;
    scaledQuantity: number;
    unit: string;
    priceUnit: string;
    costPerUnit: number;
    totalCost: number;
    lineCost: number | null;
    priced: boolean;
    conversionStatus: ConversionStatus;
    costingWarning: string | null;
    notes?: string;
  }>;
};

export function computeRecipeCostsFromIngredientLines(params: {
  originalServings: number;
  targetServings: number;
  lines: RecipeIngredientLineInput[];
}): RecipeCostComputationResult {
  const originalServings = Math.max(1, params.originalServings || 1);
  const targetServings = Math.max(1, params.targetServings || originalServings);
  const scaleFactor = targetServings / originalServings;

  const ingredients: RecipeCostComputationResult["ingredients"] = [];
  const lineResults: Array<{
    lineCost: number | null;
    priced: boolean;
    conversionStatus: ConversionStatus;
  }> = [];

  let originalKnownSubtotal = 0;
  let scaledKnownSubtotal = 0;

  for (const ri of params.lines) {
    const quantity = parseFloat(String(ri.quantity)) || 0;
    const scaledQuantity = Math.round(quantity * scaleFactor * 10000) / 10000;
    const recipeUnit = String(ri.unit ?? ri.ingredient?.defaultUnit ?? "");
    const priceUnit = String(ri.ingredient?.defaultUnit ?? recipeUnit ?? "");
    const costPerUnit = parseFloat(String(ri.ingredient?.costPerUnit ?? 0)) || 0;
    const density =
      ri.ingredient?.density != null ? parseFloat(String(ri.ingredient.density)) : null;

    const originalLine = computeIngredientLineCost({
      quantity,
      recipeUnit,
      unitPrice: costPerUnit,
      priceUnit,
      densityGramsPerMl: density,
    });
    const scaledLine = computeIngredientLineCost({
      quantity: scaledQuantity,
      recipeUnit,
      unitPrice: costPerUnit,
      priceUnit,
      densityGramsPerMl: density,
    });

    lineResults.push({
      lineCost: scaledLine.lineCost,
      priced: scaledLine.priced,
      conversionStatus: scaledLine.conversionStatus,
    });

    if (originalLine.lineCost != null && originalLine.conversionStatus === "ok") {
      originalKnownSubtotal += originalLine.lineCost;
    }
    if (scaledLine.lineCost != null && scaledLine.conversionStatus === "ok") {
      scaledKnownSubtotal += scaledLine.lineCost;
    }

    const displayLineCost = scaledLine.conversionStatus === "ok" ? scaledLine.lineCost : null;

    ingredients.push({
      id: String(ri.ingredientId ?? ri.ingredient?.id ?? ""),
      name: String(ri.ingredient?.name ?? "Unknown"),
      originalQuantity: quantity,
      scaledQuantity,
      unit: recipeUnit,
      priceUnit,
      costPerUnit,
      totalCost: displayLineCost != null ? roundMoney2(displayLineCost) : 0,
      lineCost: displayLineCost,
      priced: scaledLine.priced && scaledLine.conversionStatus === "ok",
      conversionStatus: scaledLine.conversionStatus,
      costingWarning: scaledLine.warning,
      notes: ri.notes ?? undefined,
    });
  }

  const integrity = summarizeLineCostResults(lineResults);
  let scaledCost = scaledKnownSubtotal;
  const costPerServing =
    integrity.costingComplete && targetServings > 0
      ? scaledKnownSubtotal / targetServings
      : null;

  return {
    originalCost: roundMoney2(originalKnownSubtotal),
    scaledCost: roundMoney2(scaledCost),
    totalCost: roundMoney2(scaledCost),
    knownSubtotal: roundMoney2(scaledKnownSubtotal),
    costPerServing: costPerServing != null ? roundMoney2(costPerServing) : null,
    costingComplete: integrity.costingComplete,
    costingStatus: integrity.costingStatus,
    pricedIngredientCount: integrity.pricedIngredientCount,
    unpricedIngredientCount: integrity.unpricedIngredientCount,
    conversionErrorCount: integrity.conversionErrorCount,
    scaleFactor,
    originalServings,
    targetServings,
    ingredients,
  };
}

export type RecipeListCostSummary = {
  totalCost: number;
  knownSubtotal: number;
  costPerServing: number | null;
  costingComplete: boolean;
  costingStatus: RecipeCostComputationResult["costingStatus"];
  pricedIngredientCount: number;
  unpricedIngredientCount: number;
  conversionErrorCount: number;
  ingredientCount: number;
};

export function toRecipeListCostSummary(
  calc: RecipeCostComputationResult,
  extras?: { ingredientCount?: number }
): RecipeListCostSummary {
  return {
    totalCost: calc.knownSubtotal,
    knownSubtotal: calc.knownSubtotal,
    costPerServing: calc.costPerServing,
    costingComplete: calc.costingComplete,
    costingStatus: calc.costingStatus,
    pricedIngredientCount: calc.pricedIngredientCount,
    unpricedIngredientCount: calc.unpricedIngredientCount,
    conversionErrorCount: calc.conversionErrorCount,
    ingredientCount: extras?.ingredientCount ?? calc.ingredients.length,
  };
}