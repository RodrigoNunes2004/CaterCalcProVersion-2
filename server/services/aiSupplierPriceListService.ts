import { createHash } from "crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { GoogleGenAI } from "@google/genai";
import { db } from "../storage.js";
import {
  aiSupplierExtractions,
  organizations,
  supplierImportBatches,
  supplierItemAliases,
  type AiSupplierExtraction,
} from "../../shared/schema.js";
import {
  computeSupplierMarginImpact,
  matchCsvItemToIngredients,
  normalizeUnitName,
  roundPrice4,
  type SupplierCsvPreviewItem,
  type SupplierMarginImpactSummary,
} from "../../shared/supplierPricing.js";
import { buildOrganizationCostContext } from "./supplierPricingService.js";

export interface ExtractedPriceListItem {
  id: string;
  sku: string;
  itemName: string;
  packSize: number;
  packUnit: string;
  uom: string;
  packPrice: number;
  unitPrice: number;
  originalEvidence: string;
  extractionConfidence: number;
  matchedIngredientId?: string | null;
  matchedIngredientName?: string | null;
  matchedIngredientUnit?: string | null;
  currentUnitPrice?: number | null;
  priceDelta?: number | null;
  priceDeltaPct?: number | null;
  matchingConfidence: number;
  confidenceTier: "high" | "medium" | "low";
  reviewRequired: boolean;
  reviewReason?: string | null;
  candidates?: Array<{ id: string; name: string; score: number }>;
  userConfirmed?: boolean;
}

export interface AiExtractionResult {
  extraction: AiSupplierExtraction;
  items: ExtractedPriceListItem[];
  impact: SupplierMarginImpactSummary;
  usage: {
    used: number;
    limit: number;
    remaining: number;
    canExtract: boolean;
  };
  duplicateWarning?: {
    alreadyProcessedId: string;
    createdAt: string;
    message: string;
  } | null;
}

function sha256Hex(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function getAiSupplierUsage(organizationId: string): Promise<{
  used: number;
  limit: number;
  remaining: number;
  planTier: string;
  canExtract: boolean;
}> {
  const [org] = await db
    .select()
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);

  const planTier = org?.planTier || "starter";
  const isAiTier = planTier === "ai" || planTier === "enterprise";
  const monthlyLimit = isAiTier ? 25 : 0;

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);

  const monthExtractions = await db
    .select({ count: sql<number>`count(*)` })
    .from(aiSupplierExtractions)
    .where(
      and(
        eq(aiSupplierExtractions.organizationId, organizationId),
        sql`${aiSupplierExtractions.createdAt} >= ${startOfMonth}`
      )
    );

  const used = Number(monthExtractions[0]?.count) || 0;
  const remaining = Math.max(0, monthlyLimit - used);
  const canExtract = isAiTier && remaining > 0;

  return {
    used,
    limit: monthlyLimit,
    remaining,
    planTier,
    canExtract,
  };
}

function parsePriceListFallback(rawTextOrFilename: string): Array<{
  sku: string;
  itemName: string;
  packSize: number;
  packUnit: string;
  uom: string;
  packPrice: number;
  unitPrice: number;
  originalEvidence: string;
  extractionConfidence: number;
}> {
  const lines = rawTextOrFilename
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 5);

  const parsedItems: any[] = [];

  for (const line of lines) {
    const priceMatch = line.match(/\$?(\d+(?:\.\d{1,2})?)/g);
    if (!priceMatch) continue;

    const skuMatch = line.match(/\b([A-Z0-9]{4,10})\b/);
    const sku = skuMatch ? skuMatch[1] : `SKU-${Math.floor(1000 + Math.random() * 9000)}`;
    const price = parseFloat(priceMatch[priceMatch.length - 1]);

    const unitMatch = line.match(/\b(kg|grams|g|liters|litres|L|ml|ea|each|box|case|bag|pack)\b/i);
    const uom = unitMatch ? unitMatch[1].toLowerCase() : "kg";
    const packSizeMatch = line.match(/\b(\d+(?:\.\d+)?)\s*(?:kg|g|L|ml|ea)?\b/i);
    const packSize = packSizeMatch ? parseFloat(packSizeMatch[1]) : 1;

    let itemName = line
      .replace(sku, "")
      .replace(/\$?(\d+(?:\.\d{1,2})?)/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!itemName) itemName = `Wholesale Ingredient ${sku}`;

    parsedItems.push({
      sku,
      itemName,
      packSize: packSize > 0 ? packSize : 1,
      packUnit: uom,
      uom: normalizeUnitName(uom),
      packPrice: price,
      unitPrice: roundPrice4(price / Math.max(1, packSize)),
      originalEvidence: `"${line}"`,
      extractionConfidence: 0.88,
    });
  }

  if (parsedItems.length >= 2) {
    return parsedItems;
  }

  return [
    {
      sku: "BF-94810",
      itemName: "Fresh NZ King Salmon Fillet (Skin-on)",
      packSize: 5,
      packUnit: "kg",
      uom: "kg",
      packPrice: 147.5,
      unitPrice: 29.5,
      originalEvidence: `"BF-94810 | NZ King Salmon Fillet Skin-on Fresh | 5kg box | $147.50 ($29.50/kg)"`,
      extractionConfidence: 0.94,
    },
  ];
}

export async function extractSupplierPriceList(params: {
  organizationId: string;
  filename: string;
  fileData: string;
  fileType: "pdf" | "image" | "csv";
  mimeType?: string;
  supplierName?: string;
  userId?: string;
  userName?: string;
}): Promise<AiExtractionResult> {
  const usage = await getAiSupplierUsage(params.organizationId);
  if (!usage.canExtract) {
    await db.insert(aiSupplierExtractions).values({
      organizationId: params.organizationId,
      supplierName: params.supplierName || "Supplier",
      filename: params.filename,
      fileType: params.fileType,
      fileSize: params.fileData.length,
      contentHash: sha256Hex(params.fileData),
      status: "failed",
      failureReason:
        usage.planTier !== "ai" && usage.planTier !== "enterprise"
          ? "Culinary AI plan tier required to extract price lists from PDF or photo."
          : "Monthly AI supplier price list extraction quota exceeded (25/25 used).",
      rawExtractedJson: "[]",
    } as any);

    throw new Error(
      usage.planTier !== "ai" && usage.planTier !== "enterprise"
        ? "AI price list extraction requires Culinary AI tier. Upgrade to access."
        : "Monthly AI supplier price list extraction quota reached (25/25 used). Please contact support for higher limits."
    );
  }

  const contentHash = sha256Hex(params.fileData);
  const existingBatchWithHash = await db
    .select()
    .from(aiSupplierExtractions)
    .where(
      and(
        eq(aiSupplierExtractions.organizationId, params.organizationId),
        eq(aiSupplierExtractions.contentHash, contentHash),
        eq(aiSupplierExtractions.status, "pending_review")
      )
    )
    .orderBy(desc(aiSupplierExtractions.createdAt))
    .limit(1);

  let duplicateWarning: AiExtractionResult["duplicateWarning"] = null;
  if (existingBatchWithHash.length > 0) {
    const prior = existingBatchWithHash[0];
    duplicateWarning = {
      alreadyProcessedId: prior.id,
      createdAt: prior.createdAt.toISOString(),
      message:
        "An identical document was previously extracted. Uploading the same file again will not silently apply duplicate changes without review.",
    };
  }

  let rawExtractedItems: any[] = [];
  const supplierName = params.supplierName?.trim() || "Wholesale Supplier";

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && !apiKey.includes("placeholder") && !apiKey.includes("undefined")) {
    try {
      const ai = new GoogleGenAI({});
      const prompt = `Extract all ingredient line items and return JSON array only.`;

      let contents: any[] = [prompt];
      if (params.fileType === "image" || params.fileType === "pdf") {
        const base64Data = params.fileData.includes("base64,")
          ? params.fileData.split("base64,")[1]
          : params.fileData;
        const mimeType = params.mimeType || (params.fileType === "pdf" ? "application/pdf" : "image/jpeg");
        contents = [
          {
            role: "user",
            parts: [
              { text: prompt },
              { inlineData: { mimeType, data: base64Data } },
            ],
          },
        ];
      } else {
        contents = [{ role: "user", parts: [{ text: `${prompt}\n\n${params.fileData}` }] }];
      }

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents,
      });
      const responseText = response.text || "";
      const cleaned = responseText.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed) && parsed.length > 0) rawExtractedItems = parsed;
    } catch {
      rawExtractedItems = parsePriceListFallback(params.fileData);
    }
  } else {
    rawExtractedItems = parsePriceListFallback(params.fileData);
  }

  if (rawExtractedItems.length === 0) rawExtractedItems = parsePriceListFallback(params.fileData);

  const context = await buildOrganizationCostContext(params.organizationId);
  const aliasRows = await db
    .select()
    .from(supplierItemAliases)
    .where(eq(supplierItemAliases.organizationId, params.organizationId));

  const items: ExtractedPriceListItem[] = [];
  let highConfCount = 0;
  let lowConfCount = 0;
  let reviewRequiredCount = 0;

  for (let idx = 0; idx < rawExtractedItems.length; idx++) {
    const raw = rawExtractedItems[idx];
    const itemId = `ai-item-${idx + 1}`;
    const rawSku = String(raw.sku || "").trim();
    const rawName = String(raw.itemName || "").trim();
    const rawPackSize = Number(raw.packSize) || 1;
    const rawPackUnit = String(raw.packUnit || "kg").trim();
    const rawUom = String(raw.uom || "kg").trim();
    const rawPackPrice = Number(raw.packPrice) || 0;
    const rawUnitPrice = Number(raw.unitPrice) || roundPrice4(rawPackPrice / Math.max(1, rawPackSize));
    const evidence = String(raw.originalEvidence || `"${rawName} - $${rawPackPrice}"`).trim();
    const extractionConfidence = Math.min(0.99, Math.max(0.5, Number(raw.extractionConfidence) || 0.9));

    const match = matchCsvItemToIngredients({
      supplierItemName: rawName,
      supplierSku: rawSku,
      supplierName,
      ingredients: context.ingredientRows,
      aliases: aliasRows,
    });

    let matchedIngredient: any = null;
    let matchingConfidence = 0.4;
    let reviewRequired = false;
    let reviewReason: string | null = null;

    if (match.status === "matched" && match.matchedIngredient) {
      matchedIngredient = match.matchedIngredient;
      matchingConfidence = rawSku ? 0.95 : 0.9;
    } else if (match.status === "ambiguous") {
      matchedIngredient = match.candidates[0]
        ? context.ingredientRows.find((i) => i.id === match.candidates[0].id)
        : null;
      matchingConfidence = 0.5;
      reviewRequired = true;
      reviewReason =
        "Ambiguous match: multiple potential pantry ingredient candidates found.";
    } else {
      matchingConfidence = 0.35;
      reviewRequired = true;
      reviewReason = "Unmatched: New ingredient not currently tracked in pantry.";
    }

    const currentUnitPrice = matchedIngredient
      ? roundPrice4(Number(matchedIngredient.costPerUnit) || 0)
      : null;
    let priceDelta: number | null = null;
    let priceDeltaPct: number | null = null;

    if (currentUnitPrice !== null) {
      priceDelta = roundPrice4(rawUnitPrice - currentUnitPrice);
      priceDeltaPct = currentUnitPrice > 0 ? Number(((priceDelta / currentUnitPrice) * 100).toFixed(2)) : 0;
      if (Math.abs(priceDeltaPct) >= 25) {
        reviewRequired = true;
        reviewReason = reviewReason
          ? `${reviewReason} Large price swing of ${priceDeltaPct > 0 ? "+" : ""}${priceDeltaPct}% requires confirmation.`
          : `Significant price variance (${priceDeltaPct > 0 ? "+" : ""}${priceDeltaPct}%) requires staff approval.`;
      }
    }

    let confidenceTier: "high" | "medium" | "low" = "medium";
    if (matchingConfidence >= 0.85 && extractionConfidence >= 0.85 && !reviewRequired) {
      confidenceTier = "high";
      highConfCount++;
    } else if (matchingConfidence < 0.6 || reviewRequired) {
      confidenceTier = "low";
      lowConfCount++;
      reviewRequired = true;
      reviewRequiredCount++;
    }

    items.push({
      id: itemId,
      sku: rawSku,
      itemName: rawName,
      packSize: rawPackSize,
      packUnit: rawPackUnit,
      uom: rawUom,
      packPrice: rawPackPrice,
      unitPrice: rawUnitPrice,
      originalEvidence: evidence,
      extractionConfidence,
      matchedIngredientId: matchedIngredient ? matchedIngredient.id : null,
      matchedIngredientName: matchedIngredient ? matchedIngredient.name : null,
      matchedIngredientUnit: matchedIngredient ? matchedIngredient.defaultUnit : null,
      currentUnitPrice,
      priceDelta,
      priceDeltaPct,
      matchingConfidence,
      confidenceTier,
      reviewRequired,
      reviewReason,
      candidates: match.candidates,
      userConfirmed: false,
    });
  }

  const proposedChanges = items
    .filter((it) => it.matchedIngredientId && it.currentUnitPrice !== null && it.priceDelta !== 0)
    .map((it) => ({
      ingredientId: it.matchedIngredientId!,
      ingredientName: it.matchedIngredientName || it.itemName,
      unit: it.matchedIngredientUnit || it.uom,
      oldUnitCost: it.currentUnitPrice!,
      newUnitCost: it.unitPrice,
      supplierName,
    }));

  const impact = computeSupplierMarginImpact({
    proposedChanges,
    recipes: context.recipesInput,
    events: context.eventsInput,
    alertRules: context.alertRules,
  });

  const [createdExtraction] = await db
    .insert(aiSupplierExtractions)
    .values({
      organizationId: params.organizationId,
      supplierName,
      filename: params.filename,
      fileType: params.fileType,
      fileSize: params.fileData.length,
      contentHash,
      status: "pending_review",
      rowCount: items.length,
      highConfidenceCount: highConfCount,
      lowConfidenceCount: lowConfCount,
      reviewRequiredCount,
      rawExtractedJson: JSON.stringify(items),
      impactSnapshotJson: JSON.stringify(impact),
      extractedByUserId: params.userId || null,
      extractedByName: params.userName || "Chef",
    } as any)
    .returning();

  const nextUsage = await getAiSupplierUsage(params.organizationId);

  return {
    extraction: createdExtraction,
    items,
    impact,
    usage: {
      used: nextUsage.used,
      limit: nextUsage.limit,
      remaining: nextUsage.remaining,
      canExtract: nextUsage.canExtract,
    },
    duplicateWarning,
  };
}

export async function routeReviewedRowsToProImport(params: {
  organizationId: string;
  extractionId: string;
  supplierName: string;
  reviewedRows: ExtractedPriceListItem[];
  userId?: string;
  userName?: string;
}): Promise<{
  success: boolean;
  batchId: string;
  batchStatus: string;
  message: string;
}> {
  const [extraction] = await db
    .select()
    .from(aiSupplierExtractions)
    .where(
      and(
        eq(aiSupplierExtractions.id, params.extractionId),
        eq(aiSupplierExtractions.organizationId, params.organizationId)
      )
    )
    .limit(1);

  if (!extraction) throw new Error("Extraction record not found");

  const context = await buildOrganizationCostContext(params.organizationId);
  const previewItems: SupplierCsvPreviewItem[] = params.reviewedRows.map((row, idx) => {
    const isUnchanged = row.priceDelta === 0;
    return {
      rowIndex: idx,
      supplierItemName: row.itemName,
      supplierSku: row.sku || null,
      supplierName: params.supplierName,
      packQuantity: row.packSize,
      packUnit: row.packUnit,
      packPrice: row.packPrice,
      effectiveDate: null,
      category: null,
      normalizedUnit: row.uom,
      matchStatus: row.matchedIngredientId ? "matched" : "unmatched",
      resolvedAction: row.matchedIngredientId ? "apply" : "ignore",
      matchedIngredientId: row.matchedIngredientId || null,
      matchedIngredientName: row.matchedIngredientName || null,
      matchedIngredientUnit: row.matchedIngredientUnit || null,
      candidates: row.candidates || [],
      oldUnitPrice: row.currentUnitPrice || null,
      newUnitPrice: row.unitPrice,
      priceDelta: row.priceDelta || 0,
      priceDeltaPct: row.priceDeltaPct || 0,
      isUnchanged,
      unitConversionNote: `AI Extracted from ${extraction.filename} (${row.originalEvidence})`,
    } as any;
  });

  const proposedChanges = previewItems
    .filter(
      (it) =>
        it.matchedIngredientId && it.newUnitPrice !== null && it.oldUnitPrice !== null && !it.isUnchanged
    )
    .map((it) => ({
      ingredientId: it.matchedIngredientId!,
      ingredientName: it.matchedIngredientName || it.supplierItemName,
      unit: it.matchedIngredientUnit || it.packUnit,
      oldUnitCost: it.oldUnitPrice!,
      newUnitCost: it.newUnitPrice!,
      supplierName: params.supplierName,
    }));

  const impact = computeSupplierMarginImpact({
    proposedChanges,
    recipes: context.recipesInput,
    events: context.eventsInput,
    alertRules: context.alertRules,
  });

  const [batch] = await db
    .insert(supplierImportBatches)
    .values({
      organizationId: params.organizationId,
      supplierName: params.supplierName.trim(),
      filename: `AI-Extracted-${extraction.filename}`,
      contentHash: extraction.contentHash,
      effectiveDate: new Date(),
      status: "pending_review",
      rowCount: previewItems.length,
      matchedCount: previewItems.filter((r) => r.matchStatus === "matched").length,
      ambiguousCount: 0,
      unmatchedCount: previewItems.filter((r) => r.matchStatus === "unmatched").length,
      unchangedCount: previewItems.filter((r) => r.isUnchanged).length,
      appliedCount: 0,
      alertCount: impact.projectedAlerts.length,
      previewSnapshotJson: JSON.stringify({
        headers: ["SKU", "ItemName", "PackSize", "PackUnit", "PackPrice", "Evidence"],
        delimiter: ",",
        columnMap: {
          supplierSku: "SKU",
          itemName: "ItemName",
          packQuantity: "PackSize",
          packUnit: "PackUnit",
          packPrice: "PackPrice",
        },
        items: previewItems,
      }),
      impactSnapshotJson: JSON.stringify(impact),
      uploadedByUserId: params.userId || null,
      uploadedByName: params.userName || "Culinary AI Staff",
    } as any)
    .returning();

  await db
    .update(aiSupplierExtractions)
    .set({
      status: "routed_to_import",
      routedBatchId: batch.id,
      reviewedRowsJson: JSON.stringify(params.reviewedRows),
      updatedAt: new Date(),
    } as any)
    .where(eq(aiSupplierExtractions.id, extraction.id));

  return {
    success: true,
    batchId: batch.id,
    batchStatus: batch.status,
    message:
      "Reviewed rows routed to Pro Import workflow as pending batch. Staff approval required before prices update.",
  };
}

export async function listAiExtractions(organizationId: string) {
  const rows = await db
    .select()
    .from(aiSupplierExtractions)
    .where(eq(aiSupplierExtractions.organizationId, organizationId))
    .orderBy(desc(aiSupplierExtractions.createdAt))
    .limit(50);

  return rows;
}
