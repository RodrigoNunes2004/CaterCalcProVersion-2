import { Router } from "express";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  applySupplierImportBatch,
  deleteSupplierCsvMapping,
  getLiveMarginImpactOverview,
  getSupplierAlertRulesConfig,
  getSupplierImportBatchById,
  listSupplierAlerts,
  listSupplierCsvMappings,
  listSupplierImportBatches,
  listSupplierPriceHistory,
  previewSupplierCsvImport,
  recordManualSupplierPriceChange,
  saveSupplierCsvMapping,
  updateBatchItemResolutions,
  updateSupplierAlertStatus,
  upsertSupplierAlertRulesConfig,
} from "../services/supplierPricingService.js";

const router = Router();
// Mounted on /api: a pathless gate would also block every router registered after this one.
router.use("/supplier-pricing", authMiddleware, requireBillingAccess, requirePlan("pro"));

function getOrgId(req: AuthRequest): string {
  return (
    req.auth?.organizationId ||
    (req.headers["x-organization-id"] as string) ||
    "00000000-0000-0000-0000-000000000001"
  );
}

router.get("/supplier-pricing/alert-rules", async (req: AuthRequest, res) => {
  try {
    res.json(await getSupplierAlertRulesConfig(getOrgId(req)));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch alert rules" });
  }
});

router.put("/supplier-pricing/alert-rules", async (req: AuthRequest, res) => {
  try {
    res.json(await upsertSupplierAlertRulesConfig(getOrgId(req), req.body || {}));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update alert rules" });
  }
});

router.get("/supplier-pricing/mappings", async (req: AuthRequest, res) => {
  try {
    res.json(await listSupplierCsvMappings(getOrgId(req)));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to list mappings" });
  }
});

router.post("/supplier-pricing/mappings", async (req: AuthRequest, res) => {
  try {
    res.json(await saveSupplierCsvMapping(getOrgId(req), req.body || {}));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to save mapping" });
  }
});

router.delete("/supplier-pricing/mappings/:id", async (req: AuthRequest, res) => {
  try {
    const ok = await deleteSupplierCsvMapping(req.params.id, getOrgId(req));
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to delete mapping" });
  }
});

router.post("/supplier-pricing/preview-import", async (req: AuthRequest, res) => {
  try {
    res.json(await previewSupplierCsvImport({ organizationId: getOrgId(req), ...(req.body || {}) }));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to preview import" });
  }
});

router.patch("/supplier-pricing/batches/:batchId/resolutions", async (req: AuthRequest, res) => {
  try {
    res.json(
      await updateBatchItemResolutions({
        batchId: req.params.batchId,
        organizationId: getOrgId(req),
        resolutions: req.body?.resolutions || [],
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update batch resolutions" });
  }
});

router.post("/supplier-pricing/batches/:batchId/apply", async (req: AuthRequest, res) => {
  try {
    res.json(
      await applySupplierImportBatch({
        batchId: req.params.batchId,
        organizationId: getOrgId(req),
        approvedByUserId: req.auth?.userId,
        approvedByName: req.auth?.email || "Staff",
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to apply batch" });
  }
});

router.get("/supplier-pricing/batches", async (req: AuthRequest, res) => {
  try {
    res.json(await listSupplierImportBatches(getOrgId(req)));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to list batches" });
  }
});

router.get("/supplier-pricing/batches/:batchId", async (req: AuthRequest, res) => {
  try {
    const batch = await getSupplierImportBatchById(req.params.batchId, getOrgId(req));
    if (!batch) return res.status(404).json({ error: "Batch not found" });
    res.json(batch);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load batch" });
  }
});

router.get("/supplier-pricing/history", async (req: AuthRequest, res) => {
  try {
    res.json(await listSupplierPriceHistory(getOrgId(req), req.query as any));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load price history" });
  }
});

router.post("/supplier-pricing/manual-change", async (req: AuthRequest, res) => {
  try {
    res.json(
      await recordManualSupplierPriceChange({
        organizationId: getOrgId(req),
        changedByUserId: req.auth?.userId,
        changedByName: req.auth?.email || "Staff",
        ...(req.body || {}),
      })
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to record manual change" });
  }
});

router.get("/supplier-pricing/alerts", async (req: AuthRequest, res) => {
  try {
    const status = (req.query.status as string) || null;
    res.json(await listSupplierAlerts(getOrgId(req), status));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load alerts" });
  }
});

router.patch("/supplier-pricing/alerts/:alertId", async (req: AuthRequest, res) => {
  try {
    const updated = await updateSupplierAlertStatus({
      alertId: req.params.alertId,
      organizationId: getOrgId(req),
      status: req.body?.status,
      actorName: req.auth?.email || "Staff",
    });
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update alert status" });
  }
});

router.get("/supplier-pricing/margin-impact", async (req: AuthRequest, res) => {
  try {
    res.json(await getLiveMarginImpactOverview(getOrgId(req)));
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to load margin impact" });
  }
});

export default router;
