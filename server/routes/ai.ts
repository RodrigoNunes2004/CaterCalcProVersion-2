import { Router } from "express";
import { z } from "zod";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  approveAiRecipeDraft,
  confirmExtractionAndGenerateDraft,
  generateProfessionalAiRecipe,
  markCulinaryReviewComplete,
  updateRecipeInstructionsContent,
} from "../services/aiRecipeGeneration/generateAiRecipeService.js";
import { regenerateRecipeInstructions } from "../services/aiRecipeGeneration/regenerateInstructions.js";
import {
  correctIngredientLineUnit,
  createIngredientForRecipeLine,
  getAiRecipeReviewState,
  linkRecipeIngredientLine,
  removeIngredientLine,
  replaceIngredientLine,
  searchIngredientsForReview,
  setIngredientLinePrice,
} from "../services/aiRecipeGeneration/ingredientResolutionService.js";
import { aiRecipeStageSchema } from "../services/aiRecipeGeneration/aiRecipeSchema.js";

const router = Router();

const aiProtected = Router();
aiProtected.use(authMiddleware, requireBillingAccess, requirePlan("ai"));

aiProtected.post("/generate-recipe", async (req: AuthRequest, res) => {
  try {
    const result = await generateProfessionalAiRecipe({
      organizationId: req.auth!.organizationId,
      body: req.body,
    });

    if (!result.ok) {
      const status = "status" in result && typeof result.status === "number" ? result.status : 422;
      return res.status(status).json(result);
    }

    if ("extractionReviewOnly" in result && result.extractionReviewOnly) {
      return res.status(200).json(result);
    }

    return res.status(201).json(result);
  } catch (error: any) {
    console.error("AI recipe generation failed:", error);
    const message = String(error?.message || "Failed to generate AI recipe");
    if (message.includes("not configured") || message.includes("GEMINI_API_KEY")) {
      return res.status(503).json({ error: message });
    }
    if (message.includes("timed out")) {
      return res.status(504).json({ error: message, code: "PROVIDER_TIMEOUT" });
    }
    const isDev = process.env.NODE_ENV === "development";
    return res.status(500).json({
      error: isDev ? message : "Failed to generate AI recipe. Try again or contact support.",
    });
  }
});

aiProtected.post("/confirm-extraction", async (req: AuthRequest, res) => {
  try {
    const result = await confirmExtractionAndGenerateDraft({
      organizationId: req.auth!.organizationId,
      body: req.body,
    });
    if (!result.ok) {
      const status = "status" in result && typeof result.status === "number" ? result.status : 422;
      return res.status(status).json(result);
    }
    return res.status(201).json(result);
  } catch (error: any) {
    console.error("Extraction confirm failed:", error);
    return res.status(500).json({ error: String(error?.message || "Failed to confirm extraction") });
  }
});

aiProtected.post("/recipes/:id/approve", async (req: AuthRequest, res) => {
  try {
    const result = await approveAiRecipeDraft({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
    });
    if (!result.ok) {
      return res.status(400).json({ error: result.error });
    }
    return res.json({ recipe: result.recipe, workflowStatus: result.workflowStatus });
  } catch (error) {
    console.error("AI recipe approval failed:", error);
    return res.status(500).json({ error: "Failed to approve AI recipe" });
  }
});

const regenerateBodySchema = z.object({
  focusNotes: z.string().max(1000).optional(),
});

aiProtected.post("/recipes/:id/regenerate-instructions", async (req: AuthRequest, res) => {
  try {
    const body = regenerateBodySchema.parse(req.body || {});
    const result = await regenerateRecipeInstructions({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      focusNotes: body.focusNotes,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json(result);
    }
    return res.json(result);
  } catch (error) {
    console.error("AI instruction regeneration failed:", error);
    return res.status(500).json({ error: "Failed to regenerate instructions" });
  }
});

aiProtected.get("/recipes/:id/review", async (req: AuthRequest, res) => {
  try {
    const result = await getAiRecipeReviewState({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json(result);
  } catch (error) {
    console.error("AI recipe review fetch failed:", error);
    return res.status(500).json({ error: "Failed to load AI recipe review state" });
  }
});

const culinaryReviewSchema = z.object({
  notes: z.string().max(2000).optional(),
  verifySafety: z.boolean(),
});

aiProtected.post("/recipes/:id/culinary-review", async (req: AuthRequest, res) => {
  try {
    const body = culinaryReviewSchema.parse(req.body || {});
    const result = await markCulinaryReviewComplete({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      notes: body.notes,
      verifySafety: body.verifySafety,
      reviewedBy: req.auth!.userId,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json(result);
  } catch (error) {
    console.error("Culinary review failed:", error);
    return res.status(500).json({ error: "Failed to complete culinary review" });
  }
});

const instructionsBodySchema = z.object({
  instructions: z.string().max(50000).optional(),
  instructionStages: z.array(aiRecipeStageSchema).min(1).max(14).optional(),
  prepTime: z.number().int().min(0).max(24 * 60).optional(),
  cookTime: z.number().int().min(0).max(24 * 60).optional(),
  passivePrepTime: z.number().int().min(0).max(24 * 60).optional(),
});

aiProtected.patch("/recipes/:id/instructions", async (req: AuthRequest, res) => {
  try {
    const body = instructionsBodySchema.parse(req.body || {});
    const result = await updateRecipeInstructionsContent({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      ...body,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json(result);
  } catch (error) {
    console.error("Instruction update failed:", error);
    return res.status(500).json({ error: "Failed to update instructions" });
  }
});

aiProtected.get("/ingredient-search", async (req: AuthRequest, res) => {
  try {
    const query = String(req.query.q || "").trim();
    if (!query) return res.json({ matches: [] });
    const matches = await searchIngredientsForReview({
      organizationId: req.auth!.organizationId,
      query,
    });
    return res.json({ matches });
  } catch (error) {
    console.error("Ingredient search failed:", error);
    return res.status(500).json({ error: "Failed to search ingredients" });
  }
});

const linkBodySchema = z.object({
  ingredientId: z.string().uuid(),
});

aiProtected.post("/recipes/:id/ingredients/:lineKey/link", async (req: AuthRequest, res) => {
  try {
    const body = linkBodySchema.parse(req.body || {});
    const result = await linkRecipeIngredientLine({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      lineKey: req.params.lineKey,
      ingredientId: body.ingredientId,
    });
    if (!result.ok) return res.status(result.status || 400).json(result);
    return res.json(result);
  } catch (error) {
    console.error("Ingredient link failed:", error);
    return res.status(500).json({ error: "Failed to link ingredient" });
  }
});

const createBodySchema = z.object({
  name: z.string().min(1).max(200),
  defaultUnit: z.string().min(1).max(40),
  costPerUnit: z.number().finite().min(0),
  explicitZeroCost: z.boolean().optional(),
  category: z.string().max(50).optional(),
  supplier: z.string().max(200).optional(),
});

aiProtected.post("/recipes/:id/ingredients/:lineKey/create", async (req: AuthRequest, res) => {
  try {
    const body = createBodySchema.parse(req.body || {});
    const result = await createIngredientForRecipeLine({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      lineKey: req.params.lineKey,
      name: body.name,
      defaultUnit: body.defaultUnit,
      costPerUnit: body.costPerUnit,
      explicitZeroCost: body.explicitZeroCost,
      category: body.category,
      supplier: body.supplier,
    });
    if (!result.ok) return res.status(result.status || 400).json(result);
    return res.status(201).json(result);
  } catch (error) {
    console.error("Ingredient create failed:", error);
    return res.status(500).json({ error: "Failed to create ingredient" });
  }
});

const priceBodySchema = z.object({
  costPerUnit: z.number().finite().min(0),
  priceUnit: z.string().min(1).max(40).optional(),
  explicitZeroCost: z.boolean().optional(),
});

aiProtected.post("/recipes/:id/ingredients/:lineKey/set-price", async (req: AuthRequest, res) => {
  try {
    const body = priceBodySchema.parse(req.body || {});
    const result = await setIngredientLinePrice({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      lineKey: req.params.lineKey,
      costPerUnit: body.costPerUnit,
      priceUnit: body.priceUnit,
      explicitZeroCost: body.explicitZeroCost,
    });
    if (!result.ok) return res.status(result.status || 400).json(result);
    return res.json(result);
  } catch (error) {
    console.error("Set price failed:", error);
    return res.status(500).json({ error: "Failed to set ingredient price" });
  }
});

const unitBodySchema = z.object({
  unit: z.string().min(1).max(40),
});

aiProtected.post("/recipes/:id/ingredients/:lineKey/correct-unit", async (req: AuthRequest, res) => {
  try {
    const body = unitBodySchema.parse(req.body || {});
    const result = await correctIngredientLineUnit({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      lineKey: req.params.lineKey,
      unit: body.unit,
    });
    if (!result.ok) return res.status(result.status || 400).json(result);
    return res.json(result);
  } catch (error) {
    console.error("Correct unit failed:", error);
    return res.status(500).json({ error: "Failed to correct unit" });
  }
});

aiProtected.delete("/recipes/:id/ingredients/:lineKey", async (req: AuthRequest, res) => {
  try {
    const result = await removeIngredientLine({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      lineKey: req.params.lineKey,
    });
    if (!result.ok) return res.status(result.status || 400).json(result);
    return res.json(result);
  } catch (error) {
    console.error("Remove ingredient line failed:", error);
    return res.status(500).json({ error: "Failed to remove ingredient line" });
  }
});

const replaceBodySchema = z.object({
  ingredientId: z.string().uuid(),
  quantity: z.number().positive().optional(),
  unit: z.string().min(1).max(40).optional(),
});

aiProtected.post("/recipes/:id/ingredients/:lineKey/replace", async (req: AuthRequest, res) => {
  try {
    const body = replaceBodySchema.parse(req.body || {});
    const result = await replaceIngredientLine({
      organizationId: req.auth!.organizationId,
      recipeId: req.params.id,
      lineKey: req.params.lineKey,
      ingredientId: body.ingredientId,
      quantity: body.quantity,
      unit: body.unit,
    });
    if (!result.ok) return res.status(result.status || 400).json(result);
    return res.json(result);
  } catch (error) {
    console.error("Replace ingredient failed:", error);
    return res.status(500).json({ error: "Failed to replace ingredient" });
  }
});

router.use("/ai", aiProtected);

export default router;
