import { Router } from "express";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { isDevPlanFixtureRuntimeAllowed } from "../lib/devFixturesGuard.js";
import { storage } from "../storage.js";

const router = Router();

/**
 * Local verification only: set the caller's organisation plan tier without opening
 * a second PGLite handle (HTTP-only fixture while the app server owns the DB).
 *
 * Hard-disabled for production NODE_ENV, Vercel production, and any real DATABASE_URL.
 * Does not call Stripe. Clears local Stripe id fields only on the authenticated org.
 */
router.post("/dev/fixtures/plan", authMiddleware, async (req: AuthRequest, res) => {
  if (!isDevPlanFixtureRuntimeAllowed()) {
    return res.status(404).json({ error: "Not found" });
  }

  const organizationId = req.auth?.organizationId;
  if (!organizationId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  // Tenant isolation: never accept a foreign organizationId from the body.
  if (
    req.body?.organizationId != null &&
    String(req.body.organizationId) !== String(organizationId)
  ) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const planTier = String(req.body?.planTier || "")
    .toLowerCase()
    .trim();
  if (!["starter", "pro", "ai", "enterprise"].includes(planTier)) {
    return res.status(400).json({ error: "Invalid planTier" });
  }

  try {
    const updated = await storage.updateOrganizationBillingById(organizationId, {
      plan: planTier === "starter" ? "trial" : planTier,
      planTier,
      subscriptionStatus: "active",
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      stripePriceId: null,
    });
    if (!updated) {
      return res.status(404).json({ error: "Organization not found" });
    }
    return res.json({ ok: true, planTier, subscriptionStatus: "active" });
  } catch (error) {
    console.error("Dev fixture plan error:", error);
    return res.status(500).json({ error: "Failed to apply plan fixture" });
  }
});

export default router;
