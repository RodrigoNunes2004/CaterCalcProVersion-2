import React, { useState } from "react";
import {
  ClipboardCheck,
  AlertTriangle,
  CheckCircle2,
  TrendingDown,
  ShoppingBag,
  Copy,
  Printer,
  Save,
  RotateCcw,
  Sparkles,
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
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatNZCurrency } from "@/lib/gstCalculation";
import { toast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";

interface StocktakeItem {
  id: string;
  productName: string;
  category: string;
  location: string;
  theoreticalStock: number;
  countedStock: number;
  unit: string;
  pricePerUnit: number;
  minimumStock: number;
  supplier: string;
  varianceReason: string;
}

interface StocktakeCycleCountProps {
  inventory: Array<{
    id: string;
    productName: string;
    category: string;
    location: string;
    currentStock: number;
    unit: string;
    pricePerUnit: number;
    minimumStock: number;
    supplier: string;
  }>;
  onRefresh: () => void;
}

const REASONS = [
  "Trimming & Prep Shrinkage",
  "Spoilage / Expired Date",
  "Over-portioning on Banquet",
  "Drop / Spillage Incident",
  "Staff Meal / Tasting",
  "Supplier Short Delivery",
  "Stock Miscount Correction",
];

export default function StocktakeCycleCount({
  inventory,
  onRefresh,
}: StocktakeCycleCountProps) {
  // Initialize state with current inventory
  const [items, setItems] = useState<StocktakeItem[]>(() =>
    inventory.map((inv) => ({
      id: inv.id,
      productName: inv.productName,
      category: inv.category,
      location: inv.location,
      theoreticalStock: inv.currentStock,
      countedStock: inv.currentStock, // default to theoretical
      unit: inv.unit,
      pricePerUnit: inv.pricePerUnit,
      minimumStock: inv.minimumStock,
      supplier: inv.supplier || "Primary Distributor",
      varianceReason: "Trimming & Prep Shrinkage",
    }))
  );

  const [filterLocation, setFilterLocation] = useState<string>("all");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPOModal, setShowPOModal] = useState(false);

  const locations = Array.from(new Set(items.map((i) => i.location)));

  const handleCountChange = (id: string, newCount: number) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, countedStock: Math.max(0, newCount) } : item
      )
    );
  };

  const handleReasonChange = (id: string, reason: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, varianceReason: reason } : item
      )
    );
  };

  // Reconcile and submit stock updates
  const handleReconcile = async () => {
    setIsSubmitting(true);
    let updatedCount = 0;
    try {
      for (const item of items) {
        if (item.countedStock !== item.theoreticalStock) {
          // Update item in backend
          await apiFetch(`/api/inventory/${item.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentStock: item.countedStock,
            }),
          });
          updatedCount++;
        }
      }

      toast({
        title: "Stocktake Reconciled",
        description: `Successfully reconciled ${updatedCount} items with physical inventory count.`,
      });
      onRefresh();
    } catch (e) {
      console.error(e);
      toast({
        title: "Reconciliation Error",
        description: "Failed to update one or more items. Please retry.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Calculations
  const filteredItems = items.filter(
    (i) => filterLocation === "all" || i.location === filterLocation
  );

  const totalVarianceCost = items.reduce((sum, i) => {
    const varianceQty = i.countedStock - i.theoreticalStock;
    return sum + varianceQty * i.pricePerUnit;
  }, 0);

  const itemsWithDiscrepancy = items.filter(
    (i) => i.countedStock !== i.theoreticalStock
  );

  // Par order generator items
  const parOrderItems = items
    .filter((i) => i.countedStock <= i.minimumStock && i.minimumStock > 0)
    .map((i) => {
      const orderQty = Math.max(1, i.minimumStock * 2 - i.countedStock);
      const estCost = orderQty * i.pricePerUnit;
      return {
        ...i,
        orderQty,
        estCost,
      };
    });

  const totalPOEstCost = parOrderItems.reduce((sum, i) => sum + i.estCost, 0);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-white border border-stone-200 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-orange-100 text-orange-800 border border-orange-200">
              <ClipboardCheck className="h-3 w-3" />
              Cycle Count & Stocktake
            </span>
            <span className="text-xs text-stone-400">Mobile & Tablet Optimized</span>
          </div>
          <h2 className="text-2xl font-bold text-stone-900 tracking-tight">
            Physical Inventory Count & Variance Reconciler
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 mt-1 max-w-2xl">
            Input counted stock to immediately highlight shrinkage, spillage, and trim loss variances. Update stock records with a single click.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowPOModal(!showPOModal)}
            className="border-stone-300"
          >
            <ShoppingBag className="h-4 w-4 mr-1.5 text-orange-600" />
            Par Order Generator ({parOrderItems.length})
          </Button>
          <Button
            onClick={handleReconcile}
            disabled={isSubmitting || itemsWithDiscrepancy.length === 0}
            className="bg-orange-600 hover:bg-orange-700 text-white"
          >
            <Save className="h-4 w-4 mr-2" />
            Reconcile Stock ({itemsWithDiscrepancy.length})
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="border-stone-200">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Items Counted</CardDescription>
            <CardTitle className="text-2xl font-bold text-stone-900">
              {items.length} SKUs
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-stone-500">
            {itemsWithDiscrepancy.length} items have physical count differences
          </CardContent>
        </Card>

        <Card className="border-stone-200">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Net Count Variance Value</CardDescription>
            <CardTitle
              className={`text-2xl font-bold ${
                totalVarianceCost < 0
                  ? "text-rose-700"
                  : totalVarianceCost > 0
                  ? "text-emerald-700"
                  : "text-stone-900"
              }`}
            >
              {totalVarianceCost > 0 ? "+" : ""}
              {formatNZCurrency(totalVarianceCost)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-stone-500">
            {totalVarianceCost < 0 ? "Inventory loss / shrinkage" : "Stock surplus recorded"}
          </CardContent>
        </Card>

        <Card className="border-stone-200">
          <CardHeader className="pb-2">
            <CardDescription className="text-xs font-medium">Below Par Level</CardDescription>
            <CardTitle className="text-2xl font-bold text-amber-700">
              {parOrderItems.length} Products
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-stone-500">
            Estimated restock cost: {formatNZCurrency(totalPOEstCost)}
          </CardContent>
        </Card>
      </div>

      {/* Par Order Generator Drawer / Card if toggled */}
      {showPOModal && (
        <Card className="border-orange-300 bg-orange-50/30">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg flex items-center gap-2 text-orange-950">
                  <ShoppingBag className="h-5 w-5 text-orange-600" />
                  Suggested Supplier Purchase Order
                </CardTitle>
                <CardDescription className="text-xs">
                  Automated re-order suggestions to return low-stock pantry items to safe par levels
                </CardDescription>
              </div>
              <div className="text-right">
                <span className="text-xs font-bold text-stone-500 block">Total Est. PO Value:</span>
                <span className="text-lg font-black text-orange-700">
                  {formatNZCurrency(totalPOEstCost * 1.15)} (incl. 15% GST)
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {parOrderItems.length === 0 ? (
              <p className="text-xs text-stone-500 py-4 text-center">
                All inventory items are currently above minimum par stock levels!
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase bg-white border-b border-orange-200 text-stone-500">
                    <tr>
                      <th className="py-2 px-3">Product</th>
                      <th className="py-2 px-3">Supplier</th>
                      <th className="py-2 px-3 text-right">Current</th>
                      <th className="py-2 px-3 text-right">Min Par</th>
                      <th className="py-2 px-3 text-right">Suggested Order</th>
                      <th className="py-2 px-3 text-right">Est. Spend</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-orange-100 bg-white">
                    {parOrderItems.map((item) => (
                      <tr key={item.id} className="hover:bg-orange-50/50">
                        <td className="py-2.5 px-3 font-semibold text-stone-900">{item.productName}</td>
                        <td className="py-2.5 px-3 text-stone-600">{item.supplier}</td>
                        <td className="py-2.5 px-3 text-right text-rose-700 font-bold">
                          {item.countedStock} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right text-stone-500">
                          {item.minimumStock} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-orange-700">
                          {item.orderQty} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-medium text-stone-900">
                          {formatNZCurrency(item.estCost)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Stocktake Table */}
      <Card className="border-stone-200">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Physical Count Sheet</CardTitle>
              <CardDescription className="text-xs">
                Walk through the kitchen stations and update counted numbers
              </CardDescription>
            </div>

            {/* Location filter */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-stone-500">Location:</span>
              <Select value={filterLocation} onValueChange={setFilterLocation}>
                <SelectTrigger className="w-40 h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Storage Areas</SelectItem>
                  {locations.map((loc) => (
                    <SelectItem key={loc} value={loc}>
                      {loc}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left">
              <thead className="text-[11px] uppercase tracking-wider text-stone-500 bg-stone-50 border-b border-stone-200">
                <tr>
                  <th className="py-2.5 px-3">Product Name</th>
                  <th className="py-2.5 px-3">Area</th>
                  <th className="py-2.5 px-3 text-right">Theoretical</th>
                  <th className="py-2.5 px-3 text-center">Counted Stock</th>
                  <th className="py-2.5 px-3 text-right">Variance</th>
                  <th className="py-2.5 px-3">Reason for Variance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredItems.map((item) => {
                  const varianceQty = item.countedStock - item.theoreticalStock;
                  const varianceVal = varianceQty * item.pricePerUnit;
                  const hasDiscrepancy = varianceQty !== 0;

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-stone-50/50 transition-colors ${
                        hasDiscrepancy ? "bg-amber-50/20" : ""
                      }`}
                    >
                      <td className="py-3 px-3 font-semibold text-stone-900">
                        {item.productName}
                        <span className="block text-[11px] font-normal text-stone-400">
                          {item.category}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-stone-600">
                        <Badge variant="outline" className="text-[11px]">
                          {item.location}
                        </Badge>
                      </td>

                      <td className="py-3 px-3 text-right font-mono text-stone-600">
                        {item.theoreticalStock.toFixed(1)} {item.unit}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 w-7 p-0 text-xs text-stone-700"
                            onClick={() =>
                              handleCountChange(item.id, item.countedStock - 1)
                            }
                          >
                            -
                          </Button>
                          <Input
                            type="number"
                            step="0.1"
                            min="0"
                            value={item.countedStock}
                            onChange={(e) =>
                              handleCountChange(item.id, Number(e.target.value) || 0)
                            }
                            className="h-7 w-20 text-center font-bold text-xs"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 w-7 p-0 text-xs text-stone-700"
                            onClick={() =>
                              handleCountChange(item.id, item.countedStock + 1)
                            }
                          >
                            +
                          </Button>
                          <span className="text-xs text-stone-400 ml-1">{item.unit}</span>
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono font-bold">
                        {varianceQty === 0 ? (
                          <span className="text-stone-400">&plusmn;0.0</span>
                        ) : (
                          <span
                            className={
                              varianceQty < 0 ? "text-rose-700" : "text-emerald-700"
                            }
                          >
                            {varianceQty > 0 ? "+" : ""}
                            {varianceQty.toFixed(1)} {item.unit}
                            <span className="block text-[10px] font-normal">
                              ({varianceVal > 0 ? "+" : ""}
                              {formatNZCurrency(varianceVal)})
                            </span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        {hasDiscrepancy ? (
                          <Select
                            value={item.varianceReason}
                            onValueChange={(val) => handleReasonChange(item.id, val)}
                          >
                            <SelectTrigger className="h-7 text-xs w-48 border-amber-300 bg-amber-50/50">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {REASONS.map((r) => (
                                <SelectItem key={r} value={r} className="text-xs">
                                  {r}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="text-xs text-stone-400 italic">Matched</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
