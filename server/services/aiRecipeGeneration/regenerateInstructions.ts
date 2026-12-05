import { storage } from "../../storage.js";
import { aiRecipeModelOutputSchema } from "./aiRecipeSchema.js";
import { formatInstructionsFromStages, validateAiRecipeCulinaryOutput } from "./validateAiRecipe.js";
import { generateGeminiAiRecipe } from "./geminiAiRecipeProvider.js";
import { generateMockAiRecipe } from "./mockAiRecipeProvider.js";
import { aiRecipeGenerateRequestSchema } from "./aiRecipeSchema.js";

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

  let requestPayload: ReturnType<typeof aiRecipeGenerateRequestSchema.parse>;
  try {
    const parsed = JSON.parse(String(recipe.aiPrompt || "{}"));
    requestPayload = aiRecipeGenerateRequestSchema.parse(parsed.request || parsed);
  } catch {
    requestPayload = aiRecipeGenerateRequestSchema.parse({
      cuisineType: recipe.cuisine || "Modern",
      eventType: recipe.category || "main course",
      serviceStyle: recipe.serviceStyle || "buffet",
      recipeCategory: recipe.category || "main course",
      guestCount: Number(recipe.servings) || 10,
      ingredientsOnHand: (recipe.ingredients || []).map((ri: any) => ri.ingredient?.name).filter(Boolean),
    });
  }

  const provider = String(process.env.AI_RECIPE_PROVIDER || "").toLowerCase();
  const useMock =
    provider === "mock" ||
    process.env.NODE_ENV === "test" ||
    !process.env.GEMINI_API_KEY ||
    String(process.env.GEMINI_API_KEY).includes("placeholder");

  const full = useMock
    ? generateMockAiRecipe(requestPayload)
    : await generateGeminiAiRecipe({
        request: requestPayload,
        correctionHint:
          `Regenerate instructionStages only; keep ingredient list and quantities equivalent to: ${(recipe.ingredients || [])
            .map((ri: any) => `${ri.ingredient?.name} ${ri.quantity} ${ri.unit}`)
            .join("; ")}. ${params.focusNotes || ""}`.trim(),
      });

  const modelOutput = aiRecipeModelOutputSchema.parse(full);
  const issues = validateAiRecipeCulinaryOutput(modelOutput);
  if (issues.length > 0) {
    return {
      ok: false as const,
      status: 422,
      error: "Regenerated instructions failed validation.",
      validationIssues: issues,
    };
  }

  const instructions = formatInstructionsFromStages(modelOutput.instructionStages);
  const updated = await storage.updateRecipe(params.recipeId, params.organizationId, {
    instructions,
    prepTime: modelOutput.activePrepMinutes,
    cookTime: modelOutput.cookMinutes,
    passivePrepTime: modelOutput.passivePrepMinutes,
    aiApprovalStatus: "draft",
  } as any);

  return { ok: true as const, recipe: updated, instructions };
}