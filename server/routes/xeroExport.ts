import { Router } from "express";
import {
  getXeroInvoicePreview,
  validateXeroExportAgainstTestOrg,
  generateXeroCsvExportString,
} from "../services/xeroExportService.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";

const router = Router();

function getOrgId(req: AuthRequest): string {
  return (
    req.auth?.organizationId ||
    (req.headers["x-organization-id"] as string) ||
    "00000000-0000-0000-0000-000000000001"
  );
}

router.get(
  "/events/:eventId/xero-export",
  authMiddleware,
  requireBillingAccess,
  requirePlan("pro"),
  async (req: AuthRequest, res) => {
    try {
      const orgId = getOrgId(req);
      const eventId = req.params.eventId;
      const preview = await getXeroInvoicePreview(orgId, eventId);
      res.json(preview);
    } catch (err: any) {
      console.error("Error generating Xero invoice preview:", err);
      res.status(500).json({ error: err.message || "Failed to generate Xero invoice preview" });
    }
  }
);

router.post(
  "/events/:eventId/xero-export/validate",
  authMiddleware,
  requireBillingAccess,
  requirePlan("pro"),
  async (req: AuthRequest, res) => {
    try {
      const orgId = getOrgId(req);
      const eventId = req.params.eventId;
      const result = await validateXeroExportAgainstTestOrg(orgId, eventId);
      res.json(result);
    } catch (err: any) {
      console.error("Error validating Xero export:", err);
      res.status(500).json({ error: err.message || "Validation failed" });
    }
  }
);

router.get(
  "/events/:eventId/xero-export/download",
  authMiddleware,
  requireBillingAccess,
  requirePlan("pro"),
  async (req: AuthRequest, res) => {
    try {
      const orgId = getOrgId(req);
      const eventId = req.params.eventId;
      const userId = req.auth?.userId;
      const userName = req.auth?.email || "Staff";

      const csvContent = await generateXeroCsvExportString(orgId, eventId, userId, userName);

      res.setHeader("Content-Type", "text/csv");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="xero-invoice-event-${eventId.substring(0, 6)}.csv"`
      );
      res.send(csvContent);
    } catch (err: any) {
      console.error("Error downloading Xero CSV export:", err);
      res.status(500).json({ error: err.message || "Failed to generate CSV download" });
    }
  }
);

export default router;
