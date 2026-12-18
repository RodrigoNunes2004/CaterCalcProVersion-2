import { describe, expect, it } from "vitest";
import { toRecipeListCostSummary } from "../lib/recipeCostComputation.js";
import { computeRecipeCostsFromIngredientLines } from "../lib/recipeCostComputation.js";

describe("recipe list costing summaries", () => {
  it("exposes incomplete costing for RecipeCard-style consumers", () => {
    const calc = computeRecipeCostsFromIngredientLines({
      originalServings: 10,
      targetServings: 10,
      lines: [
        {
          quantity: 180,
          unit: "g",
          ingredient: { name: "Butter", costPerUnit: 7.2, defaultUnit: "kg" },
        },
      ],
    });
    const summary = toRecipeListCostSummary(calc);
    expect(summary.costingComplete).toBe(true);
    expect(summary.totalCost).toBeCloseTo(1.3, 1);
    expect(summary.costPerServing).toBeCloseTo(0.13, 2);
  });
});