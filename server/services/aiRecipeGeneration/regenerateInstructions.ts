import { storage } from "../../storage.js";
import { aiRecipeModelOutputSchema } from "./aiRecipeSchema.js";
import { formatInstructionsFromStages, validateAiRecipeCulinaryOutput } from "./validateAiRecipe.js";
import { generateGeminiAiRecipe } from "./geminiAiRecipeProvider.js";
import { generateMockAiRecipe } from "./mockAiRecipeProvider.js";
import { aiRecipeGenerateRequestSchema } from "./aiRecipeSchema.js";
import {
  getResolutionLines,
  parseAiRecipeMetadata,
  serializeAiRecipeMetadata,
} from "./aiRecipeMetadata.js";
import { normalizeIngredientName } from "./resolveIngredients.js";

function ingredientSnapshot(recipe: any, metadataLines: ReturnType<typeof getResolutionLines>) {
  if (metadataLines.length > 0) {
    return metadataLines.map((l) => ({
      name: l.ingredientName,
      quantity: Number(l.quantity),
      unit: l.unit,
      ingredientId: l.ingredientId,
    }));
  }
  return (recipe.ingredients || []).map((ri: any) => ({
    name: String(ri.ingredient?.name || ""),
    quantity: Number(ri.quantity),
    unit: String(ri.unit || ""),
    ingredientId: String(ri.ingredientId || ""),
  }));
}

function detectProposedIngredientChanges(
  before: Array<{ name: string; quantity: number; unit: string }>,
  after: Array<{ name: string; quantity: number; unit: string }>
) {
  const beforeMap = new Map(
    before.map((b) => [normalizeIngredientName(b.name), b] as const)
  );
  const proposals: Array<{
    reason: string;
    proposedName: string;
    proposedQuantity?: number;
    proposedUnit?: string;
  }> = [];

  for (const item of after) {
    const key = normalizeIngredientName(item.name);
    const existing = beforeMap.get(key);
    if (!existing) {
      proposals.push({
        reason: "Model suggested an additional ingredient during instruction regeneration.",
        proposedName: item.name,
        proposedQuantity: item.quantity,
        proposedUnit: item.unit,
      });
      continue;
    }
    if (
      Math.abs(existing.quantity - item.quantity) > 0.0001 ||
      normalizeIngredientName(existing.unit) !== normalizeIngredientName(item.unit)
    ) {
      proposals.push({
        reason: "Model suggested a quantity/unit change; not applied automatically.",
        proposedName: item.name,
        proposedQuantity: item.quantity,
        proposedUnit: item.unit,
      });
    }
  }

  for (const item of before) {
    const key = normalizeIngredientName(item.name);
    if (![...after].some((a) => normalizeIngredientName(a.name) === key)) {
      proposals.push({
        reason: "Model omitted an existing ingredient during instruction regeneration.",
        proposedName: item.name,
        proposedQuantity: item.quantity,
        proposedUnit: item.unit,
      });
    }
  }

  return proposals;
}

export async function regenerateRecipeInstructions(params: {
  organizationId: string;
  recipeId: string;
  focusNotes?: string;
}) {
  const recipe = await storage.getRecipe(params.recipeId, params.organizationId);
  if (!recipe) return { ok: false as const, status: 404, error: "Recipe not found" };
  if (!recipe.isAIGenerated) {
    return { ok: false as const, status: 400, error: "Only AI-generated recipes support instruction regeneration." };
  }

  const metadata = parseAiRecipeMetadata(recipe.aiPrompt);
  const resolutionLines = getResolutionLines(metadata);
  const beforeIngredients = ingredientSnapshot(recipe, resolutionLines);

  let requestPayload: ReturnType<typeof aiRecipeGenerateRequestSchema.parse>;
  try {
    requestPayload = aiRecipeGenerateRequestSchema.parse(metadata.request || {});
  } catch {
    requestPayload = aiRecipeGenerateRequestSchema.parse({
      cuisineType: recipe.cuisine || "Modern",
      eventType: recipe.category || "main course",
      serviceStyle: recipe.serviceStyle || "buffet",
      recipeCategory: recipe.category || "main course",
      guestCount: Number(recipe.servings) || 10,
      ingredientsOnHand: beforeIngredients.map((i) => i.name).filter(Boolean),
      availableEquipment: Array.isArray((metadata.modelMetadata as any)?.requiredEquipment)
        ? (metadata.modelMetadata as any).requiredEquipment
        : [],
    });
  }

  const provider = String(process.env.AI_RECIPE_PROVIDER || "").toLowerCase();
  const useMock =
    provider === "mock" ||
    process.env.NODE_ENV === "test" ||
    !process.env.GEMINI_API_KEY ||
    String(process.env.GEMINI_API_KEY).includes("placeholder");

  const ingredientLock = beforeIngredients
    .map((i) => `${i.name} ${i.quantity} ${i.unit}`)
    .join("; ");

  const full = useMock
    ? generateMockAiRecipe(requestPayload)
    : await generateGeminiAiRecipe({
        request: requestPayload,
        correctionHint:
          `Regenerate instructionStages only. Keep ingredient names, quantities and units equivalent to: ${ingredientLock}. Do not change servings. ${params.focusNotes || ""}`.trim(),
      });

  const modelOutput = aiRecipeModelOutputSchema.parse(full);
  const issues = validateAiRecipeCulinaryOutput(modelOutput, { request: requestPayload });
  if (issues.length > 0) {
    return {
      ok: false as const,
      status: 422,
      error: "Regenerated instructions failed validation.",
      validationIssues: issues,
    };
  }

  const proposedIngredientChanges = detectProposedIngredientChanges(
    beforeIngredients,
    modelOutput.ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
    }))
  );

  const instructions = formatInstructionsFromStages(modelOutput.instructionStages);

  metadata.instructionStages = modelOutput.instructionStages;
  metadata.proposedIngredientChanges = proposedIngredientChanges;
  if (metadata.modelMetadata) {
    metadata.modelMetadata = {
      ...metadata.modelMetadata,
      instructionStages: modelOutput.instructionStages,
      foodSafetyNotes: modelOutput.foodSafetyNotes,
      aiAssumptions: modelOutput.aiAssumptions,
      allergenCertainty: modelOutput.allergenCertainty,
      allergenInformation: modelOutput.allergenInformation,
      requiredEquipment: modelOutput.requiredEquipment,
    };
  }
  metadata.culinaryReview = {
    status: "pending",
    reviewedAt: null,
    reviewedBy: null,
    safetyVerificationRequired: true,
    safetyVerifiedAt: null,
    notes: metadata.culinaryReview?.notes,
  };

  // Preserve ingredient resolution, quantities, pricing and photographs (none in B/C).
  const updated = await storage.updateRecipe(params.recipeId, params.organizationId, {
    instructions,
    prepTime: modelOutput.activePrepMinutes,
    cookTime: modelOutput.cookMinutes,
    passivePrepTime: modelOutput.passivePrepMinutes,
    aiApprovalStatus: "draft",
    aiPrompt: serializeAiRecipeMetadata(metadata),
  } as any);

  return {
    ok: true as const,
    recipe: updated,
    instructions,
    instructionStages: modelOutput.instructionStages,
    proposedIngredientChanges,
    ingredientLines: resolutionLines,
    costingPreserved: true,
    note:
      proposedIngredientChanges.length > 0
        ? "Instructions regenerated. Ingredient changes were proposed for review and were not applied."
        : "Instructions regenerated without changing ingredients, quantities or costing.",
  };
}
