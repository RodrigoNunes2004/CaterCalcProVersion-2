import { describe, expect, it } from "vitest";
import {
  aggregateMeasuredYields,
  computeYield,
  yieldHistoryCsv,
} from "./yieldEngineering";

describe("computeYield", () => {
  it("pumpkin 5 kg for NZ$20 → 3.5 kg usable", () => {
    const result = computeYield({
      ingredientName: "Pumpkin",
      purchasedWeight: 5,
      purchasedWeightUnit: "kg",
      costMode: "total",
      costValue: 20,
      yieldMode: "measured",
      usableWeight: 3.5,
      usableWeightUnit: "kg",
      portionSizeGrams: 150,
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.yieldPercent).toBeCloseTo(70, 5);
    expect(result.lossPercent).toBeCloseTo(30, 5);
    expect(result.costPerUsableKg).toBeCloseTo(5.714285, 4);
    expect(Number(result.costPerUsableKg!.toFixed(2))).toBe(5.71);
    expect(result.portionCost).toBeCloseTo(0.85714, 4);
    expect(Number(result.portionCost!.toFixed(2))).toBe(0.86);
  });

  it("marks edible cost unavailable when usable weight is zero", () => {
    const result = computeYield({
      ingredientName: "Herbs",
      purchasedWeight: 1,
      purchasedWeightUnit: "kg",
      costMode: "total",
      costValue: 10,
      yieldMode: "measured",
      usableWeight: 0,
      usableWeightUnit: "kg",
      portionSizeGrams: 50,
    });
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.zeroUsable).toBe(true);
    expect(result.costPerUsableKg).toBeNull();
    expect(result.portionCost).toBeNull();
    expect(result.lossPercent).toBe(100);
  });

  it("validates estimated yield percent", () => {
    const result = computeYield({
      ingredientName: "Beef",
      purchasedWeight: 10,
      purchasedWeightUnit: "kg",
      costMode: "per_kg",
      costValue: 40,
      yieldMode: "estimated",
      yieldPercent: 120,
    });
    expect("error" in result).toBe(true);
  });
});

describe("aggregateMeasuredYields", () => {
  it("aggregates yield and edible cost within one currency", () => {
    const agg = aggregateMeasuredYields([
      {
        purchasedWeightG: 5000,
        usableWeightG: 3500,
        purchaseCost: 20,
        currency: "NZD",
      },
      {
        purchasedWeightG: 5000,
        usableWeightG: 3500,
        purchaseCost: 20,
        currency: "NZD",
      },
    ]);
    expect(agg.aggregateYieldPercent).toBeCloseTo(70, 5);
    expect(agg.aggregateEdibleCostPerKg).toBeCloseTo(5.714285, 4);
    expect(agg.currencyMismatch).toBe(false);
  });

  it("excludes currency mismatch from edible cost aggregate", () => {
    const agg = aggregateMeasuredYields([
      {
        purchasedWeightG: 1000,
        usableWeightG: 800,
        purchaseCost: 10,
        currency: "NZD",
      },
      {
        purchasedWeightG: 1000,
        usableWeightG: 800,
        purchaseCost: 10,
        currency: "USD",
      },
    ]);
    expect(agg.currencyMismatch).toBe(true);
    expect(agg.aggregateEdibleCostPerKg).toBeNull();
  });
});

describe("yieldHistoryCsv", () => {
  it("includes required columns", () => {
    const csv = yieldHistoryCsv([
      {
        ingredientName: "Pumpkin",
        preparationLabel: "Peeled",
        batchDate: "2026-01-01",
        yieldSource: "measured",
        purchasedWeightG: 5000,
        usableWeightG: 3500,
        yieldPercent: 70,
        lossPercent: 30,
        purchaseCost: 20,
        currency: "NZD",
        costPerUsableKg: 5.71,
        portionCost: 0.86,
      },
    ]);
    expect(csv.split("\n")[0]).toContain("edible_cost_per_kg");
    expect(csv).toContain("Pumpkin");
  });
});
