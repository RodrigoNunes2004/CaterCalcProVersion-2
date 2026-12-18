import { randomUUID } from "crypto";
import { storage } from "../../storage.js";
import { convertToBaseUnit, normalizeUnit } from "../../lib/measurementUnits.js";

export type IngredientMatchStatus =
  | "verified"
  | "needs_review"
  | "draft_unmatched"
  | "missing_price"
  | "incompatible_units";

export type PriceStatus = "priced" | "missing" | "explicit_zero" | "unknown";

export type SuggestedIngredientMatch = {
  ingredientId: string;
  name: string;
  defaultUnit: string;
  costPerUnit: number;
  score: "exact" | "normalized" | "partial";
};

export type ResolvedRecipeIngredient = {
  lineKey: string;
  ingredientId: string | null;
  ingredientName: string;
  quantity: string;
  unit: string;
  notes: string;
  matchStatus: IngredientMatchStatus;
  priced: boolean;
  costPerUnit: number;
  priceStatus: PriceStatus;
  priceUnit: string | null;
  suggestedMatches: SuggestedIngredientMatch[];
  preparationNotes?: string;
  /** True when this line should be written to recipe_ingredients (linked ingredient). */
  persistToRecipe: boolean;
};

export function normalizeIngredientName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function ingredientCostPerUnit(value: unknown): number {
  const n = parseFloat(String(value ?? "0"));
  return Number.isFinite(n) ? n : 0;
}

function isExplicitZeroCostIngredient(ingredient: { category?: string | null; supplier?: string | null }): boolean {
  const category = String(ingredient.category || "").toLowerCase();
  const supplier = String(ingredient.supplier || "").toLowerCase();
  return (
    category.includes("explicit-zero") ||
    category.includes("zero-cost") ||
    supplier.includes("explicit_zero_cost")
  );
}

function scoreMatch(
  target: string,
  candidateName: string
): SuggestedIngredientMatch["score"] | null {
  const candidate = normalizeIngredientName(candidateName);
  if (!candidate || !target) return null;
  if (candidate === target) return "exact";
  if (candidate.includes(target) || target.includes(candidate)) return "partial";
  return null;
}

function priceStatusForIngredient(ingredient: {
  costPerUnit?: unknown;
  category?: string | null;
  supplier?: string | null;
}): PriceStatus {
  const cost = ingredientCostPerUnit(ingredient.costPerUnit);
  if (cost > 0) return "priced";
  if (isExplicitZeroCostIngredient(ingredient)) return "explicit_zero";
  return "missing";
}

function unitCompatibility(
  recipeUnit: string,
  priceUnit: string | null | undefined
): "ok" | "incompatible_units" | "missing_price_unit" {
  const price = String(priceUnit || "").trim();
  if (!price) return "missing_price_unit";
  if (normalizeUnit(recipeUnit) === normalizeUnit(price)) return "ok";
  const recipeBase = convertToBaseUnit(1, recipeUnit).baseUnit;
  const priceBase = convertToBaseUnit(1, price).baseUnit;
  if (recipeBase && priceBase && recipeBase === priceBase) return "ok";
  return "incompatible_units";
}

/**
 * Resolve AI ingredient lines against org inventory.
 * Never creates permanent ingredient or inventory records.
 * Ambiguous matches are never silently bound.
 */
export async function resolveRecipeIngredientsForOrg(params: {
  organizationId: string;
  lines: Array<{
    name: string;
    quantity: number;
    unit: string;
    preparationNotes?: string;
  }>;
}): Promise<ResolvedRecipeIngredient[]> {
  const resolved: ResolvedRecipeIngredient[] = [];

  for (const line of params.lines) {
    const searchHits = await storage.searchIngredients(line.name, params.organizationId, 8);
    const target = normalizeIngredientName(line.name);

    const suggestions: SuggestedIngredientMatch[] = [];
    for (const hit of searchHits as any[]) {
      const score = scoreMatch(target, String(hit.name || ""));
      if (!score) continue;
      suggestions.push({
        ingredientId: String(hit.id),
        name: String(hit.name),
        defaultUnit: String(hit.defaultUnit || ""),
        costPerUnit: ingredientCostPerUnit(hit.costPerUnit),
        score,
      });
    }

    const exactHits = suggestions.filter((s) => s.score === "exact");
    const noteParts: string[] = [];
    if (line.preparationNotes) noteParts.push(line.preparationNotes);

    let matchStatus: IngredientMatchStatus = "draft_unmatched";
    let ingredientId: string | null = null;
    let ingredientName = line.name.trim();
    let costPerUnit = 0;
    let priceStatus: PriceStatus = "unknown";
    let priceUnit: string | null = null;
    let persistToRecipe = false;

    if (exactHits.length === 1) {
      const match = exactHits[0]!;
      const full = await storage.getIngredient(match.ingredientId, params.organizationId);
      if (!full || String(full.organizationId) !== params.organizationId) {
        matchStatus = "draft_unmatched";
        noteParts.push("Suggested match rejected — organisation isolation.");
      } else {
        ingredientId = String(full.id);
        ingredientName = String(full.name);
        costPerUnit = ingredientCostPerUnit(full.costPerUnit);
        priceStatus = priceStatusForIngredient(full);
        priceUnit = String(full.defaultUnit || "") || null;
        persistToRecipe = true;

        const unitStatus = unitCompatibility(line.unit, priceUnit);
        if (unitStatus === "incompatible_units") {
          matchStatus = "incompatible_units";
          noteParts.push(
            `Linked ingredient pricing unit (${priceUnit}) is incompatible with recipe unit (${line.unit}).`
          );
        } else if (priceStatus === "missing") {
          matchStatus = "missing_price";
          noteParts.push("Matched ingredient has no supplier price on record.");
        } else if (priceStatus === "explicit_zero") {
          matchStatus = "verified";
          noteParts.push("Ingredient is explicitly priced at zero cost.");
        } else {
          matchStatus = "verified";
        }
      }
    } else if (exactHits.length > 1 || suggestions.length > 0) {
      matchStatus = "needs_review";
      noteParts.push(
        exactHits.length > 1
          ? "Multiple exact ingredient matches — chef must choose one."
          : "Possible ingredient matches found — chef review required before linking."
      );
    } else {
      matchStatus = "draft_unmatched";
      noteParts.push("Unmatched draft ingredient — link or create before approval.");
    }

    const priced =
      persistToRecipe &&
      (priceStatus === "priced" || priceStatus === "explicit_zero") &&
      matchStatus === "verified";

    if (!priced && persistToRecipe && priceStatus === "missing") {
      noteParts.push("Costing incomplete: no supplier price on record.");
    }

    resolved.push({
      lineKey: randomUUID(),
      ingredientId,
      ingredientName,
      quantity: String(line.quantity),
      unit: line.unit,
      notes: noteParts.join(" "),
      matchStatus,
      priced,
      costPerUnit,
      priceStatus,
      priceUnit,
      suggestedMatches: suggestions.slice(0, 8),
      preparationNotes: line.preparationNotes,
      persistToRecipe,
    });
  }

  return resolved;
}

export function summarizeCostingIntegrity(lines: ResolvedRecipeIngredient[]): {
  costingStatus: "complete" | "partial" | "incomplete";
  unpricedCount: number;
  ambiguousCount: number;
  draftCount: number;
  unresolvedCount: number;
} {
  const unpricedCount = lines.filter((l) => !l.priced).length;
  const ambiguousCount = lines.filter((l) => l.matchStatus === "needs_review").length;
  const draftCount = lines.filter((l) => l.matchStatus === "draft_unmatched").length;
  const unresolvedCount = lines.filter(
    (l) =>
      l.matchStatus === "draft_unmatched" ||
      l.matchStatus === "needs_review" ||
      l.matchStatus === "missing_price" ||
      l.matchStatus === "incompatible_units" ||
      !l.priced
  ).length;

  let costingStatus: "complete" | "partial" | "incomplete" = "complete";
  if (unresolvedCount === lines.length || draftCount > 0 || ambiguousCount > 0) {
    costingStatus = "incomplete";
  } else if (unpricedCount > 0) {
    costingStatus = "partial";
  }

  return { costingStatus, unpricedCount, ambiguousCount, draftCount, unresolvedCount };
}

export function hasUnresolvedIngredientLines(lines: ResolvedRecipeIngredient[]): boolean {
  return lines.some(
    (l) =>
      l.matchStatus === "draft_unmatched" ||
      l.matchStatus === "needs_review" ||
      l.matchStatus === "missing_price" ||
      l.matchStatus === "incompatible_units" ||
      !l.ingredientId
  );
}
