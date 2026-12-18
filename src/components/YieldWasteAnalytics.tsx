import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { formatNZCurrency } from "@/lib/gstCalculation";
import { fetchAnalyticsJson } from "@/lib/analyticsApi";

interface YieldWasteResponse {
  batches: Array<{
    id: string;
    ingredientName: string;
    preparationLabel: string | null;
    batchDate: string;
    purchasedWeightG: number;
    usableWeightG: number;
    yieldPercent: number;
    lossPercent: number;
    purchaseCost: number;
    costPerUsableKg: number | null;
  }>;
  aggregate: {
    totalPurchasedG: number;
    totalUsableG: number;
    totalPurchaseCost: number;
    aggregateYieldPercent: number | null;
    aggregateEdibleCostPerKg: number | null;
    currency: string | null;
    currencyMismatch: boolean;
  };
  note: string;
}

export default function YieldWasteAnalytics() {
  const [ingredient, setIngredient] = useState("");
  const [preparation, setPreparation] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const qs = new URLSearchParams();
  if (ingredient) qs.set("ingredient", ingredient);
  if (preparation) qs.set("preparation", preparation);
  if (startDate) qs.set("startDate", startDate);
  if (endDate) qs.set("endDate", endDate);

  const query = useQuery({
    queryKey: ["analytics-yield-waste", qs.toString()],
    queryFn: (): Promise<YieldWasteResponse> =>
      fetchAnalyticsJson(`/api/analytics/yield-waste?${qs.toString()}`),
  });

  const agg = query.data?.aggregate;

  return (
    <Card className="border-stone-200">
      <CardHeader>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <CardTitle className="text-lg">Yield & Waste</CardTitle>
            <CardDescription>
              Aggregates from saved <strong>measured</strong> yield batches only. Estimated
              records are excluded. Reflects history edits and deletions.
            </CardDescription>
          </div>
          <Badge variant="outline">Pro analytics</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <Label className="text-xs">Ingredient</Label>
            <Input
              value={ingredient}
              onChange={(e) => setIngredient(e.target.value)}
              placeholder="Filter"
            />
          </div>
          <div>
            <Label className="text-xs">Preparation</Label>
            <Input
              value={preparation}
              onChange={(e) => setPreparation(e.target.value)}
              placeholder="Filter"
            />
          </div>
          <div>
            <Label className="text-xs">Start date</Label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">End date</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </div>
        </div>

        {query.isLoading && (
          <p className="text-sm text-muted-foreground">Loading measured yield batches…</p>
        )}
        {query.isError && (
          <Alert variant="destructive">
            <AlertDescription>
              {(query.error as Error).message ||
                "Could not load yield analytics. Pro plan and billing access required."}
            </AlertDescription>
          </Alert>
        )}

        {agg && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground uppercase font-semibold">
                Aggregate yield
              </div>
              <div className="text-2xl font-bold">
                {agg.aggregateYieldPercent == null
                  ? "—"
                  : `${agg.aggregateYieldPercent.toFixed(1)}%`}
              </div>
              <div className="text-xs text-muted-foreground">
                usable ÷ purchased (
                {(agg.totalUsableG / 1000).toFixed(2)} /{" "}
                {(agg.totalPurchasedG / 1000).toFixed(2)} kg)
              </div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground uppercase font-semibold">
                Aggregate edible cost
              </div>
              <div className="text-2xl font-bold">
                {agg.currencyMismatch || agg.aggregateEdibleCostPerKg == null
                  ? "—"
                  : `${formatNZCurrency(agg.aggregateEdibleCostPerKg)} / kg`}
              </div>
              <div className="text-xs text-muted-foreground">
                {agg.currencyMismatch
                  ? "Mixed currencies — edible cost withheld"
                  : "purchase cost ÷ usable weight"}
              </div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground uppercase font-semibold">
                Measured batches
              </div>
              <div className="text-2xl font-bold">{query.data?.batches.length ?? 0}</div>
              <div className="text-xs text-muted-foreground">{query.data?.note}</div>
            </div>
          </div>
        )}

        {!!query.data?.batches.length && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b">
                  <th className="py-2">Ingredient</th>
                  <th className="py-2">Date</th>
                  <th className="py-2">Yield</th>
                  <th className="py-2">Loss</th>
                  <th className="py-2">EP $/kg</th>
                </tr>
              </thead>
              <tbody>
                {query.data.batches.map((b) => (
                  <tr key={b.id} className="border-b border-stone-100">
                    <td className="py-2">
                      <div className="font-medium">{b.ingredientName}</div>
                      <div className="text-xs text-muted-foreground">
                        {b.preparationLabel}
                      </div>
                    </td>
                    <td className="py-2">{String(b.batchDate).slice(0, 10)}</td>
                    <td className="py-2">{b.yieldPercent.toFixed(1)}%</td>
                    <td className="py-2">{b.lossPercent.toFixed(1)}%</td>
                    <td className="py-2">
                      {b.costPerUsableKg == null
                        ? "—"
                        : formatNZCurrency(b.costPerUsableKg)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
