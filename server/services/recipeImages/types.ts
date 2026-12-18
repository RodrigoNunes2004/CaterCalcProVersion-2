export const RECIPE_IMAGE_SOURCES = [
  "upload",
  "camera",
  "clipboard",
  "ai_concept",
] as const;

export const RECIPE_IMAGE_PURPOSES = [
  "visual_reference",
  "recipe_photo",
] as const;

export const RECIPE_IMAGE_ANALYSIS_INTENTS = [
  "dish_inspiration",
  "recipe_extraction",
  "available_ingredients",
  "plating_reference",
  "unspecified",
] as const;

export const RECIPE_IMAGE_CATEGORIES = [
  "cover",
  "mise_en_place",
  "preparation",
  "cooking",
  "portioning",
  "plating",
  "buffet_presentation",
  "finished_dish",
  "screenshot",
  "other",
] as const;

export type RecipeImageSource = (typeof RECIPE_IMAGE_SOURCES)[number];
export type RecipeImagePurpose = (typeof RECIPE_IMAGE_PURPOSES)[number];
export type RecipeImageAnalysisIntent = (typeof RECIPE_IMAGE_ANALYSIS_INTENTS)[number];
export type RecipeImageCategory = (typeof RECIPE_IMAGE_CATEGORIES)[number];

export type StoredImageObject = {
  storageKey: string;
  sizeBytes: number;
  mimeType: string;
};

export type RecipeImageLimits = {
  maxFileBytes: number;
  maxImagesPerDraft: number;
  maxWidth: number;
  maxHeight: number;
  maxDecodedPixels: number;
  maxOrgBytes: number;
  processingMaxEdge: number;
  draftRetentionDays: number;
};

export const DEFAULT_RECIPE_IMAGE_LIMITS: RecipeImageLimits = {
  maxFileBytes: 10 * 1024 * 1024,
  maxImagesPerDraft: 5,
  maxWidth: 8000,
  maxHeight: 8000,
  maxDecodedPixels: 40_000_000,
  maxOrgBytes: 500 * 1024 * 1024,
  processingMaxEdge: 2048,
  draftRetentionDays: 7,
};

export type ImageObjectStorage = {
  putObject(params: {
    storageKey: string;
    body: Buffer;
    mimeType: string;
  }): Promise<StoredImageObject>;
  getObject(storageKey: string): Promise<Buffer | null>;
  deleteObject(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
};
