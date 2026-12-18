import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Percent } from "lucide-react";
import YieldCalculator, {
  type YieldHandoffPayload,
} from "./YieldCalculator";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Button } from "./ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Badge } from "./ui/badge";
import { Alert, AlertDescription } from "./ui/alert";
import {
  CUP_DEFINITION_LABEL,
  batchSizeMultiplier,
  calculatePartsRatio,
  calculatePurchaseCost,
  convertQuantityOnly,
  getUnitKind,
  resolvePurchaseHandoff,
  scaleRecipeLines,
  servingsMultiplier,
  suggestConversionFactor,
  type ConversionError,
  type ConversionFactorInput,
  type PurchaseCostResult,
  type QuantityConvertResult,
  type RatioResult,
} from "../lib/unitConverter";
import { formatNZCurrency } from "@/lib/gstCalculation";

const COMMON_UNITS = [
  { value: "kg", label: "Kilograms (kg)" },
  { value: "g", label: "Grams (g)" },
  { value: "lb", label: "Pounds (lb)" },
  { value: "oz", label: "Ounces (oz)" },
  { value: "L", label: "Liters (L)" },
  { value: "ml", label: "Milliliters (ml)" },
  { value: "cup", label: "Cups (US 240 ml)" },
  { value: "tbsp", label: "Tablespoons (tbsp)" },
  { value: "tsp", label: "Teaspoons (tsp)" },
  { value: "fl oz", label: "Fluid Ounces (fl oz)" },
  { value: "each", label: "Each/Piece" },
];

const COMMON_INGREDIENTS = [
  "flour",
  "sugar",
  "brown sugar",
  "butter",
  "milk",
  "cream",
  "oil",
  "olive oil",
  "honey",
  "vinegar",
  "salt",
  "onions",
  "carrots",
  "potatoes",
  "rice",
  "oats",
];

type ConverterMode = "purchase" | "adjustments";
type AdjustWorkflow = "convert" | "scale" | "ratio";

function formatUnitPrice(amount: number, perUnit: string) {
  const digits = amount >= 1 ? 2 : amount >= 0.01 ? 4 : 6;
  return `${new Intl.NumberFormat("en-NZ", {
    style: "currency",
    currency: "NZD",
    minimumFractionDigits: 2,
    maximumFractionDigits: digits,
  }).format(amount)}/${perUnit}`;
}

function needsFactor(fromUnit: string, toUnit: string) {
  const a = getUnitKind(fromUnit);
  const b = getUnitKind(toUnit);
  return !!a && !!b && a !== b;
}

function parseFactor(
  raw: string,
  basis: ConversionFactorInput["basis"]
): ConversionFactorInput | null {
  if (!raw.trim()) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, basis };
}

export default function UnitConverter() {
  const [activeTab, setActiveTab] = useState<"converter" | "yield">("converter");
  const [converterMode, setConverterMode] = useState<ConverterMode>("purchase");
  const [pendingHandoff, setPendingHandoff] = useState<YieldHandoffPayload | null>(
    null
  );

  // Purchase costing state
  const [ingredientName, setIngredientName] = useState("");
  const [purchaseQuantity, setPurchaseQuantity] = useState("");
  const [purchaseUnit, setPurchaseUnit] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [targetQuantity, setTargetQuantity] = useState("");
  const [targetUnit, setTargetUnit] = useState("");
  const [factorRaw, setFactorRaw] = useState("");
  const [factorBasis, setFactorBasis] =
    useState<ConversionFactorInput["basis"]>("g_per_cup");
  const [purchaseResult, setPurchaseResult] = useState<
    PurchaseCostResult | ConversionError | null
  >(null);

  // Recipe adjustments state (preserved when switching modes)
  const [adjustWorkflow, setAdjustWorkflow] = useState<AdjustWorkflow>("convert");
  const [adjIngredient, setAdjIngredient] = useState("");
  const [adjQty, setAdjQty] = useState("");
  const [adjFromUnit, setAdjFromUnit] = useState("kg");
  const [adjToUnit, setAdjToUnit] = useState("g");
  const [adjFactorRaw, setAdjFactorRaw] = useState("");
  const [adjFactorBasis, setAdjFactorBasis] =
    useState<ConversionFactorInput["basis"]>("g_per_cup");
  const [adjConvertResult, setAdjConvertResult] = useState<
    QuantityConvertResult | ConversionError | null
  >(null);

  const [scaleBasis, setScaleBasis] = useState<"servings" | "batch">("servings");
  const [origServings, setOrigServings] = useState("10");
  const [targetServings, setTargetServings] = useState("25");
  const [origBatchQty, setOrigBatchQty] = useState("2");
  const [origBatchUnit, setOrigBatchUnit] = useState("kg");
  const [targetBatchQty, setTargetBatchQty] = useState("750");
  const [targetBatchUnit, setTargetBatchUnit] = useState("g");
  const [scaleLines, setScaleLines] = useState(
    "flour,400,g\neggs,3,each\nsalt,to taste,"
  );
  const [scaleResult, setScaleResult] = useState<
    | {
        multiplier: number;
        lines: Array<{
          name: string;
          quantity: number | string;
          unit: string;
          scaled: number | string;
        }>;
      }
    | ConversionError
    | null
  >(null);

  const [ratioOil, setRatioOil] = useState("3");
  const [ratioVinegar, setRatioVinegar] = useState("1");
  const [ratioMode, setRatioMode] = useState<"total" | "known">("total");
  const [ratioTotal, setRatioTotal] = useState("600");
  const [ratioKnownAmount, setRatioKnownAmount] = useState("150");
  const [ratioKnownName, setRatioKnownName] = useState("vinegar");
  const [ratioUnit, setRatioUnit] = useState("ml");
  const [ratioResult, setRatioResult] = useState<RatioResult | ConversionError | null>(
    null
  );

  const purchaseNeedsFactor = useMemo(
    () => needsFactor(purchaseUnit, targetUnit),
    [purchaseUnit, targetUnit]
  );

  useEffect(() => {
    if (!purchaseNeedsFactor || !ingredientName || !purchaseUnit || !targetUnit) {
      return;
    }
    const suggested = suggestConversionFactor(
      ingredientName,
      purchaseUnit,
      targetUnit
    );
    if (suggested) {
      setFactorBasis(suggested.basis);
      setFactorRaw(String(suggested.value));
    } else {
      setFactorRaw("");
    }
  }, [ingredientName, purchaseUnit, targetUnit, purchaseNeedsFactor]);

  const handoffPreview = useMemo(() => {
    const qty = Number(purchaseQuantity);
    const price = Number(purchasePrice);
    if (!ingredientName || !purchaseUnit || !Number.isFinite(qty) || qty <= 0) {
      return null;
    }
    if (!Number.isFinite(price) || price < 0) return null;
    const factor = purchaseNeedsFactor
      ? parseFactor(factorRaw, factorBasis)
      : null;
    const resolved = resolvePurchaseHandoff({
      ingredientName,
      purchaseQuantity: qty,
      purchaseUnit,
      purchasePrice: price,
      factor,
    });
    return "error" in resolved ? null : resolved;
  }, [
    ingredientName,
    purchaseQuantity,
    purchaseUnit,
    purchasePrice,
    purchaseNeedsFactor,
    factorRaw,
    factorBasis,
  ]);

  const clearPurchase = () => {
    setIngredientName("");
    setPurchaseQuantity("");
    setPurchaseUnit("");
    setPurchasePrice("");
    setTargetQuantity("");
    setTargetUnit("");
    setFactorRaw("");
    setFactorBasis("g_per_cup");
    setPurchaseResult(null);
  };

  const clearAdjustments = () => {
    setAdjIngredient("");
    setAdjQty("");
    setAdjFromUnit("kg");
    setAdjToUnit("g");
    setAdjFactorRaw("");
    setAdjConvertResult(null);
    setScaleBasis("servings");
    setOrigServings("10");
    setTargetServings("25");
    setOrigBatchQty("2");
    setOrigBatchUnit("kg");
    setTargetBatchQty("750");
    setTargetBatchUnit("g");
    setScaleLines("flour,400,g\neggs,3,each\nsalt,to taste,");
    setScaleResult(null);
    setRatioOil("3");
    setRatioVinegar("1");
    setRatioMode("total");
    setRatioTotal("600");
    setRatioKnownAmount("150");
    setRatioKnownName("vinegar");
    setRatioUnit("ml");
    setRatioResult(null);
  };

  const runPurchaseCalculate = () => {
    const missing =
      !ingredientName.trim() ||
      !purchaseQuantity ||
      !purchaseUnit ||
      purchasePrice === "" ||
      !targetQuantity ||
      !targetUnit;
    if (missing) {
      setPurchaseResult({
        error: "Fill in ingredient, purchase quantity/unit/price, and target quantity/unit.",
        code: "missing_fields",
      });
      return;
    }

    const factor = purchaseNeedsFactor
      ? parseFactor(factorRaw, factorBasis)
      : null;
    if (purchaseNeedsFactor && !factor) {
      setPurchaseResult({
        error:
          "Mass and volume conversions need an ingredient-specific factor, such as grams per cup.",
        suggestion: `Enter grams per cup (${CUP_DEFINITION_LABEL}) or grams per ml.`,
        code: "missing_factor",
      });
      return;
    }

    const result = calculatePurchaseCost({
      ingredientName,
      purchaseQuantity: Number(purchaseQuantity),
      purchaseUnit,
      purchasePrice: Number(purchasePrice),
      targetQuantity: Number(targetQuantity),
      targetUnit,
      factor,
    });
    setPurchaseResult(result);
  };

  const runExample = () => {
    setIngredientName("flour");
    setPurchaseQuantity("10");
    setPurchaseUnit("kg");
    setPurchasePrice("53.99");
    setTargetQuantity("500");
    setTargetUnit("g");
    setFactorRaw("");
    const result = calculatePurchaseCost({
      ingredientName: "flour",
      purchaseQuantity: 10,
      purchaseUnit: "kg",
      purchasePrice: 53.99,
      targetQuantity: 500,
      targetUnit: "g",
    });
    setPurchaseResult(result);
  };

  const sendToYield = () => {
    if (!handoffPreview) return;
    setPendingHandoff({
      ingredientName: handoffPreview.ingredientName,
      purchasedWeightKg: handoffPreview.purchasedWeightKg,
      purchaseCost: handoffPreview.purchaseCost,
      costMode: "total",
      handoffId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    });
    setActiveTab("yield");
  };

  const runAdjConvert = () => {
    if (!adjQty || !adjFromUnit || !adjToUnit) {
      setAdjConvertResult({
        error: "Enter quantity, source unit, and target unit.",
        code: "missing_fields",
      });
      return;
    }
    const cross = needsFactor(adjFromUnit, adjToUnit);
    const factor = cross ? parseFactor(adjFactorRaw, adjFactorBasis) : null;
    if (cross && !factor) {
      setAdjConvertResult({
        error:
          "Mass and volume conversions need an ingredient-specific factor, such as grams per cup.",
        code: "missing_factor",
      });
      return;
    }
    setAdjConvertResult(
      convertQuantityOnly({
        ingredientName: adjIngredient,
        quantity: Number(adjQty),
        fromUnit: adjFromUnit,
        toUnit: adjToUnit,
        factor,
      })
    );
  };

  const runScale = () => {
    try {
      let multiplier: number;
      if (scaleBasis === "servings") {
        multiplier = servingsMultiplier(
          Number(origServings),
          Number(targetServings)
        );
      } else {
        const batchMult = batchSizeMultiplier(
          Number(origBatchQty),
          origBatchUnit,
          Number(targetBatchQty),
          targetBatchUnit
        );
        if (typeof batchMult !== "number") {
          setScaleResult(batchMult);
          return;
        }
        multiplier = batchMult;
      }
      const lines = scaleLines
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [name, qty, unit = ""] = line.split(",").map((s) => s.trim());
          const asNum = Number(qty);
          return {
            name: name || "ingredient",
            quantity: Number.isFinite(asNum) && qty !== "" && !Number.isNaN(asNum) ? asNum : qty,
            unit,
          };
        });
      setScaleResult({
        multiplier,
        lines: scaleRecipeLines(lines, multiplier),
      });
    } catch (e) {
      setScaleResult({
        error: e instanceof Error ? e.message : "Could not scale recipe.",
      });
    }
  };

  const runRatio = () => {
    setRatioResult(
      calculatePartsRatio({
        parts: [
          { name: "oil", parts: Number(ratioOil) },
          { name: "vinegar", parts: Number(ratioVinegar) },
        ],
        basis: "volume",
        basisUnit: ratioUnit,
        mode: ratioMode,
        totalAmount: Number(ratioTotal),
        knownName: ratioKnownName,
        knownAmount: Number(ratioKnownAmount),
      })
    );
  };

  return (
    <div className="bg-background">
      <div className="max-w-5xl mx-auto p-6 space-y-6">
        <div className="flex items-center justify-center gap-3 border-b border-border pb-4">
          <Button
            variant={activeTab === "converter" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("converter")}
            className={
              activeTab === "converter"
                ? "bg-orange-600 hover:bg-orange-700 text-white"
                : ""
            }
          >
            <ArrowLeftRight className="h-4 w-4 mr-2" />
            Unit & Price Converter
          </Button>
          <Button
            variant={activeTab === "yield" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("yield")}
            className={
              activeTab === "yield"
                ? "bg-orange-600 hover:bg-orange-700 text-white"
                : ""
            }
          >
            <Percent className="h-4 w-4 mr-2" />
            EP vs AP Yield Engineering
          </Button>
        </div>

        {/* Keep YieldCalculator mounted so working drafts survive tab switches. */}
        <div className={activeTab === "yield" ? "block" : "hidden"}>
          <YieldCalculator
            externalHandoff={pendingHandoff}
            onHandoffConsumed={() => setPendingHandoff(null)}
          />
        </div>

        {activeTab === "converter" && (
          <>
            <div className="text-center space-y-3">
              <h1 className="text-3xl font-bold">Unit Converter & Price Calculator</h1>
              <p className="text-muted-foreground">
                Purchase costing and recipe adjustments for accurate kitchen maths
              </p>
              <div className="flex justify-center gap-2">
                <Button
                  size="sm"
                  variant={converterMode === "purchase" ? "default" : "outline"}
                  className={
                    converterMode === "purchase"
                      ? "bg-orange-600 hover:bg-orange-700 text-white"
                      : ""
                  }
                  onClick={() => setConverterMode("purchase")}
                >
                  Purchase Costing
                </Button>
                <Button
                  size="sm"
                  variant={converterMode === "adjustments" ? "default" : "outline"}
                  className={
                    converterMode === "adjustments"
                      ? "bg-orange-600 hover:bg-orange-700 text-white"
                      : ""
                  }
                  onClick={() => setConverterMode("adjustments")}
                >
                  Recipe Adjustments
                </Button>
              </div>
            </div>

            {converterMode === "purchase" ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Conversion Input</CardTitle>
                    <CardDescription>
                      Purchase price is the total paid for the purchase quantity
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="ingredient">Ingredient Name</Label>
                      <Input
                        id="ingredient"
                        value={ingredientName}
                        onChange={(e) => {
                          setIngredientName(e.target.value);
                          setPurchaseResult(null);
                        }}
                        list="ingredients"
                        placeholder="e.g., flour"
                      />
                      <datalist id="ingredients">
                        {COMMON_INGREDIENTS.map((ingredient) => (
                          <option key={ingredient} value={ingredient} />
                        ))}
                      </datalist>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="purchase-qty">Purchase Quantity</Label>
                        <Input
                          id="purchase-qty"
                          type="number"
                          step="any"
                          value={purchaseQuantity}
                          onChange={(e) => {
                            setPurchaseQuantity(e.target.value);
                            setPurchaseResult(null);
                          }}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Purchase Unit</Label>
                        <Select
                          value={purchaseUnit}
                          onValueChange={(v) => {
                            setPurchaseUnit(v);
                            setPurchaseResult(null);
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select unit" />
                          </SelectTrigger>
                          <SelectContent>
                            {COMMON_UNITS.map((unit) => (
                              <SelectItem key={unit.value} value={unit.value}>
                                {unit.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="purchase-price">Purchase Price (NZD total)</Label>
                      <Input
                        id="purchase-price"
                        type="number"
                        step="any"
                        value={purchasePrice}
                        onChange={(e) => {
                          setPurchasePrice(e.target.value);
                          setPurchaseResult(null);
                        }}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="target-qty">Target Quantity</Label>
                        <Input
                          id="target-qty"
                          type="number"
                          step="any"
                          value={targetQuantity}
                          onChange={(e) => {
                            setTargetQuantity(e.target.value);
                            setPurchaseResult(null);
                          }}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label>Target Unit</Label>
                        <Select
                          value={targetUnit}
                          onValueChange={(v) => {
                            setTargetUnit(v);
                            setPurchaseResult(null);
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select unit" />
                          </SelectTrigger>
                          <SelectContent>
                            {COMMON_UNITS.map((unit) => (
                              <SelectItem key={unit.value} value={unit.value}>
                                {unit.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {purchaseNeedsFactor && (
                      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                        <Label>Ingredient factor (required)</Label>
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            type="number"
                            step="any"
                            placeholder="e.g. 125"
                            value={factorRaw}
                            onChange={(e) => {
                              setFactorRaw(e.target.value);
                              setPurchaseResult(null);
                            }}
                          />
                          <Select
                            value={factorBasis}
                            onValueChange={(v) =>
                              setFactorBasis(v as ConversionFactorInput["basis"])
                            }
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="g_per_cup">g per cup</SelectItem>
                              <SelectItem value="g_per_ml">g per ml</SelectItem>
                              <SelectItem value="g_per_each">g per each</SelectItem>
                              <SelectItem value="ml_per_each">ml per each</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Cup definition: {CUP_DEFINITION_LABEL}
                        </p>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={runPurchaseCalculate}
                        className="flex-1 bg-orange-600 hover:bg-orange-700 text-white"
                      >
                        Calculate
                      </Button>
                      <Button variant="outline" onClick={runExample}>
                        Example
                      </Button>
                      <Button variant="outline" onClick={clearPurchase}>
                        Clear
                      </Button>
                    </div>

                    <Button
                      variant="secondary"
                      disabled={!handoffPreview}
                      onClick={sendToYield}
                      className="w-full"
                    >
                      Use in Yield Calculator
                    </Button>
                    {!handoffPreview && (
                      <p className="text-xs text-muted-foreground">
                        Handoff needs a purchase weight (or a factor that resolves to
                        weight) and a valid purchase cost. Target conversion can still
                        be blocked separately.
                      </p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Conversion Results</CardTitle>
                    <CardDescription>
                      Full precision during calculation; currency rounded for display
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {!purchaseResult ? (
                      <div className="text-center text-muted-foreground py-8">
                        Enter purchase details to see results
                      </div>
                    ) : "error" in purchaseResult ? (
                      <Alert variant="destructive">
                        <AlertDescription>
                          {purchaseResult.error}
                          {purchaseResult.suggestion && (
                            <div className="mt-2 text-sm">{purchaseResult.suggestion}</div>
                          )}
                        </AlertDescription>
                      </Alert>
                    ) : (
                      <div className="space-y-4">
                        <div className="grid grid-cols-2 gap-4">
                          <div className="text-center p-4 bg-muted rounded-lg">
                            <div className="text-2xl font-bold text-primary">
                              {formatNZCurrency(purchaseResult.targetPrice)}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              Cost for {purchaseResult.targetQuantity}{" "}
                              {purchaseResult.targetUnit}
                            </div>
                          </div>
                          <div className="text-center p-4 bg-muted rounded-lg">
                            <div className="text-lg font-bold text-primary break-words">
                              {formatUnitPrice(
                                purchaseResult.unitPriceDisplay.amount,
                                purchaseResult.unitPriceDisplay.perUnit
                              )}
                            </div>
                            <div className="text-sm text-muted-foreground">
                              Useful unit price
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between gap-2">
                            <span className="font-medium">Conversion summary</span>
                            <Badge variant="secondary" className="whitespace-normal text-right">
                              {purchaseResult.conversionSummary}
                            </Badge>
                          </div>
                          {purchaseResult.factorUsed && (
                            <div className="flex justify-between gap-2">
                              <span className="font-medium">
                                {purchaseResult.factorUsed.label}
                              </span>
                              <Badge variant="outline">
                                {purchaseResult.factorUsed.value}{" "}
                                {purchaseResult.factorUsed.unit}
                              </Badge>
                            </div>
                          )}
                          <div className="text-muted-foreground">
                            Price per {purchaseResult.baseUnit}:{" "}
                            {formatUnitPrice(
                              purchaseResult.pricePerBaseUnit,
                              purchaseResult.baseUnit
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2 items-center justify-between">
                  <div className="flex gap-2">
                    {(
                      [
                        ["convert", "Convert quantity"],
                        ["scale", "Scale recipe"],
                        ["ratio", "Adjust ratio"],
                      ] as const
                    ).map(([id, label]) => (
                      <Button
                        key={id}
                        size="sm"
                        variant={adjustWorkflow === id ? "default" : "outline"}
                        className={
                          adjustWorkflow === id
                            ? "bg-orange-600 hover:bg-orange-700 text-white"
                            : ""
                        }
                        onClick={() => setAdjustWorkflow(id)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                  <Button variant="outline" size="sm" onClick={clearAdjustments}>
                    Clear Recipe Adjustments
                  </Button>
                </div>

                {adjustWorkflow === "convert" && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                      <CardHeader>
                        <CardTitle>Convert ingredient quantity</CardTitle>
                        <CardDescription>No purchase price required</CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <Input
                          placeholder="Ingredient (optional, for factor suggestions)"
                          value={adjIngredient}
                          onChange={(e) => setAdjIngredient(e.target.value)}
                        />
                        <div className="grid grid-cols-3 gap-2">
                          <Input
                            type="number"
                            step="any"
                            placeholder="Qty"
                            value={adjQty}
                            onChange={(e) => setAdjQty(e.target.value)}
                          />
                          <Select value={adjFromUnit} onValueChange={setAdjFromUnit}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {COMMON_UNITS.map((u) => (
                                <SelectItem key={u.value} value={u.value}>
                                  {u.value}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Select value={adjToUnit} onValueChange={setAdjToUnit}>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {COMMON_UNITS.map((u) => (
                                <SelectItem key={u.value} value={u.value}>
                                  {u.value}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        {needsFactor(adjFromUnit, adjToUnit) && (
                          <div className="grid grid-cols-2 gap-2">
                            <Input
                              type="number"
                              step="any"
                              placeholder="Factor"
                              value={adjFactorRaw}
                              onChange={(e) => setAdjFactorRaw(e.target.value)}
                            />
                            <Select
                              value={adjFactorBasis}
                              onValueChange={(v) =>
                                setAdjFactorBasis(v as ConversionFactorInput["basis"])
                              }
                            >
                              <SelectTrigger>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="g_per_cup">g/cup</SelectItem>
                                <SelectItem value="g_per_ml">g/ml</SelectItem>
                                <SelectItem value="g_per_each">g/each</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        <Button
                          className="w-full bg-orange-600 hover:bg-orange-700 text-white"
                          onClick={runAdjConvert}
                        >
                          Convert
                        </Button>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader>
                        <CardTitle>Result</CardTitle>
                      </CardHeader>
                      <CardContent>
                        {!adjConvertResult ? (
                          <p className="text-muted-foreground text-sm">No conversion yet</p>
                        ) : "error" in adjConvertResult ? (
                          <Alert variant="destructive">
                            <AlertDescription>{adjConvertResult.error}</AlertDescription>
                          </Alert>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-2xl font-bold">
                              {adjConvertResult.quantity} {adjConvertResult.unit}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {adjConvertResult.conversionSummary}
                            </p>
                            {adjConvertResult.factorUsed && (
                              <Badge variant="outline">
                                {adjConvertResult.factorUsed.value}{" "}
                                {adjConvertResult.factorUsed.unit}
                              </Badge>
                            )}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                )}

                {adjustWorkflow === "scale" && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                      <CardHeader>
                        <CardTitle>Scale recipe</CardTitle>
                        <CardDescription>
                          Scale by servings or compatible batch sizes. One ingredient per
                          line: name,quantity,unit — leave saved recipes untouched
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={scaleBasis === "servings" ? "default" : "outline"}
                            className={
                              scaleBasis === "servings"
                                ? "bg-orange-600 hover:bg-orange-700 text-white"
                                : ""
                            }
                            onClick={() => setScaleBasis("servings")}
                          >
                            By servings
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={scaleBasis === "batch" ? "default" : "outline"}
                            className={
                              scaleBasis === "batch"
                                ? "bg-orange-600 hover:bg-orange-700 text-white"
                                : ""
                            }
                            onClick={() => setScaleBasis("batch")}
                          >
                            By batch size
                          </Button>
                        </div>
                        {scaleBasis === "servings" ? (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label>Original servings</Label>
                              <Input
                                type="number"
                                value={origServings}
                                onChange={(e) => setOrigServings(e.target.value)}
                              />
                            </div>
                            <div>
                              <Label>Target servings</Label>
                              <Input
                                type="number"
                                value={targetServings}
                                onChange={(e) => setTargetServings(e.target.value)}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label>Original batch</Label>
                              <div className="flex gap-2">
                                <Input
                                  type="number"
                                  step="any"
                                  value={origBatchQty}
                                  onChange={(e) => setOrigBatchQty(e.target.value)}
                                />
                                <Select
                                  value={origBatchUnit}
                                  onValueChange={setOrigBatchUnit}
                                >
                                  <SelectTrigger className="w-24">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {COMMON_UNITS.filter((u) =>
                                      ["kg", "g", "lb", "oz", "L", "ml", "cup"].includes(
                                        u.value
                                      )
                                    ).map((u) => (
                                      <SelectItem key={u.value} value={u.value}>
                                        {u.value}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                            <div>
                              <Label>Target batch</Label>
                              <div className="flex gap-2">
                                <Input
                                  type="number"
                                  step="any"
                                  value={targetBatchQty}
                                  onChange={(e) => setTargetBatchQty(e.target.value)}
                                />
                                <Select
                                  value={targetBatchUnit}
                                  onValueChange={setTargetBatchUnit}
                                >
                                  <SelectTrigger className="w-24">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {COMMON_UNITS.filter((u) =>
                                      ["kg", "g", "lb", "oz", "L", "ml", "cup"].includes(
                                        u.value
                                      )
                                    ).map((u) => (
                                      <SelectItem key={u.value} value={u.value}>
                                        {u.value}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            </div>
                          </div>
                        )}
                        <textarea
                          className="w-full min-h-[120px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                          value={scaleLines}
                          onChange={(e) => setScaleLines(e.target.value)}
                        />
                        <Button
                          className="w-full bg-orange-600 hover:bg-orange-700 text-white"
                          onClick={runScale}
                        >
                          Scale
                        </Button>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader>
                        <CardTitle>Scaled quantities</CardTitle>
                      </CardHeader>
                      <CardContent>
                        {!scaleResult ? (
                          <p className="text-sm text-muted-foreground">No scale yet</p>
                        ) : "error" in scaleResult ? (
                          <Alert variant="destructive">
                            <AlertDescription>{scaleResult.error}</AlertDescription>
                          </Alert>
                        ) : (
                          <div className="space-y-2 text-sm">
                            <p>
                              Multiplier: <strong>{scaleResult.multiplier}</strong>
                            </p>
                            <ul className="space-y-1">
                              {scaleResult.lines.map((line, idx) => (
                                <li key={idx} className="flex justify-between gap-2 border-b py-1">
                                  <span>{line.name}</span>
                                  <span>
                                    {line.quantity} {line.unit} →{" "}
                                    <strong>
                                      {line.scaled} {line.unit}
                                    </strong>
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <p className="text-xs text-muted-foreground">
                              Fractional whole items (e.g. 7.5 eggs) are left for the chef
                              to round.
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                )}

                {adjustWorkflow === "ratio" && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card>
                      <CardHeader>
                        <CardTitle>Parts ratio</CardTitle>
                        <CardDescription>
                          Example: 3 parts oil to 1 part vinegar (volume basis)
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <Label>Oil parts</Label>
                            <Input
                              type="number"
                              value={ratioOil}
                              onChange={(e) => setRatioOil(e.target.value)}
                            />
                          </div>
                          <div>
                            <Label>Vinegar parts</Label>
                            <Input
                              type="number"
                              value={ratioVinegar}
                              onChange={(e) => setRatioVinegar(e.target.value)}
                            />
                          </div>
                        </div>
                        <Select
                          value={ratioMode}
                          onValueChange={(v) => setRatioMode(v as "total" | "known")}
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="total">From target total</SelectItem>
                            <SelectItem value="known">From known ingredient amount</SelectItem>
                          </SelectContent>
                        </Select>
                        {ratioMode === "total" ? (
                          <div>
                            <Label>Target total ({ratioUnit})</Label>
                            <Input
                              type="number"
                              value={ratioTotal}
                              onChange={(e) => setRatioTotal(e.target.value)}
                            />
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label>Known ingredient</Label>
                              <Select value={ratioKnownName} onValueChange={setRatioKnownName}>
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="oil">oil</SelectItem>
                                  <SelectItem value="vinegar">vinegar</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <Label>Known amount ({ratioUnit})</Label>
                              <Input
                                type="number"
                                value={ratioKnownAmount}
                                onChange={(e) => setRatioKnownAmount(e.target.value)}
                              />
                            </div>
                          </div>
                        )}
                        <Button
                          className="w-full bg-orange-600 hover:bg-orange-700 text-white"
                          onClick={runRatio}
                        >
                          Calculate ratio
                        </Button>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader>
                        <CardTitle>Ratio result</CardTitle>
                      </CardHeader>
                      <CardContent>
                        {!ratioResult ? (
                          <p className="text-sm text-muted-foreground">No ratio yet</p>
                        ) : "error" in ratioResult ? (
                          <Alert variant="destructive">
                            <AlertDescription>{ratioResult.error}</AlertDescription>
                          </Alert>
                        ) : (
                          <div className="space-y-2 text-sm">
                            <Badge variant="secondary">
                              Basis: {ratioResult.basis} ({ratioResult.basisUnit})
                            </Badge>
                            <ul className="space-y-1">
                              {ratioResult.amounts.map((a) => (
                                <li key={a.name} className="flex justify-between">
                                  <span>
                                    {a.name} ({a.parts} parts)
                                  </span>
                                  <strong>
                                    {a.amount} {a.unit}
                                  </strong>
                                </li>
                              ))}
                            </ul>
                            <p>
                              Total: {ratioResult.total} {ratioResult.basisUnit}
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
