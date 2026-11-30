import React, { useState } from "react";
import {
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  PieChart as PieChartIcon,
  DollarSign,
  ArrowRight,
  Info,
  Layers,
  Sparkles,
  Scale,
  RefreshCw,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { formatNZCurrency } from "@/lib/gstCalculation";

interface AvTCategory {
  category: string;
  theoreticalCost: number;
  actualCost: number;
  variance: number;
  variancePercent: number;
  primaryCause: string;
  status: "optimal" | "warning" | "alert";
}

export default function ActualVsTheoreticalCost() {
  const [period, setPeriod] = useState<"last_event" | "month" | "quarter">("month");

  // Realistic catering AvT benchmark data based on standard kitchen operations
  const categories: AvTCategory[] = [
    {
      category: "Proteins & Butchery",
      theoreticalCost: 4850,
      actualCost: 5190,
      variance: 340,
      variancePercent: 7.01,
      primaryCause: "Trim loss on beef tenderloin & line over-portioning (+25g/plate)",
      status: "warning",
    },
    {
      category: "Seafood & Shellfish",
      theoreticalCost: 2650,
      actualCost: 2790,
      variance: 140,
      variancePercent: 5.28,
      primaryCause: "Thawing drip loss & delicate portion breakage during banquet plating",
      status: "warning",
    },
    {
      category: "Dairy & Specialty Cheeses",
      theoreticalCost: 1420,
      actualCost: 1445,
      variance: 25,
      variancePercent: 1.76,
      primaryCause: "Minimal waste; butter & cream usage well aligned with sub-recipes",
      status: "optimal",
    },
    {
      category: "Produce & Herbs",
      theoreticalCost: 1890,
      actualCost: 2110,
      variance: 220,
      variancePercent: 11.64,
      primaryCause: "Root vegetable peeling yield (18% loss) and delicate herb wilting",
      status: "alert",
    },
    {
      category: "Dry Pantry, Oils & Flours",
      theoreticalCost: 1180,
      actualCost: 1205,
      variance: 25,
      variancePercent: 2.12,
      primaryCause: "Standard measuring tolerance and seasoning waste",
      status: "optimal",
    },
  ];

  const totalTheoretical = categories.reduce((sum, c) => sum + c.theoreticalCost, 0);
  const totalActual = categories.reduce((sum, c) => sum + c.actualCost, 0);
  const totalVariance = totalActual - totalTheoretical;
  const variancePercent = (totalVariance / totalTheoretical) * 100;
  const efficiencyIndex = Math.max(0, Math.min(100, 100 - variancePercent));

  // Attribution breakdown of variance
  const varianceAttribution = [
    { label: "Over-portioning on Plate", percent: 42, amount: totalVariance * 0.42, color: "bg-amber-500" },
    { label: "Trimming & EP/AP Yield Shrinkage", percent: 34, amount: totalVariance * 0.34, color: "bg-orange-500" },
    { label: "Station Spoilage & Shelf-Life", percent: 16, amount: totalVariance * 0.16, color: "bg-rose-500" },
    { label: "Unrecorded Line Tastings / Samples", percent: 8, amount: totalVariance * 0.08, color: "bg-blue-500" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner / Competitive Overview */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-stone-900 to-stone-800 text-white p-6 rounded-2xl shadow-sm border border-stone-700">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-500/20 text-orange-400 border border-orange-500/30">
              <Scale className="h-3 w-3" />
              Signature Variance Analysis
            </span>
            <span className="text-xs text-stone-400">Actual vs. Theoretical (AvT)</span>
          </div>
          <h2 className="text-2xl font-bold text-white tracking-tight">
            Kitchen Food Cost Variance Engine
          </h2>
          <p className="text-xs sm:text-sm text-stone-300 mt-1 max-w-xl">
            Compare what your food <strong>should</strong> have cost according to standardized banquet recipes against what was <strong>actually</strong> consumed from pantry stock.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant={period === "last_event" ? "default" : "outline"}
            className={period === "last_event" ? "bg-orange-600 hover:bg-orange-700 text-white" : "text-stone-300 border-stone-700 hover:bg-stone-800"}
            onClick={() => setPeriod("last_event")}
          >
            Last Event
          </Button>
          <Button
            size="sm"
            variant={period === "month" ? "default" : "outline"}
            className={period === "month" ? "bg-orange-600 hover:bg-orange-700 text-white" : "text-stone-300 border-stone-700 hover:bg-stone-800"}
            onClick={() => setPeriod("month")}
          >
            This Month
          </Button>
          <Button
            size="sm"
            variant={period === "quarter" ? "default" : "outline"}
            className={period === "quarter" ? "bg-orange-600 hover:bg-orange-700 text-white" : "text-stone-300 border-stone-700 hover:bg-stone-800"}
            onClick={() => setPeriod("quarter")}
          >
            Quarterly
          </Button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Theoretical Cost */}
        <Card className="border-stone-200">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Theoretical (Ideal) Cost</CardDescription>
            <CardTitle className="text-2xl font-extrabold text-stone-900">
              {formatNZCurrency(totalTheoretical)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-stone-500">
            Calculated from recipe specs & scaled guest covers
          </CardContent>
        </Card>

        {/* KPI 2: Actual Depletion Cost */}
        <Card className="border-stone-200">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Actual Depleted Cost</CardDescription>
            <CardTitle className="text-2xl font-extrabold text-stone-900">
              {formatNZCurrency(totalActual)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-stone-500">
            Recorded via pantry movement & supplier invoices
          </CardContent>
        </Card>

        {/* KPI 3: Dollar & % Variance */}
        <Card className={variancePercent > 5 ? "border-amber-300 bg-amber-50/20" : "border-stone-200"}>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription className="text-xs font-medium">Food Cost Variance</CardDescription>
              <Badge variant="outline" className={variancePercent > 5 ? "border-amber-400 text-amber-800 bg-amber-100" : "border-emerald-400 text-emerald-800"}>
                +{variancePercent.toFixed(1)}% Gap
              </Badge>
            </div>
            <CardTitle className="text-2xl font-extrabold text-amber-800">
              +{formatNZCurrency(totalVariance)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-stone-600">
            Shrinkage, over-portioning & transformation loss
          </CardContent>
        </Card>

        {/* KPI 4: Kitchen Efficiency Rating */}
        <Card className="border-stone-200">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription className="text-xs font-medium">Kitchen Yield Efficiency</CardDescription>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <CardTitle className="text-2xl font-extrabold text-emerald-700">
              {efficiencyIndex.toFixed(1)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <Progress value={efficiencyIndex} className="h-1.5" />
            <span className="text-[11px] text-stone-500 block pt-1">
              Benchmark target: &ge; 95.0%
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Variance Attribution & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Category Breakdown Table */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="border-stone-200">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg">Category Variance Analysis</CardTitle>
                  <CardDescription className="text-xs">
                    Pinpoint exactly which station or ingredient family is driving cost drift
                  </CardDescription>
                </div>
                <Badge variant="outline" className="text-xs text-stone-600">
                  {categories.length} Categories Monitored
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className="text-[11px] uppercase tracking-wider text-stone-500 bg-stone-50 border-b border-stone-200">
                    <tr>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3 text-right">Ideal Cost</th>
                      <th className="py-2.5 px-3 text-right">Actual Cost</th>
                      <th className="py-2.5 px-3 text-right">Variance</th>
                      <th className="py-2.5 px-3">Primary Root Cause</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {categories.map((c, i) => (
                      <tr key={i} className="hover:bg-stone-50/50 transition-colors">
                        <td className="py-3 px-3 font-semibold text-stone-900">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                c.status === "optimal"
                                  ? "bg-emerald-500"
                                  : c.status === "warning"
                                  ? "bg-amber-500"
                                  : "bg-rose-500"
                              }`}
                            />
                            {c.category}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right text-stone-600 font-mono">
                          {formatNZCurrency(c.theoreticalCost)}
                        </td>
                        <td className="py-3 px-3 text-right text-stone-900 font-mono font-medium">
                          {formatNZCurrency(c.actualCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          <span
                            className={
                              c.variancePercent > 7
                                ? "text-rose-700"
                                : c.variancePercent > 3
                                ? "text-amber-700"
                                : "text-emerald-700"
                            }
                          >
                            +{formatNZCurrency(c.variance)} ({c.variancePercent.toFixed(1)}%)
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-stone-500 max-w-xs">
                          {c.primaryCause}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Variance Root Cause Attribution */}
        <div className="space-y-4">
          <Card className="border-stone-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <PieChartIcon className="h-5 w-5 text-orange-600" />
                Root Cause Attribution
              </CardTitle>
              <CardDescription className="text-xs">
                Where is the ${totalVariance} variance occurring?
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {varianceAttribution.map((item, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-700">{item.label}</span>
                    <span className="font-semibold text-stone-900">
                      {formatNZCurrency(item.amount)} ({item.percent}%)
                    </span>
                  </div>
                  <div className="w-full bg-stone-100 h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color}`}
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                </div>
              ))}

              {/* Chef Recommendation Box */}
              <div className="mt-4 p-3.5 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-950 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-orange-900">
                  <Sparkles className="h-4 w-4 text-orange-600" />
                  AI Kitchen Recommendation
                </div>
                <p className="leading-relaxed text-stone-700">
                  Tighten portion control spoons for <strong>banquet carving stations</strong> and configure <strong>EP/AP Yield Factors</strong> on root vegetables to recover up to <strong>{formatNZCurrency(totalVariance * 0.72)}</strong> in monthly gross margin.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
