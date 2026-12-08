import {
  getRecipeImageBytes,
  getRecipeImageForOrg,
  setRecipeImageAnalysisLifecycle,
} from "../recipeImages/recipeImageService.js";
import { DEFAULT_RECIPE_IMAGE_LIMITS } from "../recipeImages/types.js";
import type { AiRecipeGenerateRequest } from "./aiRecipeSchema.js";

export const PROVIDER_IMAGE_LIMITS = {
  maxImagesPerRequest: 5,
  /** Keep enough detail for recipe-text extraction while capping payload size. */
  maxEdgeForProvider: 1600,
  maxBytesPerImage: 4 * 1024 * 1024,
  maxTotalPayloadBytes: 12 * 1024 * 1024,
  supportedMimeTypes: ["image/jpeg", "image/png", "image/webp"] as const,
  pinExtensionMs: 30 * 60 * 1000,
};

export type ResolvedProviderImage = {
  imageId: string;
  mimeType: string;
  base64Data: string;
  byteLength: number;
  caption?: string;
  width?: number | null;
  height?: number | null;
};

export type ResolveGenerationImagesResult =
  | { ok: true; images: ResolvedProviderImage[]; totalPayloadBytes: number }
  | { ok: false; status: number; error: string; code: string };

/**
 * Server-side ownership + availability checks for multimodal generation.
 * Never accepts remote URLs or client-claimed organisation ownership.
 */
export async function resolveImagesForAiGeneration(params: {
  organizationId: string;
  request: Pick<AiRecipeGenerateRequest, "imageReferences" | "generationMode">;
}): Promise<ResolveGenerationImagesResult> {
  const refs = params.request.imageReferences || [];
  const mode = params.request.generationMode || "text_only";

  if (mode === "text_only" && refs.length === 0) {
    return { ok: true, images: [], totalPayloadBytes: 0 };
  }

  if (refs.length > PROVIDER_IMAGE_LIMITS.maxImagesPerRequest) {
    return {
      ok: false,
      status: 400,
      error: `At most ${PROVIDER_IMAGE_LIMITS.maxImagesPerRequest} images may be analysed per request.`,
      code: "MAX_ATTACHMENTS",
    };
  }

  if (refs.length > DEFAULT_RECIPE_IMAGE_LIMITS.maxImagesPerDraft) {
    return {
      ok: false,
      status: 400,
      error: `Maximum ${DEFAULT_RECIPE_IMAGE_LIMITS.maxImagesPerDraft} visual references per brief.`,
      code: "MAX_ATTACHMENTS",
    };
  }

  const images: ResolvedProviderImage[] = [];
  let totalPayloadBytes = 0;

  for (const ref of refs) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ref.imageId)) {
      return {
        ok: false,
        status: 400,
        error: "Invalid image identifier.",
        code: "INVALID_IMAGE_ID",
      };
    }

    const meta = await getRecipeImageForOrg({
      organizationId: params.organizationId,
      imageId: ref.imageId,
    });
    if (!meta) {
      return {
        ok: false,
        status: 404,
        error: "Image not found for this organisation, or it has been deleted.",
        code: "IMAGE_NOT_FOUND",
      };
    }

    if (meta.expiresAt && new Date(meta.expiresAt) < new Date()) {
      return {
        ok: false,
        status: 410,
        error: "Image reference has expired. Re-upload before generating.",
        code: "IMAGE_EXPIRED",
      };
    }

    const mime = String(meta.mimeType || "").toLowerCase();
    if (!(PROVIDER_IMAGE_LIMITS.supportedMimeTypes as readonly string[]).includes(mime)) {
      return {
        ok: false,
        status: 400,
        error: `Unsupported image type for AI analysis: ${mime || "unknown"}.`,
        code: "UNSUPPORTED_MIME",
      };
    }

    const bytes = await getRecipeImageBytes({
      organizationId: params.organizationId,
      imageId: ref.imageId,
      variant: "original",
    });
    if (!bytes) {
      return {
        ok: false,
        status: 404,
        error: "Image bytes unavailable.",
        code: "IMAGE_BYTES_MISSING",
      };
    }

    if (bytes.buffer.length > PROVIDER_IMAGE_LIMITS.maxBytesPerImage) {
      return {
        ok: false,
        status: 400,
        error: "Image exceeds provider payload size limit.",
        code: "IMAGE_TOO_LARGE",
      };
    }

    totalPayloadBytes += bytes.buffer.length;
    if (totalPayloadBytes > PROVIDER_IMAGE_LIMITS.maxTotalPayloadBytes) {
      return {
        ok: false,
        status: 400,
        error: "Combined image payload exceeds provider size limit.",
        code: "PAYLOAD_TOO_LARGE",
      };
    }

    images.push({
      imageId: ref.imageId,
      mimeType: bytes.mimeType,
      base64Data: bytes.buffer.toString("base64"),
      byteLength: bytes.buffer.length,
      caption: ref.caption || meta.caption || undefined,
      width: meta.width,
      height: meta.height,
    });
  }

  return { ok: true, images, totalPayloadBytes };
}

/** Extend temporary retention while an authorised generation request is in flight. */
export async function pinVisualReferencesDuringGeneration(params: {
  organizationId: string;
  imageIds: string[];
}): Promise<void> {
  const pinUntil = new Date(Date.now() + PROVIDER_IMAGE_LIMITS.pinExtensionMs);
  for (const imageId of params.imageIds) {
    const meta = await getRecipeImageForOrg({
      organizationId: params.organizationId,
      imageId,
    });
    if (!meta?.expiresAt) continue;
    const current = new Date(meta.expiresAt);
    if (current >= pinUntil) continue;
    await setRecipeImageAnalysisLifecycle({
      organizationId: params.organizationId,
      imageId,
      analysisStatus: "pending",
      expiresAt: pinUntil,
    });
  }
}

export async function markImagesAnalysed(params: {
  organizationId: string;
  imageIds: string[];
  status: "analysed" | "failed" | "pending";
}) {
  for (const imageId of params.imageIds) {
    await setRecipeImageAnalysisLifecycle({
      organizationId: params.organizationId,
      imageId,
      analysisStatus: params.status,
    });
  }
}
