import { describe, expect, it } from "vitest";
import {
  assertRecipeImageUploadAllowed,
  isMultimodalAiRecipeEnabled,
} from "./featureGates.js";

describe("recipe image / multimodal feature gates", () => {
  it("allows multimodal in local development by default", () => {
    expect(
      isMultimodalAiRecipeEnabled({
        NODE_ENV: "development",
        VERCEL: undefined,
      } as NodeJS.ProcessEnv)
    ).toBe(true);
  });

  it("disables multimodal on Vercel unless explicitly enabled", () => {
    expect(
      isMultimodalAiRecipeEnabled({
        NODE_ENV: "production",
        VERCEL: "1",
      } as NodeJS.ProcessEnv)
    ).toBe(false);

    expect(
      isMultimodalAiRecipeEnabled({
        NODE_ENV: "production",
        VERCEL: "1",
        AI_RECIPE_MULTIMODAL_ENABLED: "true",
      } as NodeJS.ProcessEnv)
    ).toBe(true);
  });

  it("fails closed for uploads when multimodal is disabled", () => {
    const previous = process.env.AI_RECIPE_MULTIMODAL_ENABLED;
    const previousNode = process.env.NODE_ENV;
    const previousVercel = process.env.VERCEL;
    try {
      process.env.NODE_ENV = "production";
      process.env.VERCEL = "1";
      delete process.env.AI_RECIPE_MULTIMODAL_ENABLED;
      const gate = assertRecipeImageUploadAllowed();
      expect(gate.ok).toBe(false);
      if (gate.ok === false) {
        expect(gate.code).toBe("IMAGE_FEATURES_DISABLED");
        expect(gate.status).toBe(503);
      }
    } finally {
      if (previous === undefined) delete process.env.AI_RECIPE_MULTIMODAL_ENABLED;
      else process.env.AI_RECIPE_MULTIMODAL_ENABLED = previous;
      process.env.NODE_ENV = previousNode;
      if (previousVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = previousVercel;
    }
  });
});
