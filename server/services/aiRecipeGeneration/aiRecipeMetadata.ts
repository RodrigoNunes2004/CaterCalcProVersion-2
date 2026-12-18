import type { AiRecipeGenerateRequest, AiRecipeModelOutput } from "./aiRecipeSchema.js";
import type { ResolvedRecipeIngredient } from "./resolveIngredients.js";

export type CulinaryReviewStatus = "pending" | "completed";

export type AiRecipeWorkflowStatus =
  | "ai_draft"
  | "ingredient_review_required"
  | "culinary_review_required"
  | "costing_incomplete"
  | "ready_for_approval"
  | "approved";

export type AiRecipeMetadata = {
  request?: AiRecipeGenerateRequest | Record<string, unknown>;
  modelMetadata?: Partial<AiRecipeModelOutput> & Record<string, unknown>;
  ingredientResolution?: {
    lines: ResolvedRecipeIngredient[];
    updatedAt?: string;
  };
  culinaryReview?: {
    status: CulinaryReviewStatus;
    reviewedAt?: string | null;
    reviewedBy?: string | null;
    notes?: string;
    /** AI safety notes are recommendations until chef verifies. */
    safetyVerificationRequired: boolean;
    safetyVerifiedAt?: string | null;
  };
  instructionStages?: AiRecipeModelOutput["instructionStages"];
  proposedIngredientChanges?: Array<{
    reason: string;
    proposedName: string;
    proposedQuantity?: number;
    proposedUnit?: string;
  }>;
  visualReferences?: Array<{ imageId: string; caption?: string }>;
  extractedSourceContent?: AiRecipeModelOutput["extractedSourceContent"];
  phaseDReady?: {
    configuredModel: string;
    imageInputSupportedByProviderContract: boolean;
    multimodalImplemented: boolean;
    recipeExtractionImplemented: boolean;
  };
};

export function parseAiRecipeMetadata(raw: unknown): AiRecipeMetadata {
  if (!raw) return {};
  if (typeof raw === "object") return raw as AiRecipeMetadata;
  try {
    return JSON.parse(String(raw || "{}")) as AiRecipeMetadata;
  } catch {
    return {};
  }
}

export function serializeAiRecipeMetadata(metadata: AiRecipeMetadata): string {
  return JSON.stringify(metadata);
}

export function getResolutionLines(metadata: AiRecipeMetadata): ResolvedRecipeIngredient[] {
  return metadata.ingredientResolution?.lines || [];
}

export function deriveAiWorkflowStatus(params: {
  approvalStatus?: string | null;
  costingStatus?: string | null;
  lines: ResolvedRecipeIngredient[];
  culinaryReviewStatus?: CulinaryReviewStatus | null;
}): AiRecipeWorkflowStatus {
  if (String(params.approvalStatus || "").toLowerCase() === "approved") {
    return "approved";
  }

  const unresolvedIngredients = params.lines.some(
    (l) =>
      !l.ingredientId ||
      l.matchStatus === "draft_unmatched" ||
      l.matchStatus === "needs_review" ||
      l.matchStatus === "missing_price" ||
      l.matchStatus === "incompatible_units"
  );
  if (unresolvedIngredients) return "ingredient_review_required";

  const culinary = params.culinaryReviewStatus || "pending";
  if (culinary !== "completed") return "culinary_review_required";

  const costing = String(params.costingStatus || "incomplete").toLowerCase();
  if (costing !== "complete") return "costing_incomplete";

  return "ready_for_approval";
}

export function buildPhaseDCompatibilityStub(): AiRecipeMetadata["phaseDReady"] {
  return {
    configuredModel: process.env.GEMINI_RECIPE_MODEL || "gemini-4-hydrogen",
    imageInputSupportedByProviderContract: true,
    multimodalImplemented: true,
    recipeExtractionImplemented: true,
  };
}
