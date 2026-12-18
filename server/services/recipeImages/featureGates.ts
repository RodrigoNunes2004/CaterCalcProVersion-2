import { isRecipeImageStorageUnavailable } from "./storageAdapter.js";

/**
 * Image-assisted / multimodal AI is verified with mocks only.
 * Keep text-only generation available; require explicit enablement on hosted envs.
 */
export function isMultimodalAiRecipeEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const explicit = String(env.AI_RECIPE_MULTIMODAL_ENABLED || "")
    .toLowerCase()
    .trim();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;

  // Local development / tests may use multimodal with mock provider + memory/local storage.
  if (env.NODE_ENV === "test") return true;
  if (env.NODE_ENV === "development" && env.VERCEL !== "1") return true;

  // Vercel preview/production and other production hosts: fail closed until authorised.
  return false;
}

export function assertRecipeImageUploadAllowed(): {
  ok: true;
} | {
  ok: false;
  status: number;
  error: string;
  code: string;
} {
  if (!isMultimodalAiRecipeEnabled()) {
    return {
      ok: false,
      status: 503,
      error:
        "Image uploads for AI Recipe Studio are not enabled in this environment yet. Text-only recipe generation remains available.",
      code: "IMAGE_FEATURES_DISABLED",
    };
  }
  if (isRecipeImageStorageUnavailable()) {
    return {
      ok: false,
      status: 503,
      error:
        "Durable recipe image storage is not configured for this environment. Local filesystem storage is development-only and is not used on Vercel. Text-only recipe generation remains available.",
      code: "IMAGE_STORAGE_UNAVAILABLE",
    };
  }
  return { ok: true };
}
