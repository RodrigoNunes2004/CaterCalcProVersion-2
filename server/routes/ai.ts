import { Router } from "express";
import { z } from "zod";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  approveAiRecipeDraft,
  generateProfessionalAiRecipe,
} from "../services/aiRecipeGeneration/generateAiRecipeService.js";
import { regenerateRecipeInstructions } from "../services/aiRecipeGeneration/regenerateInstructions.js";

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
      return res.status(422).json(result);
    }

    return res.status(201).json(result);
  } catch (error: any) {
    console.error("AI recipe generation failed:", error);
    const message = String(error?.message || "Failed to generate AI recipe");
    if (message.includes("not configured") || message.includes("GEMINI_API_KEY")) {
      return res.status(503).json({ error: message });
    }
    const isDev = process.env.NODE_ENV === "development";
    return res.status(500).json({
      error: isDev ? message : "Failed to generate AI recipe. Try again or contact support.",
    });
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
    return res.json({ recipe: result.recipe });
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
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json(result);
  } catch (error) {
    console.error("AI instruction regeneration failed:", error);
    return res.status(500).json({ error: "Failed to regenerate instructions" });
  }
});

router.use("/ai", aiProtected);

export default router;