import { storage } from "../storage.js";
import { verifyRecipeCostingIntegrity } from "./recipeCostingIntegrity.js";

export function isAiRecipeOperational(recipe: {
  isAIGenerated?: boolean | null;
  aiApprovalStatus?: string | null;
  aiCostingStatus?: string | null;
}): boolean {
  if (!recipe?.isAIGenerated) return true;
  if (String(recipe.aiApprovalStatus || "draft").toLowerCase() !== "approved") {
    return false;
  }
  const costing = String(recipe.aiCostingStatus || "complete").toLowerCase();
  if (costing !== "complete") {
    return false;
  }
  return true;
}

export function aiRecipeOperationalError(): string {
  return "This AI recipe draft must be reviewed, fully costed, and approved before it can be used in menus, events or prep lists.";
}

export async function assertRecipeEligibleForOperations(params: {
  recipeId: string;
  organizationId: string;
}): Promise<void> {
  const recipe = await storage.getRecipe(params.recipeId, params.organizationId);
  if (!recipe) {
    throw new Error("Recipe not found.");
  }
  await assertAiRecipeOperationalWithCosting({
    recipe: {
      id: params.recipeId,
      isAIGenerated: recipe.isAIGenerated,
      aiApprovalStatus: recipe.aiApprovalStatus,
      aiCostingStatus: recipe.aiCostingStatus,
    },
    organizationId: params.organizationId,
  });
}

export async function assertAiRecipeOperationalWithCosting(params: {
  recipe: {
    id: string;
    isAIGenerated?: boolean | null;
    aiApprovalStatus?: string | null;
    aiCostingStatus?: string | null;
  };
  organizationId: string;
}): Promise<void> {
  if (!params.recipe?.isAIGenerated) return;

  if (String(params.recipe.aiApprovalStatus || "draft").toLowerCase() !== "approved") {
    throw new Error(aiRecipeOperationalError());
  }

  const verification = await verifyRecipeCostingIntegrity(
    params.recipe.id,
    params.organizationId
  );
  if (!verification.ok) {
    throw new Error(verification.error || aiRecipeOperationalError());
  }
}