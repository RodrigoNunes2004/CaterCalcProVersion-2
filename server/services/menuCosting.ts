import { storage } from "../storage.js";
import { calculateRecipeCost } from "./pricingEngine.js";

export type MenuRecipeDetail = {
  id: string;
  name: string;
  description: string | null;
  servings: number;
  category: string;
  prepTime: number;
  cookTime: number;
  /** Recipe batch cost at default yield (servings on the recipe). */
  batchCost: number;
  costPerServing: number | null;
};

export type MenuPricingInsight = {
  referenceEventId: string;
  referenceEventName: string;
  guestCount: number;
  /** Food cost scaled to event guest count and planned servings (not menu batch sum). */
  scaledEventFoodCost: number;
  scaledCostPerGuest: number;
  /** Client revenue excluding GST from issued quote when available. */
  revenueExGst: number;
  revenuePerGuestExGst: number;
  revenueBasis: "issued_quote" | "food_cost_budget_target";
  foodCostPercent: number;
  grossMarginExGst: number;
  grossMarginPercent: number;
  note: string;
};

export type MenuEventCandidate = {
  id: string;
  name?: string | null;
  status?: string | null;
  eventDate?: string | Date | null;
  guestCount?: number | null;
};

function finiteNumber(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundPercent(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Deterministic event pick for menu pricing insight (no demo-specific names). */
export function selectReferenceEventForMenu(candidates: MenuEventCandidate[]): MenuEventCandidate | null {
  if (!candidates.length) return null;

  const statusRank = (status?: string | null) => {
    if (status === "confirmed") return 0;
    if (status === "planning") return 1;
    if (status === "completed") return 2;
    return 3;
  };

  const sorted = [...candidates].sort((a, b) => {
    const statusDelta = statusRank(a.status) - statusRank(b.status);
    if (statusDelta !== 0) return statusDelta;

    const aDate = a.eventDate ? new Date(a.eventDate).getTime() : 0;
    const bDate = b.eventDate ? new Date(b.eventDate).getTime() : 0;
    if (bDate !== aDate) return bDate - aDate;

    const guestDelta = finiteNumber(b.guestCount, 0) - finiteNumber(a.guestCount, 0);
    if (guestDelta !== 0) return guestDelta;

    return String(a.id).localeCompare(String(b.id));
  });

  return sorted[0] ?? null;
}

export function computeFoodMarginMetrics(foodCost: number, revenueExGst: number) {
  const safeRevenue = Math.max(0, revenueExGst);
  const safeFood = Math.max(0, foodCost);
  const foodCostPercent =
    safeRevenue > 0 ? roundPercent((safeFood / safeRevenue) * 100) : 0;
  const grossMarginExGst = roundMoney(safeRevenue - safeFood);
  const grossMarginPercent =
    safeRevenue > 0 ? roundPercent((grossMarginExGst / safeRevenue) * 100) : 0;
  return { foodCostPercent, grossMarginExGst, grossMarginPercent };
}

export async function buildMenuRecipeDetails(
  menuRecipeRows: Array<{ recipeId: string; recipe?: Record<string, unknown> | null }>,
  organizationId: string
): Promise<MenuRecipeDetail[]> {
  const details: MenuRecipeDetail[] = [];

  for (const row of menuRecipeRows) {
    const recipeId = String(row.recipeId || "");
    if (!recipeId) continue;

    const recipe =
      (row.recipe as Record<string, unknown> | undefined) ||
      ((await storage.getRecipe(recipeId, organizationId)) as Record<string, unknown> | null);
    if (!recipe) continue;

    const cost = await calculateRecipeCost(recipeId, null, organizationId);
    const servings = Math.max(0, finiteNumber(recipe.servings, 0));
    const batchCost = roundMoney(
      finiteNumber(cost?.knownSubtotal ?? cost?.totalCost, 0)
    );
    const costPerServing =
      cost?.costingComplete && servings > 0 ? roundMoney(batchCost / servings) : null;

    details.push({
      id: recipeId,
      name: String(recipe.name || "Recipe"),
      description: recipe.description ? String(recipe.description) : null,
      servings,
      category: String(recipe.category || "main"),
      prepTime: finiteNumber(recipe.prepTime, 0),
      cookTime: finiteNumber(recipe.cookTime, 0),
      batchCost,
      costPerServing,
    });
  }

  return details;
}

export function aggregateMenuBatchTotals(recipeDetails: MenuRecipeDetail[]): {
  totalCost: number;
  avgPrepTime: number;
} {
  const totalCost = roundMoney(
    recipeDetails.reduce((sum, recipe) => sum + recipe.batchCost, 0)
  );
  const avgPrepTime =
    recipeDetails.length > 0
      ? Math.round(
          recipeDetails.reduce(
            (sum, recipe) => sum + recipe.prepTime + recipe.cookTime,
            0
          ) / recipeDetails.length
        )
      : 0;
  return { totalCost, avgPrepTime };
}

export async function computeMenuAggregateTotals(
  recipeIds: string[],
  organizationId: string
): Promise<{ totalCost: number; avgPrepTime: number }> {
  let totalCost = 0;
  let avgPrepTime = 0;
  let countedRecipes = 0;

  for (const recipeId of recipeIds) {
    const recipe = await storage.getRecipe(recipeId, organizationId);
    if (!recipe) continue;
    countedRecipes += 1;
    avgPrepTime += finiteNumber(recipe.prepTime, 0) + finiteNumber(recipe.cookTime, 0);

    const cost = await calculateRecipeCost(recipeId, null, organizationId);
    totalCost += finiteNumber(cost?.knownSubtotal ?? cost?.totalCost, 0);
  }

  return {
    totalCost: roundMoney(totalCost),
    avgPrepTime: countedRecipes > 0 ? Math.round(avgPrepTime / countedRecipes) : 0,
  };
}

export async function resolveMenuPricingInsight(
  menuId: string,
  organizationId: string
): Promise<MenuPricingInsight | null> {
  const events = await storage.getEvents({ organizationId, limit: 100 });
  const candidates = (events?.events || []).filter(
    (e: { menuId?: string | null }) => e.menuId === menuId
  );
  const linked = selectReferenceEventForMenu(candidates);
  if (!linked) return null;

  const pricing = await storage.calculateEventCosts(String(linked.id), organizationId);
  const quote = await storage.getLatestEventQuote(String(linked.id), organizationId);

  const guestCount = finiteNumber(pricing.guestCount, 0);
  const scaledEventFoodCost = roundMoney(finiteNumber(pricing.totalCost, 0));
  const scaledCostPerGuest = roundMoney(finiteNumber(pricing.costPerGuest, 0));

  const quoteSubtotal = roundMoney(finiteNumber(quote?.subtotalExclGst, 0));
  const quotePerGuest = roundMoney(finiteNumber(quote?.pricePerGuestExclGst, 0));

  let revenueExGst: number;
  let revenuePerGuestExGst: number;
  let revenueBasis: MenuPricingInsight["revenueBasis"];

  if (quote && quoteSubtotal > 0 && quotePerGuest > 0) {
    revenueExGst = quoteSubtotal;
    revenuePerGuestExGst = quotePerGuest;
    revenueBasis = "issued_quote";
  } else {
    revenueExGst = roundMoney(finiteNumber(pricing.targetPrice, 0));
    revenuePerGuestExGst = roundMoney(finiteNumber(pricing.targetPricePerGuest, 0));
    revenueBasis = "food_cost_budget_target";
  }

  const { foodCostPercent, grossMarginExGst, grossMarginPercent } =
    computeFoodMarginMetrics(scaledEventFoodCost, revenueExGst);

  const note =
    revenueBasis === "issued_quote"
      ? "Gross margin on quoted catering revenue (ex GST). Food cost is scaled to event guest count; not net profit after labour or overheads."
      : "Revenue derived from event food-cost budget target (no issued quote). Gross margin is not net profit after labour or overheads.";

  return {
    referenceEventId: String(linked.id),
    referenceEventName: String(linked.name || "Event"),
    guestCount,
    scaledEventFoodCost,
    scaledCostPerGuest,
    revenueExGst,
    revenuePerGuestExGst,
    revenueBasis,
    foodCostPercent,
    grossMarginExGst,
    grossMarginPercent,
    note,
  };
}

export async function enrichMenuResponse(menu: Record<string, unknown>, organizationId: string) {
  const linkRows = Array.isArray(menu.recipes) ? menu.recipes : [];
  const recipeIds = linkRows
    .map((r: { recipeId?: string }) => String(r.recipeId || ""))
    .filter(Boolean);

  const [recipeDetails, pricingInsight] = await Promise.all([
    buildMenuRecipeDetails(linkRows, organizationId),
    resolveMenuPricingInsight(String(menu.id), organizationId),
  ]);

  const totals = aggregateMenuBatchTotals(recipeDetails);

  return {
    ...menu,
    totalCost: totals.totalCost,
    avgPrepTime: totals.avgPrepTime,
    totalRecipes: recipeDetails.length,
    recipeIds: recipeDetails.map((r) => r.id),
    /** Flattened recipe costing rows for menu UI. */
    recipes: recipeDetails,
    /** Legacy join rows (nested `recipe` + ingredients) for prep list and other consumers. */
    menuRecipes: linkRows,
    pricingInsight,
  };
}