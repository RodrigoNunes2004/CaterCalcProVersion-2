import { storage } from "../../storage.js";
import { calculateRecipeCost } from "../pricingEngine.js";
import { convertToBaseUnit, normalizeUnit } from "../../lib/measurementUnits.js";

function unitsCompatible(recipeUnit: string, priceUnit: string | null | undefined): boolean {
  const price = String(priceUnit || "").trim();
  if (!price) return false;
  if (normalizeUnit(recipeUnit) === normalizeUnit(price)) return true;
  const recipeBase = convertToBaseUnit(1, recipeUnit).baseUnit;
  const priceBase = convertToBaseUnit(1, price).baseUnit;
  return Boolean(recipeBase && priceBase && recipeBase === priceBase);
}
import {
  deriveAiWorkflowStatus,
  getResolutionLines,
  parseAiRecipeMetadata,
  serializeAiRecipeMetadata,
  type AiRecipeMetadata,
} from "./aiRecipeMetadata.js";
import {
  normalizeIngredientName,
  summarizeCostingIntegrity,
  type ResolvedRecipeIngredient,
  type SuggestedIngredientMatch,
} from "./resolveIngredients.js";

function costNumber(value: unknown): number {
  const n = parseFloat(String(value ?? "0"));
  return Number.isFinite(n) ? n : 0;
}

function priceStatusFromIngredient(ingredient: any, explicitZero = false) {
  const cost = costNumber(ingredient.costPerUnit);
  if (cost > 0) return "priced" as const;
  if (explicitZero || String(ingredient.category || "").toLowerCase().includes("explicit-zero")) {
    return "explicit_zero" as const;
  }
  return "missing" as const;
}

async function loadRecipeContext(recipeId: string, organizationId: string) {
  const recipe = await storage.getRecipe(recipeId, organizationId);
  if (!recipe) return null;
  if (!recipe.isAIGenerated) {
    return { error: "Only AI-generated recipes support ingredient resolution actions." as const };
  }
  const metadata = parseAiRecipeMetadata(recipe.aiPrompt);
  return { recipe, metadata };
}

async function persistMetadata(
  recipeId: string,
  organizationId: string,
  metadata: AiRecipeMetadata,
  extra?: Record<string, unknown>
) {
  const lines = getResolutionLines(metadata);
  const integrity = summarizeCostingIntegrity(lines);
  metadata.ingredientResolution = {
    lines,
    updatedAt: new Date().toISOString(),
  };

  const culinaryStatus = metadata.culinaryReview?.status || "pending";
  const workflowStatus = deriveAiWorkflowStatus({
    approvalStatus: "draft",
    costingStatus: integrity.costingStatus,
    lines,
    culinaryReviewStatus: culinaryStatus,
  });

  await storage.updateRecipe(recipeId, organizationId, {
    aiPrompt: serializeAiRecipeMetadata(metadata),
    aiCostingStatus: integrity.costingStatus,
    aiApprovalStatus: "draft",
    ...(extra || {}),
  } as any);

  const costing = await calculateRecipeCost(
    recipeId,
    Number((await storage.getRecipe(recipeId, organizationId))?.servings) || null,
    organizationId
  );

  // Merge draft/unlinked lines into costing view as unpriced.
  const linkedIds = new Set(
    (costing?.ingredients || []).map((i: any) => String(i.id || i.name))
  );
  const draftExtras = lines
    .filter((l) => !l.persistToRecipe || !l.ingredientId)
    .map((l) => ({
      id: l.lineKey,
      name: l.ingredientName,
      originalQuantity: Number(l.quantity),
      scaledQuantity: Number(l.quantity),
      unit: l.unit,
      priceUnit: l.priceUnit || l.unit,
      costPerUnit: 0,
      totalCost: 0,
      lineCost: null,
      priced: false,
      conversionStatus: "missing_price",
      costingWarning: `Draft/unresolved ingredient (${l.matchStatus})`,
      notes: l.notes,
      matchStatus: l.matchStatus,
      lineKey: l.lineKey,
    }));

  const mergedIngredients = [...(costing?.ingredients || []), ...draftExtras];
  const hasUnresolved = lines.some(
    (l) =>
      !l.ingredientId ||
      l.matchStatus === "draft_unmatched" ||
      l.matchStatus === "needs_review" ||
      l.matchStatus === "missing_price" ||
      l.matchStatus === "incompatible_units" ||
      !l.priced
  );

  const costingComplete = Boolean(costing?.costingComplete) && !hasUnresolved;
  const costingStatus = costingComplete
    ? "complete"
    : integrity.costingStatus === "incomplete"
      ? "incomplete"
      : "partial";

  if (costing?.costingStatus !== costingStatus) {
    await storage.updateRecipe(recipeId, organizationId, {
      aiCostingStatus: costingStatus,
    } as any);
  }

  const recipe = await storage.getRecipe(recipeId, organizationId);
  return {
    recipe,
    metadata,
    ingredientLines: lines,
    costing: costing
      ? {
          ...costing,
          ingredients: mergedIngredients,
          costingComplete,
          costingStatus,
          unpricedIngredientCount:
            (costing.unpricedIngredientCount || 0) + draftExtras.length,
        }
      : null,
    costingIntegrity: { ...integrity, costingStatus },
    workflowStatus,
    linkedIds,
  };
}

async function syncRecipeIngredientRow(params: {
  recipeId: string;
  organizationId: string;
  line: ResolvedRecipeIngredient;
  previousIngredientId?: string | null;
}) {
  const { recipeId, line, previousIngredientId } = params;
  if (previousIngredientId && previousIngredientId !== line.ingredientId) {
    await storage.removeIngredientFromRecipe(recipeId, previousIngredientId);
  }
  if (line.ingredientId && line.persistToRecipe) {
    // Replace existing row for this ingredient if present.
    const recipe = await storage.getRecipe(recipeId, params.organizationId);
    const existing = (recipe?.ingredients || []).find(
      (ri: any) => String(ri.ingredientId) === String(line.ingredientId)
    );
    if (existing) {
      await storage.removeIngredientFromRecipe(recipeId, String(line.ingredientId));
    }
    await storage.addIngredientToRecipe({
      recipeId,
      ingredientId: line.ingredientId,
      quantity: line.quantity,
      unit: line.unit,
      notes: line.notes,
    });
  }
}

function applyLinkedIngredient(
  line: ResolvedRecipeIngredient,
  ingredient: any,
  opts?: { explicitZero?: boolean }
): ResolvedRecipeIngredient {
  const costPerUnit = costNumber(ingredient.costPerUnit);
  const priceStatus = priceStatusFromIngredient(ingredient, opts?.explicitZero);
  const priceUnit = String(ingredient.defaultUnit || "") || null;
  let matchStatus: ResolvedRecipeIngredient["matchStatus"] = "verified";

  if (priceUnit && !unitsCompatible(line.unit, priceUnit)) {
    matchStatus = "incompatible_units";
  } else if (priceStatus === "missing") {
    matchStatus = "missing_price";
  }

  const priced =
    matchStatus === "verified" &&
    (priceStatus === "priced" || priceStatus === "explicit_zero");

  return {
    ...line,
    ingredientId: String(ingredient.id),
    ingredientName: String(ingredient.name),
    costPerUnit,
    priceStatus,
    priceUnit,
    matchStatus,
    priced,
    persistToRecipe: true,
    suggestedMatches: [],
    notes:
      matchStatus === "missing_price"
        ? "Matched ingredient has no supplier price on record."
        : matchStatus === "incompatible_units"
          ? `Pricing unit (${priceUnit}) incompatible with recipe unit (${line.unit}).`
          : priceStatus === "explicit_zero"
            ? "Ingredient is explicitly priced at zero cost."
            : "Linked to existing ingredient.",
  };
}

export async function linkRecipeIngredientLine(params: {
  organizationId: string;
  recipeId: string;
  lineKey: string;
  ingredientId: string;
}) {
  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }

  const ingredient = await storage.getIngredient(params.ingredientId, params.organizationId);
  if (!ingredient || String(ingredient.organizationId) !== params.organizationId) {
    return { ok: false as const, status: 403, error: "Ingredient not found in this organisation." };
  }

  const lines = getResolutionLines(ctx.metadata);
  const idx = lines.findIndex((l) => l.lineKey === params.lineKey);
  if (idx < 0) return { ok: false as const, status: 404, error: "Ingredient line not found." };

  const previous = lines[idx]!;
  const updated = applyLinkedIngredient(previous, ingredient);
  lines[idx] = updated;
  ctx.metadata.ingredientResolution = { lines, updatedAt: new Date().toISOString() };

  await syncRecipeIngredientRow({
    recipeId: params.recipeId,
    organizationId: params.organizationId,
    line: updated,
    previousIngredientId: previous.ingredientId,
  });

  if (previous.ingredientId && !updated.ingredientId) {
    await storage.removeIngredientFromRecipe(params.recipeId, previous.ingredientId);
  }

  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, ...result };
}

export async function createIngredientForRecipeLine(params: {
  organizationId: string;
  recipeId: string;
  lineKey: string;
  name: string;
  defaultUnit: string;
  costPerUnit: number;
  explicitZeroCost?: boolean;
  category?: string;
  supplier?: string;
}) {
  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }

  const lines = getResolutionLines(ctx.metadata);
  const idx = lines.findIndex((l) => l.lineKey === params.lineKey);
  if (idx < 0) return { ok: false as const, status: 404, error: "Ingredient line not found." };

  const name = params.name.trim();
  if (!name) return { ok: false as const, status: 400, error: "Ingredient name is required." };
  if (!Number.isFinite(params.costPerUnit) || params.costPerUnit < 0) {
    return { ok: false as const, status: 400, error: "costPerUnit must be a non-negative number." };
  }
  if (params.costPerUnit === 0 && !params.explicitZeroCost) {
    return {
      ok: false as const,
      status: 400,
      error: "Creating an ingredient at $0 requires explicitZeroCost confirmation.",
    };
  }

  const existingHits = await storage.searchIngredients(name, params.organizationId, 20);
  const target = normalizeIngredientName(name);
  const duplicate = (existingHits as any[]).find(
    (hit) => normalizeIngredientName(String(hit.name)) === target
  );
  if (duplicate) {
    return {
      ok: false as const,
      status: 409,
      error: "An ingredient with this name already exists. Link the existing ingredient instead.",
      existingIngredientId: String(duplicate.id),
    };
  }

  const created = await storage.createIngredient({
    organizationId: params.organizationId,
    name,
    defaultUnit: params.defaultUnit,
    costPerUnit: String(params.costPerUnit),
    category: params.explicitZeroCost
      ? `${params.category || "general"}|explicit-zero`
      : params.category || "general",
    supplier: params.explicitZeroCost
      ? `${params.supplier || ""}|explicit_zero_cost`.replace(/^\|/, "")
      : params.supplier,
  } as any);

  const previous = lines[idx]!;
  const updated = applyLinkedIngredient(
    { ...previous, unit: previous.unit || params.defaultUnit },
    created,
    { explicitZero: Boolean(params.explicitZeroCost) }
  );
  lines[idx] = updated;
  ctx.metadata.ingredientResolution = { lines, updatedAt: new Date().toISOString() };

  await syncRecipeIngredientRow({
    recipeId: params.recipeId,
    organizationId: params.organizationId,
    line: updated,
    previousIngredientId: previous.ingredientId,
  });

  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, createdIngredient: created, ...result };
}

export async function setIngredientLinePrice(params: {
  organizationId: string;
  recipeId: string;
  lineKey: string;
  costPerUnit: number;
  priceUnit?: string;
  explicitZeroCost?: boolean;
}) {
  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }

  const lines = getResolutionLines(ctx.metadata);
  const idx = lines.findIndex((l) => l.lineKey === params.lineKey);
  if (idx < 0) return { ok: false as const, status: 404, error: "Ingredient line not found." };
  const line = lines[idx]!;
  if (!line.ingredientId) {
    return { ok: false as const, status: 400, error: "Link or create an ingredient before setting price." };
  }

  if (!Number.isFinite(params.costPerUnit) || params.costPerUnit < 0) {
    return { ok: false as const, status: 400, error: "costPerUnit must be a non-negative number." };
  }
  if (params.costPerUnit === 0 && !params.explicitZeroCost) {
    return {
      ok: false as const,
      status: 400,
      error: "Setting price to $0 requires explicitZeroCost confirmation.",
    };
  }

  const existing = await storage.getIngredient(line.ingredientId, params.organizationId);
  if (!existing) {
    return { ok: false as const, status: 404, error: "Ingredient not found in this organisation." };
  }

  const patch: Record<string, unknown> = {
    costPerUnit: String(params.costPerUnit),
  };
  if (params.priceUnit) patch.defaultUnit = params.priceUnit;
  if (params.explicitZeroCost) {
    patch.category = `${String(existing.category || "general").replace(/\|?explicit-zero/g, "")}|explicit-zero`;
    patch.supplier = `${String(existing.supplier || "").replace(/\|?explicit_zero_cost/g, "")}|explicit_zero_cost`.replace(
      /^\|/,
      ""
    );
  }

  const updatedIngredient = await storage.updateIngredient(
    line.ingredientId,
    params.organizationId,
    patch as any
  );

  lines[idx] = applyLinkedIngredient(line, updatedIngredient, {
    explicitZero: Boolean(params.explicitZeroCost),
  });
  ctx.metadata.ingredientResolution = { lines, updatedAt: new Date().toISOString() };

  await syncRecipeIngredientRow({
    recipeId: params.recipeId,
    organizationId: params.organizationId,
    line: lines[idx]!,
    previousIngredientId: line.ingredientId,
  });

  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, ...result };
}

export async function correctIngredientLineUnit(params: {
  organizationId: string;
  recipeId: string;
  lineKey: string;
  unit: string;
}) {
  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }
  const lines = getResolutionLines(ctx.metadata);
  const idx = lines.findIndex((l) => l.lineKey === params.lineKey);
  if (idx < 0) return { ok: false as const, status: 404, error: "Ingredient line not found." };

  const unit = params.unit.trim();
  if (!unit) return { ok: false as const, status: 400, error: "Unit is required." };

  let line = { ...lines[idx]!, unit };
  if (line.ingredientId) {
    const ingredient = await storage.getIngredient(line.ingredientId, params.organizationId);
    if (ingredient) {
      line = applyLinkedIngredient(line, ingredient);
    }
  }
  lines[idx] = line;
  ctx.metadata.ingredientResolution = { lines, updatedAt: new Date().toISOString() };

  if (line.ingredientId && line.persistToRecipe) {
    await syncRecipeIngredientRow({
      recipeId: params.recipeId,
      organizationId: params.organizationId,
      line,
      previousIngredientId: line.ingredientId,
    });
  }

  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, ...result };
}

export async function removeIngredientLine(params: {
  organizationId: string;
  recipeId: string;
  lineKey: string;
}) {
  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }
  const lines = getResolutionLines(ctx.metadata);
  const idx = lines.findIndex((l) => l.lineKey === params.lineKey);
  if (idx < 0) return { ok: false as const, status: 404, error: "Ingredient line not found." };

  const [removed] = lines.splice(idx, 1);
  if (removed?.ingredientId) {
    await storage.removeIngredientFromRecipe(params.recipeId, removed.ingredientId);
  }
  ctx.metadata.ingredientResolution = { lines, updatedAt: new Date().toISOString() };
  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, ...result };
}

export async function replaceIngredientLine(params: {
  organizationId: string;
  recipeId: string;
  lineKey: string;
  ingredientId: string;
  quantity?: number;
  unit?: string;
}) {
  const link = await linkRecipeIngredientLine(params);
  if (!link.ok) return link;

  if (params.unit) {
    const unitResult = await correctIngredientLineUnit({
      organizationId: params.organizationId,
      recipeId: params.recipeId,
      lineKey: params.lineKey,
      unit: params.unit,
    });
    if (!unitResult.ok) return unitResult;
  }

  if (params.quantity == null) return link;

  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }
  const lines = getResolutionLines(ctx.metadata);
  const idx = lines.findIndex((l) => l.lineKey === params.lineKey);
  if (idx < 0) return { ok: false as const, status: 404, error: "Ingredient line not found." };

  lines[idx] = { ...lines[idx]!, quantity: String(params.quantity) };
  ctx.metadata.ingredientResolution = { lines, updatedAt: new Date().toISOString() };
  if (lines[idx]!.ingredientId) {
    await syncRecipeIngredientRow({
      recipeId: params.recipeId,
      organizationId: params.organizationId,
      line: lines[idx]!,
      previousIngredientId: lines[idx]!.ingredientId,
    });
  }
  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, ...result };
}

export async function searchIngredientsForReview(params: {
  organizationId: string;
  query: string;
}): Promise<SuggestedIngredientMatch[]> {
  const hits = await storage.searchIngredients(params.query, params.organizationId, 12);
  return (hits as any[]).map((hit) => ({
    ingredientId: String(hit.id),
    name: String(hit.name),
    defaultUnit: String(hit.defaultUnit || ""),
    costPerUnit: costNumber(hit.costPerUnit),
    score: "partial" as const,
  }));
}

export async function getAiRecipeReviewState(params: {
  organizationId: string;
  recipeId: string;
}) {
  const ctx = await loadRecipeContext(params.recipeId, params.organizationId);
  if (!ctx || "error" in ctx) {
    return { ok: false as const, status: ctx ? 400 : 404, error: ctx?.error || "Recipe not found" };
  }
  const result = await persistMetadata(params.recipeId, params.organizationId, ctx.metadata);
  return { ok: true as const, ...result };
}
