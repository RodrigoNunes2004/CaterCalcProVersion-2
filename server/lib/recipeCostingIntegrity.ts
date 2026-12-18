import { storage } from "../storage.js";

export type RecipeCostingVerification = {
  ok: boolean;
  error?: string;
  calc?: Awaited<ReturnType<typeof storage.calculateRecipeCosts>>;
};

export async function verifyRecipeCostingIntegrity(
  recipeId: string,
  organizationId: string,
  params?: { targetServings?: number | null }
): Promise<RecipeCostingVerification> {
  const calc = await storage.calculateRecipeCosts(recipeId, {
    organizationId,
    ...(params?.targetServings && params.targetServings > 0
      ? { targetServings: params.targetServings }
      : {}),
  });

  if (!calc) {
    return { ok: false, error: "Recipe not found." };
  }

  if (calc.conversionErrorCount > 0) {
    return {
      ok: false,
      error:
        "Recipe costing has unit conversion errors. Resolve measurement units before approval or operational use.",
      calc,
    };
  }

  if (!calc.costingComplete || calc.costingStatus !== "complete") {
    return {
      ok: false,
      error:
        "Recipe costing is incomplete. Price all ingredients before approval or operational use.",
      calc,
    };
  }

  return { ok: true, calc };
}