import { describe, expect, it } from "vitest";
import { generateMockAiRecipe } from "./aiRecipeGeneration/mockAiRecipeProvider.js";
import { validateAiRecipeCulinaryOutput } from "./aiRecipeGeneration/validateAiRecipe.js";
import { summarizeCostingIntegrity } from "./aiRecipeGeneration/resolveIngredients.js";
import { isAiRecipeOperational } from "../lib/aiRecipeOperational.js";

describe("AI recipe validation", () => {
  it("accepts realistic mock buffet recipe output", () => {
    const recipe = generateMockAiRecipe({
      cuisineType: "Modern European",
      eventType: "buffet",
      serviceStyle: "buffet",
      recipeCategory: "main course",
      dietaryRequirements: [],
      ingredientsOnHand: ["chicken", "garlic"],
      ingredientsToExclude: [],
      guestCount: 30,
      prioritizeInventoryIngredients: true,
      suggestSeasonalIngredients: false,
      includeFoodSafetyCheckpoints: true,
      availableEquipment: ["Oven"],
    });
    const issues = validateAiRecipeCulinaryOutput(recipe);
    expect(issues).toEqual([]);
    expect(recipe.ingredients.find((i) => i.name.toLowerCase().includes("garlic"))?.quantity).toBeLessThan(
      5000
    );
  });

  it("rejects uniform placeholder-like quantities", () => {
    const recipe = generateMockAiRecipe({
      cuisineType: "Modern",
      eventType: "buffet",
      serviceStyle: "buffet",
      recipeCategory: "main",
      dietaryRequirements: [],
      ingredientsOnHand: ["a", "b", "c"],
      ingredientsToExclude: [],
      guestCount: 30,
      prioritizeInventoryIngredients: false,
      suggestSeasonalIngredients: false,
      includeFoodSafetyCheckpoints: true,
      availableEquipment: ["Oven"],
    });
    recipe.ingredients = recipe.ingredients.slice(0, 3).map((i) => ({ ...i, quantity: 100 }));
    recipe.instructionStages = [
      { title: "Stage 1", steps: ["Prepare ingredients.", "Cook in stages.", "Plate and serve."] },
      { title: "Stage 2", steps: ["Prepare ingredients.", "Cook in stages.", "Plate and serve."] },
    ];
    const issues = validateAiRecipeCulinaryOutput(recipe);
    expect(issues.some((i) => i.code === "SUSPICIOUS_UNIFORM_QUANTITIES")).toBe(true);
    expect(issues.some((i) => i.code === "INSTRUCTIONS_TOO_SHORT" || i.code === "PLACEHOLDER_INSTRUCTION")).toBe(
      true
    );
  });
});

describe("AI recipe costing integrity", () => {
  it("marks unpriced lines as incomplete costing", () => {
    const summary = summarizeCostingIntegrity([
      {
        ingredientId: "1",
        ingredientName: "Salt",
        quantity: "10",
        unit: "g",
        notes: "",
        matchStatus: "created_unpriced",
        priced: false,
        costPerUnit: 0,
      },
    ]);
    expect(summary.costingStatus).toBe("incomplete");
  });
});

describe("AI recipe operational gate", () => {
  it("blocks unapproved AI drafts from operational workflows", () => {
    expect(isAiRecipeOperational({ isAIGenerated: true, aiApprovalStatus: "draft" })).toBe(false);
    expect(
      isAiRecipeOperational({
        isAIGenerated: true,
        aiApprovalStatus: "approved",
        aiCostingStatus: "complete",
      })
    ).toBe(true);
    expect(
      isAiRecipeOperational({
        isAIGenerated: true,
        aiApprovalStatus: "approved",
        aiCostingStatus: "partial",
      })
    ).toBe(false);
    expect(isAiRecipeOperational({ isAIGenerated: false, aiApprovalStatus: "draft" })).toBe(true);
  });

  it("treats approved AI recipes with partial stored costing as non-operational", () => {
    expect(
      isAiRecipeOperational({
        isAIGenerated: true,
        aiApprovalStatus: "approved",
        aiCostingStatus: "partial",
      })
    ).toBe(false);
  });
});