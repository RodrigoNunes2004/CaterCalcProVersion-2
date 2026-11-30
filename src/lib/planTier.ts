export type PlanTier = "starter" | "pro" | "ai" | "enterprise";

const PLAN_RANK: Record<PlanTier, number> = {
  starter: 1,
  pro: 2,
  ai: 3,
  enterprise: 4,
};

export function normalizePlanTier(value: unknown, fallbackPlan?: unknown): PlanTier {
  const tier = String(value || "").toLowerCase();
  const legacyPlan = String(fallbackPlan || "").toLowerCase();

  if (tier === "pro" || tier === "ai" || tier === "enterprise") return tier;

  // Stripe/checkout often updates `plan` before `plan_tier` (or leaves tier at default "starter").
  if (tier === "starter") {
    if (legacyPlan === "enterprise") return "enterprise";
    if (legacyPlan === "ai") return "ai";
    if (legacyPlan === "pro") return "pro";
    return "starter";
  }

  if (legacyPlan === "enterprise") return "enterprise";
  if (legacyPlan === "ai") return "ai";
  if (legacyPlan === "pro") return "pro";
  return "starter";
}

export function hasPlanAccess(current: PlanTier, required: PlanTier): boolean {
  return (PLAN_RANK[current] || 1) >= (PLAN_RANK[required] || 1);
}

export function getPlanTierBadgeClass(planTier: PlanTier): string {
  if (planTier === "enterprise") {
    return "bg-indigo-100 text-indigo-900 border-indigo-300 dark:bg-indigo-950 dark:text-indigo-200";
  }
  if (planTier === "ai") {
    return "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-950 dark:text-purple-200";
  }
  if (planTier === "pro") {
    return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950 dark:text-amber-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300";
}

export function formatPlanTierLabel(
  planTier: PlanTier,
  loading = false
): string {
  return loading ? "Plan..." : `${planTier.toUpperCase()} Plan`;
}

