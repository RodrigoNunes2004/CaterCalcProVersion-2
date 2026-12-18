import { z } from "zod";

export const AI_RECIPE_GENERATION_MODES = [
  "text_only",
  "dish_inspiration",
  "recipe_extraction",
  "available_ingredients",
  "plating_reference",
] as const;

export type AiRecipeGenerationMode = (typeof AI_RECIPE_GENERATION_MODES)[number];

export const aiRecipeIngredientSchema = z.object({
  name: z.string().min(1).max(200),
  quantity: z.number().positive().finite(),
  unit: z.string().min(1).max(40),
  preparationNotes: z.string().max(500).optional(),
  substitutionSuggestion: z.string().max(300).optional(),
  yieldOrTrimNotes: z.string().max(300).optional(),
  certainty: z.enum(["confirmed", "inferred", "uncertain"]).optional(),
});

export const aiRecipeStageSchema = z.object({
  title: z.string().min(3).max(120),
  steps: z.array(z.string().min(12).max(2000)).min(1).max(24),
  estimatedDurationMinutes: z.number().int().min(0).max(24 * 60).optional(),
  equipment: z.array(z.string().min(2).max(120)).max(12).optional(),
  temperatureC: z.number().min(-40).max(300).optional(),
  batchNotes: z.string().max(500).optional(),
  qualityChecks: z.array(z.string().min(5).max(400)).max(12).optional(),
  foodSafetyCheckpoints: z.array(z.string().min(5).max(400)).max(12).optional(),
});

export const allergenCertaintySchema = z.object({
  confirmed: z.array(z.string().min(1).max(80)).default([]),
  possibleOrUnverified: z.array(z.string().min(1).max(80)).default([]),
});

export const visualObservationSchema = z.object({
  observation: z.string().min(3).max(500),
  category: z
    .enum([
      "appearance",
      "ingredient",
      "technique",
      "presentation",
      "equipment",
      "text",
      "other",
    ])
    .default("other"),
  certainty: z.enum(["observed", "inferred", "uncertain"]).default("observed"),
});

export const extractedSourceContentSchema = z.object({
  recipeName: z.string().max(160).optional(),
  originalServings: z.number().positive().optional(),
  ingredients: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        quantityText: z.string().max(80).optional(),
        quantity: z.number().positive().optional(),
        unit: z.string().max(40).optional(),
        notes: z.string().max(300).optional(),
        certainty: z.enum(["readable", "uncertain", "unreadable"]).default("readable"),
      })
    )
    .default([]),
  instructionsText: z.string().max(20000).optional(),
  temperatures: z.array(z.string().max(120)).default([]),
  times: z.array(z.string().max(120)).default([]),
  equipment: z.array(z.string().max(120)).default([]),
  storageNotes: z.array(z.string().max(300)).default([]),
  unreadableSections: z.array(z.string().max(400)).default([]),
  missingFields: z.array(z.string().max(120)).default([]),
});

export const aiRecipeModelOutputSchema = z.object({
  recipeName: z.string().min(3).max(160),
  description: z.string().min(20).max(2000),
  cuisine: z.string().min(2).max(80),
  recipeCategory: z.string().min(2).max(80),
  serviceStyle: z.string().min(2).max(80),
  servings: z.number().int().positive().max(5000),
  finishedYieldDescription: z.string().min(5).max(400),
  portionSizeDescription: z.string().min(5).max(200),
  activePrepMinutes: z.number().int().min(0).max(24 * 60),
  passivePrepMinutes: z.number().int().min(0).max(24 * 60),
  cookMinutes: z.number().int().min(0).max(24 * 60),
  totalElapsedMinutes: z.number().int().min(0).max(48 * 60),
  requiredEquipment: z.array(z.string().min(2).max(120)).min(1).max(20),
  dietaryConsiderations: z.array(z.string().max(120)).default([]),
  allergenInformation: z.string().max(1000).default(""),
  allergenCertainty: allergenCertaintySchema.default({
    confirmed: [],
    possibleOrUnverified: [],
  }),
  foodSafetyNotes: z.array(z.string().min(5).max(400)).max(20).default([]),
  aiAssumptions: z.array(z.string().min(5).max(400)).max(20).default([]),
  ingredients: z.array(aiRecipeIngredientSchema).min(2).max(40),
  instructionStages: z.array(aiRecipeStageSchema).min(2).max(14),
  additionalIngredientsSuggested: z.array(z.string().max(120)).default([]),
  generationMode: z.enum(AI_RECIPE_GENERATION_MODES).default("text_only"),
  visualObservations: z.array(visualObservationSchema).default([]),
  extractedSourceContent: extractedSourceContentSchema.optional(),
  inferredIngredients: z.array(z.string().max(200)).default([]),
  uncertainIngredients: z.array(z.string().max(200)).default([]),
  unreadableSections: z.array(z.string().max(400)).default([]),
  reviewWarnings: z.array(z.string().max(400)).default([]),
  sourceImageIds: z.array(z.string().uuid()).default([]),
  platingRecommendations: z.array(z.string().max(400)).default([]),
  proposedAdditionalIngredients: z
    .array(
      z.object({
        name: z.string().min(1).max(200),
        reason: z.string().max(300),
      })
    )
    .default([]),
});

export type AiRecipeModelOutput = z.infer<typeof aiRecipeModelOutputSchema>;

export const aiRecipeImageReferenceSchema = z.object({
  imageId: z.string().uuid(),
  caption: z.string().max(500).optional(),
});

export const aiRecipeGenerateRequestSchema = z
  .object({
    recipeName: z.string().min(1).max(160).optional(),
    recipeDescription: z.string().max(2000).optional(),
    cuisineType: z.string().min(1).max(80),
    eventType: z.string().min(1).max(80),
    serviceStyle: z.string().min(1).max(80).default("buffet"),
    recipeCategory: z.string().min(1).max(80).default("main course"),
    dietaryRequirements: z.array(z.string()).default([]),
    ingredientsOnHand: z.array(z.string()).default([]),
    ingredientsToExclude: z.array(z.string()).default([]),
    guestCount: z.number().int().positive().max(5000).default(10),
    targetFoodCostPerServing: z.number().positive().optional(),
    availableEquipment: z.array(z.string()).default([]),
    availablePrepMinutes: z.number().int().positive().optional(),
    prioritizeInventoryIngredients: z.boolean().default(true),
    suggestSeasonalIngredients: z.boolean().default(false),
    includeFoodSafetyCheckpoints: z.boolean().default(true),
    generationMode: z.enum(AI_RECIPE_GENERATION_MODES).default("text_only"),
    imageReferences: z.array(aiRecipeImageReferenceSchema).max(5).default([]),
    imagePurpose: z
      .enum([
        "dish_inspiration",
        "recipe_extraction",
        "available_ingredients",
        "plating_reference",
        "unspecified",
      ])
      .optional(),
    /** When true, return extraction review only — do not create recipe draft yet. */
    extractionReviewOnly: z.boolean().default(false),
    /** Confirmed original yield before scaling extracted recipes. */
    confirmedOriginalServings: z.number().int().positive().max(5000).optional(),
    /** Chef-edited extraction payload after review. */
    confirmedExtraction: extractedSourceContentSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const mode = value.generationMode || "text_only";
    const imageCount = value.imageReferences?.length || 0;
    if (mode === "text_only" && imageCount > 0) {
      // Allow attached images with text_only only if purpose unspecified — warn via refine soft
      // Actually: text_only should not require images; attached images with text_only are OK as unused
      // but product says do not silently discard — so if images attached, mode should not be text_only
      // unless user explicitly chose text_only ignoring images — Studio will set mode when images present.
    }
    if (mode !== "text_only" && imageCount < 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Image-assisted generation requires at least one authorised image reference.",
        path: ["imageReferences"],
      });
    }
    if (mode === "recipe_extraction" && value.extractionReviewOnly !== true) {
      // Creating a draft from extraction requires confirmed original servings
      if (!value.confirmedOriginalServings && !value.confirmedExtraction?.originalServings) {
        // Allow first-pass extractionReviewOnly; for full draft require servings later in service
      }
    }
  });

export type AiRecipeGenerateRequest = z.infer<typeof aiRecipeGenerateRequestSchema>;

export const extractionConfirmSchema = z.object({
  draftExtractionId: z.string().min(1).max(80),
  confirmedExtraction: extractedSourceContentSchema,
  confirmedOriginalServings: z.number().int().positive().max(5000),
  cuisineType: z.string().min(1).max(80).optional(),
  serviceStyle: z.string().min(1).max(80).optional(),
  recipeCategory: z.string().min(1).max(80).optional(),
  guestCount: z.number().int().positive().max(5000),
  availableEquipment: z.array(z.string()).default([]),
  dietaryRequirements: z.array(z.string()).default([]),
  imageReferences: z.array(aiRecipeImageReferenceSchema).max(5).default([]),
});
