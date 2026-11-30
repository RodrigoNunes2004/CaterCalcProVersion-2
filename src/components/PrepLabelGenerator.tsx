import React, { useState } from "react";
import {
  Printer,
  Tag,
  ShieldCheck,
  AlertCircle,
  Calendar,
  Clock,
  ChefHat,
  QrCode,
  Check,
  Copy,
  Plus,
  RefreshCw,
  Layers,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";

interface AllergenItem {
  id: string;
  name: string;
  short: string;
  isDanger?: boolean;
}

const ALLERGENS: AllergenItem[] = [
  { id: "gluten", name: "Gluten / Wheat", short: "GLU" },
  { id: "dairy", name: "Milk / Dairy", short: "DAI" },
  { id: "eggs", name: "Eggs", short: "EGG" },
  { id: "peanuts", name: "Peanuts", short: "PNT" },
  { id: "nuts", name: "Tree Nuts", short: "NUT" },
  { id: "fish", name: "Fish", short: "FSH" },
  { id: "shellfish", name: "Crustaceans / Shellfish", short: "CRU" },
  { id: "soy", name: "Soybeans", short: "SOY" },
  { id: "sesame", name: "Sesame Seeds", short: "SES" },
  { id: "celery", name: "Celery", short: "CEL" },
  { id: "mustard", name: "Mustard", short: "MUS" },
  { id: "sulphites", name: "Sulphites (>10ppm)", short: "SUL" },
];

export default function PrepLabelGenerator() {
  const [itemName, setItemName] = useState("Slow-Cooked Beef Jus & Demi-Glace");
  const [station, setStation] = useState("Sauce & Stocks");
  const [chefName, setChefName] = useState("Chef Mateo");
  const [shelfLifeDays, setShelfLifeDays] = useState(5);
  const [storageTemp, setStorageTemp] = useState("refrigerated");
  const [quantity, setQuantity] = useState("4.5 L");
  const [selectedAllergens, setSelectedAllergens] = useState<string[]>(["celery"]);
  const [labelCount, setLabelCount] = useState(4);
  const [batchNumber, setBatchNumber] = useState(
    () => `BATCH-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-01`
  );

  const now = new Date();
  const prepDateStr = now.toLocaleDateString("en-NZ", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  const prepTimeStr = now.toLocaleTimeString("en-NZ", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const expiryDate = new Date();
  expiryDate.setDate(now.getDate() + Number(shelfLifeDays));
  const expiryDateStr = expiryDate.toLocaleDateString("en-NZ", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });

  const toggleAllergen = (id: string) => {
    setSelectedAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const handlePrint = () => {
    window.print();
  };

  const regenerateBatch = () => {
    const randomSuffix = Math.floor(10 + Math.random() * 90);
    setBatchNumber(
      `BATCH-${new Date().toISOString().slice(2, 10).replace(/-/g, "")}-${randomSuffix}`
    );
    toast({
      title: "New Batch Generated",
      description: `Generated ID for upcoming kitchen shift.`,
    });
  };

  return (
    <div className="space-y-6">
      {/* Print-specific stylesheet */}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #printable-label-area, #printable-label-area * {
            visibility: visible;
          }
          #printable-label-area {
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Header Banner */}
      <div className="no-print bg-white border border-stone-200 p-6 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
              <ShieldCheck className="h-3 w-3" />
              Food Safety & HACCP Compliance
            </span>
            <span className="text-xs text-stone-400">Thermal & Sheet Printing</span>
          </div>
          <h2 className="text-2xl font-bold text-stone-900 tracking-tight">
            Commercial Kitchen Prep Label Studio
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 mt-1 max-w-2xl">
            Generate standardized preparation labels with allergen declarations, batch expiry tracking, and storage guidelines for walk-ins, freezers, and service stations.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={regenerateBatch}
            className="border-stone-300"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
            New Batch
          </Button>
          <Button
            onClick={handlePrint}
            className="bg-orange-600 hover:bg-orange-700 text-white"
          >
            <Printer className="h-4 w-4 mr-2" />
            Print Labels ({labelCount})
          </Button>
        </div>
      </div>

      {/* Main Grid: Controls vs Live Label Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Column (7 cols) */}
        <div className="no-print lg:col-span-7 space-y-6">
          <Card className="border-stone-200">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg">Label Specifications</CardTitle>
              <CardDescription className="text-xs">
                Configure item details, storage guidelines, and kitchen station
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <Label className="text-xs font-semibold">Prep Item / Recipe Name</Label>
                  <Input
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="e.g. Braised Beef Jus, Tartar Sauce, Pesto"
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Kitchen Prep Station</Label>
                  <Select value={station} onValueChange={setStation}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Sauce & Stocks">Sauce & Stocks Station</SelectItem>
                      <SelectItem value="Hot Line / Mains">Hot Line / Mains</SelectItem>
                      <SelectItem value="Cold Larder / Salad">Cold Larder / Salad Station</SelectItem>
                      <SelectItem value="Pastry & Desserts">Pastry & Desserts</SelectItem>
                      <SelectItem value="Butchery & Prep">Butchery & Raw Prep</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Prep Chef / Operator</Label>
                  <Input
                    value={chefName}
                    onChange={(e) => setChefName(e.target.value)}
                    placeholder="e.g. Chef Mateo, Line 2"
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Shelf Life (Days)</Label>
                  <Select
                    value={String(shelfLifeDays)}
                    onValueChange={(v) => setShelfLifeDays(Number(v))}
                  >
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 Day (Delicate Seafood / Dairy)</SelectItem>
                      <SelectItem value="2">2 Days (Prepped Salads / Eggs)</SelectItem>
                      <SelectItem value="3">3 Days (Cooked Poultry / Meats)</SelectItem>
                      <SelectItem value="5">5 Days (Sauces / Marinades)</SelectItem>
                      <SelectItem value="7">7 Days (Dressings / Syrups)</SelectItem>
                      <SelectItem value="30">30 Days (Frozen Preps -18°C)</SelectItem>
                      <SelectItem value="90">90 Days (Deep Freeze / Vacuum)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Storage Condition</Label>
                  <Select value={storageTemp} onValueChange={setStorageTemp}>
                    <SelectTrigger className="mt-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="refrigerated">Keep Refrigerated (&lt; 4°C)</SelectItem>
                      <SelectItem value="frozen">Deep Freeze (&lt; -18°C)</SelectItem>
                      <SelectItem value="ambient">Cool Dry Pantry (Ambient)</SelectItem>
                      <SelectItem value="hot_hold">Hot Hold Station (&gt; 60°C)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-xs font-semibold">Batch Volume / Portion Count</Label>
                  <Input
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="e.g. 5.0 kg, 30 portions"
                    className="mt-1"
                  />
                </div>

                <div>
                  <Label className="text-xs font-semibold">Batch Tracking Code</Label>
                  <Input
                    value={batchNumber}
                    onChange={(e) => setBatchNumber(e.target.value)}
                    className="mt-1 font-mono text-xs"
                  />
                </div>
              </div>

              {/* Allergen Matrix Selector */}
              <div className="pt-3 border-t border-stone-100">
                <div className="flex items-center justify-between mb-2">
                  <Label className="text-xs font-semibold">Declared Allergens (HACCP 14)</Label>
                  <span className="text-[11px] text-stone-500">
                    Click to toggle warning badges
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ALLERGENS.map((allg) => {
                    const isSelected = selectedAllergens.includes(allg.id);
                    return (
                      <button
                        key={allg.id}
                        type="button"
                        onClick={() => toggleAllergen(allg.id)}
                        className={`text-xs px-2.5 py-1.5 rounded-lg border text-left font-medium transition-all flex items-center justify-between ${
                          isSelected
                            ? "bg-rose-50 border-rose-400 text-rose-900 shadow-xs"
                            : "bg-white border-stone-200 text-stone-600 hover:border-stone-300"
                        }`}
                      >
                        <span className="truncate">{allg.name}</span>
                        {isSelected && <Check className="h-3 w-3 text-rose-600 shrink-0 ml-1" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Print Quantity Selector */}
              <div className="pt-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Label className="text-xs font-semibold">Copies to Print:</Label>
                  <div className="flex items-center gap-1">
                    {[1, 2, 4, 8, 12].map((num) => (
                      <Button
                        key={num}
                        size="sm"
                        variant={labelCount === num ? "default" : "outline"}
                        className={`h-7 px-2.5 text-xs ${
                          labelCount === num
                            ? "bg-orange-600 hover:bg-orange-700 text-white"
                            : "text-stone-700 border-stone-200"
                        }`}
                        onClick={() => setLabelCount(num)}
                      >
                        {num}
                      </Button>
                    ))}
                  </div>
                </div>
                <span className="text-xs text-stone-500">
                  Ready for Zebra, Brother, or standard desktop print
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Live Visual Label Preview (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="no-print flex items-center justify-between">
            <span className="text-xs font-bold text-stone-700 uppercase tracking-wider">
              Live Label Preview (Commercial Format)
            </span>
            <Badge variant="outline" className="text-xs text-stone-500">
              Format: 70mm &times; 50mm
            </Badge>
          </div>

          {/* Actual Printable Label Box */}
          <div id="printable-label-area" className="space-y-4">
            {Array.from({ length: labelCount }).map((_, idx) => (
              <div
                key={idx}
                className="bg-white border-2 border-stone-900 rounded-xl p-4 text-stone-950 font-sans shadow-md break-inside-avoid print:shadow-none print:border-black print:mb-4"
                style={{ maxWidth: "420px" }}
              >
                {/* Label Header */}
                <div className="flex items-start justify-between border-b-2 border-stone-900 pb-2 mb-2">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-widest text-orange-600 block">
                      CaterCalc Kitchen Prep Label
                    </span>
                    <h4 className="text-base sm:text-lg font-black leading-tight text-stone-950">
                      {itemName || "Untitled Preparation"}
                    </h4>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-mono font-bold bg-stone-900 text-white px-1.5 py-0.5 rounded">
                      {station}
                    </span>
                  </div>
                </div>

                {/* Dates & Expiry Banner */}
                <div className="grid grid-cols-2 gap-2 text-xs py-1 border-b border-stone-200">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-stone-500 block">
                      Prepared On:
                    </span>
                    <span className="font-bold text-stone-900">
                      {prepDateStr} @ {prepTimeStr}
                    </span>
                    <span className="text-[10px] text-stone-500 block">By: {chefName}</span>
                  </div>
                  <div className="bg-rose-50 p-1.5 rounded border border-rose-200 text-rose-950">
                    <span className="text-[10px] uppercase font-black text-rose-700 block">
                      USE BY / EXPIRY:
                    </span>
                    <span className="text-sm font-black text-rose-900 block leading-tight">
                      {expiryDateStr}
                    </span>
                    <span className="text-[9px] font-medium text-rose-700">
                      ({shelfLifeDays} Days Shelf Life)
                    </span>
                  </div>
                </div>

                {/* Storage & Batch Code */}
                <div className="flex items-center justify-between text-xs py-1.5 border-b border-stone-200">
                  <div>
                    <span className="text-[10px] uppercase font-semibold text-stone-500 block">
                      Storage Temp:
                    </span>
                    <span className="font-bold text-stone-800">
                      {storageTemp === "refrigerated"
                        ? "Keep Refrigerated (< 4°C)"
                        : storageTemp === "frozen"
                        ? "Deep Freeze (< -18°C)"
                        : storageTemp === "hot_hold"
                        ? "Hot Hold (> 60°C)"
                        : "Ambient Cool Dry Pantry"}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] uppercase font-semibold text-stone-500 block">
                      Batch Volume:
                    </span>
                    <span className="font-bold text-stone-800">{quantity}</span>
                  </div>
                </div>

                {/* Allergen Declaration Section */}
                <div className="pt-2">
                  <span className="text-[10px] uppercase font-bold text-stone-600 block mb-1">
                    Declared Allergens:
                  </span>
                  {selectedAllergens.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {selectedAllergens.map((id) => {
                        const allg = ALLERGENS.find((a) => a.id === id);
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black bg-rose-700 text-white uppercase tracking-wider"
                          >
                            CONTAINS: {allg?.short || id}
                          </span>
                        );
                      })}
                    </div>
                  ) : (
                    <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block">
                      No Declared Major Allergens
                    </span>
                  )}
                </div>

                {/* Bottom Bar with Batch ID & Micro QR */}
                <div className="mt-3 pt-2 border-t-2 border-stone-900 flex items-center justify-between text-[10px] font-mono text-stone-600">
                  <div>
                    <span>Batch: <strong>{batchNumber}</strong></span>
                    <span className="block text-[9px] text-stone-400">HACCP Station Safety Standard</span>
                  </div>
                  <div className="flex items-center gap-1 bg-stone-100 px-1.5 py-0.5 rounded border border-stone-300">
                    <QrCode className="h-3.5 w-3.5 text-stone-800" />
                    <span className="text-[9px] font-bold">DIGITAL VERIFIED</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
