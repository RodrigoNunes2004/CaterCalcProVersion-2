import { and, eq, lt, sql } from "drizzle-orm";
import { recipeImages, recipes } from "../../../shared/schema.js";
import {
  contentHash,
  buildOrgStorageKey,
  getRecipeImageObjectStorage,
  newImageId,
} from "./storageAdapter.js";

/** Lazy DB access so memory-mode unit tests never open PGLite/Neon. */
async function getDb() {
  const mod = await import("../../storage.js");
  return mod.db;
}
import { processUploadedImage } from "./imageProcessing.js";
import { sanitizeImageFilename, validateImageBuffer } from "./imageValidation.js";
import {
  DEFAULT_RECIPE_IMAGE_LIMITS,
  RECIPE_IMAGE_ANALYSIS_INTENTS,
  RECIPE_IMAGE_CATEGORIES,
  RECIPE_IMAGE_PURPOSES,
  RECIPE_IMAGE_SOURCES,
  type RecipeImageAnalysisIntent,
  type RecipeImageCategory,
  type RecipeImagePurpose,
  type RecipeImageSource,
} from "./types.js";

type RecipeImageRow = typeof recipeImages.$inferSelect;

const memoryRows = new Map<string, RecipeImageRow>();
const uploadRateWindow = new Map<string, { count: number; resetAt: number }>();

function useMemoryMetadata(): boolean {
  const mode = String(process.env.RECIPE_IMAGE_METADATA || "").toLowerCase();
  return mode === "memory" || process.env.NODE_ENV === "test";
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  return "jpg";
}

function assertSource(value: string): RecipeImageSource {
  if (!(RECIPE_IMAGE_SOURCES as readonly string[]).includes(value)) {
    throw Object.assign(new Error("Invalid image source."), { status: 400, code: "INVALID_SOURCE" });
  }
  return value as RecipeImageSource;
}

function assertPurpose(value: string): RecipeImagePurpose {
  if (!(RECIPE_IMAGE_PURPOSES as readonly string[]).includes(value)) {
    throw Object.assign(new Error("Invalid image purpose."), { status: 400, code: "INVALID_PURPOSE" });
  }
  return value as RecipeImagePurpose;
}

function assertIntent(value: string): RecipeImageAnalysisIntent {
  if (!(RECIPE_IMAGE_ANALYSIS_INTENTS as readonly string[]).includes(value)) {
    throw Object.assign(new Error("Invalid analysis intent."), { status: 400, code: "INVALID_INTENT" });
  }
  return value as RecipeImageAnalysisIntent;
}

function assertCategory(value: string): RecipeImageCategory {
  if (!(RECIPE_IMAGE_CATEGORIES as readonly string[]).includes(value)) {
    throw Object.assign(new Error("Invalid image category."), { status: 400, code: "INVALID_CATEGORY" });
  }
  return value as RecipeImageCategory;
}

function checkUploadRateLimit(organizationId: string) {
  const now = Date.now();
  const windowMs = 60_000;
  const maxPerWindow = 30;
  const current = uploadRateWindow.get(organizationId);
  if (!current || current.resetAt < now) {
    uploadRateWindow.set(organizationId, { count: 1, resetAt: now + windowMs });
    return;
  }
  current.count += 1;
  if (current.count > maxPerWindow) {
    throw Object.assign(new Error("Upload rate limit exceeded. Try again shortly."), {
      status: 429,
      code: "RATE_LIMIT",
    });
  }
}

async function insertRow(row: RecipeImageRow): Promise<RecipeImageRow> {
  if (useMemoryMetadata()) {
    memoryRows.set(row.id, row);
    return row;
  }
  const db = await getDb();
  const inserted = await db.insert(recipeImages).values(row as any).returning();
  return inserted[0] as RecipeImageRow;
}

async function updateRow(
  id: string,
  organizationId: string,
  patch: Partial<RecipeImageRow>
): Promise<RecipeImageRow | null> {
  if (useMemoryMetadata()) {
    const existing = memoryRows.get(id);
    if (!existing || existing.organizationId !== organizationId) return null;
    const next = { ...existing, ...patch, updatedAt: new Date() };
    memoryRows.set(id, next);
    return next;
  }
  const db = await getDb();
  const updated = await db
    .update(recipeImages)
    .set({ ...patch, updatedAt: new Date() } as any)
    .where(and(eq(recipeImages.id, id), eq(recipeImages.organizationId, organizationId)))
    .returning();
  return (updated[0] as RecipeImageRow) || null;
}

async function getRow(id: string, organizationId: string): Promise<RecipeImageRow | null> {
  if (useMemoryMetadata()) {
    const row = memoryRows.get(id);
    if (!row || row.organizationId !== organizationId) return null;
    return row;
  }
  const db = await getDb();
  const rows = await db
    .select()
    .from(recipeImages)
    .where(and(eq(recipeImages.id, id), eq(recipeImages.organizationId, organizationId)))
    .limit(1);
  return (rows[0] as RecipeImageRow) || null;
}

async function listDraftRows(organizationId: string, draftId: string): Promise<RecipeImageRow[]> {
  if (useMemoryMetadata()) {
    return [...memoryRows.values()].filter(
      (r) => r.organizationId === organizationId && r.draftId === draftId
    );
  }
  const db = await getDb();
  return (await db
    .select()
    .from(recipeImages)
    .where(and(eq(recipeImages.organizationId, organizationId), eq(recipeImages.draftId, draftId)))) as RecipeImageRow[];
}

async function sumOrgBytes(organizationId: string): Promise<number> {
  if (useMemoryMetadata()) {
    return [...memoryRows.values()]
      .filter((r) => r.organizationId === organizationId)
      .reduce((sum, r) => sum + Number(r.sizeBytes || 0), 0);
  }
  const db = await getDb();
  const result = await db
    .select({ total: sql<number>`coalesce(sum(${recipeImages.sizeBytes}), 0)` })
    .from(recipeImages)
    .where(eq(recipeImages.organizationId, organizationId));
  return Number(result[0]?.total || 0);
}

function publicImageDto(row: RecipeImageRow) {
  return {
    id: row.id,
    organizationId: row.organizationId,
    recipeId: row.recipeId,
    draftId: row.draftId,
    generationSessionId: row.generationSessionId,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    source: row.source,
    purpose: row.purpose,
    analysisIntent: row.analysisIntent,
    category: row.category,
    caption: row.caption,
    altText: row.altText,
    originalFilename: row.originalFilename,
    isPrimary: row.isPrimary,
    sortOrder: row.sortOrder,
    analysisStatus: row.analysisStatus || "not_analysed",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    expiresAt: row.expiresAt,
    /** Authenticated retrieval paths — never unrestricted public URLs */
    contentUrl: `/api/recipe-images/${row.id}/content`,
    thumbnailUrl: `/api/recipe-images/${row.id}/thumbnail`,
  };
}

export async function uploadRecipeImage(params: {
  organizationId: string;
  userId?: string;
  buffer: Buffer;
  declaredMime?: string | null;
  filename?: string;
  source: string;
  purpose?: string;
  analysisIntent?: string;
  category?: string;
  caption?: string;
  altText?: string;
  draftId?: string | null;
  generationSessionId?: string | null;
  recipeId?: string | null;
}): Promise<{ ok: true; image: ReturnType<typeof publicImageDto> } | { ok: false; status: number; error: string; code?: string }> {
  try {
    checkUploadRateLimit(params.organizationId);

    const source = assertSource(params.source);
    const purpose = assertPurpose(params.purpose || "visual_reference");
    const analysisIntent = assertIntent(params.analysisIntent || "unspecified");
    const category = assertCategory(params.category || "other");

    if (purpose === "visual_reference" && !params.draftId && !params.generationSessionId) {
      // Allow upload with a generated draft session id from client; require one for refs
      return {
        ok: false,
        status: 400,
        error: "Visual references require a draftId or generationSessionId.",
        code: "DRAFT_REQUIRED",
      };
    }

    if (params.recipeId && !useMemoryMetadata()) {
      const db = await getDb();
      const recipeRows = await db
        .select({ id: recipes.id, organizationId: recipes.organizationId })
        .from(recipes)
        .where(and(eq(recipes.id, params.recipeId), eq(recipes.organizationId, params.organizationId)))
        .limit(1);
      if (!recipeRows[0]) {
        return { ok: false, status: 404, error: "Recipe not found in this organisation.", code: "RECIPE_NOT_FOUND" };
      }
    }

    const validation = validateImageBuffer(params.buffer, params.declaredMime);
    if (validation.ok === false) {
      return { ok: false, status: 400, error: validation.message, code: validation.code };
    }

    if (purpose === "visual_reference" && params.draftId) {
      const existing = await listDraftRows(params.organizationId, params.draftId);
      if (existing.length >= DEFAULT_RECIPE_IMAGE_LIMITS.maxImagesPerDraft) {
        return {
          ok: false,
          status: 400,
          error: `Maximum ${DEFAULT_RECIPE_IMAGE_LIMITS.maxImagesPerDraft} visual references per brief.`,
          code: "MAX_ATTACHMENTS",
        };
      }
    }

    const orgBytes = await sumOrgBytes(params.organizationId);
    if (orgBytes + validation.sizeBytes > DEFAULT_RECIPE_IMAGE_LIMITS.maxOrgBytes) {
      return {
        ok: false,
        status: 400,
        error: "Organisation image storage quota exceeded.",
        code: "QUOTA_EXCEEDED",
      };
    }

    const processed = processUploadedImage({
      buffer: params.buffer,
      format: validation.format,
      maxEdge: DEFAULT_RECIPE_IMAGE_LIMITS.processingMaxEdge,
    });

    const imageId = newImageId();
    const ext = extensionForMime(validation.mimeType);
    const storageKey = buildOrgStorageKey({
      organizationId: params.organizationId,
      imageId,
      kind: "original",
      extension: ext,
    });
    const thumbnailStorageKey = buildOrgStorageKey({
      organizationId: params.organizationId,
      imageId,
      kind: "thumbnail",
      extension: ext,
    });

    const objectStorage = getRecipeImageObjectStorage();
    try {
      await objectStorage.putObject({
        storageKey,
        body: processed.processed,
        mimeType: validation.mimeType,
      });
      await objectStorage.putObject({
        storageKey: thumbnailStorageKey,
        body: processed.thumbnail,
        mimeType: validation.mimeType,
      });
    } catch (err) {
      await objectStorage.deleteObject(storageKey).catch(() => undefined);
      await objectStorage.deleteObject(thumbnailStorageKey).catch(() => undefined);
      throw err;
    }

    const expiresAt =
      purpose === "visual_reference"
        ? new Date(Date.now() + DEFAULT_RECIPE_IMAGE_LIMITS.draftRetentionDays * 24 * 60 * 60 * 1000)
        : null;

    const row: RecipeImageRow = {
      id: imageId,
      organizationId: params.organizationId,
      recipeId: params.recipeId || null,
      draftId: params.draftId || null,
      generationSessionId: params.generationSessionId || null,
      storageKey,
      thumbnailStorageKey,
      mimeType: validation.mimeType,
      sizeBytes: processed.processed.length,
      width: validation.width,
      height: validation.height,
      source,
      purpose,
      analysisIntent,
      category,
      caption: params.caption || null,
      altText: params.altText || null,
      originalFilename: sanitizeImageFilename(params.filename || `image.${ext}`),
      contentHash: contentHash(processed.processed),
      isPrimary: false,
      sortOrder: 0,
      analysisStatus: "not_analysed",
      createdBy: params.userId || null,
      createdAt: new Date(),
      updatedAt: new Date(),
      expiresAt,
    } as RecipeImageRow;

    const saved = await insertRow(row);
    return { ok: true, image: publicImageDto(saved) };
  } catch (error: any) {
    return {
      ok: false,
      status: Number(error?.status) || 500,
      error: String(error?.message || "Upload failed"),
      code: error?.code,
    };
  }
}

export async function getRecipeImageForOrg(params: {
  organizationId: string;
  imageId: string;
}) {
  const row = await getRow(params.imageId, params.organizationId);
  if (!row) return null;
  return publicImageDto(row);
}

export async function getRecipeImageBytes(params: {
  organizationId: string;
  imageId: string;
  variant?: "original" | "thumbnail";
}): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const row = await getRow(params.imageId, params.organizationId);
  if (!row) return null;
  const key =
    params.variant === "thumbnail" ? row.thumbnailStorageKey || row.storageKey : row.storageKey;
  const buffer = await getRecipeImageObjectStorage().getObject(key);
  if (!buffer) return null;
  return { buffer, mimeType: row.mimeType };
}

export async function deleteRecipeImage(params: {
  organizationId: string;
  imageId: string;
}) {
  const row = await getRow(params.imageId, params.organizationId);
  if (!row) {
    return { ok: false as const, status: 404, error: "Image not found." };
  }
  const storage = getRecipeImageObjectStorage();
  await storage.deleteObject(row.storageKey);
  if (row.thumbnailStorageKey) await storage.deleteObject(row.thumbnailStorageKey);

  if (useMemoryMetadata()) {
    memoryRows.delete(row.id);
  } else {
    const db = await getDb();
    await db
      .delete(recipeImages)
      .where(and(eq(recipeImages.id, row.id), eq(recipeImages.organizationId, params.organizationId)));
  }

  return { ok: true as const, deletedId: row.id };
}

export async function updateRecipeImageMetadata(params: {
  organizationId: string;
  imageId: string;
  caption?: string | null;
  altText?: string | null;
  analysisIntent?: string;
  category?: string;
  sortOrder?: number;
  isPrimary?: boolean;
}) {
  const patch: Partial<RecipeImageRow> = {};
  if (params.caption !== undefined) patch.caption = params.caption;
  if (params.altText !== undefined) patch.altText = params.altText;
  if (params.analysisIntent) patch.analysisIntent = assertIntent(params.analysisIntent);
  if (params.category) patch.category = assertCategory(params.category);
  if (params.sortOrder != null) patch.sortOrder = params.sortOrder;
  if (params.isPrimary != null) patch.isPrimary = params.isPrimary;

  const updated = await updateRow(params.imageId, params.organizationId, patch);
  if (!updated) return { ok: false as const, status: 404, error: "Image not found." };
  return { ok: true as const, image: publicImageDto(updated) };
}

export async function listVisualReferences(params: {
  organizationId: string;
  draftId: string;
}) {
  const rows = await listDraftRows(params.organizationId, params.draftId);
  return rows
    .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
    .map(publicImageDto);
}

export async function cleanupExpiredVisualReferences(now = new Date()) {
  const storage = getRecipeImageObjectStorage();
  let removed = 0;

  if (useMemoryMetadata()) {
    for (const [id, row] of memoryRows) {
      if (row.expiresAt && row.expiresAt < now) {
        await storage.deleteObject(row.storageKey);
        if (row.thumbnailStorageKey) await storage.deleteObject(row.thumbnailStorageKey);
        memoryRows.delete(id);
        removed += 1;
      }
    }
    return { removed };
  }

  const db = await getDb();
  const expired = await db
    .select()
    .from(recipeImages)
    .where(and(lt(recipeImages.expiresAt, now), sql`${recipeImages.expiresAt} is not null`));

  for (const row of expired) {
    await storage.deleteObject(row.storageKey);
    if (row.thumbnailStorageKey) await storage.deleteObject(row.thumbnailStorageKey);
    await db.delete(recipeImages).where(eq(recipeImages.id, row.id));
    removed += 1;
  }
  return { removed };
}

export async function cleanupOrphanStorageKeys(knownKeys: string[]) {
  // Local/memory adapters do not enumerate all keys cheaply in every mode;
  // service deletes pair keys on metadata delete. Hook reserved for Blob adapter.
  return { scanned: knownKeys.length, removed: 0 };
}

/** Images never mutate inventory, prices, costing, or approval — documented invariant. */
export function recipeImageSideEffectGuarantees() {
  return {
    mutatesInventoryQuantities: false,
    createsIngredients: false,
    changesIngredientPrices: false,
    modifiesRecipeCosting: false,
    bypassesApprovalGates: false,
    performsPaidAiCalls: false,
    analysisStatusDefault: "not_analysed",
  };
}

/** Extend expiration / analysis status while multimodal generation is in flight. */
export async function setRecipeImageAnalysisLifecycle(params: {
  organizationId: string;
  imageId: string;
  analysisStatus?: string;
  expiresAt?: Date | null;
}) {
  const patch: Partial<RecipeImageRow> = {};
  if (params.analysisStatus) patch.analysisStatus = params.analysisStatus;
  if (params.expiresAt !== undefined) patch.expiresAt = params.expiresAt;
  return updateRow(params.imageId, params.organizationId, patch);
}

export function resetRecipeImageMemoryForTests() {
  memoryRows.clear();
  uploadRateWindow.clear();
}
