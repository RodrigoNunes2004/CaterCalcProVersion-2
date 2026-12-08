import { storage } from "../storage.js";
import {
  computeRecipeCostsFromIngredientLines,
  toRecipeListCostSummary,
  type RecipeListCostSummary,
} from "../lib/recipeCostComputation.js";

export type RecipeListRow = {
  id: string;
  name?: string;
  servings?: number | null;
  [key: string]: unknown;
};

export async function enrichRecipeListWithCosting<T extends RecipeListRow>(
  organizationId: string,
  recipes: T[]
): Promise<Array<T & RecipeListCostSummary>> {
  if (!recipes.length) return [];

  const recipeIds = recipes.map((r) => String(r.id));
  const linesByRecipe = await storage.batchLoadRecipeIngredientLines(recipeIds, organizationId);
  const subRecipeParents = await storage.recipeIdsWithSubRecipes(recipeIds);

  const results: Array<T & RecipeListCostSummary> = [];

  const fullCostingIds = recipeIds.filter((id) => subRecipeParents.has(id));
  const fullCostingById = new Map<string, Awaited<ReturnType<typeof storage.calculateRecipeCosts>>>();

  if (fullCostingIds.length > 0) {
    await Promise.all(
      fullCostingIds.map(async (id) => {
        const calc = await storage.calculateRecipeCosts(id, { organizationId });
        if (calc) fullCostingById.set(id, calc);
      })
    );
  }

  for (const recipe of recipes) {
    const id = String(recipe.id);
    const servings = Math.max(1, Number(recipe.servings) || 1);

    if (subRecipeParents.has(id)) {
      const full = fullCostingById.get(id);
      if (full) {
        results.push({
          ...recipe,
          totalCost: Number(full.knownSubtotal ?? full.totalCost ?? 0),
          knownSubtotal: Number(full.knownSubtotal ?? full.totalCost ?? 0),
          costPerServing: full.costPerServing ?? null,
          costingComplete: Boolean(full.costingComplete),
          costingStatus: (full.costingStatus || "incomplete") as "complete" | "partial" | "incomplete",
          pricedIngredientCount: Number(full.pricedIngredientCount ?? 0),
          unpricedIngredientCount: Number(full.unpricedIngredientCount ?? 0),
          conversionErrorCount: Number(full.conversionErrorCount ?? 0),
          ingredientCount: full.ingredients?.length ?? 0,
        });
        continue;
      }
    }

    const lines = linesByRecipe.get(id) || [];
    const calc = computeRecipeCostsFromIngredientLines({
      originalServings: servings,
      targetServings: servings,
      lines,
    });
    results.push({
      ...recipe,
      ...toRecipeListCostSummary(calc, { ingredientCount: lines.length }),
    });
  }

  return results;
}