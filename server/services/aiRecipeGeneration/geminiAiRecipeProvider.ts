import { GoogleGenAI } from "@google/genai";
import {
  aiRecipeModelOutputSchema,
  type AiRecipeGenerateRequest,
  type AiRecipeModelOutput,
} from "./aiRecipeSchema.js";
import { buildCulinarySystemPrompt, buildCulinaryUserPrompt } from "./culinarySystemPrompt.js";

export async function generateGeminiAiRecipe(params: {
  request: AiRecipeGenerateRequest;
  inventoryIngredientNames?: string[];
  correctionHint?: string;
}): Promise<AiRecipeModelOutput> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.includes("placeholder") || apiKey.includes("undefined")) {
    throw new Error("GEMINI_API_KEY is not configured for AI recipe generation.");
  }

  const ai = new GoogleGenAI({});
  const system = buildCulinarySystemPrompt();
  let user = buildCulinaryUserPrompt({
    request: params.request as Record<string, unknown>,
    inventoryIngredientNames: params.inventoryIngredientNames,
  });
  if (params.correctionHint) {
    user += `\n\nCorrection required from validation failure:\n${params.correctionHint}`;
  }

  const response = await ai.models.generateContent({
    model: process.env.GEMINI_RECIPE_MODEL || "gemini-4-hydrogen",
    contents: [
      {
        role: "user",
        parts: [{ text: `${system}\n\n${user}` }],
      },
    ],
  });

  const responseText = response.text || "";
  const cleaned = responseText.replace(/```json/gi, "").replace(/```/g, "").trim();
  const parsed = JSON.parse(cleaned);
  return aiRecipeModelOutputSchema.parse(parsed);
}