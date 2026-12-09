import { Router } from "express";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  generateProposalDraft,
  getEventProposals,
  publishProposal,
  recordAcceptedProposal,
  reviewAllergenClaims,
  updateProposalDraft,
} from "../services/aiProposalService.js";

const router = Router();
// Mounted on /api: a pathless gate would also block every router registered after this one.
router.use(
  ["/events/:eventId/proposals", "/proposals"],
  authMiddleware,
  requireBillingAccess,
  requirePlan("ai"),
);

function getOrgId(req: AuthRequest): string {
  return (
    req.auth?.organizationId ||
    (req.headers["x-organization-id"] as string) ||
    "00000000-0000-0000-0000-000000000001"
  );
}

router.get("/events/:eventId/proposals", async (req: AuthRequest, res) => {
  try {
    res.json(await getEventProposals(getOrgId(req), req.params.eventId));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load proposals" });
  }
});

router.post("/events/:eventId/proposals/generate", async (req: AuthRequest, res) => {
  try {
    res.json(
      await generateProposalDraft({
        organizationId: getOrgId(req),
        eventId: req.params.eventId,
        userId: req.auth?.userId,
        userName: req.auth?.email || "Staff",
        customPromptNotes: req.body?.customPromptNotes,
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to generate proposal draft" });
  }
});

router.patch("/proposals/:proposalId", async (req: AuthRequest, res) => {
  try {
    res.json(
      await updateProposalDraft({
        proposalId: req.params.proposalId,
        organizationId: getOrgId(req),
        userId: req.auth?.userId,
        userName: req.auth?.email || "Staff",
        updates: req.body || {},
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update proposal" });
  }
});

router.post("/proposals/:proposalId/review-allergens", async (req: AuthRequest, res) => {
  try {
    res.json(
      await reviewAllergenClaims({
        proposalId: req.params.proposalId,
        organizationId: getOrgId(req),
        userId: req.auth?.userId || "system",
        userName: req.auth?.email || "Staff",
        signoffs: req.body?.signoffs || [],
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to review allergen claims" });
  }
});

router.post("/proposals/:proposalId/publish", async (req: AuthRequest, res) => {
  try {
    res.json(
      await publishProposal({
        proposalId: req.params.proposalId,
        organizationId: getOrgId(req),
        userId: req.auth?.userId,
        userName: req.auth?.email || "Staff",
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to publish proposal" });
  }
});

router.post("/proposals/:proposalId/accept", async (req: AuthRequest, res) => {
  try {
    res.json(
      await recordAcceptedProposal({
        proposalId: req.params.proposalId,
        organizationId: getOrgId(req),
        acceptedByName: req.body?.acceptedByName || req.auth?.email || "Client",
        acceptanceNote: req.body?.acceptanceNote || null,
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to accept proposal" });
  }
});

export default router;
