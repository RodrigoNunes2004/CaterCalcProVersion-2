import { GoogleGenAI } from "@google/genai";
import {
  aiRecipeModelOutputSchema,
  type AiRecipeGenerateRequest,
  type AiRecipeModelOutput,
} from "./aiRecipeSchema.js";
import { buildCulinarySystemPrompt, buildCulinaryUserPrompt } from "./culinarySystemPrompt.js";
import type { ResolvedProviderImage } from "./resolveGenerationImages.js";

export const GEMINI_RECIPE_MODEL_DEFAULT = "gemini-4-hydrogen";

export function getConfiguredGeminiRecipeModel(): string {
  return process.env.GEMINI_RECIPE_MODEL || GEMINI_RECIPE_MODEL_DEFAULT;
}

/**
 * Provider contract notes (verified against Google Gemini API docs; no paid calls made):
 * - Model id defaults to gemini-4-hydrogen (overridable via GEMINI_RECIPE_MODEL).
 * - Image inputs use inlineData { mimeType, data: base64 } parts alongside text.
 * - Supported MIME types for this integration: image/jpeg, image/png, image/webp.
 * - Structured JSON is requested via prompt; response is validated with Zod before persistence.
 */
export async function generateGeminiAiRecipe(params: {
  request: AiRecipeGenerateRequest;
  inventoryIngredientNames?: string[];
  correctionHint?: string;
  images?: ResolvedProviderImage[];
}): Promise<AiRecipeModelOutput> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("placeholder") || apiKey.includes("undefined")) {
    throw new Error("GEMINI_API_KEY is not configured for AI recipe generation.");
  }

  const mode = params.request.generationMode || "text_only";
  const ai = new GoogleGenAI({});
  const system = buildCulinarySystemPrompt(mode);
  let user = buildCulinaryUserPrompt({
    request: params.request,
    inventoryIngredientNames: params.inventoryIngredientNames,
    imageCaptions: (params.images || []).map((img) => ({
      imageId: img.imageId,
      caption: img.caption,
    })),
  });
  if (params.correctionHint) {
    user += `\n\nCorrection required from validation failure:\n${params.correctionHint}`;
  }

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
    { text: `${system}\n\n${user}` },
  ];

  for (const image of params.images || []) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.base64Data,
      },
    });
  }

  const controller = new AbortController();
  const timeoutMs = Number(process.env.AI_RECIPE_PROVIDER_TIMEOUT_MS || 90_000);
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await ai.models.generateContent({
      model: getConfiguredGeminiRecipeModel(),
      contents: [
        {
          role: "user",
          parts,
        },
      ],
      // SDK may not wire AbortSignal on all versions; timeout still bounds hung awaits via abort where supported.
      config: {
        abortSignal: controller.signal,
      } as any,
    });

    const responseText = response.text || "";
    if (!responseText.trim()) {
      throw new Error("Provider returned an empty response.");
    }
    const cleaned = responseText.replace(/```json/gi, "").replace(/```/g, "").trim();
    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      throw new Error("Provider returned malformed JSON.");
    }
    return aiRecipeModelOutputSchema.parse(parsed);
  } catch (error: any) {
    if (error?.name === "AbortError" || controller.signal.aborted) {
      throw new Error("AI recipe provider timed out.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
