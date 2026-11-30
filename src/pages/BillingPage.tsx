import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CreditCard, RefreshCcw, ArrowLeft, CheckCircle2, AlertTriangle, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import { normalizePlanTier, hasPlanAccess, type PlanTier } from "@/lib/planTier";
import { buildSupportMailto, getSupportEmail } from "@/lib/supportContact";
import PlanBadge from "@/components/PlanBadge";

type BillingStatus = {
  organizationId: string;
  plan: string;
  planTier?: string;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  stripePriceId: string | null;
  billingEmail: string | null;
  subscriptionCurrentPeriodEnd: string | null;
};

type BillingConfig = {
  enabled: boolean;
  defaultPriceId: string | null;
  prices?: {
    starter?: string | null;
    pro?: string | null;
    ai?: string | null;
  };
};

function formatDate(value: string | null): string {
  if (!value) return "-";
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return "-";
  return dt.toLocaleString();
}

export default function BillingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [config, setConfig] = useState<BillingConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [error, setError] = useState<string>("");
  const [syncMessage, setSyncMessage] = useState<string>("");
  const syncedSessionRef = useRef<string | null>(null);

  const fromPath = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get("from") || "/";
  }, [location.search]);

  const requiredPlan = useMemo<PlanTier | null>(() => {
    const params = new URLSearchParams(location.search);
    const raw = params.get("requiredPlan");
    if (!raw) return null;
    return normalizePlanTier(raw);
  }, [location.search]);

  /** Analytics only needs Pro; `from=/analytics&requiredPlan=ai` can come from a fetch race or old URL — treat as Pro for messaging. */
  const effectiveRequiredPlan = useMemo<PlanTier | null>(() => {
    if (!requiredPlan) return null;
    const route = (fromPath.split("?")[0] || "/").replace(/\/$/, "") || "/";
    if (requiredPlan === "ai" && (route === "/analytics" || route.endsWith("/analytics"))) {
      return "pro";
    }
    return requiredPlan;
  }, [requiredPlan, fromPath]);

  const highlightPlan = useMemo<PlanTier | null>(() => {
    const raw = new URLSearchParams(location.search).get("highlight");
    if (!raw) return null;
    return normalizePlanTier(raw);
  }, [location.search]);

  const currentPlanTier = useMemo<PlanTier>(() => {
    return normalizePlanTier(status?.planTier, status?.plan);
  }, [status?.planTier, status?.plan]);

  const hasRequiredPlanAccess =
    !effectiveRequiredPlan || hasPlanAccess(currentPlanTier, effectiveRequiredPlan);

  const hasExplicitFrom = useMemo(() => {
    return new URLSearchParams(location.search).has("from");
  }, [location.search]);

  const bouncedFromUpgradeGateRef = useRef(false);

  useEffect(() => {
    bouncedFromUpgradeGateRef.current = false;
  }, [location.search]);

  /** If an upgrade gate sent the user here but they already have the required plan, send them back (e.g. Pro → Analytics). */
  useEffect(() => {
    if (loading || !status || !hasExplicitFrom) return;
    if (!effectiveRequiredPlan || !hasRequiredPlanAccess) return;
    if (bouncedFromUpgradeGateRef.current) return;
    bouncedFromUpgradeGateRef.current = true;
    navigate(fromPath, { replace: true });
  }, [
    loading,
    status,
    hasExplicitFrom,
    effectiveRequiredPlan,
    hasRequiredPlanAccess,
    fromPath,
    navigate,
  ]);

  const loadStatus = async () => {
    try {
      setLoading(true);
      setError("");
      const response = await fetch("/api/billing/status");
      if (!response.ok) {
        throw new Error("Failed to load billing status");
      }
      const data = await response.json();
      setStatus(data);
    } catch (err) {
      setError("Unable to load billing status.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  useEffect(() => {
    if (!highlightPlan) return;
    const id = highlightPlan === "starter" ? "plan-starter" : `plan-${highlightPlan}`;
    requestAnimationFrame(() => {
      document.getElementById(id)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  }, [highlightPlan]);

  /** After Stripe redirect, webhooks often miss localhost — sync session from Stripe API. */
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const billingOk = params.get("billing") === "success";
    const sessionId = params.get("session_id")?.trim();
    if (!billingOk || !sessionId) return;
    if (syncedSessionRef.current === sessionId) return;
    syncedSessionRef.current = sessionId;

    (async () => {
      try {
        setSyncMessage("Updating your plan from checkout…");
        const response = await fetch("/api/billing/sync-checkout-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          setSyncMessage(
            typeof data?.message === "string"
              ? data.message
              : "Could not confirm checkout. Use Refresh or contact support if your plan looks wrong."
          );
          return;
        }
        setSyncMessage("Plan updated from checkout.");
        await loadStatus();
        navigate("/billing", { replace: true });
      } catch {
        setSyncMessage("Could not confirm checkout. Try Refresh.");
      }
    })();
  }, [location.search, navigate]);

  useEffect(() => {
    (async () => {
      try {
        const response = await fetch("/api/billing/config");
        if (!response.ok) return;
        const data = await response.json();
        setConfig(data);
      } catch {
        // Optional; checkout call still validates config server-side.
      }
    })();
  }, []);

  const isInAppBrowser = () => {
    const ua = navigator.userAgent || "";
    return (
      /\[LinkedInApp\]/i.test(ua) ||
      /FBAN|FBAV/i.test(ua) ||
      /Instagram/i.test(ua) ||
      /Twitter/i.test(ua)
    );
  };

  const handleCheckout = async (planTier: PlanTier) => {
    try {
      setCheckoutLoading(true);
      setError("");
      const baseUrl = window.location.origin;
      const response = await fetch("/api/billing/create-checkout-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: user?.email || undefined,
          planTier,
          successUrl: `${baseUrl}/billing?billing=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${baseUrl}/billing?billing=cancelled`,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const serverMsg = data?.message || data?.error || "Unknown error";
        if (isInAppBrowser()) {
          setError(
            "Checkout doesn't work inside LinkedIn or other in-app browsers. Open this page in Chrome or Safari (⋮ menu → Open in Browser)."
          );
        } else {
          setError(`Checkout failed: ${serverMsg}`);
        }
        return;
      }
      if (data?.url) {
        window.location.assign(data.url);
        return;
      }
      setError("Missing checkout URL");
    } catch (_err) {
      setError("Stripe checkout is not configured yet. Please contact support.");
    } finally {
      setCheckoutLoading(false);
    }
  };

  const isLikelyActive =
    status?.subscriptionStatus === "active" || status?.subscriptionStatus === "trialing";

  const isProOrAi = hasPlanAccess(currentPlanTier, "pro");

  const supportMailto = useMemo(() => {
    const orgLine = status?.organizationId
      ? `Organization ID: ${status.organizationId}\n\n`
      : "";
    return buildSupportMailto({
      subject: "CaterCalc Pro support",
      bodyPrefix: orgLine + "Please describe your question or issue:\n",
    });
  }, [status?.organizationId]);

  return (
    <div className="min-h-screen bg-background p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <Button variant="outline" onClick={() => navigate(fromPath)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back
          </Button>
          <Button variant="outline" onClick={loadStatus} disabled={loading}>
            <RefreshCcw className="h-4 w-4 mr-2" />
            Refresh
          </Button>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                {isLikelyActive ? (
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-amber-600" />
                )}
                Billing & Subscription
              </CardTitle>
              <PlanBadge planTier={currentPlanTier} loading={loading} />
            </div>
            <CardDescription>
              Manage your subscription to keep access to recipes, menus, events, and prep workflows.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading billing status...</p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Plan</p>
                    <p className="font-semibold">{status?.plan || "trial"}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Plan Tier</p>
                    <p className="font-semibold">{currentPlanTier}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Subscription Status</p>
                    <div className="font-semibold">
                      <Badge variant="secondary">{status?.subscriptionStatus || "-"}</Badge>
                    </div>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Trial Ends</p>
                    <p className="font-semibold">{formatDate(status?.trialEndsAt || null)}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Current Period End</p>
                    <p className="font-semibold">
                      {formatDate(status?.subscriptionCurrentPeriodEnd || null)}
                    </p>
                  </div>
                </div>

                {!isLikelyActive && (
                  <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    Your subscription is not active. Subscribe to continue using protected features.
                  </div>
                )}

                {effectiveRequiredPlan && !hasRequiredPlanAccess && (
                  <div className="rounded-md border border-blue-300 bg-blue-50 p-3 text-sm text-blue-900">
                    This area requires <strong>{effectiveRequiredPlan}</strong> plan access or higher.
                  </div>
                )}
                {effectiveRequiredPlan && hasRequiredPlanAccess && (
                  <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900">
                    Your current plan already includes this access. Use <strong>Back</strong> to return to the app.
                  </div>
                )}
              </>
            )}

            {error && (
              <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">
                {error}
              </div>
            )}

            {syncMessage && (
              <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
                {syncMessage}
              </div>
            )}

            <div className="pt-2">
              <h3 className="text-base font-semibold text-foreground mb-3">Available Subscription Plans</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Starter Plan */}
                <div
                  id="plan-starter"
                  className={`rounded-lg border p-4 flex flex-col justify-between transition-all ${
                    currentPlanTier === "starter" && isLikelyActive
                      ? "border-orange-500 bg-orange-50/40"
                      : "border-border bg-card"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-foreground">Starter</span>
                      {currentPlanTier === "starter" && isLikelyActive && (
                        <Badge className="bg-orange-600 text-white text-xs">Current</Badge>
                      )}
                    </div>
                    <div className="text-2xl font-bold text-foreground">
                      $39<span className="text-xs font-normal text-muted-foreground">/mo</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                      Core kitchen ops, recipes, scaling & 1–2 user logins.
                    </p>
                    <ul className="text-xs space-y-1.5 text-muted-foreground">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>1–2 User Logins</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>Recipe & Menu Management</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>Guest Count Scaling & Costing</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>Prep & Shopping Lists</span>
                      </li>
                    </ul>
                  </div>
                  <Button
                    onClick={() => handleCheckout("starter")}
                    disabled={checkoutLoading || (currentPlanTier === "starter" && isLikelyActive)}
                    variant={currentPlanTier === "starter" && isLikelyActive ? "outline" : "default"}
                    className="w-full mt-4 bg-orange-600 hover:bg-orange-700 text-white text-xs h-9"
                  >
                    <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                    {currentPlanTier === "starter" && isLikelyActive
                      ? "Active Plan"
                      : checkoutLoading
                        ? "Redirecting..."
                        : "Choose Starter ($39)"}
                  </Button>
                </div>

                {/* Pro Plan */}
                <div
                  id="plan-pro"
                  className={`rounded-lg border p-4 flex flex-col justify-between transition-all ${
                    currentPlanTier === "pro" && isLikelyActive
                      ? "border-amber-500 bg-amber-50/40"
                      : highlightPlan === "pro"
                        ? "border-orange-500 ring-2 ring-orange-500/20"
                        : "border-border bg-card"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-foreground">Pro</span>
                      {currentPlanTier === "pro" && isLikelyActive ? (
                        <Badge className="bg-amber-600 text-white text-xs">Current</Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs border-amber-500 text-amber-700">Popular</Badge>
                      )}
                    </div>
                    <div className="text-2xl font-bold text-foreground">
                      $79<span className="text-xs font-normal text-muted-foreground">/mo</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                      AvT variance, HACCP labels, NZ GST & 5 staff seats.
                    </p>
                    <ul className="text-xs space-y-1.5 text-muted-foreground">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span><strong>Up to 5 Staff Station Logins (RBAC)</strong></span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>Actual vs. Theoretical (AvT) Variance</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>Food Safety & HACCP Label Printing</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span>NZ GST Summary & CSV/PDF Export</span>
                      </li>
                    </ul>
                  </div>
                  <Button
                    onClick={() => handleCheckout("pro")}
                    disabled={checkoutLoading || (currentPlanTier === "pro" && isLikelyActive)}
                    variant={currentPlanTier === "pro" && isLikelyActive ? "outline" : "default"}
                    className="w-full mt-4 bg-amber-600 hover:bg-amber-700 text-white text-xs h-9"
                  >
                    <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                    {currentPlanTier === "pro" && isLikelyActive
                      ? "Active Plan"
                      : checkoutLoading
                        ? "Redirecting..."
                        : "Choose Pro ($79)"}
                  </Button>
                </div>

                {/* AI Plan */}
                <div
                  id="plan-ai"
                  className={`rounded-lg border-2 p-4 flex flex-col justify-between transition-all ${
                    currentPlanTier === "ai" && isLikelyActive
                      ? "border-purple-600 bg-purple-50/40"
                      : "border-purple-300 bg-gradient-to-b from-purple-50/30 to-card hover:border-purple-500"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-purple-950 flex items-center gap-1">
                        Culinary AI
                      </span>
                      {currentPlanTier === "ai" && isLikelyActive ? (
                        <Badge className="bg-purple-700 text-white text-xs">Current</Badge>
                      ) : (
                        <Badge className="bg-purple-700 text-white text-xs">Flagship AI</Badge>
                      )}
                    </div>
                    <div className="text-2xl font-bold text-foreground">
                      $129<span className="text-xs font-normal text-muted-foreground">/mo</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                      Generative AI Menu Studio + 15 staff logins.
                    </p>
                    <ul className="text-xs space-y-1.5 text-muted-foreground">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                        <span><strong>Up to 15 Staff Station Logins</strong></span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                        <span>AI Recipe Studio & Menu Drafting</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                        <span>Intelligent Dietary & Cost Optimization</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                        <span>Priority Culinary Support SLA</span>
                      </li>
                    </ul>
                  </div>
                  <Button
                    onClick={() => handleCheckout("ai")}
                    disabled={checkoutLoading || (currentPlanTier === "ai" && isLikelyActive)}
                    variant={currentPlanTier === "ai" && isLikelyActive ? "outline" : "default"}
                    className="w-full mt-4 bg-purple-700 hover:bg-purple-800 text-white text-xs h-9 shadow-sm"
                  >
                    <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                    {currentPlanTier === "ai" && isLikelyActive
                      ? "Active Plan"
                      : checkoutLoading
                        ? "Redirecting..."
                        : "Choose AI Plan ($129)"}
                  </Button>
                </div>

                {/* Enterprise Plan */}
                <div
                  id="plan-enterprise"
                  className={`rounded-lg border-2 p-4 flex flex-col justify-between transition-all ${
                    currentPlanTier === "enterprise" && isLikelyActive
                      ? "border-indigo-600 bg-indigo-50/40"
                      : "border-indigo-300 bg-gradient-to-b from-indigo-50/30 to-card hover:border-indigo-500"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-semibold text-indigo-950 flex items-center gap-1">
                        Enterprise ERP
                      </span>
                      {currentPlanTier === "enterprise" && isLikelyActive ? (
                        <Badge className="bg-indigo-700 text-white text-xs">Current</Badge>
                      ) : (
                        <Badge className="bg-indigo-700 text-white text-xs">Full ERP</Badge>
                      )}
                    </div>
                    <div className="text-2xl font-bold text-foreground">
                      $249<span className="text-xs font-normal text-muted-foreground">/mo</span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 mb-3">
                      Complete hospitality ERP: Invoice OCR, POs & POS sync.
                    </p>
                    <ul className="text-xs space-y-1.5 text-muted-foreground">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        <span><strong>Unlimited Staff & Station Logins</strong></span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        <span>AI Invoice Photo/PDF Scanner (OCR)</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        <span>Automated Supplier Purchase Orders</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
                        <span>Live POS & Direct Xero/QB Sync</span>
                      </li>
                    </ul>
                  </div>
                  <Button
                    onClick={() => handleCheckout("enterprise")}
                    disabled={checkoutLoading || (currentPlanTier === "enterprise" && isLikelyActive)}
                    variant={currentPlanTier === "enterprise" && isLikelyActive ? "outline" : "default"}
                    className="w-full mt-4 bg-indigo-700 hover:bg-indigo-800 text-white text-xs h-9 shadow-sm"
                  >
                    <CreditCard className="h-3.5 w-3.5 mr-1.5" />
                    {currentPlanTier === "enterprise" && isLikelyActive
                      ? "Active Plan"
                      : checkoutLoading
                        ? "Redirecting..."
                        : "Choose Enterprise ($249)"}
                  </Button>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button variant="outline" onClick={() => navigate("/")}>
                Go to Home
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-5 w-5 text-orange-600" />
              {isProOrAi ? "Priority support" : "Contact support"}
            </CardTitle>
            <CardDescription>
              {isProOrAi
                ? "Pro and AI plans include priority email for product and billing help (not a ticket portal or in-app chat)."
                : "For billing and account questions, email us. Upgrade to Pro or AI for priority handling."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            {isProOrAi ? (
              <p>
                We aim to respond within <strong>1–2 business days</strong> (New Zealand
                time, weekdays). Email is the channel—include steps to reproduce, links, or
                screenshots when relevant. This is <strong>not</strong> tax or legal advice.
              </p>
            ) : (
              <p>
                We typically reply within a <strong>few business days</strong>. For the
                fastest help with analytics and Pro features, consider upgrading to{" "}
                <strong>Pro</strong> or <strong>AI</strong> on this page.
              </p>
            )}
            <p>
              <a
                className="font-medium text-orange-600 hover:underline"
                href={supportMailto}
              >
                {getSupportEmail()}
              </a>
            </p>
            {!loading && status?.organizationId && (
              <p className="text-xs text-muted-foreground/90">
                Your message can include organization ID <code className="rounded bg-muted px-1 py-0.5 text-xs">{status.organizationId}</code> for faster lookup.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
