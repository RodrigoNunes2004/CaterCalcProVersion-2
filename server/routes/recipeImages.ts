import { Router, raw, type Response } from "express";
import { z } from "zod";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import {
  cleanupExpiredVisualReferences,
  deleteRecipeImage,
  getRecipeImageBytes,
  getRecipeImageForOrg,
  listVisualReferences,
  recipeImageSideEffectGuarantees,
  updateRecipeImageMetadata,
  uploadRecipeImage,
} from "../services/recipeImages/recipeImageService.js";
import { assertRecipeImageUploadAllowed } from "../services/recipeImages/featureGates.js";
import {
  RECIPE_IMAGE_ANALYSIS_INTENTS,
  RECIPE_IMAGE_CATEGORIES,
  RECIPE_IMAGE_PURPOSES,
  RECIPE_IMAGE_SOURCES,
} from "../services/recipeImages/types.js";

const router = Router();

/**
 * Binary upload path avoids multipart parsers and large JSON base64.
 * Client sends raw image bytes with metadata headers.
 * Limit 12mb > 10mb app limit to allow validation messages for oversized files.
 */
const binaryUpload = raw({
  type: () => true,
  limit: "12mb",
});

const protectedRoutes = Router();
protectedRoutes.use(authMiddleware, requireBillingAccess);

protectedRoutes.get("/recipe-images/guarantees", (_req, res) => {
  return res.json(recipeImageSideEffectGuarantees());
});

protectedRoutes.get("/recipe-images/draft/:draftId", async (req: AuthRequest, res) => {
  try {
    const images = await listVisualReferences({
      organizationId: req.auth!.organizationId,
      draftId: req.params.draftId,
    });
    return res.json({
      images,
      analysisNote:
        "Attached images are stored as visual references and are not analysed by AI in this phase.",
    });
  } catch (error) {
    console.error("List visual references failed:", error);
    return res.status(500).json({ error: "Failed to list visual references" });
  }
});

protectedRoutes.post(
  "/recipe-images/upload",
  binaryUpload,
  async (req: AuthRequest, res: Response) => {
    try {
      const gate = assertRecipeImageUploadAllowed();
      if (gate.ok === false) {
        return res.status(gate.status).json({ error: gate.error, code: gate.code });
      }

      const buffer = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(req.body || []);

      const source = String(req.header("x-image-source") || "upload");
      const purpose = String(req.header("x-image-purpose") || "visual_reference");
      const analysisIntent = String(req.header("x-analysis-intent") || "unspecified");
      const category = String(req.header("x-image-category") || "other");
      const draftId = req.header("x-draft-id") || null;
      const generationSessionId = req.header("x-generation-session-id") || null;
      const recipeId = req.header("x-recipe-id") || null;
      const caption = req.header("x-caption") || undefined;
      const altText = req.header("x-alt-text") || undefined;
      const filename = req.header("x-filename") || "image";
      const declaredMime = req.header("content-type");

      if (!(RECIPE_IMAGE_SOURCES as readonly string[]).includes(source)) {
        return res.status(400).json({ error: "Invalid x-image-source" });
      }
      if (!(RECIPE_IMAGE_PURPOSES as readonly string[]).includes(purpose)) {
        return res.status(400).json({ error: "Invalid x-image-purpose" });
      }
      if (!(RECIPE_IMAGE_ANALYSIS_INTENTS as readonly string[]).includes(analysisIntent)) {
        return res.status(400).json({ error: "Invalid x-analysis-intent" });
      }
      if (!(RECIPE_IMAGE_CATEGORIES as readonly string[]).includes(category)) {
        return res.status(400).json({ error: "Invalid x-image-category" });
      }

      const result = await uploadRecipeImage({
        organizationId: req.auth!.organizationId,
        userId: req.auth!.userId,
        buffer,
        declaredMime,
        filename,
        source,
        purpose,
        analysisIntent,
        category,
        caption,
        altText,
        draftId,
        generationSessionId,
        recipeId,
      });

      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error, code: result.code });
      }

      return res.status(201).json({
        image: result.image,
        analysisNote:
          "Image stored successfully. AI analysis is not enabled in this phase — generation remains text-only.",
        sideEffects: recipeImageSideEffectGuarantees(),
      });
    } catch (error: any) {
      console.error("Recipe image upload failed:", error);
      if (String(error?.type || "").includes("entity.too.large") || error?.status === 413) {
        return res.status(413).json({
          error: "Upload exceeds server body limit. Use images under 10 MB.",
          code: "BODY_TOO_LARGE",
        });
      }
      return res.status(500).json({ error: "Failed to upload image" });
    }
  }
);

protectedRoutes.get("/recipe-images/:id", async (req: AuthRequest, res) => {
  const image = await getRecipeImageForOrg({
    organizationId: req.auth!.organizationId,
    imageId: req.params.id,
  });
  if (!image) return res.status(404).json({ error: "Image not found" });
  return res.json({ image });
});

protectedRoutes.get("/recipe-images/:id/content", async (req: AuthRequest, res) => {
  const bytes = await getRecipeImageBytes({
    organizationId: req.auth!.organizationId,
    imageId: req.params.id,
    variant: "original",
  });
  if (!bytes) return res.status(404).json({ error: "Image not found" });
  res.setHeader("Content-Type", bytes.mimeType);
  res.setHeader("Cache-Control", "private, max-age=60");
  return res.send(bytes.buffer);
});

protectedRoutes.get("/recipe-images/:id/thumbnail", async (req: AuthRequest, res) => {
  const bytes = await getRecipeImageBytes({
    organizationId: req.auth!.organizationId,
    imageId: req.params.id,
    variant: "thumbnail",
  });
  if (!bytes) return res.status(404).json({ error: "Image not found" });
  res.setHeader("Content-Type", bytes.mimeType);
  res.setHeader("Cache-Control", "private, max-age=60");
  return res.send(bytes.buffer);
});

const patchSchema = z.object({
  caption: z.string().max(500).nullable().optional(),
  altText: z.string().max(500).nullable().optional(),
  analysisIntent: z.enum(RECIPE_IMAGE_ANALYSIS_INTENTS).optional(),
  category: z.enum(RECIPE_IMAGE_CATEGORIES).optional(),
  sortOrder: z.number().int().min(0).max(100).optional(),
  isPrimary: z.boolean().optional(),
});

protectedRoutes.patch("/recipe-images/:id", async (req: AuthRequest, res) => {
  try {
    const body = patchSchema.parse(req.body || {});
    const result = await updateRecipeImageMetadata({
      organizationId: req.auth!.organizationId,
      imageId: req.params.id,
      ...body,
    });
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.json(result);
  } catch (error) {
    console.error("Update recipe image failed:", error);
    return res.status(500).json({ error: "Failed to update image metadata" });
  }
});

protectedRoutes.delete("/recipe-images/:id", async (req: AuthRequest, res) => {
  const result = await deleteRecipeImage({
    organizationId: req.auth!.organizationId,
    imageId: req.params.id,
  });
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  return res.json({
    ...result,
    sideEffects: recipeImageSideEffectGuarantees(),
  });
});

protectedRoutes.post("/recipe-images/cleanup-expired", async (req: AuthRequest, res) => {
  // Org-scoped cleanup of caller's expired drafts is implicit via service filter on expiresAt;
  // this endpoint triggers global expired cleanup for ops/dev (still auth-gated).
  const result = await cleanupExpiredVisualReferences();
  return res.json(result);
});

router.use(protectedRoutes);

export default router;
