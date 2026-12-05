import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, ChefHat, Sparkles } from "lucide-react";

type IngredientLine = {
  ingredientName: string;
  quantity: string;
  unit: string;
  notes: string;
  priced: boolean;
  matchStatus: string;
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

type GenerateResponse = {
  ok?: boolean;
  error?: string;
  validationIssues?: Array<{ code: string; message: string }>;
  preservedRequest?: unknown;
  recipe?: { id: string; name: string; aiApprovalStatus?: string; aiCostingStatus?: string };
  costing?: CostingPayload;
  costingIntegrity?: { costingStatus: string; unpricedCount: number; ambiguousCount: number };
  ingredientLines?: IngredientLine[];
  note?: string;
};

function approvalBlockReason(result: GenerateResponse | null): string | null {
  if (!result?.recipe) return null;
  if (result.recipe.aiApprovalStatus === "approved") return null;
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
  return null;
}

export default function AIStudioPage() {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<GenerateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const buildPayload = () => ({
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
  });

  const generateRecipe = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/ai/generate-recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(buildPayload()),
      });
      const data = (await response.json()) as GenerateResponse;
      if (!response.ok) {
        if (data.validationIssues?.length) {
          setResult(data);
          setError(data.error || "Validation failed");
        } else {
          setError(data.error || "Unable to generate recipe.");
        }
        return;
      }
      setResult(data);
    } catch {
      setError("Unable to generate recipe right now.");
    } finally {
      setLoading(false);
    }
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
            }
          : prev
      );
    } catch {
      setError("Approval request failed.");
    } finally {
      setLoading(false);
    }
  };

  const costing = result?.costing;
  const costingComplete = Boolean(costing?.costingComplete);
  const knownSubtotal = Number(costing?.knownSubtotal ?? costing?.totalCost ?? 0);
  const approveBlocked = approvalBlockReason(result);

  return (
    <div className="bg-background min-h-screen">
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex items-center gap-3">
          <Sparkles className="h-8 w-8 text-[#F56A3F]" />
          <div>
            <h1 className="text-2xl font-bold">AI Recipe Studio</h1>
            <p className="text-muted-foreground text-sm">
              Generate professional catering drafts. Review costing and approve before menus or prep lists.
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
              The model suggests culinary content only. CaterCalcPro calculates costs and enforces approval.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
            <div className="md:col-span-2">
              <Button
                className="bg-[#F56A3F] hover:bg-[#e45f38] text-white"
                onClick={generateRecipe}
                disabled={loading}
              >
                {loading ? "Generating…" : "Generate professional draft"}
              </Button>
            </div>
          </CardContent>
        </Card>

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
                <Badge variant="secondary">AI draft</Badge>
                {result.recipe.aiCostingStatus && result.recipe.aiCostingStatus !== "complete" && (
                  <Badge variant="outline" className="text-amber-700 border-amber-400">
                    Costing {result.recipe.aiCostingStatus}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>{result.note}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!costingComplete && (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-3">
                  Costing incomplete — showing known ingredient subtotal only. Unpriced ingredients are not counted as
                  zero.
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
                  <strong>Priced lines:</strong> {costing?.pricedIngredientCount ?? 0}
                </p>
                <p>
                  <strong>Unpriced lines:</strong> {costing?.unpricedIngredientCount ?? result.costingIntegrity?.unpricedCount ?? 0}
                </p>
                {(costing?.conversionErrorCount ?? 0) > 0 && (
                  <p className="col-span-2 text-amber-700">
                    <strong>Conversion errors:</strong> {costing?.conversionErrorCount}
                  </p>
                )}
              </div>
              {(costing?.ingredients?.length ? costing.ingredients : null) && (
                <ul className="text-sm space-y-1">
                  {costing!.ingredients!.map((line) => (
                    <li
                      key={`${line.name}-${line.unit}-${line.scaledQuantity ?? line.originalQuantity}`}
                      className="flex justify-between gap-2 border-b border-border py-1"
                    >
                      <span>
                        {line.name} — {line.scaledQuantity ?? line.originalQuantity} {line.unit}
                        {!line.priced && (
                          <span className="text-amber-700 ml-2">Unpriced</span>
                        )}
                        {line.conversionStatus && line.conversionStatus !== "ok" && line.conversionStatus !== "missing_price" && (
                          <span className="text-red-700 ml-2">Unit issue</span>
                        )}
                      </span>
                      <span className="text-muted-foreground text-xs text-right">
                        {line.lineCost != null ? `$${Number(line.lineCost).toFixed(2)}` : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {(!costing?.ingredients?.length && result.ingredientLines) && (
                <ul className="text-sm space-y-1">
                  {result.ingredientLines.map((line) => (
                    <li key={`${line.ingredientName}-${line.quantity}`} className="flex justify-between gap-2 border-b border-border py-1">
                      <span>
                        {line.ingredientName} — {line.quantity} {line.unit}
                        {!line.priced && <span className="text-amber-700 ml-2">Unpriced</span>}
                      </span>
                      <span className="text-muted-foreground text-xs">{line.matchStatus}</span>
                    </li>
                  ))}
                </ul>
              )}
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