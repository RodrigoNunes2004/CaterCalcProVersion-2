import { describe, expect, it } from "vitest";
import {
  batchSizeMultiplier,
  calculatePartsRatio,
  calculatePurchaseCost,
  convertQuantityOnly,
  resolvePurchaseHandoff,
  scaleRecipeLines,
  servingsMultiplier,
} from "./unitConverter";

describe("calculatePurchaseCost", () => {
  it("costs 500 g from 10 kg flour at NZ$53.99 as NZ$2.70", () => {
    const result = calculatePurchaseCost({
      ingredientName: "flour",
      purchaseQuantity: 10,
      purchaseUnit: "kg",
      purchasePrice: 53.99,
      targetQuantity: 500,
      targetUnit: "g",
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.targetPrice).toBeCloseTo(2.6995, 4);
    expect(Number(result.targetPrice.toFixed(2))).toBe(2.7);
  });

  it("uses explicit 125 g/cup for 3 cups → 375 g → NZ$2.02", () => {
    const result = calculatePurchaseCost({
      ingredientName: "flour",
      purchaseQuantity: 10,
      purchaseUnit: "kg",
      purchasePrice: 53.99,
      targetQuantity: 3,
      targetUnit: "cup",
      factor: { value: 125, basis: "g_per_cup" },
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.targetBaseQuantity).toBeCloseTo(375, 6);
    expect(result.targetPrice).toBeCloseTo(2.024625, 5);
    expect(Number(result.targetPrice.toFixed(2))).toBe(2.02);
    expect(result.conversionSummary).toContain("125");
    expect(result.factorUsed?.cupDefinition).toContain("240");
  });

  it("blocks mass↔volume without a factor and clears target cost", () => {
    const result = calculatePurchaseCost({
      ingredientName: "flour",
      purchaseQuantity: 10,
      purchaseUnit: "kg",
      purchasePrice: 53.99,
      targetQuantity: 3,
      targetUnit: "cup",
      factor: null,
    });
    expect("error" in result).toBe(true);
    if (!("error" in result)) return;
    expect(result.code).toBe("missing_factor");
  });

  it("allows zero purchase price when other inputs are valid", () => {
    const result = calculatePurchaseCost({
      ingredientName: "flour",
      purchaseQuantity: 1,
      purchaseUnit: "kg",
      purchasePrice: 0,
      targetQuantity: 100,
      targetUnit: "g",
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.targetPrice).toBe(0);
  });
});

describe("resolvePurchaseHandoff", () => {
  it("transfers 10 kg at NZ$53.99 even when cup conversion would fail", () => {
    const handoff = resolvePurchaseHandoff({
      ingredientName: "flour",
      purchaseQuantity: 10,
      purchaseUnit: "kg",
      purchasePrice: 53.99,
    });
    expect("error" in handoff).toBe(false);
    if ("error" in handoff) return;
    expect(handoff.purchasedWeightKg).toBe(10);
    expect(handoff.purchaseCost).toBe(53.99);
  });
});

describe("convertQuantityOnly", () => {
  it("converts 1.5 kg to 1500 g without a price", () => {
    const result = convertQuantityOnly({
      quantity: 1.5,
      fromUnit: "kg",
      toUnit: "g",
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.quantity).toBe(1500);
  });
});

describe("scaleRecipeLines", () => {
  it("scales 10 → 25 servings: 400 g → 1000 g and 3 eggs → 7.5", () => {
    const mult = servingsMultiplier(10, 25);
    expect(mult).toBe(2.5);
    const scaled = scaleRecipeLines(
      [
        { name: "flour", quantity: 400, unit: "g" },
        { name: "eggs", quantity: 3, unit: "each" },
        { name: "salt", quantity: "to taste", unit: "" },
      ],
      mult
    );
    expect(scaled[0].scaled).toBe(1000);
    expect(scaled[1].scaled).toBe(7.5);
    expect(scaled[2].scaled).toBe("to taste");
  });

  it("scales a 2 kg batch to 750 g with 0.375× and 400 g → 150 g", () => {
    const mult = batchSizeMultiplier(2, "kg", 750, "g");
    expect(typeof mult).toBe("number");
    if (typeof mult !== "number") return;
    expect(mult).toBeCloseTo(0.375, 10);
    const scaled = scaleRecipeLines([{ name: "flour", quantity: 400, unit: "g" }], mult);
    expect(scaled[0].scaled).toBeCloseTo(150, 10);
  });
});

describe("calculatePartsRatio", () => {
  it("splits 600 mL vinaigrette at 3:1 by volume", () => {
    const result = calculatePartsRatio({
      parts: [
        { name: "oil", parts: 3 },
        { name: "vinegar", parts: 1 },
      ],
      basis: "volume",
      basisUnit: "ml",
      mode: "total",
      totalAmount: 600,
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.amounts.find((a) => a.name === "oil")?.amount).toBe(450);
    expect(result.amounts.find((a) => a.name === "vinegar")?.amount).toBe(150);
  });

  it("computes oil from 150 mL vinegar at 3:1", () => {
    const result = calculatePartsRatio({
      parts: [
        { name: "oil", parts: 3 },
        { name: "vinegar", parts: 1 },
      ],
      basis: "volume",
      basisUnit: "ml",
      mode: "known",
      knownName: "vinegar",
      knownAmount: 150,
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.amounts.find((a) => a.name === "oil")?.amount).toBe(450);
  });
});
