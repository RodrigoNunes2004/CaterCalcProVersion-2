import "dotenv/config";
import express, { type Router } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";
import { captureStripeWebhookBody } from "../server/lib/checkoutGuard.js";
import { isStorageIndependentApiPath } from "../server/lib/apiBootstrap.js";
import { resolveJwtSecret } from "../server/lib/jwtSecret.js";

resolveJwtSecret();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

app.use(cors({ origin: true, credentials: true }));
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  next();
});
app.use(cookieParser());
app.use(
  express.json({
    verify: (req, _res, buf) => {
      captureStripeWebhookBody(req, buf);
    },
  })
);
app.use(express.urlencoded({ extended: true }));

// Debug - no storage, runs before lazy-load
app.get("/api/debug", (_req, res) => {
  if (process.env.NODE_ENV === "production") {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.json({ ok: true });
});

/**
 * Express 4 does not await async route handlers. The previous `async (req,res,next) => { await import(...) }`
 * yielded at the first await, so the stack continued to static + `*` and returned 404 for every /api/* path
 * on cold start. Load the router once via an explicit Promise chain instead.
 *
 * `/api/auth/me` and health checks must not wait on `initStorage()` — Neon cold-start / DDL ensure
 * previously blocked the public landing spinner behind session bootstrap.
 */
let apiRouterPromise: Promise<Router> | null = null;
let lightweightAuthRouterPromise: Promise<Router> | null = null;

function getLightweightAuthRouter(): Promise<Router> {
  if (!lightweightAuthRouterPromise) {
    lightweightAuthRouterPromise = (async () => {
      const { default: healthRoutes } = await import("../server/routes/health.js");
      // Only mount JWT/cookie `/auth/me` — never login/register (those need storage).
      const { handleAuthMe } = await import("../server/routes/auth.js");
      const router = express.Router();
      router.use(healthRoutes);
      router.get("/auth/me", handleAuthMe);
      return router;
    })();
  }
  return lightweightAuthRouterPromise;
}

async function tryMount(
  router: Router,
  label: string,
  importer: () => Promise<{ default: Router }>,
) {
  try {
    const { default: routes } = await importer();
    router.use(routes);
  } catch (err) {
    // Typical cause on Vercel: a transitive import outside `server/**` and `shared/**`
    // (see vercel.json includeFiles). Missing mounts then fall through to 404 "Not found".
    console.error(`${label} routes failed to load:`, err);
  }
}

function getApiRouter(): Promise<Router> {
  if (!apiRouterPromise) {
    apiRouterPromise = (async () => {
      const { initStorage } = await import("../server/storage.js");
      await initStorage();

      // Keep mount order aligned with server/routes/index.ts so requirePlan()
      // routers cannot shadow later handlers (e.g. /ai/* vs /ai/supplier-pricing/*).
      const { default: healthRoutes } = await import("../server/routes/health.js");
      const { default: authRoutes } = await import("../server/routes/auth.js");
      const { default: billingRoutes } = await import("../server/routes/billing.js");
      const { default: recipeRoutes } = await import("../server/routes/recipes.js");
      const { default: ingredientsRoutes } = await import("../server/routes/ingredients.js");
      const { default: eventsRoutes } = await import("../server/routes/events.js");
      const { default: menuRoutes } = await import("../server/routes/menus.js");
      const { default: prepListRoutes } = await import("../server/routes/prepLists.js");
      const { default: inventoryRoutes } = await import("../server/routes/inventory.js");
      const { default: pricingEngineRoutes } = await import("../server/routes/pricingEngine.js");

      const router = express.Router();
      router.use(healthRoutes);
      router.use(authRoutes);
      await tryMount(router, "devFixtures", () => import("../server/routes/devFixtures.js"));
      await tryMount(router, "team", () => import("../server/routes/team.js"));
      await tryMount(router, "enterprise", () => import("../server/routes/enterpriseV2.js"));
      router.use(billingRoutes);
      await tryMount(router, "recipeImages", () => import("../server/routes/recipeImages.js"));
      router.use(recipeRoutes);
      router.use(ingredientsRoutes);
      await tryMount(router, "eventPayments", () => import("../server/routes/eventPayments.js"));
      await tryMount(router, "xeroExport", () => import("../server/routes/xeroExport.js"));
      await tryMount(router, "eventRepeatAndRuns", () => import("../server/routes/eventRepeatAndRuns.js"));
      // Yield + analytics before routers that apply broad requirePlan mounts.
      await tryMount(router, "yieldBatches", () => import("../server/routes/yieldBatches.js"));
      await tryMount(router, "analytics", () => import("../server/routes/analytics.js"));
      await tryMount(router, "supplierPricing", () => import("../server/routes/supplierPricing.js"));
      await tryMount(router, "aiSupplierPricing", () => import("../server/routes/aiSupplierPricing.js"));
      await tryMount(router, "eventProposals", () => import("../server/routes/eventProposals.js"));
      router.use(eventsRoutes);
      router.use(menuRoutes);
      router.use(prepListRoutes);
      router.use(inventoryRoutes);
      router.use(pricingEngineRoutes);
      await tryMount(router, "ai", () => import("../server/routes/ai.js"));

      return router;
    })();
  }
  return apiRouterPromise;
}

app.use("/api", (req, res, next) => {
  if (req.path === "/debug" || req.path === "debug") return next();
  const loadRouter = isStorageIndependentApiPath(req.path)
    ? getLightweightAuthRouter()
    : getApiRouter();
  loadRouter
    .then((router) => router(req, res, next))
    .catch((err) => {
      console.error("API router load failed:", err);
      if (!res.headersSent) {
        res.status(503).json({
          error: "Service temporarily unavailable",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    });
});

// Static + catch-all
app.use(express.static(path.join(__dirname, "../dist/public")));
app.get("/favicon.ico", (req, res) => res.status(204).end());
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    res.status(404).json({ error: "Not found", path: req.path });
  } else {
    res.sendFile(path.join(__dirname, "../dist/public/index.html"));
  }
});

app.use((err: any, req: any, res: any, next: any) => {
  console.error("API Error:", err);
  const origin = req.headers?.origin;
  if (origin) res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Credentials", "true");
  if (!res.headersSent) {
    res.status(500).json({ error: "Internal server error" });
  }
});

export default app;
