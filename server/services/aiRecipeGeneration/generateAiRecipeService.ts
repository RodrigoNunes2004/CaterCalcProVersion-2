import { createHash } from "crypto";
import { storage } from "../../storage.js";
import { calculateRecipeCost } from "../pricingEngine.js";
import {
  aiRecipeGenerateRequestSchema,
  aiRecipeModelOutputSchema,
  extractionConfirmSchema,
  type AiRecipeGenerateRequest,
  type AiRecipeModelOutput,
} from "./aiRecipeSchema.js";
import {
  formatInstructionsFromStages,
  validateAiRecipeCulinaryOutput,
} from "./validateAiRecipe.js";
import { generateMockAiRecipe } from "./mockAiRecipeProvider.js";
import { generateGeminiAiRecipe } from "./geminiAiRecipeProvider.js";
import {
  hasUnresolvedIngredientLines,
  resolveRecipeIngredientsForOrg,
  summarizeCostingIntegrity,
} from "./resolveIngredients.js";
import { verifyRecipeCostingIntegrity } from "../../lib/recipeCostingIntegrity.js";
import {
  buildPhaseDCompatibilityStub,
  deriveAiWorkflowStatus,
  getResolutionLines,
  parseAiRecipeMetadata,
  serializeAiRecipeMetadata,
  type AiRecipeMetadata,
} from "./aiRecipeMetadata.js";
import {
  markImagesAnalysed,
  pinVisualReferencesDuringGeneration,
  resolveImagesForAiGeneration,
  type ResolvedProviderImage,
} from "./resolveGenerationImages.js";
import { isMultimodalAiRecipeEnabled } from "../recipeImages/featureGates.js";

const MAX_GENERATION_ATTEMPTS = 2;

/** In-flight dedupe for identical multimodal/text generation requests per organisation. */
const inFlightGenerations = new Map<string, Promise<unknown>>();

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

function requestDedupeKey(organizationId: string, request: AiRecipeGenerateRequest): string {
  const payload = JSON.stringify({
    organizationId,
    generationMode: request.generationMode,
    recipeName: request.recipeName,
    guestCount: request.guestCount,
    imageIds: (request.imageReferences || []).map((r) => r.imageId).sort(),
    extractionReviewOnly: request.extractionReviewOnly,
    confirmedOriginalServings: request.confirmedOriginalServings,
  });
  return createHash("sha256").update(payload).digest("hex");
}

async function callProvider(params: {
  request: AiRecipeGenerateRequest;
  inventoryIngredientNames: string[];
  correctionHint?: string;
  images: ResolvedProviderImage[];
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
      images: params.images,
    });
  } catch (error) {
    console.error("Gemini AI recipe generation failed:", error);
    const generationMode = params.request.generationMode || "text_only";
    // Never silently fabricate a recipe when image analysis fails.
    if (generationMode !== "text_only") {
      throw error;
    }
    const allowFallback =
      process.env.NODE_ENV === "development" ||
      String(process.env.AI_RECIPE_FALLBACK_MOCK || "").toLowerCase() === "true";
    if (allowFallback) {
      console.warn("Using mock AI recipe provider after Gemini failure (text_only only).");
      return generateMockAiRecipe(params.request);
    }
    throw error;
  }
}

function mergeCostingWithDrafts(costing: any, lines: ReturnType<typeof getResolutionLines>) {
  const draftExtras = lines
    .filter((l) => !l.persistToRecipe || !l.ingredientId)
    .map((l) => ({
      id: l.lineKey,
      name: l.ingredientName,
      originalQuantity: Number(l.quantity),
      scaledQuantity: Number(l.quantity),
      unit: l.unit,
      priceUnit: l.priceUnit || l.unit,
      costPerUnit: 0,
      totalCost: 0,
      lineCost: null,
      priced: false,
      conversionStatus: "missing_price",
      costingWarning: `Unresolved ingredient (${l.matchStatus})`,
      notes: l.notes,
      matchStatus: l.matchStatus,
      lineKey: l.lineKey,
    }));

  const hasUnresolved = hasUnresolvedIngredientLines(lines) || lines.some((l) => !l.priced);
  const costingComplete = Boolean(costing?.costingComplete) && !hasUnresolved;
  const integrity = summarizeCostingIntegrity(lines);

  return {
    ...(costing || {}),
    ingredients: [...(costing?.ingredients || []), ...draftExtras],
    costingComplete,
    costingStatus: costingComplete ? "complete" : integrity.costingStatus,
    unpricedIngredientCount: (costing?.unpricedIngredientCount || 0) + draftExtras.length,
    knownSubtotal: costing?.knownSubtotal ?? 0,
    costPerServing: costingComplete ? costing?.costPerServing ?? null : null,
  };
}

function multimodalMetadataFields(modelOutput: AiRecipeModelOutput) {
  return {
    generationMode: modelOutput.generationMode,
    visualObservations: modelOutput.visualObservations,
    extractedSourceContent: modelOutput.extractedSourceContent,
    inferredIngredients: modelOutput.inferredIngredients,
    uncertainIngredients: modelOutput.uncertainIngredients,
    unreadableSections: modelOutput.unreadableSections,
    reviewWarnings: modelOutput.reviewWarnings,
    sourceImageIds: modelOutput.sourceImageIds,
    platingRecommendations: modelOutput.platingRecommendations,
    proposedAdditionalIngredients: modelOutput.proposedAdditionalIngredients,
  };
}

async function persistGeneratedRecipe(params: {
  organizationId: string;
  request: AiRecipeGenerateRequest;
  modelOutput: AiRecipeModelOutput;
}) {
  const { organizationId, request, modelOutput } = params;
  const instructions = formatInstructionsFromStages(modelOutput.instructionStages);
  const resolvedIngredients = await resolveRecipeIngredientsForOrg({
    organizationId,
    lines: modelOutput.ingredients.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      preparationNotes: i.preparationNotes,
    })),
  });
  const costingIntegrity = summarizeCostingIntegrity(resolvedIngredients);

  const metadata: AiRecipeMetadata = {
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
      allergenCertainty: modelOutput.allergenCertainty,
      foodSafetyNotes: modelOutput.foodSafetyNotes,
      aiAssumptions: modelOutput.aiAssumptions,
      instructionStages: modelOutput.instructionStages,
      additionalIngredientsSuggested: modelOutput.additionalIngredientsSuggested,
      ...multimodalMetadataFields(modelOutput),
    },
    ingredientResolution: {
      lines: resolvedIngredients,
      updatedAt: new Date().toISOString(),
    },
    culinaryReview: {
      status: "pending",
      reviewedAt: null,
      safetyVerificationRequired: true,
      safetyVerifiedAt: null,
      notes:
        "AI food-safety and allergen notes are recommendations only until a chef verifies them.",
    },
    instructionStages: modelOutput.instructionStages,
    visualReferences: (request.imageReferences || []).map((r) => ({
      imageId: r.imageId,
      caption: r.caption,
    })),
    proposedIngredientChanges: (modelOutput.proposedAdditionalIngredients || []).map((p) => ({
      reason: p.reason,
      proposedName: p.name,
    })),
    extractedSourceContent: modelOutput.extractedSourceContent,
    phaseDReady: buildPhaseDCompatibilityStub(),
  };

  const workflowStatus = deriveAiWorkflowStatus({
    approvalStatus: "draft",
    costingStatus: costingIntegrity.costingStatus,
    lines: resolvedIngredients,
    culinaryReviewStatus: "pending",
  });

  const createdRecipe = await storage.createRecipe({
    organizationId,
    name: modelOutput.recipeName,
    description: modelOutput.description,
    servings: modelOutput.servings,
    instructions,
    category: modelOutput.recipeCategory,
    prepTime: modelOutput.activePrepMinutes,
    cookTime: modelOutput.cookMinutes,
    passivePrepTime: modelOutput.passivePrepMinutes,
    isAIGenerated: true,
    aiPrompt: serializeAiRecipeMetadata(metadata),
    aiApprovalStatus: "draft",
    aiCostingStatus: costingIntegrity.costingStatus,
    cuisine: modelOutput.cuisine,
    serviceStyle: modelOutput.serviceStyle,
  } as any);

  for (const line of resolvedIngredients) {
    if (!line.persistToRecipe || !line.ingredientId) continue;
    await storage.addIngredientToRecipe({
      recipeId: createdRecipe.id,
      ingredientId: line.ingredientId,
      quantity: line.quantity,
      unit: line.unit,
      notes: line.notes,
    });
  }

  const costingRaw = await calculateRecipeCost(
    createdRecipe.id,
    modelOutput.servings,
    organizationId
  );
  const costing = mergeCostingWithDrafts(costingRaw, resolvedIngredients);

  await storage.updateRecipe(createdRecipe.id, organizationId, {
    aiCostingStatus: costing.costingStatus,
  } as any);

  return {
    ok: true as const,
    recipe: await storage.getRecipe(createdRecipe.id, organizationId),
    costing,
    costingIntegrity,
    ingredientLines: resolvedIngredients,
    instructionStages: modelOutput.instructionStages,
    culinaryReview: metadata.culinaryReview,
    workflowStatus,
    modelMetadata: metadata.modelMetadata,
    extractionReview: modelOutput.extractedSourceContent
      ? {
          extractedSourceContent: modelOutput.extractedSourceContent,
          reviewWarnings: modelOutput.reviewWarnings,
          visualObservations: modelOutput.visualObservations,
          sourceImageIds: modelOutput.sourceImageIds,
        }
      : undefined,
    proposedIngredientChanges: metadata.proposedIngredientChanges,
    note:
      costing.costingStatus === "complete" && workflowStatus === "ready_for_approval"
        ? "AI draft created. Complete culinary review, then approve before menus or events."
        : "AI draft created. Resolve ingredient matches and complete culinary review before approval.",
    operational: false,
  };
}

async function runGeneration(params: {
  organizationId: string;
  body: unknown;
}) {
  const request = aiRecipeGenerateRequestSchema.parse(params.body || {});
  const generationMode = request.generationMode || "text_only";

  // Reject client-supplied remote URLs if accidentally present on body
  const rawBody = (params.body || {}) as Record<string, unknown>;
  if (rawBody.imageUrls || rawBody.externalImageUrl || rawBody.imageUrl) {
    return {
      ok: false as const,
      status: 400,
      error: "Arbitrary remote image URLs are not accepted. Upload images and pass authorised imageIds.",
      code: "REMOTE_URL_REJECTED",
    };
  }

  if (generationMode !== "text_only" && !isMultimodalAiRecipeEnabled()) {
    return {
      ok: false as const,
      status: 503,
      error:
        "Image-assisted recipe generation is not enabled in this environment yet. Use Create from text, or enable multimodal after durable image storage is approved.",
      code: "MULTIMODAL_DISABLED",
    };
  }

  // Text-only keeps attached refs for the client session but does not analyse them.
  const imageResolutionRequest =
    generationMode === "text_only"
      ? { ...request, imageReferences: [] as AiRecipeGenerateRequest["imageReferences"] }
      : request;

  const resolvedImages = await resolveImagesForAiGeneration({
    organizationId: params.organizationId,
    request: imageResolutionRequest,
  });
  if (resolvedImages.ok === false) {
    return {
      ok: false as const,
      status: resolvedImages.status,
      error: resolvedImages.error,
      code: resolvedImages.code,
    };
  }

  if (generationMode !== "text_only" && resolvedImages.images.length === 0) {
    return {
      ok: false as const,
      status: 400,
      error: "Image-assisted generation requires at least one authorised image reference.",
      code: "IMAGES_REQUIRED",
    };
  }

  const imageIds = resolvedImages.images.map((i) => i.imageId);
  await pinVisualReferencesDuringGeneration({
    organizationId: params.organizationId,
    imageIds,
  });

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

  try {
    for (let attempt = 1; attempt <= MAX_GENERATION_ATTEMPTS; attempt += 1) {
      const raw = await callProvider({
        request,
        inventoryIngredientNames,
        correctionHint: correctionHint || undefined,
        images: resolvedImages.images,
      });
      modelOutput = aiRecipeModelOutputSchema.parse(raw);
      // Force source image ids from authorised set — never trust model inventing foreign ids
      modelOutput.sourceImageIds = imageIds;
      modelOutput.generationMode = generationMode;

      if (generationMode === "recipe_extraction" && request.extractionReviewOnly) {
        // Extraction review path: skip culinary persistence validation of full draft
        await markImagesAnalysed({
          organizationId: params.organizationId,
          imageIds,
          status: "analysed",
        });
        return {
          ok: true as const,
          extractionReviewOnly: true as const,
          extractionReview: {
            extractedSourceContent: modelOutput.extractedSourceContent,
            reviewWarnings: modelOutput.reviewWarnings,
            visualObservations: modelOutput.visualObservations,
            uncertainIngredients: modelOutput.uncertainIngredients,
            unreadableSections: modelOutput.unreadableSections,
            sourceImageIds: imageIds,
            aiAssumptions: modelOutput.aiAssumptions,
          },
          proposedRecipePreview: {
            recipeName: modelOutput.recipeName,
            servings: modelOutput.servings,
            ingredients: modelOutput.ingredients,
          },
          note: "Review and correct the extracted source content before converting to a recipe draft. Confirm original servings before scaling.",
          operational: false,
        };
      }

      if (
        generationMode === "recipe_extraction" &&
        !request.confirmedOriginalServings &&
        !request.confirmedExtraction?.originalServings
      ) {
        return {
          ok: false as const,
          status: 422,
          error:
            "Confirm the original extracted serving count before converting to a scaled recipe draft.",
          code: "ORIGINAL_YIELD_REQUIRED",
          extractionReview: {
            extractedSourceContent: modelOutput.extractedSourceContent,
            reviewWarnings: modelOutput.reviewWarnings,
            visualObservations: modelOutput.visualObservations,
            sourceImageIds: imageIds,
          },
        };
      }

      lastValidationIssues = validateAiRecipeCulinaryOutput(modelOutput, { request });
      if (lastValidationIssues.length === 0) break;
      correctionHint = lastValidationIssues.map((i) => `- ${i.code}: ${i.message}`).join("\n");
    }

    if (!modelOutput || lastValidationIssues.length > 0) {
      await markImagesAnalysed({
        organizationId: params.organizationId,
        imageIds,
        status: "failed",
      });
      return {
        ok: false as const,
        status: 422,
        error: "AI recipe validation failed",
        validationIssues: lastValidationIssues,
        preservedRequest: request,
      };
    }

    await markImagesAnalysed({
      organizationId: params.organizationId,
      imageIds,
      status: "analysed",
    });

    return persistGeneratedRecipe({
      organizationId: params.organizationId,
      request,
      modelOutput,
    });
  } catch (error: any) {
    await markImagesAnalysed({
      organizationId: params.organizationId,
      imageIds,
      status: "failed",
    });
    throw error;
  }
}

export async function generateProfessionalAiRecipe(params: {
  organizationId: string;
  body: unknown;
}) {
  const request = aiRecipeGenerateRequestSchema.parse(params.body || {});
  const key = `${params.organizationId}:${requestDedupeKey(params.organizationId, request)}`;
  const existing = inFlightGenerations.get(key);
  if (existing) {
    return existing as ReturnType<typeof runGeneration>;
  }

  const promise = runGeneration(params).finally(() => {
    inFlightGenerations.delete(key);
  });
  inFlightGenerations.set(key, promise);
  return promise;
}

/** Convert a chef-confirmed extraction into a normal AI recipe draft. */
export async function confirmExtractionAndGenerateDraft(params: {
  organizationId: string;
  body: unknown;
}) {
  const confirmed = extractionConfirmSchema.parse(params.body || {});
  return generateProfessionalAiRecipe({
    organizationId: params.organizationId,
    body: {
      cuisineType: confirmed.cuisineType || "Modern European",
      eventType: "catering",
      serviceStyle: confirmed.serviceStyle || "buffet",
      recipeCategory: confirmed.recipeCategory || "main course",
      guestCount: confirmed.guestCount,
      availableEquipment: confirmed.availableEquipment,
      dietaryRequirements: confirmed.dietaryRequirements,
      ingredientsOnHand: [],
      ingredientsToExclude: [],
      prioritizeInventoryIngredients: true,
      suggestSeasonalIngredients: false,
      includeFoodSafetyCheckpoints: true,
      generationMode: "recipe_extraction",
      extractionReviewOnly: false,
      confirmedOriginalServings: confirmed.confirmedOriginalServings,
      confirmedExtraction: {
        ...confirmed.confirmedExtraction,
        originalServings: confirmed.confirmedOriginalServings,
      },
      imageReferences: confirmed.imageReferences,
      recipeName: confirmed.confirmedExtraction.recipeName,
    },
  });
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

  const metadata = parseAiRecipeMetadata(recipe.aiPrompt);
  const lines = getResolutionLines(metadata);

  if (hasUnresolvedIngredientLines(lines) || lines.some((l) => !l.priced)) {
    return {
      ok: false as const,
      error:
        "Unresolved or unpriced AI ingredients cannot be approved. Link, create, price, or remove draft lines first.",
    };
  }

  if ((metadata.culinaryReview?.status || "pending") !== "completed") {
    return {
      ok: false as const,
      error: "Culinary review is required before kitchen approval.",
    };
  }

  if (metadata.culinaryReview?.safetyVerificationRequired && !metadata.culinaryReview?.safetyVerifiedAt) {
    return {
      ok: false as const,
      error: "Chef must verify AI food-safety recommendations before approval.",
    };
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
      error:
        costingVerification.error ||
        "Costing is incomplete. Price or match all ingredients before approval.",
    };
  }

  const hasPlaceholder = (recipe.ingredients || []).some((ri: any) =>
    String(ri.notes || "").toLowerCase().includes("placeholder")
  );
  if (hasPlaceholder) {
    return { ok: false as const, error: "Placeholder ingredient data cannot be approved." };
  }

  const workflowStatus = deriveAiWorkflowStatus({
    approvalStatus: "draft",
    costingStatus: recipe.aiCostingStatus,
    lines,
    culinaryReviewStatus: metadata.culinaryReview?.status,
  });
  if (workflowStatus !== "ready_for_approval") {
    return {
      ok: false as const,
      error: `Recipe is not ready for approval (status: ${workflowStatus}).`,
    };
  }

  const updated = await storage.updateRecipe(params.recipeId, params.organizationId, {
    aiApprovalStatus: "approved",
  } as any);

  return { ok: true as const, recipe: updated, workflowStatus: "approved" as const };
}

export async function markCulinaryReviewComplete(params: {
  organizationId: string;
  recipeId: string;
  notes?: string;
  verifySafety: boolean;
  reviewedBy?: string;
}) {
  const recipe = await storage.getRecipe(params.recipeId, params.organizationId);
  if (!recipe) return { ok: false as const, status: 404, error: "Recipe not found" };
  if (!recipe.isAIGenerated) {
    return { ok: false as const, status: 400, error: "Only AI-generated recipes use culinary review." };
  }

  const metadata = parseAiRecipeMetadata(recipe.aiPrompt);
  if (!params.verifySafety) {
    return {
      ok: false as const,
      status: 400,
      error: "Chef safety verification is required to complete culinary review.",
    };
  }

  metadata.culinaryReview = {
    status: "completed",
    reviewedAt: new Date().toISOString(),
    reviewedBy: params.reviewedBy || null,
    notes: params.notes || metadata.culinaryReview?.notes,
    safetyVerificationRequired: true,
    safetyVerifiedAt: new Date().toISOString(),
  };

  const lines = getResolutionLines(metadata);
  const workflowStatus = deriveAiWorkflowStatus({
    approvalStatus: recipe.aiApprovalStatus,
    costingStatus: recipe.aiCostingStatus,
    lines,
    culinaryReviewStatus: "completed",
  });

  const updated = await storage.updateRecipe(params.recipeId, params.organizationId, {
    aiPrompt: serializeAiRecipeMetadata(metadata),
    aiApprovalStatus: "draft",
  } as any);

  return {
    ok: true as const,
    recipe: updated,
    culinaryReview: metadata.culinaryReview,
    workflowStatus,
  };
}

export async function updateRecipeInstructionsContent(params: {
  organizationId: string;
  recipeId: string;
  instructions?: string;
  instructionStages?: ReturnType<typeof aiRecipeModelOutputSchema.parse>["instructionStages"];
  prepTime?: number;
  cookTime?: number;
  passivePrepTime?: number;
}) {
  const recipe = await storage.getRecipe(params.recipeId, params.organizationId);
  if (!recipe) return { ok: false as const, status: 404, error: "Recipe not found" };
  if (!recipe.isAIGenerated) {
    return { ok: false as const, status: 400, error: "Only AI-generated recipes support this editor." };
  }

  const metadata = parseAiRecipeMetadata(recipe.aiPrompt);
  let instructions = params.instructions;
  if (params.instructionStages) {
    metadata.instructionStages = params.instructionStages;
    if (metadata.modelMetadata) {
      metadata.modelMetadata.instructionStages = params.instructionStages;
    }
    instructions = formatInstructionsFromStages(params.instructionStages);
  }

  metadata.culinaryReview = {
    status: "pending",
    reviewedAt: null,
    reviewedBy: null,
    safetyVerificationRequired: true,
    safetyVerifiedAt: null,
    notes: metadata.culinaryReview?.notes,
  };

  const updated = await storage.updateRecipe(params.recipeId, params.organizationId, {
    instructions: instructions ?? recipe.instructions,
    prepTime: params.prepTime ?? recipe.prepTime,
    cookTime: params.cookTime ?? recipe.cookTime,
    passivePrepTime: params.passivePrepTime ?? recipe.passivePrepTime,
    aiPrompt: serializeAiRecipeMetadata(metadata),
    aiApprovalStatus: "draft",
  } as any);

  return {
    ok: true as const,
    recipe: updated,
    instructionStages: metadata.instructionStages,
    culinaryReview: metadata.culinaryReview,
    workflowStatus: deriveAiWorkflowStatus({
      approvalStatus: "draft",
      costingStatus: recipe.aiCostingStatus,
      lines: getResolutionLines(metadata),
      culinaryReviewStatus: "pending",
    }),
  };
}

export function resetAiGenerationInFlightForTests() {
  inFlightGenerations.clear();
}
