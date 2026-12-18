import { type Express } from "express";
import { createServer } from "http";
import healthRoutes from "./health.js";
import authRoutes from "./auth.js";
import recipeRoutes from "./recipes.js";
import ingredientsRoutes from "./ingredients.js";
import eventsRoutes from "./events.js";
import menuRoutes from "./menus.js";
import prepListRoutes from "./prepLists.js";
import inventoryRoutes from "./inventory.js";
import billingRoutes from "./billing.js";
import analyticsRoutes from "./analytics.js";
import aiRoutes from "./ai.js";
import recipeImagesRoutes from "./recipeImages.js";
import pricingEngineRoutes from "./pricingEngine.js";
import teamRoutes from "./team.js";
import enterpriseRoutes from "./enterpriseV2.js";
import eventPaymentsRoutes from "./eventPayments.js";
import xeroExportRoutes from "./xeroExport.js";
import eventRepeatAndRunsRoutes from "./eventRepeatAndRuns.js";
import supplierPricingRoutes from "./supplierPricing.js";
import aiSupplierPricingRoutes from "./aiSupplierPricing.js";
import eventProposalsRoutes from "./eventProposals.js";
import yieldBatchesRoutes from "./yieldBatches.js";
import devFixturesRoutes from "./devFixtures.js";

export async function registerRoutes(app: Express) {
  const httpServer = createServer(app);

  app.use("/api", healthRoutes);
  app.use("/api", authRoutes);
  app.use("/api", devFixturesRoutes);
  app.use("/api", teamRoutes);
  app.use("/api", enterpriseRoutes);
  app.use("/api", billingRoutes);
  // Recipe image binary upload must register early; uses express.raw on the upload path.
  app.use("/api", recipeImagesRoutes);
  app.use("/api", recipeRoutes);
  app.use("/api", ingredientsRoutes);
  app.use("/api", eventPaymentsRoutes);
  app.use("/api", xeroExportRoutes);
  app.use("/api", eventRepeatAndRunsRoutes);
  // Yield history + analytics must register before routers that apply requirePlan()
  // via router.use() on the whole /api mount; otherwise unmatched paths are gated
  // (e.g. AI plan) before reaching these handlers.
  app.use("/api", yieldBatchesRoutes);
  app.use("/api", analyticsRoutes);
  app.use("/api", supplierPricingRoutes);
  app.use("/api", aiSupplierPricingRoutes);
  app.use("/api", eventProposalsRoutes);
  app.use("/api", eventsRoutes);
  app.use("/api", menuRoutes);
  app.use("/api", prepListRoutes);
  app.use("/api", inventoryRoutes);
  app.use("/api", pricingEngineRoutes);
  app.use("/api", aiRoutes);

  return httpServer;
}
