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
import {
  avtStatusDot,
  avtVarianceClass,
  opsBanner,
  opsIcon,
  opsIconSm,
  opsOutlineButton,
  opsPrimaryButton,
  opsTableHead,
  opsTableScroll,
  signedVarianceClass,
} from "@/lib/operationsUi";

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
    { label: "Over-portioning on Plate", percent: 42, amount: totalVariance * 0.42, color: "bg-amber-800 dark:bg-amber-200" },
    { label: "Trimming & EP/AP Yield Shrinkage", percent: 34, amount: totalVariance * 0.34, color: "bg-orange-700" },
    { label: "Station Spoilage & Shelf-Life", percent: 16, amount: totalVariance * 0.16, color: "bg-rose-700 dark:bg-rose-300" },
    { label: "Unrecorded Line Tastings / Samples", percent: 8, amount: totalVariance * 0.08, color: "bg-foreground" },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner / Competitive Overview */}
      <div className={opsBanner}>
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border border-border bg-muted text-foreground">
              <Scale className="h-3 w-3" aria-hidden />
              Signature Variance Analysis
            </span>
            <span className="text-xs text-muted-foreground">Actual vs. Theoretical (AvT)</span>
          </div>
          <h2 className="text-2xl font-bold text-foreground tracking-tight">
            Kitchen Food Cost Variance Engine
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-xl">
            Compare what your food <strong>should</strong> have cost according to standardized banquet recipes against what was <strong>actually</strong> consumed from pantry stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant={period === "last_event" ? "default" : "outline"}
            className={period === "last_event" ? opsPrimaryButton : opsOutlineButton}
            onClick={() => setPeriod("last_event")}
          >
            Last Event
          </Button>
          <Button
            size="sm"
            variant={period === "month" ? "default" : "outline"}
            className={period === "month" ? opsPrimaryButton : opsOutlineButton}
            onClick={() => setPeriod("month")}
          >
            This Month
          </Button>
          <Button
            size="sm"
            variant={period === "quarter" ? "default" : "outline"}
            className={period === "quarter" ? opsPrimaryButton : opsOutlineButton}
            onClick={() => setPeriod("quarter")}
          >
            Quarterly
          </Button>
        </div>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Theoretical Cost */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Theoretical (Ideal) Cost</CardDescription>
            <CardTitle className="text-2xl font-extrabold text-foreground">
              {formatNZCurrency(totalTheoretical)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Calculated from recipe specs & scaled guest covers
          </CardContent>
        </Card>

        {/* KPI 2: Actual Depletion Cost */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Actual Depleted Cost</CardDescription>
            <CardTitle className="text-2xl font-extrabold text-foreground">
              {formatNZCurrency(totalActual)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            Recorded via pantry movement & supplier invoices
          </CardContent>
        </Card>

        {/* KPI 3: Dollar & % Variance */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="text-xs font-medium">Food Cost Variance</CardDescription>
              <Badge variant="outline" className={avtVarianceClass(variancePercent)}>
                +{variancePercent.toFixed(1)}% Gap
              </Badge>
            </div>
            <CardTitle className={`text-2xl font-extrabold ${signedVarianceClass(totalVariance)}`}>
              +{formatNZCurrency(totalVariance)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-foreground">
            Shrinkage, over-portioning & transformation loss
          </CardContent>
        </Card>

        {/* KPI 4: Kitchen Efficiency Rating */}
        <Card className="border-border bg-card">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription className="text-xs font-medium">Kitchen Yield Efficiency</CardDescription>
              <CheckCircle2 className={`${opsIconSm} ${efficiencyIndex >= 95 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-800 dark:text-amber-200"}`} aria-hidden />
            </div>
            <CardTitle className={`text-2xl font-extrabold ${efficiencyIndex >= 95 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-800 dark:text-amber-200"}`}>
              {efficiencyIndex.toFixed(1)}%
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            <Progress value={efficiencyIndex} className="h-1.5" />
            <span className="text-[11px] text-muted-foreground block pt-1">
              Benchmark target: &ge; 95.0%
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Variance Attribution & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Category Breakdown Table */}
        <div className="lg:col-span-2 space-y-4">
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-lg">Category Variance Analysis</CardTitle>
                  <CardDescription className="text-xs">
                    Pinpoint exactly which station or ingredient family is driving cost drift
                  </CardDescription>
                </div>
                <Badge variant="outline" className="text-xs text-foreground">
                  {categories.length} Categories Monitored
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className={opsTableScroll}>
                <table className="w-full text-xs sm:text-sm text-left">
                  <thead className={opsTableHead}>
                    <tr>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3 text-right">Ideal Cost</th>
                      <th className="py-2.5 px-3 text-right">Actual Cost</th>
                      <th className="py-2.5 px-3 text-right">Variance</th>
                      <th className="py-2.5 px-3">Primary Root Cause</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {categories.map((c, i) => (
                      <tr key={i} className="hover:bg-muted/40 transition-colors">
                        <td className="py-3 px-3 font-semibold text-foreground">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden
                              className={`h-2 w-2 rounded-full ${avtStatusDot(c.status)}`}
                            />
                            {c.category}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right text-foreground font-mono">
                          {formatNZCurrency(c.theoreticalCost)}
                        </td>
                        <td className="py-3 px-3 text-right text-foreground font-mono font-medium">
                          {formatNZCurrency(c.actualCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          <span
                            className={avtVarianceClass(c.variancePercent)}
                          >
                            +{formatNZCurrency(c.variance)} ({c.variancePercent.toFixed(1)}%)
                          </span>
                        </td>
                        <td className="py-3 px-3 text-xs text-muted-foreground max-w-xs">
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
          <Card className="border-border bg-card">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <PieChartIcon className={opsIcon} aria-hidden />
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
                    <span className="font-medium text-foreground">{item.label}</span>
                    <span className="font-semibold text-foreground">
                      {formatNZCurrency(item.amount)} ({item.percent}%)
                    </span>
                  </div>
                  <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color}`}
                      style={{ width: `${item.percent}%` }}
                    />
                  </div>
                </div>
              ))}

              {/* Chef Recommendation Box */}
              <div className="mt-4 p-3.5 rounded-xl bg-muted border border-border text-xs text-foreground space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <Sparkles className="h-4 w-4 text-foreground" aria-hidden />
                  AI Kitchen Recommendation
                </div>
                <p className="leading-relaxed text-foreground">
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
