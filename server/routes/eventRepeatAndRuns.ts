import { Router } from "express";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { requirePlan } from "../middleware/plan.js";
import {
  duplicateEventAsDraft,
  getDriverRunsForDate,
  createDriverRunSheet,
  updateDriverStopStatus,
} from "../services/eventRepeatAndRunService.js";

const router = Router();
router.use(authMiddleware, requireBillingAccess);

router.post("/events/:eventId/duplicate", async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const eventId = req.params.eventId;
    const { newEventName, newEventDate } = req.body || {};
    const duplicated = await duplicateEventAsDraft(
      organizationId,
      eventId,
      newEventName,
      newEventDate
    );
    res.status(201).json(duplicated);
  } catch (error: any) {
    console.error("Error duplicating event:", error);
    res.status(500).json({ error: error?.message || "Failed to duplicate event" });
  }
});

router.get("/driver-runs", requirePlan("pro"), async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const date = req.query.date as string | undefined;
    const runs = await getDriverRunsForDate(organizationId, date);
    res.json({ runs });
  } catch (error: any) {
    console.error("Error loading driver runs:", error);
    res.status(500).json({ error: error?.message || "Failed to load driver runs" });
  }
});

router.post("/driver-runs", requirePlan("pro"), async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const { title, runDate, driverName, eventIds } = req.body || {};
    if (!title || !runDate) {
      return res.status(400).json({ error: "title and runDate are required" });
    }
    const run = await createDriverRunSheet(
      organizationId,
      title,
      runDate,
      driverName,
      eventIds
    );
    res.status(201).json(run);
  } catch (error: any) {
    console.error("Error creating driver run:", error);
    res.status(500).json({ error: error?.message || "Failed to create driver run" });
  }
});

router.patch("/driver-runs/stops/:stopId", requirePlan("pro"), async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const stopId = req.params.stopId;
    const { status, deliveredByName } = req.body || {};
    if (!status) return res.status(400).json({ error: "status is required" });
    const updated = await updateDriverStopStatus(organizationId, stopId, status, deliveredByName);
    res.json(updated);
  } catch (error: any) {
    console.error("Error updating driver stop:", error);
    res.status(500).json({ error: error?.message || "Failed to update driver stop" });
  }
});

export default router;
