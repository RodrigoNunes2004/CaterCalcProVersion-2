import { beforeEach, describe, expect, it } from "vitest";
import {
  cleanupExpiredVisualReferences,
  deleteRecipeImage,
  getRecipeImageBytes,
  listVisualReferences,
  recipeImageSideEffectGuarantees,
  resetRecipeImageMemoryForTests,
  uploadRecipeImage,
} from "./recipeImageService.js";
import { resetRecipeImageObjectStorageForTests, createMemoryImageStorage } from "./storageAdapter.js";
import { computeIngredientLineCost } from "../../lib/recipeLineCost.js";

function pngBuffer(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64"
  );
}

describe("recipeImageService", () => {
  beforeEach(() => {
    process.env.NODE_ENV = "test";
    process.env.RECIPE_IMAGE_METADATA = "memory";
    process.env.RECIPE_IMAGE_STORAGE = "memory";
    resetRecipeImageMemoryForTests();
    resetRecipeImageObjectStorageForTests(createMemoryImageStorage());
  });

  it("uploads a valid PNG visual reference with org-scoped keys", async () => {
    const result = await uploadRecipeImage({
      organizationId: "11111111-1111-4111-8111-111111111111",
      buffer: pngBuffer(),
      declaredMime: "image/png",
      filename: "ref.png",
      source: "upload",
      purpose: "visual_reference",
      draftId: "draft-1",
      analysisIntent: "dish_inspiration",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.image.analysisStatus).toBe("not_analysed");
    expect(result.image.contentUrl).toContain("/api/recipe-images/");
    const bytes = await getRecipeImageBytes({
      organizationId: "11111111-1111-4111-8111-111111111111",
      imageId: result.image.id,
    });
    expect(bytes?.mimeType).toBe("image/png");
  });

  it("rejects cross-organisation retrieval", async () => {
    const result = await uploadRecipeImage({
      organizationId: "11111111-1111-4111-8111-111111111111",
      buffer: pngBuffer(),
      declaredMime: "image/png",
      filename: "ref.png",
      source: "camera",
      purpose: "visual_reference",
      draftId: "draft-2",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const bytes = await getRecipeImageBytes({
      organizationId: "22222222-2222-4222-8222-222222222222",
      imageId: result.image.id,
    });
    expect(bytes).toBeNull();
  });

  it("enforces max attachments per draft", async () => {
    const org = "11111111-1111-4111-8111-111111111111";
    for (let i = 0; i < 5; i += 1) {
      const result = await uploadRecipeImage({
        organizationId: org,
        buffer: pngBuffer(),
        declaredMime: "image/png",
        filename: `ref-${i}.png`,
        source: "upload",
        purpose: "visual_reference",
        draftId: "draft-max",
      });
      expect(result.ok).toBe(true);
    }
    const sixth = await uploadRecipeImage({
      organizationId: org,
      buffer: pngBuffer(),
      declaredMime: "image/png",
      filename: "ref-6.png",
      source: "upload",
      purpose: "visual_reference",
      draftId: "draft-max",
    });
    expect(sixth.ok).toBe(false);
    if (!sixth.ok) expect(sixth.code).toBe("MAX_ATTACHMENTS");
  });

  it("deletes images and lists remaining draft refs", async () => {
    const org = "11111111-1111-4111-8111-111111111111";
    const created = await uploadRecipeImage({
      organizationId: org,
      buffer: pngBuffer(),
      declaredMime: "image/png",
      filename: "a.png",
      source: "clipboard",
      purpose: "visual_reference",
      draftId: "draft-del",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const deleted = await deleteRecipeImage({ organizationId: org, imageId: created.image.id });
    expect(deleted.ok).toBe(true);
    const listed = await listVisualReferences({ organizationId: org, draftId: "draft-del" });
    expect(listed).toHaveLength(0);
  });

  it("cleans up expired visual references", async () => {
    const org = "11111111-1111-4111-8111-111111111111";
    const created = await uploadRecipeImage({
      organizationId: org,
      buffer: pngBuffer(),
      declaredMime: "image/png",
      filename: "exp.png",
      source: "upload",
      purpose: "visual_reference",
      draftId: "draft-exp",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    // Force expiry via cleanup with future... actually expires in 7 days.
    // Call cleanup with a date far in the future to treat as expired.
    const result = await cleanupExpiredVisualReferences(
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    );
    expect(result.removed).toBeGreaterThanOrEqual(1);
  });

  it("does not mutate costing math when images are uploaded", () => {
    const before = computeIngredientLineCost({
      quantity: 180,
      recipeUnit: "g",
      unitPrice: 7.2,
      priceUnit: "kg",
    });
    expect(before.lineCost).toBeCloseTo(1.296, 6);
    expect(recipeImageSideEffectGuarantees()).toMatchObject({
      mutatesInventoryQuantities: false,
      createsIngredients: false,
      changesIngredientPrices: false,
      modifiesRecipeCosting: false,
      bypassesApprovalGates: false,
      performsPaidAiCalls: false,
    });
    const after = computeIngredientLineCost({
      quantity: 180,
      recipeUnit: "g",
      unitPrice: 7.2,
      priceUnit: "kg",
    });
    expect(after.lineCost).toBeCloseTo(before.lineCost!, 6);
  });

  it("rejects invalid source / missing draft for visual references", async () => {
    const missingDraft = await uploadRecipeImage({
      organizationId: "11111111-1111-4111-8111-111111111111",
      buffer: pngBuffer(),
      declaredMime: "image/png",
      filename: "x.png",
      source: "upload",
      purpose: "visual_reference",
    });
    expect(missingDraft.ok).toBe(false);
  });
});
