import { describe, expect, it } from "vitest";
import {
  computeIngredientLineCost,
  roundMoney2,
  summarizeLineCostResults,
} from "./recipeLineCost.js";

describe("computeIngredientLineCost", () => {
  it("converts 180 g at $7.20/kg to 1.296", () => {
    const result = computeIngredientLineCost({
      quantity: 180,
      recipeUnit: "g",
      unitPrice: 7.2,
      priceUnit: "kg",
    });
    expect(result.conversionStatus).toBe("ok");
    expect(result.lineCost).toBeCloseTo(1.296, 6);
  });

  it("converts 350 g at $8.70/kg to 3.045", () => {
    const r = computeIngredientLineCost({
      quantity: 350,
      recipeUnit: "g",
      unitPrice: 8.7,
      priceUnit: "kg",
    });
    expect(r.lineCost).toBeCloseTo(3.045, 6);
  });

  it("converts 90 g at $7.40/kg to 0.666", () => {
    const r = computeIngredientLineCost({
      quantity: 90,
      recipeUnit: "g",
      unitPrice: 7.4,
      priceUnit: "kg",
    });
    expect(r.lineCost).toBeCloseTo(0.666, 6);
  });

  it("converts 750 g at $3.50/kg to 2.625", () => {
    const r = computeIngredientLineCost({
      quantity: 750,
      recipeUnit: "g",
      unitPrice: 3.5,
      priceUnit: "kg",
    });
    expect(r.lineCost).toBeCloseTo(2.625, 6);
  });

  it("converts 1.8 L at $3.60/L to 6.48", () => {
    const r = computeIngredientLineCost({
      quantity: 1.8,
      recipeUnit: "L",
      unitPrice: 3.6,
      priceUnit: "L",
    });
    expect(r.lineCost).toBeCloseTo(6.48, 6);
  });

  it("converts 500 ml at $3.60/L to 1.80", () => {
    const r = computeIngredientLineCost({
      quantity: 500,
      recipeUnit: "ml",
      unitPrice: 3.6,
      priceUnit: "L",
    });
    expect(r.lineCost).toBeCloseTo(1.8, 6);
  });

  it("converts 1 kg at $0.02/g to 20.00", () => {
    const r = computeIngredientLineCost({
      quantity: 1,
      recipeUnit: "kg",
      unitPrice: 0.02,
      priceUnit: "g",
    });
    expect(r.lineCost).toBeCloseTo(20, 6);
  });

  it("converts 2 L at $0.005/ml to 10.00", () => {
    const r = computeIngredientLineCost({
      quantity: 2,
      recipeUnit: "L",
      unitPrice: 0.005,
      priceUnit: "ml",
    });
    expect(r.lineCost).toBeCloseTo(10, 6);
  });

  it("uses identical units without conversion", () => {
    const r = computeIngredientLineCost({
      quantity: 4,
      recipeUnit: "kg",
      unitPrice: 12.5,
      priceUnit: "kg",
    });
    expect(r.lineCost).toBe(50);
    expect(r.conversionStatus).toBe("ok");
  });

  it("rejects incompatible weight vs volume families", () => {
    const r = computeIngredientLineCost({
      quantity: 100,
      recipeUnit: "g",
      unitPrice: 3,
      priceUnit: "L",
    });
    expect(r.lineCost).toBeNull();
    expect(r.conversionStatus).toBe("incompatible_units");
  });

  it("treats missing price as unpriced", () => {
    const r = computeIngredientLineCost({
      quantity: 10,
      recipeUnit: "kg",
      unitPrice: 0,
      priceUnit: "kg",
    });
    expect(r.priced).toBe(false);
    expect(r.conversionStatus).toBe("missing_price");
    expect(r.lineCost).toBeNull();
  });

  it("supports explicit zero-cost ingredients", () => {
    const r = computeIngredientLineCost({
      quantity: 10,
      recipeUnit: "kg",
      unitPrice: 0,
      priceUnit: "kg",
      explicitZeroCost: true,
    });
    expect(r.priced).toBe(true);
    expect(r.lineCost).toBe(0);
  });

  it("flags missing pricing unit", () => {
    const r = computeIngredientLineCost({
      quantity: 1,
      recipeUnit: "kg",
      unitPrice: 5,
      priceUnit: "",
    });
    expect(r.conversionStatus).toBe("missing_price_unit");
  });

  it("rejects negative quantities", () => {
    const r = computeIngredientLineCost({
      quantity: -1,
      recipeUnit: "g",
      unitPrice: 1,
      priceUnit: "kg",
    });
    expect(r.conversionStatus).toBe("invalid_quantity");
  });

  it("flags ambiguous packaging units such as block", () => {
    const r = computeIngredientLineCost({
      quantity: 180,
      recipeUnit: "g",
      unitPrice: 7.2,
      priceUnit: "block",
    });
    expect(r.lineCost).toBeNull();
    expect(r.conversionStatus).toBe("ambiguous_price_unit");
  });
});

describe("recipe scaling (line cost)", () => {
  it("scales 180 g butter from 30 to 120 servings (4×) at $7.20/kg", () => {
    const scaleFactor = 120 / 30;
    const r = computeIngredientLineCost({
      quantity: 180 * scaleFactor,
      recipeUnit: "g",
      unitPrice: 7.2,
      priceUnit: "kg",
    });
    expect(r.lineCost).toBeCloseTo(1.296 * 4, 6);
  });
});

describe("summarizeLineCostResults", () => {
  it("marks partial costing when some lines are unpriced", () => {
    const summary = summarizeLineCostResults([
      { lineCost: 1.296, priced: true, conversionStatus: "ok" },
      { lineCost: null, priced: false, conversionStatus: "missing_price" },
    ]);
    expect(summary.costingStatus).toBe("partial");
    expect(summary.knownSubtotal).toBeCloseTo(1.296, 6);
    expect(summary.costingComplete).toBe(false);
    expect(summary.unpricedIngredientCount).toBe(1);
  });

  it("counts conversion errors separately from unpriced lines", () => {
    const summary = summarizeLineCostResults([
      { lineCost: null, priced: true, conversionStatus: "incompatible_units" },
    ]);
    expect(summary.conversionErrorCount).toBe(1);
    expect(summary.costingComplete).toBe(false);
  });
});

describe("event inventory pricing overlay pattern", () => {
  it("applies inventory $/kg to recipe ml/L lines via shared helper", () => {
    const recipeLine = computeIngredientLineCost({
      quantity: 180,
      recipeUnit: "g",
      unitPrice: 7.2,
      priceUnit: "kg",
    });
    const inventoryOverlay = computeIngredientLineCost({
      quantity: 180,
      recipeUnit: "g",
      unitPrice: 9.2,
      priceUnit: "kg",
    });
    expect(recipeLine.lineCost).toBeCloseTo(1.296, 6);
    expect(inventoryOverlay.lineCost).toBeCloseTo(1.656, 6);
  });
});

describe("roundMoney2", () => {
  it("rounds to cents at the display boundary", () => {
    expect(roundMoney2(1.296)).toBe(1.3);
    expect(roundMoney2(1.294)).toBe(1.29);
  });
});