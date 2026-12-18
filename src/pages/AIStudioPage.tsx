import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, ChefHat, Sparkles } from "lucide-react";
import {
  RecipeImageAttachments,
  type RecipeImageAttachment,
} from "@/components/RecipeImageAttachments";

type SuggestedMatch = {
  ingredientId: string;
  name: string;
  defaultUnit: string;
  costPerUnit: number;
  score: string;
};

type IngredientLine = {
  lineKey: string;
  ingredientId: string | null;
  ingredientName: string;
  quantity: string;
  unit: string;
  notes: string;
  priced: boolean;
  matchStatus: string;
  priceStatus?: string;
  suggestedMatches?: SuggestedMatch[];
};

type InstructionStage = {
  title: string;
  steps: string[];
  estimatedDurationMinutes?: number;
  equipment?: string[];
  temperatureC?: number;
  batchNotes?: string;
  qualityChecks?: string[];
  foodSafetyCheckpoints?: string[];
};

type CostingPayload = {
  totalCost?: number;
  knownSubtotal?: number;
  costPerServing?: number | null;
  costingComplete?: boolean;
  costingStatus?: string;
  pricedIngredientCount?: number;
  unpricedIngredientCount?: number;
  conversionErrorCount?: number;
  ingredients?: Array<{
    name: string;
    scaledQuantity?: number;
    originalQuantity?: number;
    unit: string;
    lineCost?: number | null;
    priced?: boolean;
    conversionStatus?: string;
    costingWarning?: string | null;
  }>;
};

type GenerationMode =
  | "text_only"
  | "dish_inspiration"
  | "recipe_extraction"
  | "available_ingredients"
  | "plating_reference";

type ExtractedIngredient = {
  name: string;
  quantityText?: string;
  quantity?: number;
  unit?: string;
  notes?: string;
  certainty?: string;
};

type ExtractionReview = {
  extractedSourceContent?: {
    recipeName?: string;
    originalServings?: number;
    ingredients?: ExtractedIngredient[];
    instructionsText?: string;
    temperatures?: string[];
    times?: string[];
    equipment?: string[];
    storageNotes?: string[];
    unreadableSections?: string[];
    missingFields?: string[];
  };
  reviewWarnings?: string[];
  visualObservations?: Array<{ observation: string; category?: string; certainty?: string }>;
  uncertainIngredients?: string[];
  unreadableSections?: string[];
  sourceImageIds?: string[];
  aiAssumptions?: string[];
};

type GenerateResponse = {
  ok?: boolean;
  error?: string;
  code?: string;
  validationIssues?: Array<{ code: string; message: string }>;
  preservedRequest?: unknown;
  extractionReviewOnly?: boolean;
  extractionReview?: ExtractionReview;
  recipe?: {
    id: string;
    name: string;
    aiApprovalStatus?: string;
    aiCostingStatus?: string;
    prepTime?: number;
    cookTime?: number;
    instructions?: string;
  };
  costing?: CostingPayload;
  costingIntegrity?: {
    costingStatus: string;
    unpricedCount: number;
    ambiguousCount: number;
    draftCount?: number;
  };
  ingredientLines?: IngredientLine[];
  instructionStages?: InstructionStage[];
  culinaryReview?: {
    status?: string;
    safetyVerificationRequired?: boolean;
    safetyVerifiedAt?: string | null;
    notes?: string;
  };
  workflowStatus?: string;
  modelMetadata?: {
    requiredEquipment?: string[];
    allergenInformation?: string;
    allergenCertainty?: { confirmed?: string[]; possibleOrUnverified?: string[] };
    foodSafetyNotes?: string[];
    aiAssumptions?: string[];
    visualObservations?: Array<{ observation: string; category?: string; certainty?: string }>;
    reviewWarnings?: string[];
    uncertainIngredients?: string[];
    platingRecommendations?: string[];
    generationMode?: string;
  };
  proposedIngredientChanges?: Array<{
    reason: string;
    proposedName: string;
    proposedQuantity?: number;
    proposedUnit?: string;
  }>;
  note?: string;
};

const GENERATION_MODE_OPTIONS: Array<{ value: GenerationMode; label: string; needsImage: boolean }> = [
  { value: "text_only", label: "Create from text", needsImage: false },
  { value: "dish_inspiration", label: "Create from dish photograph", needsImage: true },
  { value: "recipe_extraction", label: "Extract an existing recipe", needsImage: true },
  { value: "available_ingredients", label: "Suggest recipes from ingredients", needsImage: true },
  { value: "plating_reference", label: "Use a plating reference", needsImage: true },
];

function approvalBlockReason(result: GenerateResponse | null): string | null {
  if (!result?.recipe) return null;
  if (result.recipe.aiApprovalStatus === "approved") return null;
  if (result.workflowStatus && result.workflowStatus !== "ready_for_approval") {
    return `Workflow status: ${result.workflowStatus.replace(/_/g, " ")}.`;
  }
  const status = result.recipe.aiCostingStatus || result.costing?.costingStatus;
  if (status === "incomplete" || status === "partial") {
    return "All ingredients must be priced and units compatible before kitchen approval.";
  }
  if ((result.costing?.conversionErrorCount ?? 0) > 0) {
    return "Resolve unit conversion errors before approval.";
  }
  if (result.costing?.costingComplete === false) {
    return "Recipe costing is incomplete. Known subtotals do not include unpriced ingredients.";
  }
  if (result.culinaryReview?.status !== "completed") {
    return "Complete culinary review and safety verification before approval.";
  }
  return null;
}

function applyReviewPayload(prev: GenerateResponse | null, data: Partial<GenerateResponse>): GenerateResponse | null {
  if (!prev) return data as GenerateResponse;
  return {
    ...prev,
    ...data,
    recipe: data.recipe ? { ...prev.recipe!, ...data.recipe } : prev.recipe,
    ingredientLines: (data.ingredientLines as IngredientLine[] | undefined) || prev.ingredientLines,
    costing: (data.costing as CostingPayload | undefined) || prev.costing,
    costingIntegrity: data.costingIntegrity || prev.costingIntegrity,
    instructionStages: data.instructionStages || prev.instructionStages,
    culinaryReview: data.culinaryReview || prev.culinaryReview,
    workflowStatus: data.workflowStatus || prev.workflowStatus,
    proposedIngredientChanges: data.proposedIngredientChanges || prev.proposedIngredientChanges,
    note: data.note || prev.note,
  };
}

export default function AIStudioPage() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verifySafety, setVerifySafety] = useState(false);
  const [instructionDraft, setInstructionDraft] = useState("");
  const [visualDraftId] = useState(() => `studio-${crypto.randomUUID()}`);
  const [visualReferences, setVisualReferences] = useState<RecipeImageAttachment[]>([]);
  const [generationMode, setGenerationMode] = useState<GenerationMode>("text_only");
  const [extractionDraft, setExtractionDraft] = useState<ExtractionReview | null>(null);
  const [confirmedOriginalServings, setConfirmedOriginalServings] = useState<number | "">("");
  const [createForms, setCreateForms] = useState<
    Record<string, { name: string; unit: string; cost: string; explicitZero: boolean }>
  >({});

  const [recipeName, setRecipeName] = useState("");
  const [recipeDescription, setRecipeDescription] = useState("");
  const [eventType, setEventType] = useState("buffet");
  const [cuisineType, setCuisineType] = useState("Modern European");
  const [serviceStyle, setServiceStyle] = useState("buffet");
  const [recipeCategory, setRecipeCategory] = useState("main course");
  const [ingredients, setIngredients] = useState("chicken thighs, garlic, red onion, dijon mustard, chicken stock");
  const [excludeIngredients, setExcludeIngredients] = useState("");
  const [dietary, setDietary] = useState("");
  const [guestCount, setGuestCount] = useState(30);
  const [targetCost, setTargetCost] = useState("");
  const [equipment, setEquipment] = useState("Commercial convection oven, stovetop, gastronorm trays");
  const [prepMinutes, setPrepMinutes] = useState("");
  const [prioritizeInventory, setPrioritizeInventory] = useState(true);
  const [seasonal, setSeasonal] = useState(false);
  const [foodSafety, setFoodSafety] = useState(true);

  const modeNeedsImage = GENERATION_MODE_OPTIONS.find((m) => m.value === generationMode)?.needsImage ?? false;
  const uploadsIncomplete = visualReferences.some((img) => img.uploadStatus === "uploading");
  const readyImages = visualReferences.filter((img) => img.uploadStatus !== "failed" && img.id);
  const canGenerate =
    !loading &&
    !uploadsIncomplete &&
    (!modeNeedsImage || readyImages.length > 0);

  const analysisIntentForMode =
    generationMode === "text_only" ? "unspecified" : (generationMode as string);

  const buildPayload = (overrides?: Record<string, unknown>) => ({
    recipeName: recipeName.trim() || undefined,
    recipeDescription: recipeDescription.trim() || undefined,
    eventType,
    cuisineType,
    serviceStyle,
    recipeCategory,
    ingredientsOnHand: ingredients
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    ingredientsToExclude: excludeIngredients
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    dietaryRequirements: dietary
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    guestCount: Number(guestCount) || 1,
    targetFoodCostPerServing: targetCost ? Number(targetCost) : undefined,
    availableEquipment: equipment
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
    availablePrepMinutes: prepMinutes ? Number(prepMinutes) : undefined,
    prioritizeInventoryIngredients: prioritizeInventory,
    suggestSeasonalIngredients: seasonal,
    includeFoodSafetyCheckpoints: foodSafety,
    generationMode,
    imagePurpose: generationMode === "text_only" ? "unspecified" : generationMode,
    imageReferences: readyImages.map((img) => ({
      imageId: img.id,
      caption: img.caption || undefined,
    })),
    extractionReviewOnly: generationMode === "recipe_extraction",
    ...overrides,
  });

  const generateRecipe = async () => {
    if (!canGenerate) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setExtractionDraft(null);
    setVerifySafety(false);
    try {
      const response = await fetch("/api/ai/generate-recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(buildPayload()),
      });
      const data = (await response.json()) as GenerateResponse;
      if (!response.ok) {
        if (data.extractionReview) setExtractionDraft(data.extractionReview);
        if (data.validationIssues?.length) {
          setResult(data);
          setError(data.error || "Validation failed");
        } else {
          setError(data.error || "Unable to generate recipe.");
        }
        return;
      }
      if (data.extractionReviewOnly && data.extractionReview) {
        setExtractionDraft(data.extractionReview);
        const servings = data.extractionReview.extractedSourceContent?.originalServings;
        setConfirmedOriginalServings(servings || "");
        setResult(data);
        return;
      }
      setResult(data);
      setInstructionDraft(data.recipe?.instructions || "");
    } catch {
      setError("Unable to generate recipe right now.");
    } finally {
      setLoading(false);
    }
  };

  const confirmExtraction = async () => {
    if (!extractionDraft?.extractedSourceContent || !confirmedOriginalServings) {
      setError("Confirm the original serving count before converting the extraction.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/ai/confirm-extraction", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          draftExtractionId: visualDraftId,
          confirmedExtraction: extractionDraft.extractedSourceContent,
          confirmedOriginalServings: Number(confirmedOriginalServings),
          cuisineType,
          serviceStyle,
          recipeCategory,
          guestCount: Number(guestCount) || Number(confirmedOriginalServings),
          availableEquipment: equipment
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          dietaryRequirements: dietary
            .split(",")
            .map((x) => x.trim())
            .filter(Boolean),
          imageReferences: readyImages.map((img) => ({
            imageId: img.id,
            caption: img.caption || undefined,
          })),
        }),
      });
      const data = (await response.json()) as GenerateResponse;
      if (!response.ok) {
        setError(data.error || "Failed to convert extraction.");
        return;
      }
      setExtractionDraft(null);
      setResult(data);
      setInstructionDraft(data.recipe?.instructions || "");
    } catch {
      setError("Failed to convert extraction.");
    } finally {
      setLoading(false);
    }
  };

  const refreshFromAction = (data: GenerateResponse) => {
    setResult((prev) => applyReviewPayload(prev, data));
    if (data.recipe?.instructions) setInstructionDraft(data.recipe.instructions);
  };

  const approveDraft = async () => {
    if (!result?.recipe?.id) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/recipes/${result.recipe.id}/approve`, {
        method: "POST",
        credentials: "include",
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Approval failed");
        return;
      }
      setResult((prev) =>
        prev
          ? {
              ...prev,
              recipe: {
                ...prev.recipe!,
                aiApprovalStatus: "approved",
                aiCostingStatus: "complete",
              },
              workflowStatus: "approved",
            }
          : prev
      );
    } catch {
      setError("Approval request failed.");
    } finally {
      setLoading(false);
    }
  };

  const completeCulinaryReview = async () => {
    if (!result?.recipe?.id) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/recipes/${result.recipe.id}/culinary-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ verifySafety, notes: "Reviewed in AI Recipe Studio" }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Culinary review failed");
        return;
      }
      refreshFromAction(data);
    } catch {
      setError("Culinary review request failed.");
    } finally {
      setLoading(false);
    }
  };

  const saveInstructions = async () => {
    if (!result?.recipe?.id) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/recipes/${result.recipe.id}/instructions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ instructions: instructionDraft }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to save instructions");
        return;
      }
      refreshFromAction(data);
      setVerifySafety(false);
    } catch {
      setError("Failed to save instructions.");
    } finally {
      setLoading(false);
    }
  };

  const regenerateInstructions = async () => {
    if (!result?.recipe?.id) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/ai/recipes/${result.recipe.id}/regenerate-instructions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({}),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Regeneration failed");
        return;
      }
      refreshFromAction(data);
      if (data.instructions) setInstructionDraft(data.instructions);
      setVerifySafety(false);
    } catch {
      setError("Instruction regeneration failed.");
    } finally {
      setLoading(false);
    }
  };

  const runLineAction = async (path: string, init?: RequestInit) => {
    if (!result?.recipe?.id) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(path, {
        credentials: "include",
        headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
        ...init,
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Ingredient action failed");
        return;
      }
      refreshFromAction(data);
    } catch {
      setError("Ingredient action failed.");
    } finally {
      setLoading(false);
    }
  };

  const costing = result?.costing;
  const costingComplete = Boolean(costing?.costingComplete);
  const knownSubtotal = Number(costing?.knownSubtotal ?? costing?.totalCost ?? 0);
  const approveBlocked = approvalBlockReason(result);
  const stages = result?.instructionStages || [];

  const createFormFor = (line: IngredientLine) =>
    createForms[line.lineKey] || {
      name: line.ingredientName,
      unit: line.unit,
      cost: "",
      explicitZero: false,
    };

  const workflowBadge = useMemo(() => {
    const status = result?.workflowStatus || "ai_draft";
    return status.replace(/_/g, " ");
  }, [result?.workflowStatus]);

  return (
    <div className="bg-background min-h-screen">
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex items-center gap-3">
          <Sparkles className="h-8 w-8 text-[#F56A3F]" />
          <div>
            <h1 className="text-2xl font-bold">AI Recipe Studio</h1>
            <p className="text-muted-foreground text-sm">
              Generate professional catering drafts. Resolve ingredients, review culinary instructions, then approve.
            </p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ChefHat className="h-5 w-5 text-[#F56A3F]" />
              Recipe brief
            </CardTitle>
            <CardDescription>
              The model suggests culinary content only. CaterCalcPro calculates costs and enforces approval. Image
              analysis uses authorised uploads with mocked or configured providers — never remote URLs.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2 space-y-2">
              <Label>Generation mode</Label>
              <select
                className="w-full border rounded-md h-10 px-3 bg-background"
                value={generationMode}
                disabled={loading}
                onChange={(e) => setGenerationMode(e.target.value as GenerationMode)}
              >
                {GENERATION_MODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                Selected mode: {GENERATION_MODE_OPTIONS.find((m) => m.value === generationMode)?.label}.
                {modeNeedsImage ? " At least one uploaded image is required." : " Text brief only."}
              </p>
            </div>
            <div className="md:col-span-2">
              <RecipeImageAttachments
                draftId={visualDraftId}
                purpose="visual_reference"
                maxImages={5}
                analysisIntent={analysisIntentForMode}
                onChange={setVisualReferences}
                disabled={loading}
                showAnalysisDeferredNote={false}
              />
              {modeNeedsImage && (
                <p className="text-xs text-amber-800 mt-2">
                  Image-assisted modes require durable storage. On hosted environments without approved object
                  storage, uploads are disabled and text-only generation remains available.
                </p>
              )}
              {readyImages.length > 0 && (
                <p className="text-xs text-muted-foreground mt-2">
                  {readyImages.length} visual reference(s) ready for {generationMode.replace(/_/g, " ")}.
                  {uploadsIncomplete ? " Waiting for uploads to finish…" : ""}
                </p>
              )}
            </div>
            <div className="md:col-span-2">
              <Label>Recipe name or description</Label>
              <Input value={recipeName} onChange={(e) => setRecipeName(e.target.value)} placeholder="Optional — AI can propose a professional name" />
            </div>
            <div className="md:col-span-2">
              <Label>Detailed description</Label>
              <Textarea value={recipeDescription} onChange={(e) => setRecipeDescription(e.target.value)} placeholder="Modern buffet main with mustard-herb glaze, 30 guests…" />
            </div>
            <div>
              <Label>Cuisine</Label>
              <Input value={cuisineType} onChange={(e) => setCuisineType(e.target.value)} />
            </div>
            <div>
              <Label>Service style</Label>
              <Input value={serviceStyle} onChange={(e) => setServiceStyle(e.target.value)} />
            </div>
            <div>
              <Label>Recipe category</Label>
              <Input value={recipeCategory} onChange={(e) => setRecipeCategory(e.target.value)} />
            </div>
            <div>
              <Label>Event / menu context</Label>
              <Input value={eventType} onChange={(e) => setEventType(e.target.value)} />
            </div>
            <div>
              <Label>Servings</Label>
              <Input type="number" min={1} value={guestCount} onChange={(e) => setGuestCount(Number(e.target.value) || 1)} />
            </div>
            <div>
              <Label>Target food cost (NZ$/serving)</Label>
              <Input type="number" step="0.01" value={targetCost} onChange={(e) => setTargetCost(e.target.value)} placeholder="Optional guidance" />
            </div>
            <div className="md:col-span-2">
              <Label>Ingredients to include (comma-separated)</Label>
              <Textarea value={ingredients} onChange={(e) => setIngredients(e.target.value)} />
            </div>
            <div className="md:col-span-2">
              <Label>Ingredients to exclude</Label>
              <Input value={excludeIngredients} onChange={(e) => setExcludeIngredients(e.target.value)} />
            </div>
            <div className="md:col-span-2">
              <Label>Dietary requirements</Label>
              <Input value={dietary} onChange={(e) => setDietary(e.target.value)} />
            </div>
            <div className="md:col-span-2">
              <Label>Available equipment</Label>
              <Textarea value={equipment} onChange={(e) => setEquipment(e.target.value)} />
            </div>
            <div>
              <Label>Available prep time (minutes)</Label>
              <Input type="number" value={prepMinutes} onChange={(e) => setPrepMinutes(e.target.value)} />
            </div>
            <div className="md:col-span-2 flex flex-col gap-3">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={prioritizeInventory} onCheckedChange={(v) => setPrioritizeInventory(Boolean(v))} />
                Prioritise existing inventory ingredients
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={seasonal} onCheckedChange={(v) => setSeasonal(Boolean(v))} />
                Suggest seasonal ingredients
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={foodSafety} onCheckedChange={(v) => setFoodSafety(Boolean(v))} />
                Include food safety and allergen checkpoints
              </label>
            </div>
            <div className="md:col-span-2 flex flex-wrap gap-2">
              <Button
                className="bg-[#F56A3F] hover:bg-[#e45f38] text-white"
                onClick={generateRecipe}
                disabled={!canGenerate}
              >
                {loading
                  ? generationMode === "recipe_extraction"
                    ? "Extracting…"
                    : "Generating…"
                  : generationMode === "recipe_extraction"
                    ? "Extract recipe for review"
                    : "Generate professional draft"}
              </Button>
              {error && (
                <Button variant="outline" onClick={generateRecipe} disabled={!canGenerate}>
                  Retry
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {extractionDraft?.extractedSourceContent && (
          <Card>
            <CardHeader>
              <CardTitle>Extraction review</CardTitle>
              <CardDescription>
                Correct source extraction before converting to a recipe draft. Source values are separate from AI
                culinary suggestions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {(extractionDraft.reviewWarnings || []).length > 0 && (
                <ul className="text-sm text-amber-800 list-disc pl-5 space-y-1">
                  {extractionDraft.reviewWarnings!.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              <div>
                <Label>Extracted recipe name</Label>
                <Input
                  value={extractionDraft.extractedSourceContent.recipeName || ""}
                  onChange={(e) =>
                    setExtractionDraft((prev) =>
                      prev?.extractedSourceContent
                        ? {
                            ...prev,
                            extractedSourceContent: {
                              ...prev.extractedSourceContent,
                              recipeName: e.target.value,
                            },
                          }
                        : prev
                    )
                  }
                />
              </div>
              <div>
                <Label>Confirmed original servings (required before scaling)</Label>
                <Input
                  type="number"
                  min={1}
                  value={confirmedOriginalServings}
                  onChange={(e) =>
                    setConfirmedOriginalServings(e.target.value ? Number(e.target.value) : "")
                  }
                />
              </div>
              <div>
                <Label>Extracted instructions</Label>
                <Textarea
                  value={extractionDraft.extractedSourceContent.instructionsText || ""}
                  onChange={(e) =>
                    setExtractionDraft((prev) =>
                      prev?.extractedSourceContent
                        ? {
                            ...prev,
                            extractedSourceContent: {
                              ...prev.extractedSourceContent,
                              instructionsText: e.target.value,
                            },
                          }
                        : prev
                    )
                  }
                />
              </div>
              <div className="space-y-2">
                <Label>Extracted ingredients</Label>
                {(extractionDraft.extractedSourceContent.ingredients || []).map((ing, idx) => (
                  <div key={`${ing.name}-${idx}`} className="grid grid-cols-1 md:grid-cols-4 gap-2 border rounded-md p-2">
                    <Input
                      value={ing.name}
                      onChange={(e) => {
                        setExtractionDraft((prev) => {
                          if (!prev?.extractedSourceContent?.ingredients) return prev;
                          const ingredients = [...prev.extractedSourceContent.ingredients];
                          ingredients[idx] = { ...ingredients[idx], name: e.target.value };
                          return {
                            ...prev,
                            extractedSourceContent: { ...prev.extractedSourceContent, ingredients },
                          };
                        });
                      }}
                    />
                    <Input
                      placeholder="Qty"
                      value={ing.quantity ?? ""}
                      onChange={(e) => {
                        setExtractionDraft((prev) => {
                          if (!prev?.extractedSourceContent?.ingredients) return prev;
                          const ingredients = [...prev.extractedSourceContent.ingredients];
                          ingredients[idx] = {
                            ...ingredients[idx],
                            quantity: e.target.value ? Number(e.target.value) : undefined,
                          };
                          return {
                            ...prev,
                            extractedSourceContent: { ...prev.extractedSourceContent, ingredients },
                          };
                        });
                      }}
                    />
                    <Input
                      placeholder="Unit"
                      value={ing.unit || ""}
                      onChange={(e) => {
                        setExtractionDraft((prev) => {
                          if (!prev?.extractedSourceContent?.ingredients) return prev;
                          const ingredients = [...prev.extractedSourceContent.ingredients];
                          ingredients[idx] = { ...ingredients[idx], unit: e.target.value };
                          return {
                            ...prev,
                            extractedSourceContent: { ...prev.extractedSourceContent, ingredients },
                          };
                        });
                      }}
                    />
                    <Badge variant="outline">{ing.certainty || "readable"}</Badge>
                  </div>
                ))}
              </div>
              {(extractionDraft.unreadableSections || extractionDraft.extractedSourceContent.unreadableSections || [])
                .length > 0 && (
                <div className="text-sm text-muted-foreground">
                  Unreadable:{" "}
                  {(
                    extractionDraft.unreadableSections ||
                    extractionDraft.extractedSourceContent.unreadableSections ||
                    []
                  ).join("; ")}
                </div>
              )}
              <Button
                className="bg-[#F56A3F] hover:bg-[#e45f38] text-white"
                onClick={confirmExtraction}
                disabled={loading || !confirmedOriginalServings}
              >
                Confirm extraction and create draft
              </Button>
            </CardContent>
          </Card>
        )}

        {error && (
          <Card className="border-destructive/50">
            <CardContent className="pt-6 text-destructive flex items-start gap-2">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium">{error}</p>
                {result?.validationIssues && (
                  <ul className="mt-2 text-sm list-disc pl-5 space-y-1">
                    {result.validationIssues.map((issue) => (
                      <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>
        )}

        {result?.recipe && (
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {result.recipe.name}
                <Badge variant="secondary">{workflowBadge}</Badge>
                {result.recipe.aiCostingStatus && result.recipe.aiCostingStatus !== "complete" && (
                  <Badge variant="outline" className="text-amber-700 border-amber-400">
                    Costing {result.recipe.aiCostingStatus}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>{result.note}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              {(result.modelMetadata?.visualObservations?.length || 0) > 0 && (
                <div className="space-y-2">
                  <h3 className="font-medium">Visual observations</h3>
                  <ul className="text-sm list-disc pl-5 space-y-1">
                    {result.modelMetadata!.visualObservations!.map((obs) => (
                      <li key={obs.observation}>
                        [{obs.certainty || "observed"}] {obs.observation}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {(result.modelMetadata?.aiAssumptions?.length || 0) > 0 && (
                <div className="space-y-2">
                  <h3 className="font-medium">AI assumptions</h3>
                  <ul className="text-sm list-disc pl-5 space-y-1">
                    {result.modelMetadata!.aiAssumptions!.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
              {(result.modelMetadata?.uncertainIngredients?.length || 0) > 0 && (
                <div className="space-y-2">
                  <h3 className="font-medium">Uncertain ingredients</h3>
                  <p className="text-sm text-amber-800">
                    {result.modelMetadata!.uncertainIngredients!.join(", ")}
                  </p>
                </div>
              )}
              {(result.modelMetadata?.platingRecommendations?.length || 0) > 0 && (
                <div className="space-y-2">
                  <h3 className="font-medium">Plating recommendations</h3>
                  <ul className="text-sm list-disc pl-5 space-y-1">
                    {result.modelMetadata!.platingRecommendations!.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                </div>
              )}
              {!costingComplete && (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3 dark:bg-amber-950/30 dark:text-amber-100 dark:border-amber-800">
                  Costing incomplete — showing known ingredient subtotal only. Unpriced or draft ingredients are not
                  counted as zero.
                </p>
              )}

              <div className="grid grid-cols-2 gap-4 text-sm">
                <p>
                  <strong>{costingComplete ? "Total recipe cost" : "Known ingredient subtotal"}:</strong> $
                  {knownSubtotal.toFixed(2)}
                </p>
                <p>
                  <strong>Cost / serving:</strong>{" "}
                  {costingComplete && costing?.costPerServing != null
                    ? `$${Number(costing.costPerServing).toFixed(2)}`
                    : "Incomplete"}
                </p>
                <p>
                  <strong>Prep / cook:</strong> {result.recipe.prepTime ?? "—"} / {result.recipe.cookTime ?? "—"} min
                </p>
                <p>
                  <strong>Unpriced / draft lines:</strong>{" "}
                  {costing?.unpricedIngredientCount ?? result.costingIntegrity?.unpricedCount ?? 0}
                </p>
              </div>

              <section className="space-y-3">
                <h3 className="font-semibold">Ingredient matching</h3>
                <p className="text-sm text-muted-foreground">
                  Unknown AI ingredients stay as draft candidates until you link, create, price, or remove them. Inventory
                  quantities are never changed here.
                </p>
                <ul className="space-y-3">
                  {(result.ingredientLines || []).map((line) => {
                    const form = createFormFor(line);
                    return (
                      <li key={line.lineKey} className="border border-border rounded-md p-3 space-y-2">
                        <div className="flex flex-wrap justify-between gap-2 text-sm">
                          <span>
                            <strong>{line.ingredientName}</strong> — {line.quantity} {line.unit}
                          </span>
                          <span className="text-muted-foreground">
                            {line.matchStatus}
                            {!line.priced ? " · unpriced" : " · priced"}
                          </span>
                        </div>
                        {line.notes && <p className="text-xs text-muted-foreground">{line.notes}</p>}
                        {line.suggestedMatches && line.suggestedMatches.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {line.suggestedMatches.map((match) => (
                              <Button
                                key={match.ingredientId}
                                size="sm"
                                variant="outline"
                                disabled={loading}
                                onClick={() =>
                                  runLineAction(
                                    `/api/ai/recipes/${result.recipe!.id}/ingredients/${line.lineKey}/link`,
                                    {
                                      method: "POST",
                                      body: JSON.stringify({ ingredientId: match.ingredientId }),
                                    }
                                  )
                                }
                              >
                                Link {match.name}
                              </Button>
                            ))}
                          </div>
                        )}
                        {(line.matchStatus === "draft_unmatched" ||
                          line.matchStatus === "needs_review" ||
                          line.matchStatus === "missing_price") && (
                          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
                            <div>
                              <Label className="text-xs">Create name</Label>
                              <Input
                                value={form.name}
                                onChange={(e) =>
                                  setCreateForms((prev) => ({
                                    ...prev,
                                    [line.lineKey]: { ...form, name: e.target.value },
                                  }))
                                }
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Unit</Label>
                              <Input
                                value={form.unit}
                                onChange={(e) =>
                                  setCreateForms((prev) => ({
                                    ...prev,
                                    [line.lineKey]: { ...form, unit: e.target.value },
                                  }))
                                }
                              />
                            </div>
                            <div>
                              <Label className="text-xs">Cost / unit (NZ$)</Label>
                              <Input
                                type="number"
                                step="0.01"
                                value={form.cost}
                                onChange={(e) =>
                                  setCreateForms((prev) => ({
                                    ...prev,
                                    [line.lineKey]: { ...form, cost: e.target.value },
                                  }))
                                }
                              />
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {line.ingredientId && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={loading || !form.cost}
                                  onClick={() =>
                                    runLineAction(
                                      `/api/ai/recipes/${result.recipe!.id}/ingredients/${line.lineKey}/set-price`,
                                      {
                                        method: "POST",
                                        body: JSON.stringify({
                                          costPerUnit: Number(form.cost),
                                          priceUnit: form.unit,
                                          explicitZeroCost: form.explicitZero,
                                        }),
                                      }
                                    )
                                  }
                                >
                                  Set price
                                </Button>
                              )}
                              {!line.ingredientId && (
                                <Button
                                  size="sm"
                                  className="bg-[#F56A3F] hover:bg-[#e45f38] text-white"
                                  disabled={loading || (!form.cost && !form.explicitZero)}
                                  onClick={() =>
                                    runLineAction(
                                      `/api/ai/recipes/${result.recipe!.id}/ingredients/${line.lineKey}/create`,
                                      {
                                        method: "POST",
                                        body: JSON.stringify({
                                          name: form.name,
                                          defaultUnit: form.unit,
                                          costPerUnit: Number(form.cost || 0),
                                          explicitZeroCost: form.explicitZero,
                                        }),
                                      }
                                    )
                                  }
                                >
                                  Create ingredient
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={loading}
                                onClick={() =>
                                  runLineAction(
                                    `/api/ai/recipes/${result.recipe!.id}/ingredients/${line.lineKey}`,
                                    { method: "DELETE" }
                                  )
                                }
                              >
                                Remove
                              </Button>
                            </div>
                            <label className="md:col-span-4 flex items-center gap-2 text-xs text-muted-foreground">
                              <Checkbox
                                checked={form.explicitZero}
                                onCheckedChange={(v) =>
                                  setCreateForms((prev) => ({
                                    ...prev,
                                    [line.lineKey]: { ...form, explicitZero: Boolean(v) },
                                  }))
                                }
                              />
                              Confirm intentional zero cost (distinct from missing price)
                            </label>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="space-y-3">
                <h3 className="font-semibold">Preparation instructions</h3>
                {(result.modelMetadata?.requiredEquipment?.length || 0) > 0 && (
                  <p className="text-sm">
                    <strong>Equipment:</strong> {result.modelMetadata!.requiredEquipment!.join(", ")}
                  </p>
                )}
                {stages.length > 0 ? (
                  <div className="space-y-4">
                    {stages.map((stage) => (
                      <div key={stage.title} className="rounded-md border border-border p-3 space-y-2">
                        <h4 className="font-medium">{stage.title}</h4>
                        <div className="text-xs text-muted-foreground flex flex-wrap gap-3">
                          {stage.estimatedDurationMinutes != null && (
                            <span>{stage.estimatedDurationMinutes} min</span>
                          )}
                          {stage.temperatureC != null && <span>{stage.temperatureC}°C</span>}
                          {stage.equipment?.length ? <span>{stage.equipment.join(", ")}</span> : null}
                        </div>
                        <ol className="list-decimal pl-5 text-sm space-y-1">
                          {stage.steps.map((step) => (
                            <li key={step}>{step}</li>
                          ))}
                        </ol>
                        {stage.foodSafetyCheckpoints?.length ? (
                          <div className="text-xs text-amber-800 dark:text-amber-200">
                            <strong>AI safety recommendations (not chef-verified):</strong>
                            <ul className="list-disc pl-4 mt-1">
                              {stage.foodSafetyCheckpoints.map((c) => (
                                <li key={c}>{c}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="space-y-2">
                  <Label>Editable instructions</Label>
                  <Textarea
                    className="min-h-[220px] font-mono text-sm"
                    value={instructionDraft}
                    onChange={(e) => setInstructionDraft(e.target.value)}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" disabled={loading} onClick={saveInstructions}>
                      Save instruction edits
                    </Button>
                    <Button variant="outline" disabled={loading} onClick={regenerateInstructions}>
                      Regenerate instructions
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Regeneration preserves ingredient IDs, quantities, pricing and costing. Proposed ingredient changes
                    require explicit review.
                  </p>
                </div>

                {result.proposedIngredientChanges && result.proposedIngredientChanges.length > 0 && (
                  <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm dark:bg-amber-950/20">
                    <strong>Proposed ingredient changes (not applied):</strong>
                    <ul className="list-disc pl-5 mt-1">
                      {result.proposedIngredientChanges.map((p) => (
                        <li key={`${p.proposedName}-${p.reason}`}>
                          {p.proposedName}
                          {p.proposedQuantity != null ? ` — ${p.proposedQuantity} ${p.proposedUnit || ""}` : ""}:{" "}
                          {p.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(result.modelMetadata?.allergenCertainty || result.modelMetadata?.foodSafetyNotes) && (
                  <div className="text-sm space-y-2">
                    <p>
                      <strong>Confirmed allergens:</strong>{" "}
                      {(result.modelMetadata?.allergenCertainty?.confirmed || []).join(", ") || "None listed"}
                    </p>
                    <p>
                      <strong>Possible / unverified:</strong>{" "}
                      {(result.modelMetadata?.allergenCertainty?.possibleOrUnverified || []).join(", ") || "None listed"}
                    </p>
                    {(result.modelMetadata?.aiAssumptions || []).length > 0 && (
                      <div>
                        <strong>AI assumptions:</strong>
                        <ul className="list-disc pl-5">
                          {result.modelMetadata!.aiAssumptions!.map((a) => (
                            <li key={a}>{a}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                <div className="rounded-md border border-border p-3 space-y-3">
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked={verifySafety} onCheckedChange={(v) => setVerifySafety(Boolean(v))} />
                    <span>
                      I have reviewed preparation instructions and verify AI food-safety recommendations for kitchen use.
                      AI output is not automatically food-safe or allergen-free.
                    </span>
                  </label>
                  <Button
                    variant="outline"
                    disabled={loading || !verifySafety || result.culinaryReview?.status === "completed"}
                    onClick={completeCulinaryReview}
                  >
                    {result.culinaryReview?.status === "completed"
                      ? "Culinary review completed"
                      : "Mark culinary review complete"}
                  </Button>
                </div>
              </section>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button variant="outline" asChild>
                  <Link to={`/recipes`}>Open recipe library</Link>
                </Button>
                {result.recipe.aiApprovalStatus !== "approved" && (
                  <Button
                    className="bg-[#F56A3F] hover:bg-[#e45f38] text-white"
                    onClick={approveDraft}
                    disabled={loading || Boolean(approveBlocked)}
                    title={approveBlocked ?? undefined}
                  >
                    Approve for kitchen use
                  </Button>
                )}
                {approveBlocked && result.recipe.aiApprovalStatus !== "approved" && (
                  <p className="text-sm text-muted-foreground w-full">{approveBlocked}</p>
                )}
                {result.recipe.aiApprovalStatus === "approved" && (
                  <Badge className="bg-green-700">Approved</Badge>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  );
}
