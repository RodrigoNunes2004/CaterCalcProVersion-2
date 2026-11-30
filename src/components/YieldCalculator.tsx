import React, { useState } from "react";
import {
  Scale,
  TrendingUp,
  Percent,
  Calculator,
  Layers,
  Sparkles,
  Info,
  CheckCircle2,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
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
import { formatNZCurrency } from "@/lib/gstCalculation";

interface YieldPreset {
  name: string;
  category: string;
  defaultYield: number;
  typicalLoss: string;
  defaultAPCost: number;
}

const PRESETS: YieldPreset[] = [
  {
    name: "Beef Tenderloin / Eye Fillet",
    category: "Butchery",
    defaultYield: 80,
    typicalLoss: "Silver skin, fat cap, and chain meat removal",
    defaultAPCost: 48.0,
  },
  {
    name: "Whole King Salmon (Filleted)",
    category: "Seafood",
    defaultYield: 68,
    typicalLoss: "Head, spine, collar, and pin-bone removal",
    defaultAPCost: 32.5,
  },
  {
    name: "Bone-in Chicken Thighs",
    category: "Poultry",
    defaultYield: 67,
    typicalLoss: "Bone out, skin removal, excess fat trimming",
    defaultAPCost: 14.5,
  },
  {
    name: "Broccoli & Cauliflower Florets",
    category: "Produce",
    defaultYield: 68,
    typicalLoss: "Heavy woody stalks and leaf base removal",
    defaultAPCost: 5.5,
  },
  {
    name: "Agria Potatoes (Peeled)",
    category: "Produce",
    defaultYield: 82,
    typicalLoss: "Peeling and eye excision shrinkage",
    defaultAPCost: 3.2,
  },
  {
    name: "Fresh Herbs (Picked Leaves)",
    category: "Produce",
    defaultYield: 52,
    typicalLoss: "Thick bitter stems and yellow leaf discard",
    defaultAPCost: 28.0,
  },
  {
    name: "Veal Demi-Glace Reduction",
    category: "Stocks",
    defaultYield: 25,
    typicalLoss: "Long culinary simmer & moisture evaporation",
    defaultAPCost: 18.0,
  },
];

export default function YieldCalculator() {
  const [selectedPreset, setSelectedPreset] = useState<YieldPreset>(PRESETS[0]);
  const [apWeight, setApWeight] = useState<number>(10.0); // 10 kg As Purchased
  const [yieldPercent, setYieldPercent] = useState<number>(PRESETS[0].defaultYield);
  const [apCostPerKg, setApCostPerKg] = useState<number>(PRESETS[0].defaultAPCost);
  const [portionSizeGrams, setPortionSizeGrams] = useState<number>(200);

  // Calculations
  const epWeight = (apWeight * (yieldPercent / 100));
  const wasteWeight = apWeight - epWeight;
  const wastePercent = 100 - yieldPercent;
  const totalApCost = apWeight * apCostPerKg;
  const trueCostPerEpKg = epWeight > 0 ? totalApCost / epWeight : 0;
  const costDriftFactor = apCostPerKg > 0 ? (trueCostPerEpKg / apCostPerKg - 1) * 100 : 0;

  // Portion Calculations
  const portionCost = (portionSizeGrams / 1000) * trueCostPerEpKg;
  const rawPortionCost = (portionSizeGrams / 1000) * apCostPerKg;
  const underchargePerPortion = portionCost - rawPortionCost;

  const handleSelectPreset = (preset: YieldPreset) => {
    setSelectedPreset(preset);
    setYieldPercent(preset.defaultYield);
    setApCostPerKg(preset.defaultAPCost);
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white border border-stone-200 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
              <Scale className="h-3 w-3" />
              Culinary Yield Engineering
            </span>
            <span className="text-xs text-stone-400">AP (As Purchased) vs. EP (Edible Portion)</span>
          </div>
          <h2 className="text-2xl font-bold text-stone-900 tracking-tight">
            Ingredient Yield & Transformation Loss Calculator
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 mt-1 max-w-2xl">
            Never undercharge on high-ticket proteins and produce. Calculate true edible recipe costs after trimming, filleting, peeling, and thermal reduction shrinkage.
          </p>
        </div>

        <Badge variant="outline" className="text-xs text-stone-700 bg-stone-50 border-stone-300 py-1.5 px-3 self-start md:self-auto">
          EP True Cost = AP Cost &divide; Yield %
        </Badge>
      </div>

      {/* Culinary Presets Bar */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        <span className="text-xs font-bold text-stone-500 uppercase tracking-wider shrink-0">
          Kitchen Presets:
        </span>
        {PRESETS.map((preset, idx) => (
          <button
            key={idx}
            onClick={() => handleSelectPreset(preset)}
            className={`text-xs px-3 py-1.5 rounded-lg border font-medium transition-all shrink-0 ${
              selectedPreset.name === preset.name
                ? "bg-orange-600 text-white border-orange-600 shadow-xs"
                : "bg-white text-stone-700 border-stone-200 hover:border-stone-300"
            }`}
          >
            {preset.name} ({preset.defaultYield}%)
          </button>
        ))}
      </div>

      {/* Main Grid: Parameters vs True Cost Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Input Parameters (6 cols) */}
        <div className="lg:col-span-6 space-y-4">
          <Card className="border-stone-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Batch & Yield Parameters</CardTitle>
              <CardDescription className="text-xs">
                {selectedPreset.typicalLoss}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs font-semibold">Raw Weight (AP - As Purchased)</Label>
                  <div className="relative mt-1">
                    <Input
                      type="number"
                      step="0.1"
                      min="0.1"
                      value={apWeight}
                      onChange={(e) => setApWeight(Number(e.target.value) || 0)}
                      className="pr-10"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-medium">kg</span>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Supplier Raw Cost per kg</Label>
                  <div className="relative mt-1">
                    <span className="absolute left-3 top-2.5 text-xs text-stone-400 font-medium">$</span>
                    <Input
                      type="number"
                      step="0.5"
                      min="0"
                      value={apCostPerKg}
                      onChange={(e) => setApCostPerKg(Number(e.target.value) || 0)}
                      className="pl-7"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center">
                    <Label className="text-xs font-semibold">Yield Factor (EP %)</Label>
                    <span className="text-xs font-black text-orange-600">{yieldPercent}%</span>
                  </div>
                  <input
                    type="range"
                    min="15"
                    max="100"
                    step="1"
                    value={yieldPercent}
                    onChange={(e) => setYieldPercent(Number(e.target.value))}
                    className="w-full mt-2 h-2 bg-stone-200 rounded-lg appearance-none cursor-pointer accent-orange-600"
                  />
                  <div className="flex justify-between text-[10px] text-stone-400 mt-1">
                    <span>15% (Heavy Reduction)</span>
                    <span>70% (Filleted Fish)</span>
                    <span>100% (No Waste)</span>
                  </div>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Target Plated Portion Size</Label>
                  <div className="relative mt-1">
                    <Input
                      type="number"
                      step="10"
                      min="10"
                      value={portionSizeGrams}
                      onChange={(e) => setPortionSizeGrams(Number(e.target.value) || 0)}
                      className="pr-12"
                    />
                    <span className="absolute right-3 top-2.5 text-xs text-stone-400 font-medium">grams</span>
                  </div>
                </div>
              </div>

              {/* Transformation Breakdown Pill */}
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs space-y-2">
                <div className="font-semibold text-stone-900">Transformation Summary:</div>
                <div className="grid grid-cols-2 gap-2 text-stone-600">
                  <div>
                    Usable Edible Portion (EP): <strong className="text-stone-900">{epWeight.toFixed(2)} kg</strong>
                  </div>
                  <div>
                    Trimming / Moisture Loss: <strong className="text-rose-700">{wasteWeight.toFixed(2)} kg ({wastePercent}%)</strong>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Output True Cost Display (6 cols) */}
        <div className="lg:col-span-6 space-y-4">
          <Card className="border-orange-200 bg-gradient-to-b from-orange-50/40 to-white">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg text-orange-950">True Cost Impact</CardTitle>
                <Badge className="bg-orange-600 text-white text-xs">
                  +{costDriftFactor.toFixed(1)}% True Cost Increase
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Actual cost per edible kilogram after accounting for transformation loss
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs">
                  <span className="text-[11px] text-stone-500 uppercase font-semibold block">
                    Raw Invoiced Cost
                  </span>
                  <span className="text-xl font-bold text-stone-700 mt-1 block">
                    {formatNZCurrency(apCostPerKg)} / kg
                  </span>
                  <span className="text-[10px] text-stone-400">Paid to distributor</span>
                </div>

                <div className="bg-white p-4 rounded-xl border-2 border-orange-500 shadow-xs">
                  <span className="text-[11px] text-orange-700 uppercase font-bold block">
                    True Edible Cost (EP)
                  </span>
                  <span className="text-2xl font-black text-orange-600 mt-0.5 block">
                    {formatNZCurrency(trueCostPerEpKg)} / kg
                  </span>
                  <span className="text-[10px] text-stone-500">What recipes MUST budget</span>
                </div>
              </div>

              {/* Single Portion Analysis */}
              <div className="p-4 rounded-xl bg-white border border-stone-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-stone-900">
                  <span>Plated Portion Cost ({portionSizeGrams}g portion):</span>
                  <span className="text-base font-black text-stone-900">
                    {formatNZCurrency(portionCost)}
                  </span>
                </div>

                <div className="text-xs text-stone-500 space-y-1">
                  <div className="flex justify-between">
                    <span>Apparent Cost (without yield loss):</span>
                    <span className="line-through">{formatNZCurrency(rawPortionCost)}</span>
                  </div>
                  <div className="flex justify-between font-medium text-rose-700">
                    <span>Hidden Undercharge per Plate:</span>
                    <span>+{formatNZCurrency(underchargePerPortion)}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs font-medium text-stone-700">
                  <span>Impact on 150-Guest Banquet:</span>
                  <strong className="text-rose-700 font-bold">
                    +{formatNZCurrency(underchargePerPortion * 150)} unbudgeted loss
                  </strong>
                </div>
              </div>

              {/* Action */}
              <p className="text-xs text-stone-500 text-center">
                Use these calculated True EP Costs when building recipes to safeguard banquet profit margins.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
