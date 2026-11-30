import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertCircle, CheckCircle2, FileUp, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { usePlanAccess } from "@/hooks/usePlanAccess";

type Json = Record<string, any>;

export default function SupplierPricingPage() {
  const { canAccess } = usePlanAccess();
  const hasAi = canAccess("ai");

  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [rules, setRules] = useState<Json | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [impact, setImpact] = useState<Json | null>(null);
  const [usage, setUsage] = useState<Json | null>(null);

  const [manualChange, setManualChange] = useState({
    ingredientId: "",
    supplierName: "",
    packSize: "1",
    packUnit: "kg",
    newPackPrice: "",
    notes: "",
  });

  const [previewInput, setPreviewInput] = useState({
    supplierName: "",
    filename: "supplier.csv",
    csvText: "Item,PackSize,Unit,Price\nTomato,5,kg,24.5",
  });

  const [aiInput, setAiInput] = useState({
    supplierName: "",
    filename: "supplier-price-list.txt",
    fileType: "csv",
    fileData: "SKU123,Fresh Tomatoes,5,kg,24.50",
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesRes, historyRes, alertsRes, batchesRes, impactRes, usageRes] = await Promise.all([
        apiFetch("/api/supplier-pricing/alert-rules"),
        apiFetch("/api/supplier-pricing/history"),
        apiFetch("/api/supplier-pricing/alerts?status=open"),
        apiFetch("/api/supplier-pricing/batches"),
        apiFetch("/api/supplier-pricing/margin-impact"),
        hasAi ? apiFetch("/api/ai/supplier-pricing/usage") : Promise.resolve(null as any),
      ]);

      if (!rulesRes.ok) throw new Error("Failed to load supplier pricing workspace");
      setRules(await rulesRes.json());
      setHistory(historyRes.ok ? await historyRes.json() : []);
      setAlerts(alertsRes.ok ? await alertsRes.json() : []);
      setBatches(batchesRes.ok ? await batchesRes.json() : []);
      setImpact(impactRes.ok ? await impactRes.json() : null);
      if (hasAi && usageRes && usageRes.ok) {
        setUsage(await usageRes.json());
      } else {
        setUsage(null);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load supplier pricing data");
    } finally {
      setLoading(false);
    }
  }, [hasAi]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openAlerts = useMemo(() => alerts.filter((a) => a.status === "open"), [alerts]);

  const saveRules = async () => {
    if (!rules) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch("/api/supplier-pricing/alert-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rules),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to save alert rules");
      }
      setRules(await res.json());
      setSuccess("Alert rules updated.");
    } catch (err: any) {
      setError(err.message || "Failed to save alert rules");
    } finally {
      setBusy(false);
    }
  };

  const submitManualChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch("/api/supplier-pricing/manual-change", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...manualChange,
          packSize: Number(manualChange.packSize) || 1,
          newPackPrice: Number(manualChange.newPackPrice),
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to record manual price change");
      }
      setSuccess("Manual supplier price change recorded.");
      await loadData();
    } catch (err: any) {
      setError(err.message || "Failed to record manual change");
    } finally {
      setBusy(false);
    }
  };

  const previewCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch("/api/supplier-pricing/preview-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(previewInput),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) throw new Error(data?.error || "Failed to preview supplier CSV");
      setSuccess(`Import preview created. Batch: ${data?.batch?.id || "pending review"}.`);
      await loadData();
    } catch (err: any) {
      setError(err.message || "Failed to preview import");
    } finally {
      setBusy(false);
    }
  };

  const runAiExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAi) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch("/api/ai/supplier-pricing/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(aiInput),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "AI extraction failed");
      setSuccess(`AI extraction created with ${data?.items?.length || 0} extracted row(s).`);
      await loadData();
    } catch (err: any) {
      setError(err.message || "AI extraction failed");
    } finally {
      setBusy(false);
    }
  };

  const applyBatch = async (batchId: string) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch(`/api/supplier-pricing/batches/${batchId}/apply`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) throw new Error(data?.error || "Failed to apply batch");
      setSuccess(`Batch ${batchId} applied.`);
      await loadData();
    } catch (err: any) {
      setError(err.message || "Failed to apply batch");
    } finally {
      setBusy(false);
    }
  };

  const acknowledgeAlert = async (alertId: string) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch(`/api/supplier-pricing/alerts/${alertId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "acknowledged" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.error) throw new Error(data?.error || "Failed to acknowledge alert");
      setSuccess("Alert acknowledged.");
      await loadData();
    } catch (err: any) {
      setError(err.message || "Failed to acknowledge alert");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">Supplier Pricing Workspace</h2>
          <p className="text-sm text-muted-foreground">
            Track supplier price movement, import price lists, and monitor margin impact.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">Pro</Badge>
          {hasAi ? <Badge className="bg-violet-100 text-violet-800">AI Enabled</Badge> : null}
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4" />
          {error}
        </div>
      ) : null}
      {success ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" />
          {success}
        </div>
      ) : null}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground uppercase">Open Alerts</p>
            <p className="text-2xl font-bold">{openAlerts.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground uppercase">Import Batches</p>
            <p className="text-2xl font-bold">{batches.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground uppercase">Price History Rows</p>
            <p className="text-2xl font-bold">{history.length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-xs text-muted-foreground uppercase">AI Usage</p>
            <p className="text-2xl font-bold">
              {usage ? `${usage.used}/${usage.limit}` : hasAi ? "..." : "N/A"}
            </p>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="imports" className="space-y-4">
        <TabsList>
          <TabsTrigger value="imports">Imports</TabsTrigger>
          <TabsTrigger value="manual">Manual Change</TabsTrigger>
          <TabsTrigger value="alerts">Alerts</TabsTrigger>
          <TabsTrigger value="impact">Margin Impact</TabsTrigger>
        </TabsList>

        <TabsContent value="imports" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>CSV Import Preview</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={previewCsvImport} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Input
                    placeholder="Supplier name"
                    value={previewInput.supplierName}
                    onChange={(e) => setPreviewInput((p) => ({ ...p, supplierName: e.target.value }))}
                  />
                  <Input
                    placeholder="Filename"
                    value={previewInput.filename}
                    onChange={(e) => setPreviewInput((p) => ({ ...p, filename: e.target.value }))}
                  />
                </div>
                <Textarea
                  value={previewInput.csvText}
                  onChange={(e) => setPreviewInput((p) => ({ ...p, csvText: e.target.value }))}
                  rows={6}
                />
                <Button type="submit" disabled={busy || loading}>
                  <FileUp className="h-4 w-4 mr-2" />
                  Preview Import
                </Button>
              </form>
            </CardContent>
          </Card>

          {hasAi ? (
            <Card>
              <CardHeader>
                <CardTitle>AI Supplier Extraction</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={runAiExtract} className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <Input
                      placeholder="Supplier name"
                      value={aiInput.supplierName}
                      onChange={(e) => setAiInput((p) => ({ ...p, supplierName: e.target.value }))}
                    />
                    <Input
                      placeholder="Filename"
                      value={aiInput.filename}
                      onChange={(e) => setAiInput((p) => ({ ...p, filename: e.target.value }))}
                    />
                    <Input
                      placeholder="File type (csv/pdf/image)"
                      value={aiInput.fileType}
                      onChange={(e) => setAiInput((p) => ({ ...p, fileType: e.target.value }))}
                    />
                  </div>
                  <Textarea
                    rows={4}
                    value={aiInput.fileData}
                    onChange={(e) => setAiInput((p) => ({ ...p, fileData: e.target.value }))}
                  />
                  <Button type="submit" variant="outline" disabled={busy || loading}>
                    <Sparkles className="h-4 w-4 mr-2" />
                    Run AI Extract
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle>Recent Import Batches</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="text-sm text-muted-foreground">Loading batches...</p>
              ) : batches.length === 0 ? (
                <p className="text-sm text-muted-foreground">No supplier import batches yet.</p>
              ) : (
                <div className="space-y-2">
                  {batches.map((b) => (
                    <div key={b.id} className="rounded border p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{b.filename}</p>
                        <p className="text-xs text-muted-foreground">
                          {b.supplierName} • {b.status} • {b.rowCount} rows
                        </p>
                      </div>
                      {b.status === "pending_review" ? (
                        <Button size="sm" onClick={() => applyBatch(b.id)} disabled={busy}>
                          Apply
                        </Button>
                      ) : (
                        <Badge variant="outline">{b.status}</Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="manual" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Record Manual Supplier Price Change</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitManualChange} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Input
                    placeholder="Ingredient ID"
                    value={manualChange.ingredientId}
                    onChange={(e) => setManualChange((p) => ({ ...p, ingredientId: e.target.value }))}
                  />
                  <Input
                    placeholder="Supplier name"
                    value={manualChange.supplierName}
                    onChange={(e) => setManualChange((p) => ({ ...p, supplierName: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <Input
                    placeholder="Pack size"
                    value={manualChange.packSize}
                    onChange={(e) => setManualChange((p) => ({ ...p, packSize: e.target.value }))}
                  />
                  <Input
                    placeholder="Pack unit"
                    value={manualChange.packUnit}
                    onChange={(e) => setManualChange((p) => ({ ...p, packUnit: e.target.value }))}
                  />
                  <Input
                    placeholder="New pack price"
                    value={manualChange.newPackPrice}
                    onChange={(e) => setManualChange((p) => ({ ...p, newPackPrice: e.target.value }))}
                  />
                </div>
                <Textarea
                  rows={3}
                  placeholder="Notes"
                  value={manualChange.notes}
                  onChange={(e) => setManualChange((p) => ({ ...p, notes: e.target.value }))}
                />
                <Button type="submit" disabled={busy || loading}>
                  Save Price Change
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Latest Price Changes</CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground">No supplier price history found.</p>
              ) : (
                <div className="space-y-2">
                  {history.slice(0, 10).map((h) => (
                    <div key={h.id} className="rounded border p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{h.itemName}</p>
                        <p className="text-xs text-muted-foreground">
                          {h.supplierName} • {h.changePercentage}% • {new Date(h.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant="outline">{h.source}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="alerts">
          <Card>
            <CardHeader>
              <CardTitle>Open Supplier Alerts</CardTitle>
            </CardHeader>
            <CardContent>
              {openAlerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No open alerts.</p>
              ) : (
                <div className="space-y-2">
                  {openAlerts.map((a) => (
                    <div key={a.id} className="rounded border p-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-medium">{a.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.ingredientName} • {a.supplierName} • {a.severity}
                        </p>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => acknowledgeAlert(a.id)} disabled={busy}>
                        Acknowledge
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="impact">
          <Card>
            <CardHeader>
              <CardTitle>Live Margin Impact</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {impact ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded border p-3">
                      <p className="text-xs text-muted-foreground uppercase">Draft Quotes Needing Review</p>
                      <p className="text-2xl font-bold">{impact?.draftQuotesNeedingReview?.length || 0}</p>
                    </div>
                    <div className="rounded border p-3">
                      <p className="text-xs text-muted-foreground uppercase">Confirmed Events Impacted</p>
                      <p className="text-2xl font-bold">{impact?.confirmedEventsImpact?.length || 0}</p>
                    </div>
                    <div className="rounded border p-3">
                      <p className="text-xs text-muted-foreground uppercase">Recent History Rows</p>
                      <p className="text-2xl font-bold">{impact?.recentHistory?.length || 0}</p>
                    </div>
                  </div>
                  <pre className="rounded bg-muted p-3 text-xs overflow-auto max-h-96">
                    {JSON.stringify(impact, null, 2)}
                  </pre>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">No impact data available.</p>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle>Alert Rule Thresholds</CardTitle>
        </CardHeader>
        <CardContent>
          {rules ? (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
              <Input
                value={rules.priceIncreasePctThreshold ?? ""}
                onChange={(e) =>
                  setRules((r) => ({ ...r, priceIncreasePctThreshold: Number(e.target.value) || 0 }))
                }
                placeholder="Price increase %"
              />
              <Input
                value={rules.criticalIncreasePctThreshold ?? ""}
                onChange={(e) =>
                  setRules((r) => ({ ...r, criticalIncreasePctThreshold: Number(e.target.value) || 0 }))
                }
                placeholder="Critical increase %"
              />
              <Input
                value={rules.minMarginPctThreshold ?? ""}
                onChange={(e) =>
                  setRules((r) => ({ ...r, minMarginPctThreshold: Number(e.target.value) || 0 }))
                }
                placeholder="Min margin %"
              />
              <Input
                value={rules.marginDropPctThreshold ?? ""}
                onChange={(e) =>
                  setRules((r) => ({ ...r, marginDropPctThreshold: Number(e.target.value) || 0 }))
                }
                placeholder="Margin drop %"
              />
              <Button onClick={saveRules} disabled={busy || loading}>
                Save Rules
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{loading ? "Loading..." : "No alert rules available."}</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
