import { storage } from "../../storage.js";

export type ResolvedRecipeIngredient = {
  ingredientId: string;
  ingredientName: string;
  quantity: string;
  unit: string;
  notes: string;
  matchStatus: "verified" | "created_unpriced" | "ambiguous";
  priced: boolean;
  costPerUnit: number;
};

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function ingredientCostPerUnit(value: unknown): number {
  const n = parseFloat(String(value ?? "0"));
  return Number.isFinite(n) ? n : 0;
}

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
    const target = normalizeName(line.name);
    let match = searchHits.find((hit: any) => normalizeName(hit.name) === target);
    if (!match) {
      match = searchHits.find(
        (hit: any) =>
          normalizeName(hit.name).includes(target) || target.includes(normalizeName(hit.name))
      );
    }
    if (!match && searchHits.length === 1) {
      match = searchHits[0];
    }

    const noteParts: string[] = [];
    if (line.preparationNotes) noteParts.push(line.preparationNotes);

    let matchStatus: ResolvedRecipeIngredient["matchStatus"] = "verified";
    let ingredientId: string;
    let ingredientName: string;
    let costPerUnit = 0;

    if (match) {
      ingredientId = String(match.id);
      ingredientName = String(match.name);
      costPerUnit = ingredientCostPerUnit(match.costPerUnit);
      if (searchHits.length > 1 && normalizeName(match.name) !== normalizeName(line.name)) {
        matchStatus = "ambiguous";
        noteParts.push("Ambiguous ingredient match — chef review required.");
      }
    } else {
      const created = await storage.createIngredient({
        organizationId: params.organizationId,
        name: line.name.trim(),
        defaultUnit: line.unit,
        costPerUnit: "0",
        category: "ai-pending-match",
      } as any);
      ingredientId = String(created.id);
      ingredientName = String(created.name);
      matchStatus = "created_unpriced";
      noteParts.push("Unpriced ingredient — assign supplier cost before operational use.");
    }

    const priced = costPerUnit > 0;
    if (!priced) {
      noteParts.push("Costing incomplete: no supplier price on record.");
    }

    resolved.push({
      ingredientId,
      ingredientName,
      quantity: String(line.quantity),
      unit: line.unit,
      notes: noteParts.join(" "),
      matchStatus,
      priced,
      costPerUnit,
    });
  }

  return resolved;
}

export function summarizeCostingIntegrity(lines: ResolvedRecipeIngredient[]): {
  costingStatus: "complete" | "partial" | "incomplete";
  unpricedCount: number;
  ambiguousCount: number;
} {
  const unpricedCount = lines.filter((l) => !l.priced).length;
  const ambiguousCount = lines.filter((l) => l.matchStatus === "ambiguous").length;
  if (unpricedCount === lines.length) return { costingStatus: "incomplete", unpricedCount, ambiguousCount };
  if (unpricedCount > 0 || ambiguousCount > 0) {
    return { costingStatus: "partial", unpricedCount, ambiguousCount };
  }
  return { costingStatus: "complete", unpricedCount: 0, ambiguousCount: 0 };
}