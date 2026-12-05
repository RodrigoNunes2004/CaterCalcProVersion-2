import { z } from "zod";

export const aiRecipeIngredientSchema = z.object({
  name: z.string().min(1).max(200),
  quantity: z.number().positive().finite(),
  unit: z.string().min(1).max(40),
  preparationNotes: z.string().max(500).optional(),
  substitutionSuggestion: z.string().max(300).optional(),
  yieldOrTrimNotes: z.string().max(300).optional(),
});

export const aiRecipeStageSchema = z.object({
  title: z.string().min(3).max(120),
  steps: z.array(z.string().min(12).max(2000)).min(1).max(24),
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
  ingredients: z.array(aiRecipeIngredientSchema).min(2).max(40),
  instructionStages: z.array(aiRecipeStageSchema).min(2).max(12),
  additionalIngredientsSuggested: z.array(z.string().max(120)).default([]),
});

export type AiRecipeModelOutput = z.infer<typeof aiRecipeModelOutputSchema>;

export const aiRecipeGenerateRequestSchema = z.object({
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
});

export type AiRecipeGenerateRequest = z.infer<typeof aiRecipeGenerateRequestSchema>;