import React, { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Scale, X } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatNZCurrency } from "@/lib/gstCalculation";
import {
  computeYield,
  type CostEntryMode,
  type WeightUnit,
  type YieldSource,
} from "../../shared/yieldEngineering";

export interface YieldHandoffPayload {
  ingredientName: string;
  purchasedWeightKg: number;
  purchaseCost: number;
  costMode: CostEntryMode;
  /** Unique per handoff click so identical payloads still create a new draft once. */
  handoffId: string;
}

interface YieldDraft {
  id: string;
  ingredientName: string;
  preparationLabel: string;
  purchasedWeight: string;
  purchasedWeightUnit: WeightUnit;
  costMode: CostEntryMode;
  costValue: string;
  yieldMode: YieldSource;
  usableWeight: string;
  usableWeightUnit: WeightUnit;
  yieldPercent: string;
  portionSizeGrams: string;
  batchDate: string;
}

interface YieldBatchRow {
  id: string;
  ingredientName: string;
  preparationLabel: string | null;
  batchDate: string;
  yieldSource: string;
  purchasedWeightG: number;
  usableWeightG: number;
  yieldPercent: number;
  lossPercent: number;
  purchaseCost: number;
  currency: string;
  costPerUsableKg: number | null;
  portionCost: number | null;
  portionSizeGrams: number | null;
  inputJson?: string;
}

interface YieldCalculatorProps {
  externalHandoff?: YieldHandoffPayload | null;
  onHandoffConsumed?: () => void;
}

const PRESETS = [
  {
    name: "Beef Tenderloin / Eye Fillet",
    defaultYield: 80,
    typicalLoss: "Silver skin, fat cap, and chain meat removal",
    defaultAPCost: 48.0,
  },
  {
    name: "Whole King Salmon (Filleted)",
    defaultYield: 68,
    typicalLoss: "Head, spine, collar, and pin-bone removal",
    defaultAPCost: 32.5,
  },
  {
    name: "Bone-in Chicken Thighs",
    defaultYield: 67,
    typicalLoss: "Bone out, skin removal, excess fat trimming",
    defaultAPCost: 14.5,
  },
  {
    name: "Broccoli & Cauliflower Florets",
    defaultYield: 68,
    typicalLoss: "Heavy woody stalks and leaf base removal",
    defaultAPCost: 5.5,
  },
  {
    name: "Agria Potatoes (Peeled)",
    defaultYield: 82,
    typicalLoss: "Peeling and eye excision shrinkage",
    defaultAPCost: 3.2,
  },
  {
    name: "Fresh Herbs (Picked Leaves)",
    defaultYield: 52,
    typicalLoss: "Thick bitter stems and yellow leaf discard",
    defaultAPCost: 28.0,
  },
  {
    name: "Veal Demi-Glace Reduction",
    defaultYield: 25,
    typicalLoss: "Long culinary simmer & moisture evaporation",
    defaultAPCost: 18.0,
  },
];

function newDraftId() {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function blankDraft(partial?: Partial<YieldDraft>): YieldDraft {
  return {
    id: newDraftId(),
    ingredientName: "",
    preparationLabel: "",
    purchasedWeight: "",
    purchasedWeightUnit: "kg",
    costMode: "total",
    costValue: "",
    yieldMode: "estimated",
    usableWeight: "",
    usableWeightUnit: "kg",
    yieldPercent: "",
    portionSizeGrams: "",
    batchDate: new Date().toISOString().slice(0, 10),
    ...partial,
  };
}

function draftLabel(d: YieldDraft) {
  const name = d.ingredientName.trim() || "Untitled";
  const prep = d.preparationLabel.trim();
  const yieldBit =
    d.yieldMode === "estimated" && d.yieldPercent
      ? `${d.yieldPercent}%`
      : d.yieldMode === "measured" && d.usableWeight
        ? `${d.usableWeight}${d.usableWeightUnit}`
        : null;
  return [name, prep || null, yieldBit].filter(Boolean).join(" · ");
}

export default function YieldCalculator({
  externalHandoff,
  onHandoffConsumed,
}: YieldCalculatorProps) {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<YieldDraft[]>(() => [blankDraft()]);
  const [activeId, setActiveId] = useState<string>(() => drafts[0].id);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<string[]>([]);
  const [editingHistoryId, setEditingHistoryId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState("");

  const active = drafts.find((d) => d.id === activeId) ?? drafts[0];

  const updateActive = (patch: Partial<YieldDraft>) => {
    setDrafts((prev) =>
      prev.map((d) => (d.id === active.id ? { ...d, ...patch } : d))
    );
  };

  const lastHandoffId = useRef<string | null>(null);
  useEffect(() => {
    if (!externalHandoff) return;
    // Strict Mode can remount effects; only accept each handoff id once.
    if (lastHandoffId.current === externalHandoff.handoffId) {
      onHandoffConsumed?.();
      return;
    }
    lastHandoffId.current = externalHandoff.handoffId;
    const draft = blankDraft({
      ingredientName: externalHandoff.ingredientName,
      purchasedWeight: String(externalHandoff.purchasedWeightKg),
      purchasedWeightUnit: "kg",
      costMode: externalHandoff.costMode,
      costValue: String(externalHandoff.purchaseCost),
      preparationLabel: "",
      yieldPercent: "",
      usableWeight: "",
      portionSizeGrams: "",
    });
    setDrafts((prev) => [...prev, draft]);
    setActiveId(draft.id);
    onHandoffConsumed?.();
  }, [externalHandoff, onHandoffConsumed]);

  const computed = useMemo(() => {
    if (
      !active.ingredientName.trim() ||
      !active.purchasedWeight ||
      active.costValue === ""
    ) {
      return null;
    }
    return computeYield({
      ingredientName: active.ingredientName,
      preparationLabel: active.preparationLabel,
      purchasedWeight: Number(active.purchasedWeight),
      purchasedWeightUnit: active.purchasedWeightUnit,
      costMode: active.costMode,
      costValue: Number(active.costValue),
      yieldMode: active.yieldMode,
      usableWeight:
        active.usableWeight === "" ? null : Number(active.usableWeight),
      usableWeightUnit: active.usableWeightUnit,
      yieldPercent:
        active.yieldPercent === "" ? null : Number(active.yieldPercent),
      portionSizeGrams:
        active.portionSizeGrams === "" ? null : Number(active.portionSizeGrams),
      batchDate: active.batchDate,
    });
  }, [active]);

  const historyQuery = useQuery({
    queryKey: ["yield-batches"],
    retry: false,
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      signal?.addEventListener("abort", onAbort);
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetch("/api/yield-batches", {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as
            | { error?: string }
            | null;
          throw new Error(
            data?.error || `Failed to load yield history (${res.status})`
          );
        }
        return (await res.json()) as { batches: YieldBatchRow[] };
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          throw new Error("Yield history request timed out or was cancelled");
        }
        throw err;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!computed || "error" in computed) {
        throw new Error(
          computed && "error" in computed ? computed.error : "Complete the form first"
        );
      }
      const body = {
        ingredientName: active.ingredientName,
        preparationLabel: active.preparationLabel,
        purchasedWeight: Number(active.purchasedWeight),
        purchasedWeightUnit: active.purchasedWeightUnit,
        costMode: active.costMode,
        costValue: Number(active.costValue),
        yieldMode: active.yieldMode,
        usableWeight:
          active.usableWeight === "" ? null : Number(active.usableWeight),
        usableWeightUnit: active.usableWeightUnit,
        yieldPercent:
          active.yieldPercent === "" ? null : Number(active.yieldPercent),
        portionSizeGrams:
          active.portionSizeGrams === "" ? null : Number(active.portionSizeGrams),
        batchDate: active.batchDate,
      };
      const url = editingHistoryId
        ? `/api/yield-batches/${editingHistoryId}`
        : "/api/yield-batches";
      const res = await fetch(url, {
        method: editingHistoryId ? "PUT" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      return data;
    },
    onSuccess: () => {
      setEditingHistoryId(null);
      queryClient.invalidateQueries({ queryKey: ["yield-batches"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-yield-waste"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/yield-batches/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Delete failed");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["yield-batches"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-yield-waste"] });
    },
  });

  const clearForm = () => {
    const cleared = blankDraft({ id: active.id });
    setDrafts((prev) => prev.map((d) => (d.id === active.id ? cleared : d)));
    setEditingHistoryId(null);
  };

  const addItem = () => {
    const draft = blankDraft();
    setDrafts((prev) => [...prev, draft]);
    setActiveId(draft.id);
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => {
      const next = prev.filter((d) => d.id !== id);
      if (!next.length) {
        const blank = blankDraft();
        setActiveId(blank.id);
        return [blank];
      }
      if (activeId === id) setActiveId(next[0].id);
      return next;
    });
  };

  const loadPreset = (preset: (typeof PRESETS)[number]) => {
    updateActive({
      ingredientName: preset.name,
      preparationLabel: preset.typicalLoss,
      yieldMode: "estimated",
      yieldPercent: String(preset.defaultYield),
      costMode: "per_kg",
      costValue: String(preset.defaultAPCost),
      purchasedWeight: active.purchasedWeight || "10",
      purchasedWeightUnit: "kg",
    });
  };

  const openHistory = (row: YieldBatchRow) => {
    let input: Partial<YieldDraft> = {};
    try {
      input = JSON.parse(row.inputJson || "{}");
    } catch {
      input = {};
    }
    const draft = blankDraft({
      ingredientName: row.ingredientName,
      preparationLabel: row.preparationLabel || "",
      purchasedWeight: String(row.purchasedWeightG / 1000),
      purchasedWeightUnit: "kg",
      costMode: (input as YieldDraft).costMode || "total",
      costValue: String(row.purchaseCost),
      yieldMode: row.yieldSource as YieldSource,
      usableWeight: String(row.usableWeightG / 1000),
      usableWeightUnit: "kg",
      yieldPercent: String(row.yieldPercent),
      portionSizeGrams:
        row.portionSizeGrams == null ? "" : String(row.portionSizeGrams),
      batchDate: String(row.batchDate).slice(0, 10),
      ...input,
      id: newDraftId(),
    });
    setDrafts((prev) => [...prev, draft]);
    setActiveId(draft.id);
    setEditingHistoryId(row.id);
  };

  const exportSelected = async () => {
    if (!selectedHistoryIds.length) return;
    const res = await fetch("/api/yield-batches/export.csv", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selectedHistoryIds }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `yield-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const historyRows = (historyQuery.data?.batches || []).filter((r) => {
    if (!historyFilter.trim()) return true;
    const q = historyFilter.toLowerCase();
    return (
      r.ingredientName.toLowerCase().includes(q) ||
      (r.preparationLabel || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="bg-white border border-stone-200 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
              <Scale className="h-3 w-3" />
              Culinary Yield Engineering
            </span>
          </div>
          <h2 className="text-2xl font-bold text-stone-900 tracking-tight">
            Ingredient Yield & Transformation Loss Calculator
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 mt-1 max-w-2xl">
            Start from a blank custom form, or load a kitchen preset. Working drafts stay
            local until you save to Yield History.
          </p>
        </div>
        <Badge
          variant="outline"
          className="text-xs text-stone-700 bg-stone-50 border-stone-300 py-1.5 px-3"
        >
          EP True Cost = AP Cost ÷ Yield %
        </Badge>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {drafts.map((d) => (
          <div
            key={d.id}
            className={`flex items-center gap-1 rounded-lg border shrink-0 ${
              d.id === active.id
                ? "bg-orange-600 text-white border-orange-600"
                : "bg-white text-stone-700 border-stone-200"
            }`}
          >
            <button
              type="button"
              className="text-xs px-3 py-1.5 font-medium"
              onClick={() => setActiveId(d.id)}
            >
              {draftLabel(d)}
            </button>
            <button
              type="button"
              aria-label={`Remove ${draftLabel(d)}`}
              className={`px-2 py-1.5 ${
                d.id === active.id ? "text-white/90 hover:text-white" : "text-stone-500"
              }`}
              onClick={() => removeDraft(d.id)}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" onClick={addItem}>
          + Add item
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="sm" variant="outline">
              Load preset
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-72 overflow-y-auto">
            {PRESETS.map((preset) => (
              <DropdownMenuItem key={preset.name} onClick={() => loadPreset(preset)}>
                {preset.name} ({preset.defaultYield}%)
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 space-y-4">
          <Card className="border-stone-200">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-lg">Batch & Yield Parameters</CardTitle>
                  <CardDescription className="text-xs">
                    Custom ingredient entry — presets are optional
                  </CardDescription>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={clearForm}>
                  Clear form
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Label className="text-xs font-semibold">Ingredient name</Label>
                  <Input
                    value={active.ingredientName}
                    onChange={(e) => updateActive({ ingredientName: e.target.value })}
                    placeholder="e.g. Pumpkin"
                    className="mt-1"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className="text-xs font-semibold">
                    Preparation label (optional)
                  </Label>
                  <Input
                    value={active.preparationLabel}
                    onChange={(e) => updateActive({ preparationLabel: e.target.value })}
                    placeholder="e.g. Peeled & diced"
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-semibold">Purchased weight</Label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      type="number"
                      step="any"
                      value={active.purchasedWeight}
                      onChange={(e) => updateActive({ purchasedWeight: e.target.value })}
                    />
                    <Select
                      value={active.purchasedWeightUnit}
                      onValueChange={(v) =>
                        updateActive({ purchasedWeightUnit: v as WeightUnit })
                      }
                    >
                      <SelectTrigger className="w-24">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="kg">kg</SelectItem>
                        <SelectItem value="g">g</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label className="text-xs font-semibold">Supplier cost</Label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      type="number"
                      step="any"
                      value={active.costValue}
                      onChange={(e) => updateActive({ costValue: e.target.value })}
                    />
                    <Select
                      value={active.costMode}
                      onValueChange={(v) =>
                        updateActive({ costMode: v as CostEntryMode })
                      }
                    >
                      <SelectTrigger className="w-32">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="total">Total $</SelectItem>
                        <SelectItem value="per_kg">$ / kg</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label className="text-xs font-semibold">Yield source</Label>
                  <Select
                    value={active.yieldMode}
                    onValueChange={(v) => updateActive({ yieldMode: v as YieldSource })}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="measured">Measured usable weight</SelectItem>
                      <SelectItem value="estimated">Estimated %</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs font-semibold">Batch date</Label>
                  <Input
                    type="date"
                    className="mt-1"
                    value={active.batchDate}
                    onChange={(e) => updateActive({ batchDate: e.target.value })}
                  />
                </div>
                {active.yieldMode === "measured" ? (
                  <div className="sm:col-span-2">
                    <Label className="text-xs font-semibold">Usable weight (EP)</Label>
                    <div className="flex gap-2 mt-1">
                      <Input
                        type="number"
                        step="any"
                        value={active.usableWeight}
                        onChange={(e) => updateActive({ usableWeight: e.target.value })}
                      />
                      <Select
                        value={active.usableWeightUnit}
                        onValueChange={(v) =>
                          updateActive({ usableWeightUnit: v as WeightUnit })
                        }
                      >
                        <SelectTrigger className="w-24">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="kg">kg</SelectItem>
                          <SelectItem value="g">g</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ) : (
                  <div className="sm:col-span-2">
                    <Label className="text-xs font-semibold">Estimated yield %</Label>
                    <Input
                      type="number"
                      step="any"
                      min={0}
                      max={100}
                      className="mt-1"
                      value={active.yieldPercent}
                      onChange={(e) => updateActive({ yieldPercent: e.target.value })}
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <Label className="text-xs font-semibold">
                    Portion size grams (optional)
                  </Label>
                  <Input
                    type="number"
                    step="any"
                    className="mt-1"
                    value={active.portionSizeGrams}
                    onChange={(e) => updateActive({ portionSizeGrams: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  className="bg-orange-600 hover:bg-orange-700 text-white"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                >
                  {editingHistoryId ? "Update history" : "Save to history"}
                </Button>
                {editingHistoryId && (
                  <Button
                    variant="outline"
                    onClick={() => setEditingHistoryId(null)}
                  >
                    Cancel edit
                  </Button>
                )}
              </div>
              {saveMutation.isError && (
                <Alert variant="destructive">
                  <AlertDescription>
                    {(saveMutation.error as Error).message}
                  </AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <Card className="border-orange-200 bg-gradient-to-b from-orange-50/40 to-white">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg text-orange-950">True Cost Impact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {!computed ? (
                <p className="text-sm text-muted-foreground">
                  Enter ingredient, purchased weight, cost, and yield to see results.
                </p>
              ) : "error" in computed ? (
                <Alert variant="destructive">
                  <AlertDescription>{computed.error}</AlertDescription>
                </Alert>
              ) : (
                <>
                  <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-2">
                    <div className="font-semibold text-stone-900">Transformation summary</div>
                    <div className="grid grid-cols-2 gap-2 text-stone-600">
                      <div>
                        Usable EP:{" "}
                        <strong className="text-stone-900">
                          {computed.usableWeightKg.toFixed(3)} kg
                        </strong>
                      </div>
                      <div>
                        Loss:{" "}
                        <strong className="text-rose-700">
                          {computed.lossWeightKg.toFixed(3)} kg (
                          {computed.lossPercent.toFixed(1)}%)
                        </strong>
                      </div>
                      <div>
                        Yield:{" "}
                        <strong>{computed.yieldPercent.toFixed(1)}%</strong> (
                        {computed.yieldSource})
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white p-4 rounded-xl border border-stone-200">
                      <span className="text-[11px] text-stone-500 uppercase font-semibold block">
                        Purchase cost
                      </span>
                      <span className="text-xl font-bold text-stone-700 mt-1 block">
                        {formatNZCurrency(computed.purchaseCost)}
                      </span>
                    </div>
                    <div className="bg-white p-4 rounded-xl border-2 border-orange-500">
                      <span className="text-[11px] text-orange-700 uppercase font-bold block">
                        Cost / usable kg
                      </span>
                      <span className="text-2xl font-black text-orange-600 mt-0.5 block">
                        {computed.zeroUsable || computed.costPerUsableKg == null
                          ? "Unavailable"
                          : `${formatNZCurrency(computed.costPerUsableKg)} / kg`}
                      </span>
                    </div>
                  </div>

                  {computed.portionSizeGrams != null && (
                    <div className="p-4 rounded-xl bg-white border border-stone-200 text-sm">
                      Portion ({computed.portionSizeGrams}g):{" "}
                      <strong>
                        {computed.portionCost == null
                          ? "Unavailable"
                          : formatNZCurrency(computed.portionCost)}
                      </strong>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-lg">Yield History</CardTitle>
              <CardDescription>
                Saved batches are organisation-scoped. Clearing drafts does not delete history.
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Filter ingredient / prep"
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                className="w-48"
              />
              <Button
                variant="outline"
                size="sm"
                disabled={!selectedHistoryIds.length}
                onClick={exportSelected}
              >
                Export CSV
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {historyQuery.isPending && !historyQuery.isError ? (
            <p className="text-sm text-muted-foreground">Loading history…</p>
          ) : historyQuery.isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {(historyQuery.error as Error)?.message ||
                    "Could not load yield history. Sign in and ensure billing access is active."}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0 border-destructive/40 bg-background"
                  disabled={historyQuery.isFetching}
                  onClick={() => historyQuery.refetch()}
                >
                  {historyQuery.isFetching ? "Retrying…" : "Retry"}
                </Button>
              </AlertDescription>
            </Alert>
          ) : !historyRows.length ? (
            <p className="text-sm text-muted-foreground">No saved yield batches yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left border-b">
                    <th className="py-2 pr-2"></th>
                    <th className="py-2 pr-2">Ingredient</th>
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 pr-2">Source</th>
                    <th className="py-2 pr-2">Yield</th>
                    <th className="py-2 pr-2">EP $/kg</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {historyRows.map((row) => (
                    <tr key={row.id} className="border-b border-stone-100">
                      <td className="py-2 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedHistoryIds.includes(row.id)}
                          onChange={(e) => {
                            setSelectedHistoryIds((prev) =>
                              e.target.checked
                                ? [...prev, row.id]
                                : prev.filter((id) => id !== row.id)
                            );
                          }}
                        />
                      </td>
                      <td className="py-2 pr-2">
                        <div className="font-medium">{row.ingredientName}</div>
                        <div className="text-xs text-muted-foreground">
                          {row.preparationLabel}
                        </div>
                      </td>
                      <td className="py-2 pr-2">
                        {String(row.batchDate).slice(0, 10)}
                      </td>
                      <td className="py-2 pr-2">{row.yieldSource}</td>
                      <td className="py-2 pr-2">{row.yieldPercent.toFixed(1)}%</td>
                      <td className="py-2 pr-2">
                        {row.costPerUsableKg == null
                          ? "—"
                          : formatNZCurrency(row.costPerUsableKg)}
                      </td>
                      <td className="py-2 space-x-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openHistory(row)}
                        >
                          Open
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => deleteMutation.mutate(row.id)}
                        >
                          Delete
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
