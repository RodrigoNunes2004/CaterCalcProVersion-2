import { beforeEach, describe, expect, it, vi } from "vitest";

const searchIngredients = vi.fn();
const getIngredient = vi.fn();
const createIngredient = vi.fn();

vi.mock("../../storage.js", () => ({
  storage: {
    searchIngredients: (...args: unknown[]) => searchIngredients(...args),
    getIngredient: (...args: unknown[]) => getIngredient(...args),
    createIngredient: (...args: unknown[]) => createIngredient(...args),
  },
}));

import {
  hasUnresolvedIngredientLines,
  normalizeIngredientName,
  resolveRecipeIngredientsForOrg,
  summarizeCostingIntegrity,
} from "./resolveIngredients.js";

describe("resolveRecipeIngredientsForOrg", () => {
  beforeEach(() => {
    searchIngredients.mockReset();
    getIngredient.mockReset();
    createIngredient.mockReset();
  });

  it("exact-matches an existing priced ingredient without creating inventory", async () => {
    searchIngredients.mockResolvedValue([
      {
        id: "ing-butter",
        organizationId: "org-1",
        name: "Butter",
        defaultUnit: "kg",
        costPerUnit: "7.20",
      },
    ]);
    getIngredient.mockResolvedValue({
      id: "ing-butter",
      organizationId: "org-1",
      name: "Butter",
      defaultUnit: "kg",
      costPerUnit: "7.20",
    });

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Butter", quantity: 180, unit: "g" }],
    });

    expect(lines).toHaveLength(1);
    expect(lines[0]?.matchStatus).toBe("verified");
    expect(lines[0]?.ingredientId).toBe("ing-butter");
    expect(lines[0]?.priced).toBe(true);
    expect(lines[0]?.persistToRecipe).toBe(true);
    expect(createIngredient).not.toHaveBeenCalled();
  });

  it("normalises names for exact matching", async () => {
    searchIngredients.mockResolvedValue([
      {
        id: "ing-1",
        organizationId: "org-1",
        name: "Dijon Mustard",
        defaultUnit: "g",
        costPerUnit: "12",
      },
    ]);
    getIngredient.mockResolvedValue({
      id: "ing-1",
      organizationId: "org-1",
      name: "Dijon Mustard",
      defaultUnit: "g",
      costPerUnit: "12",
    });

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "dijon-mustard", quantity: 100, unit: "g" }],
    });

    expect(normalizeIngredientName("dijon-mustard")).toBe("dijon mustard");
    expect(lines[0]?.matchStatus).toBe("verified");
    expect(createIngredient).not.toHaveBeenCalled();
  });

  it("does not silently bind partial-only matches", async () => {
    searchIngredients.mockResolvedValue([
      {
        id: "a",
        organizationId: "org-1",
        name: "Whole milk yoghurt",
        defaultUnit: "kg",
        costPerUnit: "4",
      },
      {
        id: "b",
        organizationId: "org-1",
        name: "Greek yoghurt tub",
        defaultUnit: "kg",
        costPerUnit: "5",
      },
    ]);

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Yoghurt", quantity: 1, unit: "kg" }],
    });

    expect(lines[0]?.matchStatus).toBe("needs_review");
    expect(lines[0]?.ingredientId).toBeNull();
    expect(lines[0]?.suggestedMatches.length).toBeGreaterThan(0);
    expect(createIngredient).not.toHaveBeenCalled();
  });

  it("flags multiple exact duplicates as needs_review", async () => {
    searchIngredients.mockResolvedValue([
      { id: "a", organizationId: "org-1", name: "Salt", defaultUnit: "g", costPerUnit: "1" },
      { id: "b", organizationId: "org-1", name: "Salt", defaultUnit: "kg", costPerUnit: "2" },
    ]);

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Salt", quantity: 10, unit: "g" }],
    });

    expect(lines[0]?.matchStatus).toBe("needs_review");
    expect(lines[0]?.ingredientId).toBeNull();
    expect(lines[0]?.persistToRecipe).toBe(false);
    expect(createIngredient).not.toHaveBeenCalled();
  });

  it("keeps unknown ingredients as draft candidates", async () => {
    searchIngredients.mockResolvedValue([]);

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Wild fennel pollen", quantity: 5, unit: "g" }],
    });

    expect(lines[0]?.matchStatus).toBe("draft_unmatched");
    expect(lines[0]?.ingredientId).toBeNull();
    expect(lines[0]?.persistToRecipe).toBe(false);
    expect(createIngredient).not.toHaveBeenCalled();
    expect(hasUnresolvedIngredientLines(lines)).toBe(true);
  });

  it("marks matched ingredients with missing price", async () => {
    searchIngredients.mockResolvedValue([
      { id: "ing-1", organizationId: "org-1", name: "Cream", defaultUnit: "L", costPerUnit: "0" },
    ]);
    getIngredient.mockResolvedValue({
      id: "ing-1",
      organizationId: "org-1",
      name: "Cream",
      defaultUnit: "L",
      costPerUnit: "0",
      category: "dairy",
    });

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Cream", quantity: 1, unit: "L" }],
    });

    expect(lines[0]?.matchStatus).toBe("missing_price");
    expect(lines[0]?.priceStatus).toBe("missing");
    expect(lines[0]?.priced).toBe(false);
    expect(createIngredient).not.toHaveBeenCalled();
  });

  it("distinguishes explicit zero-cost ingredients", async () => {
    searchIngredients.mockResolvedValue([
      {
        id: "ing-1",
        organizationId: "org-1",
        name: "Ice water",
        defaultUnit: "L",
        costPerUnit: "0",
        category: "general|explicit-zero",
      },
    ]);
    getIngredient.mockResolvedValue({
      id: "ing-1",
      organizationId: "org-1",
      name: "Ice water",
      defaultUnit: "L",
      costPerUnit: "0",
      category: "general|explicit-zero",
    });

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Ice water", quantity: 2, unit: "L" }],
    });

    expect(lines[0]?.matchStatus).toBe("verified");
    expect(lines[0]?.priceStatus).toBe("explicit_zero");
    expect(lines[0]?.priced).toBe(true);
  });

  it("flags incompatible pricing units", async () => {
    searchIngredients.mockResolvedValue([
      { id: "ing-1", organizationId: "org-1", name: "Eggs", defaultUnit: "each", costPerUnit: "0.5" },
    ]);
    getIngredient.mockResolvedValue({
      id: "ing-1",
      organizationId: "org-1",
      name: "Eggs",
      defaultUnit: "each",
      costPerUnit: "0.5",
    });

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Eggs", quantity: 500, unit: "g" }],
    });

    expect(lines[0]?.matchStatus).toBe("incompatible_units");
    expect(lines[0]?.priced).toBe(false);
  });

  it("rejects cross-organisation ingredient binding", async () => {
    searchIngredients.mockResolvedValue([
      { id: "ing-x", organizationId: "org-other", name: "Butter", defaultUnit: "kg", costPerUnit: "7.2" },
    ]);
    getIngredient.mockResolvedValue({
      id: "ing-x",
      organizationId: "org-other",
      name: "Butter",
      defaultUnit: "kg",
      costPerUnit: "7.2",
    });

    const lines = await resolveRecipeIngredientsForOrg({
      organizationId: "org-1",
      lines: [{ name: "Butter", quantity: 180, unit: "g" }],
    });

    expect(lines[0]?.matchStatus).toBe("draft_unmatched");
    expect(lines[0]?.ingredientId).toBeNull();
    expect(createIngredient).not.toHaveBeenCalled();
  });

  it("summarises unresolved drafts as incomplete costing", () => {
    const summary = summarizeCostingIntegrity([
      {
        lineKey: "1",
        ingredientId: null,
        ingredientName: "Mystery spice",
        quantity: "10",
        unit: "g",
        notes: "",
        matchStatus: "draft_unmatched",
        priced: false,
        costPerUnit: 0,
        priceStatus: "unknown",
        priceUnit: null,
        suggestedMatches: [],
        persistToRecipe: false,
      },
    ]);
    expect(summary.costingStatus).toBe("incomplete");
    expect(summary.draftCount).toBe(1);
  });
});
