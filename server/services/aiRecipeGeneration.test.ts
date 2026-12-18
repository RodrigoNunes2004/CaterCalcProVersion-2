import { describe, expect, it } from "vitest";
import { generateMockAiRecipe } from "./aiRecipeGeneration/mockAiRecipeProvider.js";
import { validateAiRecipeCulinaryOutput } from "./aiRecipeGeneration/validateAiRecipe.js";
import { summarizeCostingIntegrity } from "./aiRecipeGeneration/resolveIngredients.js";
import { isAiRecipeOperational } from "../lib/aiRecipeOperational.js";
import { deriveAiWorkflowStatus } from "./aiRecipeGeneration/aiRecipeMetadata.js";
import { formatInstructionsFromStages } from "./aiRecipeGeneration/validateAiRecipe.js";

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
      availableEquipment: ["Commercial convection oven", "Stovetop", "Gastronorm trays", "Probe thermometer"],
    });
    const issues = validateAiRecipeCulinaryOutput(recipe, {
      request: {
        cuisineType: "Modern European",
        eventType: "buffet",
        availableEquipment: ["Commercial convection oven", "Stovetop", "Gastronorm trays", "Probe thermometer"],
      } as any,
    });
    expect(issues).toEqual([]);
    expect(recipe.instructionStages.length).toBeGreaterThanOrEqual(3);
    expect(recipe.allergenCertainty.confirmed.length).toBeGreaterThan(0);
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
      { title: "Stage 3", steps: ["Prepare ingredients.", "Cook in stages.", "Plate and serve."] },
    ];
    const issues = validateAiRecipeCulinaryOutput(recipe);
    expect(issues.some((i) => i.code === "SUSPICIOUS_UNIFORM_QUANTITIES")).toBe(true);
    expect(issues.some((i) => i.code === "INSTRUCTIONS_TOO_SHORT" || i.code === "PLACEHOLDER_INSTRUCTION")).toBe(
      true
    );
  });

  it("persists structured stages into numbered kitchen instructions", () => {
    const recipe = generateMockAiRecipe({
      cuisineType: "Modern European",
      eventType: "buffet",
      serviceStyle: "buffet",
      recipeCategory: "main course",
      dietaryRequirements: [],
      ingredientsOnHand: [],
      ingredientsToExclude: [],
      guestCount: 30,
      prioritizeInventoryIngredients: false,
      suggestSeasonalIngredients: false,
      includeFoodSafetyCheckpoints: true,
      availableEquipment: ["Oven"],
    });
    const text = formatInstructionsFromStages(recipe.instructionStages);
    expect(text).toContain("## Mise en place");
    expect(text).toMatch(/1\./);
    expect(text.toLowerCase()).toContain("chef verification required");
  });
});

describe("AI recipe costing integrity", () => {
  it("marks unpriced draft lines as incomplete costing", () => {
    const summary = summarizeCostingIntegrity([
      {
        lineKey: "1",
        ingredientId: null,
        ingredientName: "Salt",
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

describe("AI workflow status", () => {
  it("requires ingredient review, culinary review and complete costing before approval readiness", () => {
    expect(
      deriveAiWorkflowStatus({
        approvalStatus: "draft",
        costingStatus: "incomplete",
        culinaryReviewStatus: "pending",
        lines: [
          {
            lineKey: "1",
            ingredientId: null,
            ingredientName: "X",
            quantity: "1",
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
        ],
      })
    ).toBe("ingredient_review_required");

    expect(
      deriveAiWorkflowStatus({
        approvalStatus: "draft",
        costingStatus: "complete",
        culinaryReviewStatus: "pending",
        lines: [
          {
            lineKey: "1",
            ingredientId: "ing",
            ingredientName: "Butter",
            quantity: "180",
            unit: "g",
            notes: "",
            matchStatus: "verified",
            priced: true,
            costPerUnit: 7.2,
            priceStatus: "priced",
            priceUnit: "kg",
            suggestedMatches: [],
            persistToRecipe: true,
          },
        ],
      })
    ).toBe("culinary_review_required");

    expect(
      deriveAiWorkflowStatus({
        approvalStatus: "draft",
        costingStatus: "complete",
        culinaryReviewStatus: "completed",
        lines: [
          {
            lineKey: "1",
            ingredientId: "ing",
            ingredientName: "Butter",
            quantity: "180",
            unit: "g",
            notes: "",
            matchStatus: "verified",
            priced: true,
            costPerUnit: 7.2,
            priceStatus: "priced",
            priceUnit: "kg",
            suggestedMatches: [],
            persistToRecipe: true,
          },
        ],
      })
    ).toBe("ready_for_approval");
  });
});
