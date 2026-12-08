import { describe, expect, it } from "vitest";
import { computeRecipeCostsFromIngredientLines } from "./recipeCostComputation.js";

describe("computeRecipeCostsFromIngredientLines", () => {
  it("matches manual butter line: 180 g at $7.20/kg", () => {
    const calc = computeRecipeCostsFromIngredientLines({
      originalServings: 30,
      targetServings: 30,
      lines: [
        {
          quantity: 180,
          unit: "g",
          ingredient: {
            name: "Butter",
            costPerUnit: 7.2,
            defaultUnit: "kg",
          },
        },
      ],
    });
    expect(calc.costingComplete).toBe(true);
    expect(calc.knownSubtotal).toBeCloseTo(1.3, 1);
    expect(calc.ingredients[0]?.lineCost).toBeCloseTo(1.296, 6);
  });

  it("keeps equivalent cost when recipe quantity is expressed as kg vs g", () => {
    const grams = computeRecipeCostsFromIngredientLines({
      originalServings: 1,
      targetServings: 1,
      lines: [
        {
          quantity: 180,
          unit: "g",
          ingredient: { name: "Butter", costPerUnit: 7.2, defaultUnit: "kg" },
        },
      ],
    });
    const kilos = computeRecipeCostsFromIngredientLines({
      originalServings: 1,
      targetServings: 1,
      lines: [
        {
          quantity: 0.18,
          unit: "kg",
          ingredient: { name: "Butter", costPerUnit: 7.2, defaultUnit: "kg" },
        },
      ],
    });
    expect(grams.knownSubtotal).toBeCloseTo(kilos.knownSubtotal, 6);
  });

  it("scales from 30 to 120 servings consistently", () => {
    const base = computeRecipeCostsFromIngredientLines({
      originalServings: 30,
      targetServings: 30,
      lines: [
        {
          quantity: 180,
          unit: "g",
          ingredient: { name: "Butter", costPerUnit: 7.2, defaultUnit: "kg" },
        },
      ],
    });
    const scaled = computeRecipeCostsFromIngredientLines({
      originalServings: 30,
      targetServings: 120,
      lines: [
        {
          quantity: 180,
          unit: "g",
          ingredient: { name: "Butter", costPerUnit: 7.2, defaultUnit: "kg" },
        },
      ],
    });
    expect(scaled.knownSubtotal).toBeCloseTo(base.knownSubtotal * 4, 1);
  });

  it("marks partial costing when a line is unpriced", () => {
    const calc = computeRecipeCostsFromIngredientLines({
      originalServings: 4,
      targetServings: 4,
      lines: [
        {
          quantity: 180,
          unit: "g",
          ingredient: { name: "Butter", costPerUnit: 7.2, defaultUnit: "kg" },
        },
        {
          quantity: 1,
          unit: "kg",
          ingredient: { name: "Salt", costPerUnit: 0, defaultUnit: "kg" },
        },
      ],
    });
    expect(calc.costingComplete).toBe(false);
    expect(calc.costingStatus).toBe("partial");
    expect(calc.unpricedIngredientCount).toBe(1);
  });
});