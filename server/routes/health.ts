import { Router, type Response, type NextFunction } from "express";
import { eq } from "drizzle-orm";
import { storage, db } from "../storage.js";
import { users } from "../../shared/schema.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { notFoundInProduction } from "../lib/devOnly.js";
import { isOwnerRole } from "../lib/kitchenAccess.js";

const router = Router();

router.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

async function requireOwner(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const userId = req.auth?.userId;
    const organizationId = req.auth?.organizationId;
    if (!userId || !organizationId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    const [caller] = await db
      .select({ role: users.role, organizationId: users.organizationId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (
      !caller ||
      caller.organizationId !== organizationId ||
      !isOwnerRole(caller.role)
    ) {
      res.status(403).json({ error: "Forbidden" });
      return;
    }
    next();
  } catch (error) {
    console.error("Owner check failed:", error);
    res.status(500).json({ error: "Forbidden" });
  }
}

router.get("/status", notFoundInProduction, authMiddleware, requireOwner, async (_req, res) => {
  try {
    const dbStatus = await storage.getDatabaseStatus();
    res.json({
      status: "healthy",
      data: dbStatus,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Database status check failed:", error);
    res.status(500).json({ status: "error" });
  }
});

router.post(
  "/init-sample-data",
  notFoundInProduction,
  authMiddleware,
  requireOwner,
  async (_req, res) => {
    try {
      const result = await storage.initializeSampleData();
      if (result.success) {
        res.json({ success: true, message: "Sample data initialized successfully" });
      } else {
        res.status(500).json({ success: false, message: "Failed to initialize sample data" });
      }
    } catch (error) {
      console.error("Sample data initialization failed:", error);
      res.status(500).json({ success: false, message: "Failed to initialize sample data" });
    }
  }
);

router.delete(
  "/clear-data",
  notFoundInProduction,
  authMiddleware,
  requireOwner,
  async (_req, res) => {
    try {
      const result = await storage.clearAllData();
      if (result.success) {
        res.json({ success: true, message: "All data cleared successfully" });
      } else {
        res.status(500).json({ success: false, message: "Failed to clear data" });
      }
    } catch (error) {
      console.error("Clear data failed:", error);
      res.status(500).json({ success: false, message: "Failed to clear data" });
    }
  }
);

export default router;
