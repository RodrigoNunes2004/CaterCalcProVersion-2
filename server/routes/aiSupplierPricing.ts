import { Router } from "express";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  extractSupplierPriceList,
  getAiSupplierUsage,
  listAiExtractions,
  routeReviewedRowsToProImport,
} from "../services/aiSupplierPriceListService.js";

const router = Router();
// Mounted on /api: a pathless gate would also block every router registered after this one.
router.use("/ai/supplier-pricing", authMiddleware, requireBillingAccess, requirePlan("ai"));

function getOrgId(req: AuthRequest): string {
  return (
    req.auth?.organizationId ||
    (req.headers["x-organization-id"] as string) ||
    "00000000-0000-0000-0000-000000000001"
  );
}

router.get("/ai/supplier-pricing/usage", async (req: AuthRequest, res) => {
  try {
    res.json(await getAiSupplierUsage(getOrgId(req)));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to get AI usage" });
  }
});

router.get("/ai/supplier-pricing/extractions", async (req: AuthRequest, res) => {
  try {
    res.json(await listAiExtractions(getOrgId(req)));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to list AI extractions" });
  }
});

router.post("/ai/supplier-pricing/extract", async (req: AuthRequest, res) => {
  try {
    const result = await extractSupplierPriceList({
      organizationId: getOrgId(req),
      filename: req.body?.filename || "upload",
      fileData: req.body?.fileData || "",
      fileType: req.body?.fileType || "csv",
      mimeType: req.body?.mimeType,
      supplierName: req.body?.supplierName,
      userId: req.auth?.userId,
      userName: req.auth?.email || "Staff",
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "AI extraction failed" });
  }
});

router.post("/ai/supplier-pricing/extractions/:id/route-to-import", async (req: AuthRequest, res) => {
  try {
    const result = await routeReviewedRowsToProImport({
      organizationId: getOrgId(req),
      extractionId: req.params.id,
      supplierName: req.body?.supplierName || "Wholesale Supplier",
      reviewedRows: req.body?.reviewedRows || [],
      userId: req.auth?.userId,
      userName: req.auth?.email || "Staff",
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to route reviewed rows" });
  }
});

export default router;
