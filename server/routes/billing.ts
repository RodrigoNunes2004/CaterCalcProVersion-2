import { Router, type Request } from "express";
import Stripe from "stripe";
import { storage } from "../storage.js";
import {
  authMiddleware,
  optionalAuthMiddleware,
  type AuthRequest,
} from "../middleware/auth.js";
import { resolveAuthPayload } from "../lib/auth.js";
import {
  envContainsPriceId,
  firstConfiguredPriceId,
  getStripePriceIdMap,
  inferPlanTierFromStripePriceId,
  isStripePriceIdUnmappedInEnv,
} from "../lib/stripePlanPrices.js";
import {
  getPlanResolutionTrace,
  normalizePlanTier,
  resolveOrganizationPlanTier,
} from "../middleware/plan.js";
import {
  hasVerifiableWebhookBody,
  resolveAllowedCheckoutPrice,
  resolveCheckoutReturnUrl,
} from "../lib/checkoutGuard.js";

const router = Router();

type PlanTier = "starter" | "pro" | "ai" | "enterprise";

function getPriceMap() {
  return getStripePriceIdMap();
}

function normalizeTier(value: unknown): PlanTier {
  const v = String(value || "").toLowerCase();
  if (v === "enterprise") return "enterprise";
  if (v === "ai") return "ai";
  if (v === "pro") return "pro";
  return "starter";
}

function getPlanFromTier(tier: PlanTier): string {
  if (tier === "enterprise") return "enterprise";
  if (tier === "ai") return "ai";
  if (tier === "pro") return "pro";
  return "trial";
}

function resolveCheckoutTarget(body: any) {
  return resolveAllowedCheckoutPrice({
    requestedPriceId: String(body?.priceId || ""),
    requestedTier: normalizeTier(body?.planTier),
    prices: getPriceMap(),
    contains: envContainsPriceId,
    firstPrice: firstConfiguredPriceId,
  });
}

function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Stripe is not configured (missing STRIPE_SECRET_KEY)");
  }
  return new Stripe(secretKey);
}

function mapStripeSubscriptionStatus(status: string): {
  subscriptionStatus: string;
  plan: string;
  planTier: string;
} {
  const s = String(status || "").toLowerCase();
  if (s === "active" || s === "trialing") {
    return { subscriptionStatus: s, plan: "pro", planTier: "pro" };
  }
  if (s === "past_due" || s === "unpaid" || s === "incomplete") {
    return { subscriptionStatus: s, plan: "trial", planTier: "starter" };
  }
  if (s === "canceled" || s === "cancelled") {
    return { subscriptionStatus: "cancelled", plan: "trial", planTier: "starter" };
  }
  return { subscriptionStatus: s || "trialing", plan: "trial", planTier: "starter" };
}

function getAuthOrganizationId(req: Request): string | null {
  const payload = resolveAuthPayload({
    authorization: req.headers.authorization,
    cookieToken: (req as { cookies?: { token?: string } }).cookies?.token,
  });
  return payload?.organizationId || null;
}

/**
 * Persists plan and Stripe ids from a completed Checkout Session.
 * Used by Stripe webhooks and by POST /billing/sync-checkout-session (localhost / when webhooks are delayed).
 */
async function applyCheckoutSessionToOrganization(
  session: Stripe.Checkout.Session,
  organizationId: string
): Promise<void> {
  const metaOrg =
    String(session.metadata?.organizationId || "").trim() ||
    String(session.client_reference_id || "").trim();
  if (!metaOrg || metaOrg !== organizationId) {
    throw new Error("Checkout session does not match organization");
  }

  const status = String(session.status || "");
  if (status !== "complete") {
    throw new Error("Checkout session is not complete");
  }

  const customerRaw = session.customer;
  const customerId =
    typeof customerRaw === "string"
      ? customerRaw
      : customerRaw &&
          typeof customerRaw === "object" &&
          !Array.isArray(customerRaw)
        ? (customerRaw as Stripe.Customer).id
        : null;

  const subRaw = session.subscription;
  const subscriptionId =
    typeof subRaw === "string"
      ? subRaw
      : subRaw && typeof subRaw === "object" && !Array.isArray(subRaw)
        ? (subRaw as Stripe.Subscription).id
        : null;

  let priceId = String(session.metadata?.priceId || "").trim() || null;
  if (!priceId && session.line_items && typeof session.line_items === "object") {
    const items = session.line_items as Stripe.ApiList<Stripe.LineItem>;
    const first = items.data?.[0];
    const p = first?.price;
    priceId = typeof p === "string" ? p : p?.id || null;
  }

  const sessionPlanTier = normalizeTier(
    session.metadata?.planTier || inferPlanTierFromStripePriceId(priceId)
  );

  const billingEmail =
    String(
      session.customer_details?.email ||
        (session as { customer_email?: string | null }).customer_email ||
        ""
    ).trim() || null;

  await storage.updateOrganizationBillingById(organizationId, {
    plan: getPlanFromTier(sessionPlanTier),
    planTier: sessionPlanTier,
    subscriptionStatus: "active",
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    stripePriceId: priceId,
    billingEmail,
  });
}

router.get("/billing/config", (_req, res) => {
  const prices = getPriceMap();
  res.json({
    enabled: Boolean(process.env.STRIPE_SECRET_KEY),
    publishableKey:
      process.env.STRIPE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ||
      process.env.VITE_STRIPE_PUBLISHABLE_KEY ||
      null,
    defaultPriceId: prices.starter || prices.pro || prices.ai || prices.enterprise || null,
    prices: {
      starter: prices.starter || "price_starter_default",
      pro: prices.pro || "price_pro_default",
      ai: prices.ai || "price_ai_default",
      enterprise: prices.enterprise || "price_enterprise_default",
    },
  });
});

router.post(
  "/billing/create-checkout-session",
  optionalAuthMiddleware,
  async (req: AuthRequest, res) => {
  try {
    const stripe = getStripeClient();
    const body = req.body || {};
    const target = resolveCheckoutTarget(body);
    if ("error" in target) {
      return res.status(400).json({ error: "Unknown price" });
    }
    const priceId = String(target.priceId || "").trim();
    const email = String(body.email || "").trim();
    const organizationId =
      req.auth?.organizationId || getAuthOrganizationId(req) || undefined;

    const tierDefaults: Record<PlanTier, { name: string; amount: number; description: string }> = {
      starter: {
        name: "CaterCalc Starter Plan",
        amount: 3900,
        description: "Core kitchen operations, recipe scaling, prep lists & costing ($39 NZD/mo)",
      },
      pro: {
        name: "CaterCalc Pro Plan",
        amount: 7900,
        description: "AvT variance, HACCP label printing & staff station access ($79 NZD/mo)",
      },
      ai: {
        name: "CaterCalc Culinary AI Plan",
        amount: 12900,
        description: "AI Recipe Studio, intelligent costing & menu optimization ($129 NZD/mo)",
      },
      enterprise: {
        name: "CaterCalc Enterprise Suite",
        amount: 24900,
        description: "Unlimited staff, AI Invoice OCR, Automated Supplier POs, POS & Xero Sync ($249 NZD/mo)",
      },
    };

    const successUrl = resolveCheckoutReturnUrl(
      body.successUrl,
      "/register?billing=success&session_id={CHECKOUT_SESSION_ID}"
    );
    const cancelUrl = resolveCheckoutReturnUrl(body.cancelUrl, "/?billing=cancelled");
    if (!successUrl || !cancelUrl) {
      return res.status(400).json({ error: "Checkout return URL is not allowed" });
    }

    const lineItems = priceId
      ? [{ price: priceId, quantity: 1 }]
      : [
          {
            price_data: {
              currency: "nzd",
              product_data: {
                name: tierDefaults[target.planTier].name,
                description: tierDefaults[target.planTier].description,
              },
              unit_amount: tierDefaults[target.planTier].amount,
              recurring: { interval: "month" as const },
            },
            quantity: 1,
          },
        ];

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: lineItems,
      success_url: successUrl,
      cancel_url: cancelUrl,
      allow_promotion_codes: true,
      ...(organizationId ? { client_reference_id: organizationId } : {}),
      ...(email ? { customer_email: email } : {}),
      metadata: {
        source: "landing_page",
        planTier: target.planTier,
        priceId: priceId || `auto_${target.planTier}_99`,
        ...(organizationId ? { organizationId } : {}),
      },
    });

    return res.json({
      id: session.id,
      url: session.url,
    });
  } catch (error) {
    console.error("Error creating Stripe checkout session:", error);
    return res.status(500).json({
      error: "Failed to create checkout session",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
});

router.post("/billing/sync-checkout-session", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const sessionId = String((req.body || {}).sessionId || "").trim();
    if (!sessionId) {
      return res.status(400).json({ error: "Missing sessionId" });
    }
    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["line_items", "subscription"],
    });
    await applyCheckoutSessionToOrganization(session, organizationId);
    return res.json({ ok: true });
  } catch (error) {
    console.error("sync-checkout-session:", error);
    const message = error instanceof Error ? error.message : "Sync failed";
    if (message.includes("does not match")) {
      return res.status(403).json({ error: message });
    }
    return res.status(500).json({
      error: "Failed to sync checkout session",
      message,
    });
  }
});

router.get("/billing/status", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const org = await storage.getOrganizationBilling(organizationId);
    if (!org) {
      return res.status(404).json({ error: "Organization not found" });
    }
    res.setHeader("Cache-Control", "private, no-store, must-revalidate");
    return res.json({
      organizationId: org.id,
      plan: org.plan || "trial",
      planTier: resolveOrganizationPlanTier(org),
      subscriptionStatus: org.subscriptionStatus || "trialing",
      trialEndsAt: org.trialEndsAt || null,
      stripeCustomerId: org.stripeCustomerId || null,
      stripeSubscriptionId: org.stripeSubscriptionId || null,
      stripePriceId: org.stripePriceId || null,
      billingEmail: org.billingEmail || null,
      subscriptionCurrentPeriodEnd: org.subscriptionCurrentPeriodEnd || null,
    });
  } catch (error) {
    console.error("Error fetching billing status:", error);
    return res.status(500).json({ error: "Failed to fetch billing status" });
  }
});

/** Signed-in only: how the server resolved plan tier (debug production Analytics 403 vs PRO badge). */
router.get("/billing/plan-debug", authMiddleware, async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const org = await storage.getOrganizationBilling(organizationId);
    if (!org) {
      return res.status(404).json({ error: "Organization not found" });
    }
    res.setHeader("Cache-Control", "private, no-store, must-revalidate");
    return res.json({
      organizationId: org.id,
      trace: getPlanResolutionTrace(org),
    });
  } catch (error) {
    console.error("plan-debug:", error);
    return res.status(500).json({ error: "Failed to load plan debug" });
  }
});

router.post("/billing/webhook", async (req, res) => {
  try {
    const stripeSignature = req.headers["stripe-signature"];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    const rawBody = (req as { rawBody?: Buffer }).rawBody;
    if (
      !hasVerifiableWebhookBody({
        secret: webhookSecret,
        signature: stripeSignature,
        rawBody,
      })
    ) {
      return res.status(400).json({ error: "Invalid webhook signature" });
    }

    let event: Stripe.Event;
    try {
      const stripe = getStripeClient();
      event = stripe.webhooks.constructEvent(
        rawBody as Buffer,
        stripeSignature as string,
        webhookSecret as string
      );
    } catch (err) {
      console.error("Stripe webhook signature verification failed:", err);
      return res.status(400).json({ error: "Invalid webhook signature" });
    }

    const eventType = String(event.type || "");
    const eventObject = (event.data?.object || {}) as any;

    if (!eventType) {
      return res.status(400).json({ error: "Invalid Stripe event payload" });
    }

    if (eventType === "checkout.session.completed") {
      const session = eventObject as Stripe.Checkout.Session;
      const metadataOrgId =
        String(session?.metadata?.organizationId || "").trim() ||
        String(session?.client_reference_id || "").trim();
      if (metadataOrgId) {
        try {
          await applyCheckoutSessionToOrganization(session, metadataOrgId);
        } catch (e) {
          console.error("checkout.session.completed apply failed:", e);
        }
      }
    }

    if (
      eventType === "customer.subscription.created" ||
      eventType === "customer.subscription.updated" ||
      eventType === "customer.subscription.deleted"
    ) {
      const customerId = String(eventObject?.customer || "").trim();
      const subscriptionId = String(eventObject?.id || "").trim() || null;
      const priceId =
        String(eventObject?.items?.data?.[0]?.price?.id || "").trim() || null;
      const currentPeriodEndUnix = Number(eventObject?.current_period_end || 0);
      const currentPeriodEnd =
        currentPeriodEndUnix > 0 ? new Date(currentPeriodEndUnix * 1000) : null;
      const mapped = mapStripeSubscriptionStatus(String(eventObject?.status || ""));
      const inferredTier = inferPlanTierFromStripePriceId(priceId);
      let resolvedTier =
        mapped.subscriptionStatus === "active" || mapped.subscriptionStatus === "trialing"
          ? inferredTier
          : "starter";

      if (customerId) {
        const existing =
          await storage.getOrganizationBillingByStripeCustomerId(customerId);
        const activeOrTrialing =
          mapped.subscriptionStatus === "active" ||
          mapped.subscriptionStatus === "trialing";
        if (
          existing &&
          activeOrTrialing &&
          resolvedTier === "starter" &&
          isStripePriceIdUnmappedInEnv(priceId)
        ) {
          const prior = normalizePlanTier(existing.planTier, existing.plan);
          if (prior === "pro" || prior === "ai") {
            resolvedTier = prior;
          }
        }

        await storage.updateOrganizationBillingByStripeCustomerId(customerId, {
          plan: getPlanFromTier(resolvedTier),
          planTier: resolvedTier,
          subscriptionStatus: mapped.subscriptionStatus,
          stripeSubscriptionId: subscriptionId,
          stripePriceId: priceId,
          subscriptionCurrentPeriodEnd: currentPeriodEnd,
        });
      }
    }

    return res.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook error:", error);
    return res.status(500).json({ error: "Failed to process Stripe webhook" });
  }
});

export default router;
