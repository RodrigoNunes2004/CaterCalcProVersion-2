import { describe, expect, it } from "vitest";
import {
  aggregateMenuBatchTotals,
  computeFoodMarginMetrics,
  selectReferenceEventForMenu,
  type MenuRecipeDetail,
} from "./menuCosting.js";

describe("selectReferenceEventForMenu", () => {
  it("prefers confirmed events, then latest date, then guest count, then id", () => {
    const selected = selectReferenceEventForMenu([
      { id: "b", status: "planning", eventDate: "2027-06-01", guestCount: 200 },
      { id: "a", status: "confirmed", eventDate: "2027-02-01", guestCount: 120 },
      { id: "c", status: "confirmed", eventDate: "2027-03-01", guestCount: 80 },
    ]);
    expect(selected?.id).toBe("c");
  });

  it("does not use marketing-specific event names", () => {
    const selected = selectReferenceEventForMenu([
      { id: "summer", name: "Summer Corporate Gala 2027", status: "planning", guestCount: 120 },
      { id: "confirmed", name: "Other Event", status: "confirmed", guestCount: 50 },
    ]);
    expect(selected?.id).toBe("confirmed");
  });
});

describe("computeFoodMarginMetrics", () => {
  it("calculates food cost % and gross margin (not net profit)", () => {
    const metrics = computeFoodMarginMetrics(4554.68, 10200);
    expect(metrics.foodCostPercent).toBe(44.65);
    expect(metrics.grossMarginExGst).toBe(5645.32);
    expect(metrics.grossMarginPercent).toBe(55.35);
  });

  it("avoids NaN when revenue is zero", () => {
    const metrics = computeFoodMarginMetrics(100, 0);
    expect(metrics.foodCostPercent).toBe(0);
    expect(metrics.grossMarginPercent).toBe(0);
  });
});

describe("aggregateMenuBatchTotals", () => {
  it("sums recipe batch costs separately from event scaling", () => {
    const recipes: MenuRecipeDetail[] = [
      {
        id: "1",
        name: "A",
        description: null,
        servings: 10,
        category: "main",
        prepTime: 20,
        cookTime: 10,
        batchCost: 139.76,
        costPerServing: 13.98,
      },
      {
        id: "2",
        name: "B",
        description: null,
        servings: 10,
        category: "main",
        prepTime: 30,
        cookTime: 20,
        batchCost: 80,
        costPerServing: 8,
      },
    ];
    const totals = aggregateMenuBatchTotals(recipes);
    expect(totals.totalCost).toBe(219.76);
    expect(totals.avgPrepTime).toBe(40);
  });
});