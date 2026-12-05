import { storage } from "../../storage.js";
import { calculateRecipeCost } from "../pricingEngine.js";
import {
  aiRecipeGenerateRequestSchema,
  aiRecipeModelOutputSchema,
  type AiRecipeGenerateRequest,
} from "./aiRecipeSchema.js";
import {
  formatInstructionsFromStages,
  validateAiRecipeCulinaryOutput,
} from "./validateAiRecipe.js";
import { generateMockAiRecipe } from "./mockAiRecipeProvider.js";
import { generateGeminiAiRecipe } from "./geminiAiRecipeProvider.js";
import {
  resolveRecipeIngredientsForOrg,
  summarizeCostingIntegrity,
} from "./resolveIngredients.js";
import { verifyRecipeCostingIntegrity } from "../../lib/recipeCostingIntegrity.js";

const MAX_GENERATION_ATTEMPTS = 2;

function geminiKeyConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && !key.includes("placeholder") && !key.includes("undefined"));
}

function resolveProviderMode(): "mock" | "gemini" {
  const explicit = String(process.env.AI_RECIPE_PROVIDER || "").toLowerCase();
  if (explicit === "mock") return "mock";
  if (explicit === "gemini") {
    if (!geminiKeyConfigured()) {
      throw new Error("AI_RECIPE_PROVIDER=gemini requires a valid GEMINI_API_KEY.");
    }
    return "gemini";
  }
  if (process.env.NODE_ENV === "test") return "mock";
  if (process.env.NODE_ENV === "development" && !geminiKeyConfigured()) return "mock";
  if (geminiKeyConfigured()) return "gemini";
  throw new Error(
    "AI recipe provider is not configured. Set GEMINI_API_KEY or AI_RECIPE_PROVIDER=mock for local development."
  );
}

async function callProvider(params: {
  request: AiRecipeGenerateRequest;
  inventoryIngredientNames: string[];
  correctionHint?: string;
}): Promise<ReturnType<typeof aiRecipeModelOutputSchema.parse>> {
  const mode = resolveProviderMode();
  if (mode === "mock") {
    return generateMockAiRecipe(params.request);
  }
  try {
    return await generateGeminiAiRecipe({
      request: params.request,
      inventoryIngredientNames: params.inventoryIngredientNames,
      correctionHint: params.correctionHint,
    });
  } catch (error) {
    console.error("Gemini AI recipe generation failed:", error);
    const allowFallback =
      process.env.NODE_ENV === "development" ||
      String(process.env.AI_RECIPE_FALLBACK_MOCK || "").toLowerCase() === "true";
    if (allowFallback) {
      console.warn("Using mock AI recipe provider after Gemini failure.");
      return generateMockAiRecipe(params.request);
    }
    throw error;
  }
}

export async function generateProfessionalAiRecipe(params: {
  organizationId: string;
  body: unknown;
}) {
  const request = aiRecipeGenerateRequestSchema.parse(params.body || {});

  let inventoryIngredientNames: string[] = [];
  if (request.prioritizeInventoryIngredients) {
    const inv = await storage.getInventoryItems(params.organizationId);
    inventoryIngredientNames = (inv || [])
      .map((row: any) => String(row.name || "").trim())
      .filter(Boolean)
      .slice(0, 80);
  }

  let modelOutput: Awaited<ReturnType<typeof callProvider>> | null = null;
  let lastValidationIssues: ReturnType<typeof validateAiRecipeCulinaryOutput> = [];
  let correctionHint = "";

  for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
    const raw = await callProvider({
      request,
      inventoryIngredientNames,
      correctionHint: correctionHint || undefined,
    });
    modelOutput = aiRecipeModelOutputSchema.parse(raw);
    lastValidationIssues = validateAiRecipeCulinaryOutput(modelOutput);
    if (lastValidationIssues.length === 0) break;
    correctionHint = lastValidationIssues.map((i) => `- ${i.code}: ${i.message}`).join("\n");
  }

  if (!modelOutput || lastValidationIssues.length > 0) {
    return {
      ok: false as const,
      error: "AI recipe validation failed",
      validationIssues: lastValidationIssues,
      preservedRequest: request,
    };
  }

  const instructions = formatInstructionsFromStages(modelOutput.instructionStages);
  const resolvedIngredients = await resolveRecipeIngredientsForOrg({
    organizationId: params.organizationId,
    lines: modelOutput.ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      preparationNotes: i.preparationNotes,
    })),
  });
  const costingIntegrity = summarizeCostingIntegrity(resolvedIngredients);

  const metadata = {
    request,
    modelMetadata: {
      cuisine: modelOutput.cuisine,
      serviceStyle: modelOutput.serviceStyle,
      recipeCategory: modelOutput.recipeCategory,
      finishedYieldDescription: modelOutput.finishedYieldDescription,
      portionSizeDescription: modelOutput.portionSizeDescription,
      requiredEquipment: modelOutput.requiredEquipment,
      dietaryConsiderations: modelOutput.dietaryConsiderations,
      allergenInformation: modelOutput.allergenInformation,
      instructionStages: modelOutput.instructionStages,
      additionalIngredientsSuggested: modelOutput.additionalIngredientsSuggested,
    },
  };

  const createdRecipe = await storage.createRecipe({
    organizationId: params.organizationId,
    name: modelOutput.recipeName,
    description: modelOutput.description,
    servings: modelOutput.servings,
    instructions,
    category: modelOutput.recipeCategory,
    prepTime: modelOutput.activePrepMinutes,
    cookTime: modelOutput.cookMinutes,
    passivePrepTime: modelOutput.passivePrepMinutes,
    isAIGenerated: true,
    aiPrompt: JSON.stringify(metadata),
    aiApprovalStatus: "draft",
    aiCostingStatus: costingIntegrity.costingStatus,
    cuisine: modelOutput.cuisine,
    serviceStyle: modelOutput.serviceStyle,
  } as any);

  for (const line of resolvedIngredients) {
    await storage.addIngredientToRecipe({
      recipeId: createdRecipe.id,
      ingredientId: line.ingredientId,
      quantity: line.quantity,
      unit: line.unit,
      notes: line.notes,
    });
  }

  const costing = await calculateRecipeCost(
    createdRecipe.id,
    modelOutput.servings,
    params.organizationId
  );

  if (costing?.costingStatus) {
    await storage.updateRecipe(createdRecipe.id, params.organizationId, {
      aiCostingStatus: costing.costingStatus,
    } as any);
  }

  return {
    ok: true as const,
    recipe: await storage.getRecipe(createdRecipe.id, params.organizationId),
    costing,
    costingIntegrity,
    ingredientLines: resolvedIngredients,
    note:
      costingIntegrity.costingStatus === "complete"
        ? "AI draft created. Review and approve before adding to menus or events."
        : "AI draft created with incomplete costing. Resolve unpriced ingredients before approval.",
    operational: false,
  };
}

export async function approveAiRecipeDraft(params: {
  organizationId: string;
  recipeId: string;
}) {
  const recipe = await storage.getRecipe(params.recipeId, params.organizationId);
  if (!recipe) return { ok: false as const, error: "Recipe not found" };
  if (!recipe.isAIGenerated) {
    return { ok: false as const, error: "Only AI-generated drafts use this approval flow." };
  }
  if (recipe.aiApprovalStatus === "approved") {
    return { ok: true as const, recipe };
  }

  const instructions = String(recipe.instructions || "").trim();
  if (instructions.length < 200) {
    return {
      ok: false as const,
      error: "Instructions are too brief for operational approval.",
    };
  }

  const costingVerification = await verifyRecipeCostingIntegrity(
    params.recipeId,
    params.organizationId
  );
  if (!costingVerification.ok) {
    return {
      ok: false as const,
      error: costingVerification.error || "Costing is incomplete. Price or match all ingredients before approval.",
    };
  }

  const hasPlaceholder = (recipe.ingredients || []).some((ri: any) =>
    String(ri.notes || "").toLowerCase().includes("placeholder")
  );
  if (hasPlaceholder) {
    return { ok: false as const, error: "Placeholder ingredient data cannot be approved." };
  }

  const updated = await storage.updateRecipe(params.recipeId, params.organizationId, {
    aiApprovalStatus: "approved",
  } as any);

  return { ok: true as const, recipe: updated };
}