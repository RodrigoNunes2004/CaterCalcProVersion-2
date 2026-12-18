import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ScanLine,
  Upload,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  TrendingDown,
  TrendingUp,
  RefreshCw,
  Send,
  Zap,
  DollarSign,
  Layers,
  Database,
  Calculator,
  Sparkles,
  FileCheck,
  Receipt,
  ShoppingBag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { getAuthToken } from "@/lib/authToken";

export default function EnterprisePage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("invoice-scanner");

  // Invoice Scanner State
  const [isScanning, setIsScanning] = useState(false);
  const [scannedResult, setScannedResult] = useState<any>(null);
  const [selectedSample, setSelectedSample] = useState("bidfood_nz");
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadFileData, setUploadFileData] = useState("");

  // Purchase Order State
  const [dispatchedPO, setDispatchedPO] = useState<any>(null);
  const [isPoModalOpen, setIsPoModalOpen] = useState(false);
  const [selectedPoId, setSelectedPoId] = useState<string>("");
  const [manualInvoiceNumber, setManualInvoiceNumber] = useState("");
  const [manualSupplier, setManualSupplier] = useState("");
  const [lastReceivedInvoice, setLastReceivedInvoice] = useState<any>(null);

  // POS State
  const [posItem, setPosItem] = useState("Prime Angus Ribeye Steak (300g)");
  const [posQty, setPosQty] = useState(4);
  const [posProvider, setPosProvider] = useState("lightspeed");
  const [posLocationId, setPosLocationId] = useState("");
  const [posExternalEventId, setPosExternalEventId] = useState("");
  const [mappingMenuItemName, setMappingMenuItemName] = useState("");
  const [mappingMenuItemKey, setMappingMenuItemKey] = useState("");
  const [mappingRecipeId, setMappingRecipeId] = useState("");
  const [posLog, setPosLog] = useState<any[]>([]);

  // Accounting State
  const [accountingSynced, setAccountingSynced] = useState(false);
  const [lastJournal, setLastJournal] = useState<any>(null);
  const [xeroState, setXeroState] = useState("");
  const [xeroCode, setXeroCode] = useState("");
  const [xeroOauthStateId, setXeroOauthStateId] = useState("");
  const [selectedTenantId, setSelectedTenantId] = useState("");
  const [xeroSyncEventId, setXeroSyncEventId] = useState("");
  const [creditNoteReason, setCreditNoteReason] = useState("");
  const [creditNoteAmount, setCreditNoteAmount] = useState("0");
  const [portalClientName, setPortalClientName] = useState("");
  const [portalClientEmail, setPortalClientEmail] = useState("");
  const [portalAccountId, setPortalAccountId] = useState("");
  const [portalOrderItemName, setPortalOrderItemName] = useState("");
  const [portalOrderQty, setPortalOrderQty] = useState("1");
  const [portalOrderId, setPortalOrderId] = useState("");
  const [extensionKey, setExtensionKey] = useState("");
  const [extensionName, setExtensionName] = useState("");
  const [flagKey, setFlagKey] = useState("");
  const [flagRolloutPct, setFlagRolloutPct] = useState("25");
  const [metricExtensionId, setMetricExtensionId] = useState("");
  const [metricKey, setMetricKey] = useState("");
  const [metricValue, setMetricValue] = useState("0");

  // 1. Scan Invoice Mutation
  const scanMutation = useMutation({
    mutationFn: async (sampleKey: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/enterprise/scan-invoice", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ sampleKey }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to scan invoice");
      return data;
    },
    onSuccess: (data) => {
      setScannedResult(data);
      toast.success(`Scanned ${data.items?.length || 0} line items from ${data.distributor}`);
    },
    onError: (err: any) => {
      toast.error(err.message || "Invoice scan failed");
    },
  });

  // 2. Apply Invoice to Inventory
  const applyInvoiceMutation = useMutation({
    mutationFn: async (invoice: any) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/enterprise/apply-invoice", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          distributor: invoice.distributor,
          invoiceNumber: invoice.invoiceNumber,
          items: invoice.items,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to apply invoice");
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      queryClient.invalidateQueries({ queryKey: ["recipes"] });
      toast.success(data.message || "Inventory & prices updated!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Could not apply invoice");
    },
  });

  const receiveUploadedInvoiceMutation = useMutation({
    mutationFn: async () => {
      if (!uploadFileData) throw new Error("Choose a CSV invoice file first");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/invoices/receive/upload", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          pilotFormat: "bidfood_nz_v1",
          fileName: uploadFileName || "invoice.csv",
          fileData: uploadFileData,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to receive uploaded invoice");
      return data;
    },
    onSuccess: (data) => {
      const duplicate = Boolean(data?.duplicate);
      toast.success(duplicate ? "Duplicate upload ignored. Stock unchanged." : "Uploaded invoice parsed and received.");
      if (data?.invoice) setLastReceivedInvoice(data.invoice);
      queryClient.invalidateQueries({ queryKey: ["enterprise-invoices"] });
    },
    onError: (err: any) => toast.error(err.message || "Upload receive failed"),
  });

  // 3. Query PO Suggestions
  const { data: poSuggestions, refetch: refetchPOs } = useQuery({
    queryKey: ["enterprise-po-suggestions"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/enterprise/purchase-orders/suggestions", {
        credentials: "include",
        headers,
      });
      if (!res.ok) throw new Error("Failed to fetch PO suggestions");
      return res.json();
    },
  });

  // 4. Dispatch PO Mutation
  const dispatchPoMutation = useMutation({
    mutationFn: async (payload: { supplier: string; items: any[] }) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/enterprise/purchase-orders/dispatch", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to dispatch PO");
      return data;
    },
    onSuccess: (data) => {
      setDispatchedPO(data);
      setIsPoModalOpen(true);
      if (data?.poId) setSelectedPoId(data.poId);
      toast.success(data.message);
      refetchPOs();
      queryClient.invalidateQueries({ queryKey: ["enterprise-pos"] });
    },
  });

  const { data: purchaseOrdersData } = useQuery({
    queryKey: ["enterprise-pos"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/purchase-orders", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load purchase orders");
      return data;
    },
  });

  const { data: enterpriseLocations } = useQuery({
    queryKey: ["enterprise-locations"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/locations", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load locations");
      return data;
    },
  });

  const { data: posConnectionsData, refetch: refetchPosConnections } = useQuery({
    queryKey: ["enterprise-pos-connections"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/pos/connections", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load POS connections");
      return data;
    },
  });

  const { data: posMappingsData, refetch: refetchPosMappings } = useQuery({
    queryKey: ["enterprise-pos-mappings"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/pos/mappings", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load POS mappings");
      return data;
    },
  });

  const { data: posExceptionsData, refetch: refetchPosExceptions } = useQuery({
    queryKey: ["enterprise-pos-exceptions"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/pos/exceptions", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load POS exceptions");
      return data;
    },
  });

  const { data: portalAccountsData, refetch: refetchPortalAccounts } = useQuery({
    queryKey: ["enterprise-portal-accounts"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/portal/accounts", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load portal accounts");
      return data;
    },
  });

  const { data: portalOrdersData, refetch: refetchPortalOrders } = useQuery({
    queryKey: ["enterprise-portal-orders"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/portal/orders", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load portal orders");
      return data;
    },
  });

  const { data: dispatchManifestsData, refetch: refetchDispatchManifests } = useQuery({
    queryKey: ["enterprise-dispatch-manifests"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/dispatch/manifests", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load dispatch manifests");
      return data;
    },
  });

  const { data: enterpriseExtensionsData, refetch: refetchEnterpriseExtensions } = useQuery({
    queryKey: ["enterprise-extensions"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/extensions", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load extensions");
      return data;
    },
  });

  const { data: enterpriseFlagsData, refetch: refetchEnterpriseFlags } = useQuery({
    queryKey: ["enterprise-feature-flags"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/feature-flags", { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load feature flags");
      return data;
    },
  });

  const { data: enterpriseEffectiveFlagsData, refetch: refetchEffectiveFlags } = useQuery({
    queryKey: ["enterprise-feature-flags-effective", posLocationId],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const query = posLocationId ? `?locationId=${encodeURIComponent(posLocationId)}` : "";
      const res = await fetch(`/api/enterprise/feature-flags/effective${query}`, { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to evaluate effective flags");
      return data;
    },
  });

  const { data: extensionMetricsData, refetch: refetchExtensionMetrics } = useQuery({
    queryKey: ["enterprise-extension-metrics", metricExtensionId, posLocationId],
    enabled: Boolean(metricExtensionId),
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const query = posLocationId ? `?locationId=${encodeURIComponent(posLocationId)}` : "";
      const res = await fetch(`/api/enterprise/extensions/${metricExtensionId}/metrics${query}`, { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load extension metrics");
      return data;
    },
  });

  const { data: poDetailData, refetch: refetchPoDetail } = useQuery({
    queryKey: ["enterprise-po-detail", selectedPoId],
    enabled: Boolean(selectedPoId),
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/purchase-orders/${selectedPoId}`, { credentials: "include", headers });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load purchase order detail");
      return data;
    },
  });

  const dispatchAttemptMutation = useMutation({
    mutationFn: async (poId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const payload = { idempotencyKey: `ui-${Date.now()}`, simulatedOutcome: "succeeded", transport: "email" };
      const res = await fetch(`/api/enterprise/purchase-orders/${poId}/dispatch`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Dispatch failed");
      return data;
    },
    onSuccess: async () => {
      toast.success("Dispatch attempt recorded");
      await refetchPoDetail();
      queryClient.invalidateQueries({ queryKey: ["enterprise-pos"] });
    },
    onError: (err: any) => toast.error(err.message || "Dispatch failed"),
  });

  const reconcileDispatchMutation = useMutation({
    mutationFn: async (attemptId: string) => {
      if (!selectedPoId) throw new Error("Select a purchase order first");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/purchase-orders/${selectedPoId}/dispatch/reconcile-auto`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ attemptId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reconcile dispatch");
      return data;
    },
    onSuccess: async (data) => {
      toast.success(data.reconciled ? "Dispatch outcome reconciled" : "Dispatch still pending provider status");
      await refetchPoDetail();
    },
    onError: (err: any) => toast.error(err.message || "Failed to reconcile dispatch"),
  });

  const receiveInvoiceMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPoId || !poDetailData?.purchaseOrder) throw new Error("Select a purchase order first");
      const po = poDetailData.purchaseOrder;
      const lines = (poDetailData.lines || []).map((line: any) => ({
        sku: line.sku || "",
        itemName: line.itemName,
        qty: Math.max(0, Number(line.orderedQty) - Number(line.receivedQty || 0)),
        unit: line.packUnit || "unit",
        unitCost: Number(line.unitCost || 0),
        gstAmount: 0,
      }));
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/invoices/receive", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          supplierName: manualSupplier || po.supplierName,
          invoiceNumber: manualInvoiceNumber || `INV-${Date.now()}`,
          poNumber: po.poNumber,
          pilotFormat: "bidfood_nz_v1",
          lines,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invoice receive failed");
      return data;
    },
    onSuccess: async (data) => {
      setLastReceivedInvoice(data.invoice);
      toast.success(data.duplicate ? "Invoice already received (duplicate ignored)" : "Invoice received and matched");
      await refetchPoDetail();
      queryClient.invalidateQueries({ queryKey: ["enterprise-invoices"] });
    },
    onError: (err: any) => toast.error(err.message || "Invoice receive failed"),
  });

  const confirmReceiptMutation = useMutation({
    mutationFn: async (idempotencyKey: string) => {
      if (!lastReceivedInvoice?.id) throw new Error("Receive an invoice first");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const invLinesRes = await fetch(`/api/enterprise/invoices/${lastReceivedInvoice.id}`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const invoiceDetail = await invLinesRes.json();
      if (!invLinesRes.ok) throw new Error(invoiceDetail.error || "Failed to load invoice detail");
      const receiptLines = (invoiceDetail.lines || []).map((line: any) => ({
        invoiceLineId: line.id,
        receivedQty: Number(line.qty || 0),
      }));

      const res = await fetch(`/api/enterprise/invoices/${lastReceivedInvoice.id}/confirm-receipt`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ idempotencyKey, lines: receiptLines }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Receipt confirmation failed");
      return data;
    },
    onSuccess: async (data) => {
      toast.success(data.idempotentReplay ? "Receipt retry ignored (idempotent)" : "Physical receipt confirmed and stock posted");
      await refetchPoDetail();
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: (err: any) => toast.error(err.message || "Receipt confirmation failed"),
  });

  const approvePriceChangesMutation = useMutation({
    mutationFn: async () => {
      if (!lastReceivedInvoice?.id) throw new Error("Receive an invoice first");
      const token = getAuthToken();
      const headers: HeadersInit = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const detailRes = await fetch(`/api/enterprise/invoices/${lastReceivedInvoice.id}`, {
        credentials: "include",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const detail = await detailRes.json();
      if (!detailRes.ok) throw new Error(detail.error || "Failed to load invoice detail");
      const approvals = (detail.lines || [])
        .filter((line: any) => line.matchStatus === "price_discrepancy")
        .map((line: any) => ({
          invoiceLineId: line.id,
          newUnitCost: Number(line.unitCost || 0),
          approved: true,
          reason: "Approved from PO receiving workflow",
        }));
      if (approvals.length === 0) throw new Error("No price discrepancies to approve");

      const res = await fetch(`/api/enterprise/invoices/${lastReceivedInvoice.id}/approve-price-changes`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ approvals }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Price approval failed");
      return data;
    },
    onSuccess: (data) => {
      toast.success(`Approved ${data.approvals?.length || 0} supplier price change(s)`);
    },
    onError: (err: any) => toast.error(err.message || "Price approval failed"),
  });

  const upsertPosConnectionMutation = useMutation({
    mutationFn: async () => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const body = {
        provider: posProvider,
        locationId: posLocationId || undefined,
        status: "active",
        settings: { source: "enterprise_ui" },
      };
      const res = await fetch("/api/enterprise/pos/connections", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save POS connection");
      return data;
    },
    onSuccess: async () => {
      toast.success("POS connection saved");
      await refetchPosConnections();
    },
    onError: (err: any) => toast.error(err.message || "Failed to save POS connection"),
  });

  const upsertPosMappingMutation = useMutation({
    mutationFn: async () => {
      if (!mappingMenuItemName || !mappingMenuItemKey || !mappingRecipeId) {
        throw new Error("Menu item name, key, and recipe ID are required");
      }
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/pos/mappings", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          locationId: posLocationId || undefined,
          menuItemName: mappingMenuItemName,
          menuItemKey: mappingMenuItemKey,
          recipeId: mappingRecipeId,
          yieldRatio: 1,
          isActive: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save POS mapping");
      return data;
    },
    onSuccess: async () => {
      toast.success("POS depletion mapping saved");
      await refetchPosMappings();
    },
    onError: (err: any) => toast.error(err.message || "Failed to save POS mapping"),
  });

  // 5. Simulate POS Sale Mutation
  const posSaleMutation = useMutation({
    mutationFn: async () => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/enterprise/pos/simulate-sale", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          posProvider: posProvider || "lightspeed",
          locationId: posLocationId || undefined,
          externalEventId: posExternalEventId || undefined,
          menuItemName: posItem,
          quantity: posQty,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed POS sale simulation");
      return data;
    },
    onSuccess: async (data) => {
      setPosLog((prev) => [data, ...prev]);
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      await refetchPosExceptions();
      toast.success(
        data.idempotentReplay
          ? `POS event replay ignored for ticket ${data.ticketId}`
          : `POS Ticket ${data.ticketId}: stock sync processed`
      );
    },
  });

  // 6. Accounting Sync Mutation
  const syncAccountingMutation = useMutation({
    mutationFn: async (platform: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/enterprise/accounting/sync", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ platform }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Accounting sync failed");
      return data;
    },
    onSuccess: (data) => {
      setLastJournal(data);
      setAccountingSynced(true);
      toast.success(data.message);
    },
  });

  const { data: xeroSettings, refetch: refetchXeroSettings } = useQuery({
    queryKey: ["enterprise-xero-settings"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/settings", {
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load Xero settings");
      return data;
    },
  });

  const { data: xeroReconciliation, refetch: refetchXeroReconciliation } = useQuery({
    queryKey: ["enterprise-xero-reconciliation"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(
        "/api/enterprise/accounting/xero/reconciliation?statuses=unsynced,failed,synced,reconcile_required",
        { credentials: "include", headers }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load reconciliation");
      return data;
    },
  });

  const { data: xeroCreditNotes, refetch: refetchXeroCreditNotes } = useQuery({
    queryKey: ["enterprise-xero-credit-notes"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/credit-notes", {
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load credit notes");
      return data;
    },
  });

  const xeroConnectStartMutation = useMutation({
    mutationFn: async () => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/connect/start", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start Xero connection");
      return data;
    },
    onSuccess: (data) => {
      setXeroState(data.state || "");
      if (data.authorizationUrl) {
        window.open(data.authorizationUrl, "_blank", "noopener,noreferrer");
      }
      toast.success("Xero authorization started. Complete authorization and paste code + state below.");
    },
    onError: (err: any) => toast.error(err.message || "Failed to start Xero connection"),
  });

  const xeroExchangeMutation = useMutation({
    mutationFn: async () => {
      if (!xeroCode || !xeroState) throw new Error("Paste both code and state from Xero callback");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/connect/exchange", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ code: xeroCode, state: xeroState }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to exchange Xero code");
      return data;
    },
    onSuccess: (data) => {
      setXeroOauthStateId(data.oauthStateId || "");
      if (Array.isArray(data.tenants) && data.tenants.length > 0) {
        setSelectedTenantId(data.tenants[0].tenantId || "");
      }
      toast.success("Authorization code exchanged. Select target Xero organisation.");
    },
    onError: (err: any) => toast.error(err.message || "Failed to exchange code"),
  });

  const xeroSelectTenantMutation = useMutation({
    mutationFn: async () => {
      if (!xeroOauthStateId || !selectedTenantId) throw new Error("Select tenant before confirming connection");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/connect/select-tenant", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          oauthStateId: xeroOauthStateId,
          tenantId: selectedTenantId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to confirm tenant");
      return data;
    },
    onSuccess: async () => {
      toast.success("Xero connected");
      await refetchXeroSettings();
    },
    onError: (err: any) => toast.error(err.message || "Failed to confirm tenant"),
  });

  const xeroDisconnectMutation = useMutation({
    mutationFn: async () => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/disconnect", {
        method: "POST",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to disconnect Xero");
      return data;
    },
    onSuccess: async () => {
      toast.success("Xero disconnected");
      await refetchXeroSettings();
    },
    onError: (err: any) => toast.error(err.message || "Failed to disconnect"),
  });

  const xeroInvoiceSyncMutation = useMutation({
    mutationFn: async () => {
      if (!xeroSyncEventId) throw new Error("Enter event ID for approved invoice sync");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/invoices/sync", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ eventId: xeroSyncEventId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to sync approved invoice");
      return data;
    },
    onSuccess: async () => {
      toast.success("Xero invoice sync submitted");
      await refetchXeroReconciliation();
    },
    onError: (err: any) => toast.error(err.message || "Failed to sync invoice"),
  });

  const xeroRetryMutation = useMutation({
    mutationFn: async (syncId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/accounting/xero/reconciliation/${syncId}/retry`, {
        method: "POST",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Retry failed");
      return data;
    },
    onSuccess: async () => {
      toast.success("Retry complete");
      await refetchXeroReconciliation();
    },
    onError: (err: any) => toast.error(err.message || "Retry failed"),
  });

  const xeroReconcileMutation = useMutation({
    mutationFn: async (syncId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/accounting/xero/reconciliation/${syncId}/reconcile`, {
        method: "POST",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reconciliation failed");
      return data;
    },
    onSuccess: async () => {
      toast.success("Reconciliation checked");
      await refetchXeroReconciliation();
    },
    onError: (err: any) => toast.error(err.message || "Reconciliation failed"),
  });

  const xeroCreateCreditNoteMutation = useMutation({
    mutationFn: async (syncId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/accounting/xero/credit-notes", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          syncId,
          reason: creditNoteReason || "Customer adjustment",
          amount: Number(creditNoteAmount || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create credit note");
      return data;
    },
    onSuccess: async () => {
      toast.success("Credit-note draft created");
      await refetchXeroCreditNotes();
    },
    onError: (err: any) => toast.error(err.message || "Failed to create credit note"),
  });

  const xeroReviewCreditMutation = useMutation({
    mutationFn: async (creditId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/accounting/xero/credit-notes/${creditId}/review`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ approved: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to review credit note");
      return data;
    },
    onSuccess: async () => {
      toast.success("Credit note reviewed");
      await refetchXeroCreditNotes();
      await refetchXeroReconciliation();
    },
    onError: (err: any) => toast.error(err.message || "Failed to review credit note"),
  });

  const createPortalAccountMutation = useMutation({
    mutationFn: async () => {
      if (!portalClientName || !portalClientEmail) throw new Error("Client name and email are required");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/portal/accounts", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          clientName: portalClientName,
          clientEmail: portalClientEmail,
          defaultLocationId: posLocationId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create portal account");
      return data;
    },
    onSuccess: async () => {
      toast.success("Portal account saved");
      await refetchPortalAccounts();
    },
    onError: (err: any) => toast.error(err.message || "Failed to save portal account"),
  });

  const createPortalOrderMutation = useMutation({
    mutationFn: async () => {
      if (!portalAccountId || !portalOrderItemName) throw new Error("Portal account and line item are required");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/portal/orders", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          portalAccountId,
          locationId: posLocationId || undefined,
          idempotencyKey: `portal-ui-${portalAccountId}-${portalOrderItemName}-${portalOrderQty}`,
          lines: [
            {
              itemName: portalOrderItemName,
              quantity: Number(portalOrderQty || 1),
              unit: "unit",
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create portal order");
      return data;
    },
    onSuccess: async () => {
      toast.success("Corporate portal order saved");
      await refetchPortalOrders();
    },
    onError: (err: any) => toast.error(err.message || "Failed to create portal order"),
  });

  const acknowledgePortalOrderMutation = useMutation({
    mutationFn: async (orderId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/portal/orders/${orderId}/acknowledge`, {
        method: "POST",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to acknowledge order");
      return data;
    },
    onSuccess: async () => {
      toast.success("Order acknowledged");
      await refetchPortalOrders();
    },
    onError: (err: any) => toast.error(err.message || "Failed to acknowledge order"),
  });

  const createManifestMutation = useMutation({
    mutationFn: async () => {
      if (!portalOrderId) throw new Error("Select order id to dispatch");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/dispatch/manifests", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          orderId: portalOrderId,
          locationId: posLocationId || undefined,
          idempotencyKey: `manifest-ui-${portalOrderId}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create manifest");
      return data;
    },
    onSuccess: async () => {
      toast.success("Dispatch manifest saved");
      await refetchDispatchManifests();
    },
    onError: (err: any) => toast.error(err.message || "Failed to create dispatch manifest"),
  });

  const dispatchManifestMutation = useMutation({
    mutationFn: async (manifestId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/dispatch/manifests/${manifestId}/dispatch`, {
        method: "POST",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to mark manifest dispatched");
      return data;
    },
    onSuccess: async () => {
      toast.success("Manifest dispatched");
      await refetchDispatchManifests();
    },
    onError: (err: any) => toast.error(err.message || "Failed to dispatch manifest"),
  });

  const deliverManifestMutation = useMutation({
    mutationFn: async (manifestId: string) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/dispatch/manifests/${manifestId}/deliver`, {
        method: "POST",
        credentials: "include",
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to mark manifest delivered");
      return data;
    },
    onSuccess: async () => {
      toast.success("Manifest delivered");
      await refetchDispatchManifests();
    },
    onError: (err: any) => toast.error(err.message || "Failed to deliver manifest"),
  });

  const saveExtensionMutation = useMutation({
    mutationFn: async () => {
      if (!extensionKey || !extensionName) throw new Error("Extension key and name are required");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch("/api/enterprise/extensions", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          extensionKey,
          displayName: extensionName,
          status: "pilot",
          config: { demandDriven: true },
          successMetric: "adoption_rate",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save extension");
      return data;
    },
    onSuccess: async () => {
      toast.success("Extension saved");
      await refetchEnterpriseExtensions();
    },
    onError: (err: any) => toast.error(err.message || "Failed to save extension"),
  });

  const saveFeatureFlagMutation = useMutation({
    mutationFn: async () => {
      if (!flagKey) throw new Error("Flag key is required");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const targets = posLocationId ? [posLocationId] : [];
      const res = await fetch("/api/enterprise/feature-flags", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          flagKey,
          status: "enabled",
          rolloutPct: Number(flagRolloutPct || 0),
          targetLocations: targets,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save feature flag");
      return data;
    },
    onSuccess: async () => {
      toast.success("Feature flag saved");
      await refetchEnterpriseFlags();
      await refetchEffectiveFlags();
    },
    onError: (err: any) => toast.error(err.message || "Failed to save feature flag"),
  });

  const postExtensionMetricMutation = useMutation({
    mutationFn: async () => {
      if (!metricExtensionId || !metricKey) throw new Error("Metric extension and key are required");
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const res = await fetch(`/api/enterprise/extensions/${metricExtensionId}/metrics`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({
          metricKey,
          metricValue: Number(metricValue || 0),
          locationId: posLocationId || undefined,
          idempotencyKey: `metric-ui-${metricExtensionId}-${metricKey}-${metricValue}`,
          details: { source: "enterprise_ui" },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to post extension metric");
      return data;
    },
    onSuccess: async () => {
      toast.success("Extension metric posted");
      await refetchExtensionMetrics();
    },
    onError: (err: any) => toast.error(err.message || "Failed to post metric"),
  });

  useEffect(() => {
    const firstLocationId = enterpriseLocations?.locations?.[0]?.id;
    if (firstLocationId && !posLocationId) setPosLocationId(firstLocationId);
  }, [enterpriseLocations, posLocationId]);

  useEffect(() => {
    const firstAccountId = portalAccountsData?.accounts?.[0]?.id;
    if (firstAccountId && !portalAccountId) setPortalAccountId(firstAccountId);
  }, [portalAccountsData, portalAccountId]);

  useEffect(() => {
    const firstOrderId = portalOrdersData?.orders?.[0]?.id;
    if (firstOrderId && !portalOrderId) setPortalOrderId(firstOrderId);
  }, [portalOrdersData, portalOrderId]);

  useEffect(() => {
    const firstExtensionId = enterpriseExtensionsData?.extensions?.[0]?.id;
    if (firstExtensionId && !metricExtensionId) setMetricExtensionId(firstExtensionId);
  }, [enterpriseExtensionsData, metricExtensionId]);

  return (
    <div className="bg-background">
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Hero Header — warm brand gradient (WCAG AA); do not reuse muted-on-dark-stone pattern */}
        <div
          data-testid="enterprise-hub-banner"
          className="rounded-2xl border p-6 sm:p-8 shadow-sm bg-gradient-to-r from-[#FFF4EC] to-white border-[#F1CDBB] dark:from-[#30231D] dark:to-[#18181B] dark:border-[#65402E]"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 min-w-0">
              <div
                data-testid="enterprise-hub-badge"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#FCE3D4] text-[#9A3412] border border-[#F1CDBB] dark:bg-[#492C20] dark:text-[#FDBA91] dark:border-[#65402E]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#F56A3F] shrink-0" aria-hidden />
                Enterprise Operations Hub
              </div>
              <h1
                data-testid="enterprise-hub-heading"
                className="text-2xl sm:text-4xl font-black tracking-tight text-[#18181B] dark:text-[#FAFAFA]"
              >
                Automated Kitchen Operating System
              </h1>
              <p
                data-testid="enterprise-hub-description"
                className="text-sm sm:text-base max-w-2xl text-[#475569] dark:text-[#CBD5E1]"
              >
                Eliminate manual supplier typing with AI invoice scanning, auto-dispatch POs when par falls low, deplete stock live with POS registers, and reconcile directly to Xero/QuickBooks.
              </p>
            </div>

            <div
              data-testid="enterprise-hub-actions"
              className="flex flex-wrap items-center gap-3 shrink-0"
            >
              <Button
                variant="outline"
                size="sm"
                asChild
                className="font-bold border-[#F1CDBB] text-[#C2410C] hover:bg-[#FFF4EC] hover:text-[#9A3412] focus-visible:ring-[#F56A3F] dark:border-[#65402E] dark:text-[#FDBA91] dark:hover:bg-[#492C20] dark:hover:text-[#FDBA91]"
              >
                <Link to="/team">Staff & Roles (RBAC)</Link>
              </Button>
              <Button
                size="sm"
                asChild
                className="bg-[#C2410C] hover:bg-[#9A3412] active:bg-[#7C2D12] text-white font-bold shadow-md focus-visible:ring-2 focus-visible:ring-[#F56A3F] focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none"
              >
                <Link to="/billing">Enterprise Plan Details</Link>
              </Button>
            </div>
          </div>
        </div>

        {/* Feature Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="grid grid-cols-2 md:grid-cols-6 h-auto p-1.5 bg-muted/70 rounded-xl gap-1">
            <TabsTrigger
              value="invoice-scanner"
              className="py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 data-[state=active]:bg-background data-[state=active]:text-orange-600 data-[state=active]:shadow-sm"
            >
              <ScanLine className="h-4 w-4 shrink-0" />
              <span>AI Invoice Scanner</span>
            </TabsTrigger>
            <TabsTrigger
              value="auto-po"
              className="py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 data-[state=active]:bg-background data-[state=active]:text-orange-600 data-[state=active]:shadow-sm"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span>Auto Purchase Orders</span>
            </TabsTrigger>
            <TabsTrigger
              value="pos-sync"
              className="py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 data-[state=active]:bg-background data-[state=active]:text-orange-600 data-[state=active]:shadow-sm"
            >
              <Zap className="h-4 w-4 shrink-0" />
              <span>Live POS Depletion</span>
            </TabsTrigger>
            <TabsTrigger
              value="accounting"
              className="py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 data-[state=active]:bg-background data-[state=active]:text-orange-600 data-[state=active]:shadow-sm"
            >
              <Database className="h-4 w-4 shrink-0" />
              <span>Accounting Direct Sync</span>
            </TabsTrigger>
            <TabsTrigger
              value="portal-dispatch"
              className="py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 data-[state=active]:bg-background data-[state=active]:text-orange-600 data-[state=active]:shadow-sm"
            >
              <Building2 className="h-4 w-4 shrink-0" />
              <span>Portal & Dispatch</span>
            </TabsTrigger>
            <TabsTrigger
              value="extensions"
              className="py-2.5 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 data-[state=active]:bg-background data-[state=active]:text-orange-600 data-[state=active]:shadow-sm"
            >
              <Layers className="h-4 w-4 shrink-0" />
              <span>Extensions</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: AI INVOICE SCANNER */}
          <TabsContent value="invoice-scanner" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Scan Trigger Card */}
              <Card className="lg:col-span-1 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2 font-bold">
                    <ScanLine className="h-5 w-5 text-orange-600" />
                    Distributor Docket Scanner
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Snap a photo or feed distributor electronic dockets. AI extracts every item, pack weight, and wholesale unit price.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label className="text-xs font-semibold">Select Distributor Format</Label>
                    <div className="grid grid-cols-1 gap-2 mt-2">
                      {[
                        { id: "bidfood_nz", name: "Bidfood New Zealand", type: "Meat, Seafood & Specialty" },
                        { id: "gilmours_nz", name: "Gilmours Wholesale", type: "Produce & Daily Dairy" },
                        { id: "sysco_food", name: "Sysco Foodservice", type: "Bulk Dry Goods & Meats" },
                      ].map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setSelectedSample(d.id)}
                          className={`p-3 rounded-lg border text-left text-xs transition-all ${
                            selectedSample === d.id
                              ? "border-orange-500 bg-orange-500/10 font-bold"
                              : "border-border hover:bg-muted/50"
                          }`}
                        >
                          <div className="font-bold text-foreground">{d.name}</div>
                          <div className="text-[11px] text-muted-foreground">{d.type}</div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 border-2 border-dashed rounded-xl text-center space-y-2 bg-muted/20">
                    <Upload className="h-8 w-8 text-muted-foreground mx-auto" />
                    <p className="text-xs font-semibold text-foreground">
                      Upload Supplier Photo or PDF
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Supports JPG, PNG, PDF dockets up to 25MB
                    </p>
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="text-[11px] mt-2 block w-full"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploadFileName(file.name);
                        const reader = new FileReader();
                        reader.onload = () => {
                          const data = typeof reader.result === "string" ? reader.result : "";
                          setUploadFileData(data);
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="w-full text-xs mt-2"
                      onClick={() => receiveUploadedInvoiceMutation.mutate()}
                      disabled={receiveUploadedInvoiceMutation.isPending || !uploadFileData}
                    >
                      <FileCheck className="h-3.5 w-3.5 mr-1" />
                      {receiveUploadedInvoiceMutation.isPending ? "Parsing Upload..." : "Parse & Receive Uploaded Invoice"}
                    </Button>
                  </div>

                  <Button
                    onClick={() => scanMutation.mutate(selectedSample)}
                    disabled={scanMutation.isPending}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold h-11 shadow"
                  >
                    {scanMutation.isPending ? (
                      <>
                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                        Scanning with Gemini AI...
                      </>
                    ) : (
                      <>
                        <ScanLine className="h-4 w-4 mr-2" />
                        Scan Distributor Invoice
                      </>
                    )}
                  </Button>
                </CardContent>
              </Card>

              {/* Scanned Items & Price Audit Card */}
              <Card className="lg:col-span-2 shadow-sm">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="text-lg font-bold">
                      Scanned Line Items & Price Audit
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {scannedResult
                        ? `${scannedResult.distributor} — Docket #${scannedResult.invoiceNumber} (${scannedResult.date})`
                        : "Run a scan to extract line items and compare against current inventory costs."}
                    </CardDescription>
                  </div>
                  {scannedResult && (
                    <Button
                      size="sm"
                      onClick={() => applyInvoiceMutation.mutate(scannedResult)}
                      disabled={applyInvoiceMutation.isPending}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-sm"
                    >
                      <CheckCircle2 className="h-4 w-4 mr-1.5" />
                      {applyInvoiceMutation.isPending ? "Applying..." : "Approve & Update Stock"}
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  {!scannedResult ? (
                    <div className="py-16 text-center text-muted-foreground space-y-3">
                      <Receipt className="h-12 w-12 mx-auto text-muted-foreground/50" />
                      <p className="text-sm font-semibold">No invoice scanned yet</p>
                      <p className="text-xs max-w-sm mx-auto">
                        Click "Scan Distributor Invoice" on the left to test automated OCR line-item extraction.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-muted/50 font-bold uppercase text-muted-foreground border-b">
                            <tr>
                              <th className="px-3 py-2.5">Item Description</th>
                              <th className="px-3 py-2.5">SKU / Code</th>
                              <th className="px-3 py-2.5">Qty & Unit</th>
                              <th className="px-3 py-2.5">Wholesale Cost</th>
                              <th className="px-3 py-2.5">GST</th>
                              <th className="px-3 py-2.5 text-right">Line Total</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {scannedResult.items.map((item: any, i: number) => (
                              <tr key={i} className="hover:bg-muted/30">
                                <td className="px-3 py-2.5 font-bold text-foreground">
                                  {item.name}
                                </td>
                                <td className="px-3 py-2.5 font-mono text-muted-foreground">
                                  {item.code || "—"}
                                </td>
                                <td className="px-3 py-2.5">
                                  <span className="font-semibold">{item.qty}</span>{" "}
                                  <span className="text-muted-foreground">{item.unit}</span>
                                </td>
                                <td className="px-3 py-2.5 font-bold text-foreground">
                                  ${item.unitCost.toFixed(2)}
                                </td>
                                <td className="px-3 py-2.5 text-muted-foreground">
                                  ${item.gst.toFixed(2)}
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold text-orange-600">
                                  ${item.total.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-muted/40 rounded-lg text-xs">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                          <span>
                            Parsed with <strong>{scannedResult.parsedWith}</strong> (Confidence:{" "}
                            {(scannedResult.confidence * 100).toFixed(0)}%)
                          </span>
                        </div>
                        <div className="font-bold text-foreground text-sm">
                          Invoice Total: ${scannedResult.items.reduce((s: number, it: any) => s + it.total, 0).toFixed(2)}{" "}
                          {scannedResult.currency}
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg font-bold">PO Detail, Dispatch History & Receipt Reconciliation</CardTitle>
                <CardDescription className="text-xs">
                  Review ordered, received, invoiced, and outstanding quantities. Receive pilot-format invoices and post stock only after physical confirmation.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-col md:flex-row gap-3">
                  <div className="flex-1">
                    <Label className="text-xs font-semibold">Select Purchase Order</Label>
                    <select
                      className="w-full mt-1 h-10 rounded-md border bg-background px-3 text-sm"
                      value={selectedPoId}
                      onChange={(e) => setSelectedPoId(e.target.value)}
                    >
                      <option value="">Choose a PO...</option>
                      {(purchaseOrdersData?.purchaseOrders || []).map((po: any) => (
                        <option key={po.id} value={po.id}>
                          {po.poNumber} - {po.supplierName} ({po.status})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-full md:w-44">
                    <Label className="text-xs font-semibold">Invoice Number</Label>
                    <Input
                      value={manualInvoiceNumber}
                      onChange={(e) => setManualInvoiceNumber(e.target.value)}
                      className="mt-1 text-xs"
                      placeholder="INV-..."
                    />
                  </div>
                  <div className="w-full md:w-52">
                    <Label className="text-xs font-semibold">Supplier Override</Label>
                    <Input
                      value={manualSupplier}
                      onChange={(e) => setManualSupplier(e.target.value)}
                      className="mt-1 text-xs"
                      placeholder="Optional supplier"
                    />
                  </div>
                </div>

                {poDetailData?.receiptProgress && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg border p-3"><div className="text-muted-foreground">Ordered</div><div className="font-bold">{Number(poDetailData.receiptProgress.orderedQty || 0).toFixed(2)}</div></div>
                    <div className="rounded-lg border p-3"><div className="text-muted-foreground">Received</div><div className="font-bold">{Number(poDetailData.receiptProgress.receivedQty || 0).toFixed(2)}</div></div>
                    <div className="rounded-lg border p-3"><div className="text-muted-foreground">Invoiced</div><div className="font-bold">{Number(poDetailData.receiptProgress.invoicedQty || 0).toFixed(2)}</div></div>
                    <div className="rounded-lg border p-3"><div className="text-muted-foreground">Outstanding</div><div className="font-bold">{Number(poDetailData.receiptProgress.outstandingQty || 0).toFixed(2)}</div></div>
                  </div>
                )}

                {poDetailData?.lines?.length ? (
                  <div className="overflow-x-auto border rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/40">
                        <tr>
                          <th className="px-3 py-2 text-left">Item</th>
                          <th className="px-3 py-2 text-right">Ordered</th>
                          <th className="px-3 py-2 text-right">Received</th>
                          <th className="px-3 py-2 text-right">Invoiced</th>
                          <th className="px-3 py-2 text-right">Outstanding</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {poDetailData.lines.map((line: any) => (
                          <tr key={line.id}>
                            <td className="px-3 py-2 font-medium">{line.itemName}</td>
                            <td className="px-3 py-2 text-right">{Number(line.orderedQtyNumeric || 0).toFixed(2)}</td>
                            <td className="px-3 py-2 text-right">{Number(line.receivedQtyNumeric || 0).toFixed(2)}</td>
                            <td className="px-3 py-2 text-right">{Number(line.invoicedQtyNumeric || 0).toFixed(2)}</td>
                            <td className="px-3 py-2 text-right font-semibold">{Number(line.outstandingQtyNumeric || 0).toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">Select a purchase order to inspect detail and receipt progress.</div>
                )}

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!selectedPoId || dispatchAttemptMutation.isPending}
                    onClick={() => dispatchAttemptMutation.mutate(selectedPoId)}
                  >
                    <Send className="h-3.5 w-3.5 mr-1" />
                    Dispatch Attempt
                  </Button>
                  <Button
                    size="sm"
                    disabled={!selectedPoId || receiveInvoiceMutation.isPending}
                    onClick={() => receiveInvoiceMutation.mutate()}
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                  >
                    <FileCheck className="h-3.5 w-3.5 mr-1" />
                    Receive Invoice
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!lastReceivedInvoice?.id || confirmReceiptMutation.isPending}
                    onClick={() =>
                      confirmReceiptMutation.mutate(
                        `receipt-ui-${String(lastReceivedInvoice?.id || "none")}`
                      )
                    }
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                    Confirm Physical Receipt
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!lastReceivedInvoice?.id || approvePriceChangesMutation.isPending}
                    onClick={() => approvePriceChangesMutation.mutate()}
                  >
                    <DollarSign className="h-3.5 w-3.5 mr-1" />
                    Approve Price Changes
                  </Button>
                </div>

                {poDetailData?.dispatchHistory?.length ? (
                  <div className="space-y-1 text-xs">
                    <div className="font-semibold">Dispatch History</div>
                    {poDetailData.dispatchHistory.slice(0, 5).map((attempt: any) => (
                      <div key={attempt.id} className="rounded border px-3 py-2 flex items-center justify-between">
                        <span>{attempt.transport} / {attempt.idempotencyKey}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">{attempt.outcome}</span>
                          {attempt.outcome === "unknown" && !attempt.resolvedAt ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[10px]"
                              disabled={reconcileDispatchMutation.isPending}
                              onClick={() => reconcileDispatchMutation.mutate(attempt.id)}
                            >
                              Reconcile
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: AUTO PURCHASE ORDERS */}
          <TabsContent value="auto-po" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-1 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg font-bold flex items-center gap-2">
                    <ShoppingBag className="h-5 w-5 text-orange-600" />
                    Par-Level Order Rules
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Whenever prep pulls or walk-in cycle counts drop an ingredient below safety par, a purchase order is automatically drafted.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="p-4 bg-orange-500/10 border border-orange-500/20 rounded-xl space-y-1">
                    <div className="text-xs font-bold text-orange-600 uppercase">
                      Stock Below Safety Par
                    </div>
                    <div className="text-2xl font-black text-foreground">
                      {poSuggestions?.lowStockCount || 3} Ingredients
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Calculated from real-time depletion and upcoming event covers.
                    </p>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between py-1.5 border-b">
                      <span className="text-muted-foreground">Est. Total Reorder Cost:</span>
                      <span className="font-bold text-foreground">
                        ${(poSuggestions?.totalEstimatedCost || 642.5).toFixed(2)} NZD
                      </span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b">
                      <span className="text-muted-foreground">Auto-Dispatch Mode:</span>
                      <span className="font-bold text-emerald-600">Active (Review & Send)</span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg font-bold">
                    Drafted Purchase Orders by Supplier
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Grouped by distributor for immediate electronic dispatch or PDF export.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {Object.keys(poSuggestions?.ordersBySupplier || {
                    "Bidfood NZ": [
                      { name: "NZ Prime Grass-Fed Beef Tenderloin", suggestedOrderQty: 8, unit: "kg", unitCost: 48.5, estTotal: 388.0 },
                      { name: "Ora King Salmon Fillet", suggestedOrderQty: 5, unit: "kg", unitCost: 42.0, estTotal: 210.0 },
                    ],
                    "Gilmours Produce": [
                      { name: "Agria Potatoes Grade A", suggestedOrderQty: 40, unit: "kg", unitCost: 2.1, estTotal: 84.0 },
                      { name: "Heavy Cooking Cream 35%", suggestedOrderQty: 10, unit: "L", unitCost: 6.8, estTotal: 68.0 },
                    ],
                  }).map((supplierName) => {
                    const items = (poSuggestions?.ordersBySupplier || {})[supplierName] || [
                      { name: "NZ Prime Grass-Fed Beef Tenderloin", suggestedOrderQty: 8, unit: "kg", unitCost: 48.5, estTotal: 388.0 },
                    ];
                    const subtotal = items.reduce((s: number, it: any) => s + (it.estTotal || 0), 0);

                    return (
                      <div key={supplierName} className="border rounded-xl p-4 space-y-3 bg-card">
                        <div className="flex items-center justify-between">
                          <div>
                            <h4 className="font-bold text-foreground text-sm flex items-center gap-2">
                              <Building2 className="h-4 w-4 text-orange-600" />
                              {supplierName}
                            </h4>
                            <p className="text-[11px] text-muted-foreground">
                              {items.length} items queued for reorder
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-bold text-sm text-foreground">
                              ${subtotal.toFixed(2)}
                            </span>
                            <Button
                              size="sm"
                              className="bg-orange-600 hover:bg-orange-700 text-white font-bold h-8 text-xs"
                              onClick={() => dispatchPoMutation.mutate({ supplier: supplierName, items })}
                              disabled={dispatchPoMutation.isPending}
                            >
                              <Send className="h-3.5 w-3.5 mr-1" />
                              Dispatch PO
                            </Button>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-muted/40 text-muted-foreground font-semibold">
                              <tr>
                                <th className="px-3 py-2">Ingredient</th>
                                <th className="px-3 py-2">Order Quantity</th>
                                <th className="px-3 py-2">Est. Unit Price</th>
                                <th className="px-3 py-2 text-right">Subtotal</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {items.map((it: any, idx: number) => (
                                <tr key={idx}>
                                  <td className="px-3 py-2 font-medium text-foreground">{it.name}</td>
                                  <td className="px-3 py-2 font-bold">{it.suggestedOrderQty} {it.unit}</td>
                                  <td className="px-3 py-2 text-muted-foreground">${(it.unitCost || 0).toFixed(2)}</td>
                                  <td className="px-3 py-2 text-right font-semibold">${(it.estTotal || 0).toFixed(2)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 3: LIVE POS DEPLETION */}
          <TabsContent value="pos-sync" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card className="lg:col-span-1 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg font-bold flex items-center gap-2">
                    <Zap className="h-5 w-5 text-orange-600" />
                    POS Depletion Terminal
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Connects directly to Lightspeed, Clover, Toast, and Micros to deplete batch ingredients in real time as checks are rung up.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="font-bold text-foreground">POS connection control</span>
                    </div>
                    <span className="text-emerald-600 font-bold">{(posConnectionsData?.connections || []).length} linked</span>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Provider</Label>
                    <Input
                      value={posProvider}
                      onChange={(e) => setPosProvider(e.target.value)}
                      className="text-xs"
                      placeholder="lightspeed"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Location</Label>
                    <select
                      className="w-full h-10 rounded-md border bg-background px-3 text-xs"
                      value={posLocationId}
                      onChange={(e) => setPosLocationId(e.target.value)}
                    >
                      <option value="">Select location...</option>
                      {(enterpriseLocations?.locations || []).map((loc: any) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.code} - {loc.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">External Event ID (idempotency)</Label>
                    <Input
                      value={posExternalEventId}
                      onChange={(e) => setPosExternalEventId(e.target.value)}
                      className="text-xs"
                      placeholder="POS-EVT-12345"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Simulate Rung-Up Dish</Label>
                    <Input
                      value={posItem}
                      onChange={(e) => setPosItem(e.target.value)}
                      className="text-xs"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Quantity Sold</Label>
                    <Input
                      type="number"
                      min={1}
                      max={50}
                      value={posQty}
                      onChange={(e) => setPosQty(Number(e.target.value) || 1)}
                      className="text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => upsertPosConnectionMutation.mutate()}
                      disabled={upsertPosConnectionMutation.isPending}
                      className="text-xs"
                    >
                      Save Connection
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => upsertPosMappingMutation.mutate()}
                      disabled={upsertPosMappingMutation.isPending}
                      className="text-xs"
                    >
                      Save Mapping
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Mapping Menu Item Name</Label>
                    <Input
                      value={mappingMenuItemName}
                      onChange={(e) => setMappingMenuItemName(e.target.value)}
                      className="text-xs"
                      placeholder="Prime Angus Ribeye Steak (300g)"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Mapping Menu Item Key</Label>
                    <Input
                      value={mappingMenuItemKey}
                      onChange={(e) => setMappingMenuItemKey(e.target.value)}
                      className="text-xs"
                      placeholder="prime angus ribeye steak 300g"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Recipe ID</Label>
                    <Input
                      value={mappingRecipeId}
                      onChange={(e) => setMappingRecipeId(e.target.value)}
                      className="text-xs"
                      placeholder="UUID recipe id"
                    />
                  </div>

                  <Button
                    onClick={() => posSaleMutation.mutate()}
                    disabled={posSaleMutation.isPending}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold h-10 shadow"
                  >
                    <Zap className="h-4 w-4 mr-2" />
                    Fire POS Order & Deplete
                  </Button>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-lg font-bold">
                    Live Ingredient Depletion Stream
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Watch inventory grams, liters, and cuts deplete automatically as covers are ordered.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {posLog.length === 0 ? (
                    <div className="py-16 text-center text-muted-foreground space-y-2">
                      <Zap className="h-10 w-10 text-muted-foreground/40 mx-auto" />
                      <p className="text-xs font-semibold">Ready for live POS feed</p>
                      <p className="text-[11px]">
                        Click "Fire POS Order & Deplete" to simulate a table check ringing up at your register.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {posLog.map((log, idx) => (
                        <div key={idx} className="p-3 border rounded-xl bg-card space-y-2 text-xs">
                          <div className="flex items-center justify-between font-bold">
                            <span className="text-foreground">
                              Ticket {log.ticketId}: {log.quantitySold}x {log.menuItemName}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {new Date(log.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                            {log.depletions.map((d: any, i: number) => (
                              <div key={i} className="p-2 bg-muted/40 rounded border text-[11px]">
                                <div className="text-muted-foreground truncate">{d.ingredient}</div>
                                <div className="font-bold text-destructive">
                                  -{d.amount.toFixed(2)} {d.unit}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="rounded-lg border p-3 space-y-2">
                      <div className="text-xs font-semibold">Connections</div>
                      <div className="space-y-1 max-h-40 overflow-auto">
                        {(posConnectionsData?.connections || []).map((conn: any) => (
                          <div key={conn.id} className="text-[11px] border rounded px-2 py-1">
                            <div className="font-semibold">{conn.provider}</div>
                            <div className="text-muted-foreground">{conn.status} · {conn.locationId || "org-wide"}</div>
                          </div>
                        ))}
                        {!(posConnectionsData?.connections || []).length ? <div className="text-[11px] text-muted-foreground">No connections yet.</div> : null}
                      </div>
                    </div>

                    <div className="rounded-lg border p-3 space-y-2">
                      <div className="text-xs font-semibold">Depletion Mappings</div>
                      <div className="space-y-1 max-h-40 overflow-auto">
                        {(posMappingsData?.mappings || []).slice(0, 20).map((map: any) => (
                          <div key={map.id} className="text-[11px] border rounded px-2 py-1">
                            <div className="font-semibold">{map.menuItemName}</div>
                            <div className="text-muted-foreground">{map.menuItemKey} → {map.recipeId || "missing recipe"}</div>
                          </div>
                        ))}
                        {!(posMappingsData?.mappings || []).length ? <div className="text-[11px] text-muted-foreground">No mappings yet.</div> : null}
                      </div>
                    </div>

                    <div className="rounded-lg border p-3 space-y-2">
                      <div className="text-xs font-semibold">Exceptions</div>
                      <div className="space-y-1 max-h-40 overflow-auto">
                        {(posExceptionsData?.exceptions || []).slice(0, 20).map((log: any) => (
                          <div key={log.id} className="text-[11px] border rounded px-2 py-1">
                            <div className="font-semibold">{log.ingredientName}</div>
                            <div className="text-muted-foreground">{log.status} · {log.reason || "n/a"}</div>
                          </div>
                        ))}
                        {!(posExceptionsData?.exceptions || []).length ? <div className="text-[11px] text-muted-foreground">No active exceptions.</div> : null}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* TAB 4: PORTAL + DISPATCH */}
          <TabsContent value="portal-dispatch" className="space-y-6">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg font-bold">Corporate Ordering Portal & Multi-Site Dispatch</CardTitle>
                <CardDescription className="text-xs">
                  Create corporate portal accounts, capture orders with idempotent references, acknowledge, and dispatch/deliver manifests.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input value={portalClientName} onChange={(e) => setPortalClientName(e.target.value)} placeholder="Client name" className="text-xs" />
                  <Input value={portalClientEmail} onChange={(e) => setPortalClientEmail(e.target.value)} placeholder="client@company.com" className="text-xs" />
                  <Button size="sm" variant="outline" onClick={() => createPortalAccountMutation.mutate()} disabled={createPortalAccountMutation.isPending}>
                    Save Portal Account
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                  <select
                    className="h-10 rounded-md border bg-background px-3 text-xs"
                    value={portalAccountId}
                    onChange={(e) => setPortalAccountId(e.target.value)}
                  >
                    <option value="">Select account...</option>
                    {(portalAccountsData?.accounts || []).map((account: any) => (
                      <option key={account.id} value={account.id}>
                        {account.clientName} ({account.clientEmail})
                      </option>
                    ))}
                  </select>
                  <Input value={portalOrderItemName} onChange={(e) => setPortalOrderItemName(e.target.value)} placeholder="Order line item" className="text-xs" />
                  <Input value={portalOrderQty} onChange={(e) => setPortalOrderQty(e.target.value)} placeholder="Qty" className="text-xs" />
                  <Button size="sm" onClick={() => createPortalOrderMutation.mutate()} disabled={createPortalOrderMutation.isPending} className="bg-orange-600 hover:bg-orange-700 text-white">
                    Create Portal Order
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input value={portalOrderId} onChange={(e) => setPortalOrderId(e.target.value)} placeholder="Order ID for manifest" className="text-xs" />
                  <Button size="sm" variant="outline" onClick={() => createManifestMutation.mutate()} disabled={createManifestMutation.isPending}>
                    Create Dispatch Manifest
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="text-xs font-semibold">Portal Accounts</div>
                    <div className="space-y-1 max-h-48 overflow-auto">
                      {(portalAccountsData?.accounts || []).map((account: any) => (
                        <div key={account.id} className="text-[11px] border rounded px-2 py-1">
                          <div className="font-semibold">{account.clientName}</div>
                          <div className="text-muted-foreground">{account.clientEmail} · {account.status}</div>
                        </div>
                      ))}
                      {!(portalAccountsData?.accounts || []).length ? <div className="text-[11px] text-muted-foreground">No accounts yet.</div> : null}
                    </div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="text-xs font-semibold">Corporate Orders</div>
                    <div className="space-y-1 max-h-48 overflow-auto">
                      {(portalOrdersData?.orders || []).map((order: any) => (
                        <div key={order.id} className="text-[11px] border rounded px-2 py-1">
                          <div className="font-semibold">{order.orderNumber}</div>
                          <div className="text-muted-foreground">{order.status} · {order.locationId || "unscoped"}</div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 mt-1 text-[10px]"
                            onClick={() => acknowledgePortalOrderMutation.mutate(order.id)}
                            disabled={acknowledgePortalOrderMutation.isPending}
                          >
                            Acknowledge
                          </Button>
                        </div>
                      ))}
                      {!(portalOrdersData?.orders || []).length ? <div className="text-[11px] text-muted-foreground">No orders yet.</div> : null}
                    </div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="text-xs font-semibold">Dispatch Manifests</div>
                    <div className="space-y-1 max-h-48 overflow-auto">
                      {(dispatchManifestsData?.manifests || []).map((manifest: any) => (
                        <div key={manifest.id} className="text-[11px] border rounded px-2 py-1">
                          <div className="font-semibold">{manifest.trackingRef || manifest.id}</div>
                          <div className="text-muted-foreground">{manifest.status} · {manifest.locationId || "unscoped"}</div>
                          <div className="flex gap-1 mt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[10px]"
                              onClick={() => dispatchManifestMutation.mutate(manifest.id)}
                              disabled={dispatchManifestMutation.isPending}
                            >
                              Dispatch
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[10px]"
                              onClick={() => deliverManifestMutation.mutate(manifest.id)}
                              disabled={deliverManifestMutation.isPending}
                            >
                              Deliver
                            </Button>
                          </div>
                        </div>
                      ))}
                      {!(dispatchManifestsData?.manifests || []).length ? <div className="text-[11px] text-muted-foreground">No manifests yet.</div> : null}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 5: EXTENSIONS + FLAGS + METRICS */}
          <TabsContent value="extensions" className="space-y-6">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg font-bold">Demand-Led Extensions Framework</CardTitle>
                <CardDescription className="text-xs">
                  Manage extension definitions, feature rollouts by location, and measurable adoption/value metrics.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input value={extensionKey} onChange={(e) => setExtensionKey(e.target.value)} placeholder="extension_key" className="text-xs" />
                  <Input value={extensionName} onChange={(e) => setExtensionName(e.target.value)} placeholder="Extension display name" className="text-xs md:col-span-2" />
                  <Button size="sm" onClick={() => saveExtensionMutation.mutate()} disabled={saveExtensionMutation.isPending}>
                    Save Extension
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input value={flagKey} onChange={(e) => setFlagKey(e.target.value)} placeholder="flag_key" className="text-xs" />
                  <Input value={flagRolloutPct} onChange={(e) => setFlagRolloutPct(e.target.value)} placeholder="Rollout %" className="text-xs" />
                  <Button size="sm" variant="outline" onClick={() => saveFeatureFlagMutation.mutate()} disabled={saveFeatureFlagMutation.isPending}>
                    Save Feature Flag
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
                  <select
                    className="h-10 rounded-md border bg-background px-3 text-xs"
                    value={metricExtensionId}
                    onChange={(e) => setMetricExtensionId(e.target.value)}
                  >
                    <option value="">Select extension...</option>
                    {(enterpriseExtensionsData?.extensions || []).map((ext: any) => (
                      <option key={ext.id} value={ext.id}>
                        {ext.extensionKey} ({ext.status})
                      </option>
                    ))}
                  </select>
                  <Input value={metricKey} onChange={(e) => setMetricKey(e.target.value)} placeholder="metric_key" className="text-xs" />
                  <Input value={metricValue} onChange={(e) => setMetricValue(e.target.value)} placeholder="value" className="text-xs" />
                  <Button size="sm" variant="outline" onClick={() => postExtensionMetricMutation.mutate()} disabled={postExtensionMetricMutation.isPending}>
                    Post Metric
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="text-xs font-semibold">Extensions</div>
                    <div className="space-y-1 max-h-52 overflow-auto">
                      {(enterpriseExtensionsData?.extensions || []).map((ext: any) => (
                        <div key={ext.id} className="text-[11px] border rounded px-2 py-1">
                          <div className="font-semibold">{ext.displayName}</div>
                          <div className="text-muted-foreground">{ext.extensionKey} · {ext.status}</div>
                        </div>
                      ))}
                      {!(enterpriseExtensionsData?.extensions || []).length ? <div className="text-[11px] text-muted-foreground">No extensions yet.</div> : null}
                    </div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="text-xs font-semibold">Feature Flags</div>
                    <div className="space-y-1 max-h-52 overflow-auto">
                      {(enterpriseFlagsData?.flags || []).map((flag: any) => (
                        <div key={flag.id} className="text-[11px] border rounded px-2 py-1">
                          <div className="font-semibold">{flag.flagKey}</div>
                          <div className="text-muted-foreground">{flag.status} · {flag.rolloutPct}%</div>
                        </div>
                      ))}
                      {!(enterpriseFlagsData?.flags || []).length ? <div className="text-[11px] text-muted-foreground">No flags yet.</div> : null}
                    </div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-2">
                    <div className="text-xs font-semibold">Effective Flags ({posLocationId ? "location-scoped" : "org-wide"})</div>
                    <div className="space-y-1 max-h-52 overflow-auto">
                      {(enterpriseEffectiveFlagsData?.effectiveFlags || []).map((flag: any) => (
                        <div key={flag.id} className="text-[11px] border rounded px-2 py-1">
                          <div className="font-semibold">{flag.flagKey}</div>
                          <div className="text-muted-foreground">effective · {flag.rolloutPct}%</div>
                        </div>
                      ))}
                      {!(enterpriseEffectiveFlagsData?.effectiveFlags || []).length ? <div className="text-[11px] text-muted-foreground">No effective flags.</div> : null}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border p-3 space-y-2">
                  <div className="text-xs font-semibold">Extension Metrics</div>
                  <div className="space-y-1 max-h-52 overflow-auto">
                    {(extensionMetricsData?.metrics || []).map((metric: any) => (
                      <div key={metric.id} className="text-[11px] border rounded px-2 py-1">
                        <div className="font-semibold">{metric.metricKey}</div>
                        <div className="text-muted-foreground">{Number(metric.metricValue || 0).toFixed(4)} · {new Date(metric.measuredAt).toLocaleString()}</div>
                      </div>
                    ))}
                    {!(extensionMetricsData?.metrics || []).length ? <div className="text-[11px] text-muted-foreground">No metrics posted yet.</div> : null}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 6: ACCOUNTING DIRECT SYNC */}
          <TabsContent value="accounting" className="space-y-6">
            <Card className="shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg font-bold flex items-center gap-2">
                  <Database className="h-5 w-5 text-orange-600" />
                  Xero Connection, Sync and Reconciliation
                </CardTitle>
                <CardDescription className="text-xs">
                  Connect an authorised Xero organisation, sync approved invoices with stable external references, reconcile uncertain outcomes, and process reviewed credit notes.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-lg border p-3">
                    <div className="text-muted-foreground">Connection Status</div>
                    <div className="font-bold">{xeroSettings?.connection?.status || "disconnected"}</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-muted-foreground">Xero Tenant</div>
                    <div className="font-bold">{xeroSettings?.connection?.tenantName || "Not selected"}</div>
                  </div>
                  <div className="rounded-lg border p-3">
                    <div className="text-muted-foreground">Token Expires</div>
                    <div className="font-bold">
                      {xeroSettings?.connection?.tokenExpiresAt
                        ? new Date(xeroSettings.connection.tokenExpiresAt).toLocaleString()
                        : "N/A"}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => xeroConnectStartMutation.mutate()}
                    disabled={xeroConnectStartMutation.isPending}
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                  >
                    Start Connect / Reconnect
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => xeroDisconnectMutation.mutate()}
                    disabled={xeroDisconnectMutation.isPending}
                  >
                    Disconnect
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input value={xeroState} onChange={(e) => setXeroState(e.target.value)} placeholder="OAuth state" className="text-xs" />
                  <Input value={xeroCode} onChange={(e) => setXeroCode(e.target.value)} placeholder="OAuth code" className="text-xs md:col-span-2" />
                  <Button size="sm" onClick={() => xeroExchangeMutation.mutate()} disabled={xeroExchangeMutation.isPending}>
                    Exchange Code
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input
                    value={xeroOauthStateId}
                    onChange={(e) => setXeroOauthStateId(e.target.value)}
                    placeholder="OAuth state ID"
                    className="text-xs md:col-span-2"
                  />
                  <Input
                    value={selectedTenantId}
                    onChange={(e) => setSelectedTenantId(e.target.value)}
                    placeholder="Tenant ID"
                    className="text-xs"
                  />
                  <Button
                    size="sm"
                    onClick={() => xeroSelectTenantMutation.mutate()}
                    disabled={xeroSelectTenantMutation.isPending}
                  >
                    Confirm Tenant
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                  <Input
                    value={xeroSyncEventId}
                    onChange={(e) => setXeroSyncEventId(e.target.value)}
                    placeholder="Approved event ID"
                    className="text-xs md:col-span-2"
                  />
                  <Button
                    size="sm"
                    className="bg-orange-600 hover:bg-orange-700 text-white"
                    onClick={() => xeroInvoiceSyncMutation.mutate()}
                    disabled={xeroInvoiceSyncMutation.isPending}
                  >
                    Sync Approved Invoice
                  </Button>
                </div>

                <div className="rounded-lg border p-3 space-y-2">
                  <div className="text-xs font-semibold">Reconciliation Records</div>
                  <div className="space-y-2 max-h-56 overflow-auto">
                    {(xeroReconciliation?.records || []).slice(0, 10).map((record: any) => (
                      <div key={record.id} className="flex flex-col md:flex-row md:items-center justify-between border rounded p-2 text-xs gap-2">
                        <div>
                          <div className="font-semibold">{record.localInvoiceNumber} · {record.status}</div>
                          <div className="text-muted-foreground">{record.externalReference}</div>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            onClick={() => xeroRetryMutation.mutate(record.id)}
                            disabled={xeroRetryMutation.isPending}
                          >
                            Retry
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            onClick={() => xeroReconcileMutation.mutate(record.id)}
                            disabled={xeroReconcileMutation.isPending}
                          >
                            Reconcile
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px]"
                            onClick={() => xeroCreateCreditNoteMutation.mutate(record.id)}
                            disabled={xeroCreateCreditNoteMutation.isPending}
                          >
                            Credit Note
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <Input
                    value={creditNoteReason}
                    onChange={(e) => setCreditNoteReason(e.target.value)}
                    placeholder="Credit note reason"
                    className="text-xs md:col-span-2"
                  />
                  <Input
                    value={creditNoteAmount}
                    onChange={(e) => setCreditNoteAmount(e.target.value)}
                    placeholder="Amount"
                    className="text-xs"
                  />
                </div>

                <div className="rounded-lg border p-3 space-y-2">
                  <div className="text-xs font-semibold">Reviewed Credit Notes</div>
                  <div className="space-y-2 max-h-48 overflow-auto">
                    {(xeroCreditNotes?.creditNotes || []).slice(0, 10).map((credit: any) => (
                      <div key={credit.id} className="flex items-center justify-between border rounded p-2 text-xs">
                        <div>
                          <div className="font-semibold">{credit.reason}</div>
                          <div className="text-muted-foreground">
                            {Number(credit.amount || 0).toFixed(2)} {credit.currency} · {credit.status}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px]"
                          onClick={() => xeroReviewCreditMutation.mutate(credit.id)}
                          disabled={xeroReviewCreditMutation.isPending}
                        >
                          Review & Sync
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                { name: "Xero", logo: "X", desc: "Auto-reconciles supplier invoices & COGS accounts directly into your NZ Xero ledger.", active: true },
                { name: "QuickBooks Online", logo: "QB", desc: "Pushes itemized inventory transactions, credit notes, and supplier bills.", active: false },
                { name: "Sage Intacct", logo: "S", desc: "Enterprise hospitality ERP syncing for multi-unit caterers.", active: false },
              ].map((acc) => (
                <Card key={acc.name} className="shadow-sm flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-center justify-between mb-1">
                      <div className="w-9 h-9 rounded-lg bg-orange-600/10 text-orange-600 font-black flex items-center justify-center text-sm">
                        {acc.logo}
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                        acc.active
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
                          : "bg-muted text-muted-foreground"
                      }`}>
                        {acc.active ? "Connected" : "Available"}
                      </span>
                    </div>
                    <CardTitle className="text-base font-bold">{acc.name}</CardTitle>
                    <CardDescription className="text-xs">{acc.desc}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button
                      onClick={() => syncAccountingMutation.mutate(acc.name)}
                      disabled={syncAccountingMutation.isPending}
                      className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs h-9"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${syncAccountingMutation.isPending ? "animate-spin" : ""}`} />
                      Sync Journal Entries
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>

            {lastJournal && (
              <Card className="shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base font-bold flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                    Last Accounting Sync: {lastJournal.journalId} ({lastJournal.provider})
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Reconciled at {new Date(lastJournal.syncedAt).toLocaleTimeString()}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-muted font-bold uppercase text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2">Account Code</th>
                          <th className="px-3 py-2">Account Name</th>
                          <th className="px-3 py-2">Debit ($)</th>
                          <th className="px-3 py-2 text-right">Credit ($)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {lastJournal.accountsUpdated.map((acc: any, idx: number) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-mono">{acc.code}</td>
                            <td className="px-3 py-2 font-bold">{acc.name}</td>
                            <td className="px-3 py-2 text-foreground font-semibold">
                              {acc.debit > 0 ? `$${acc.debit.toFixed(2)}` : "—"}
                            </td>
                            <td className="px-3 py-2 text-right text-foreground font-semibold">
                              {acc.credit > 0 ? `$${acc.credit.toFixed(2)}` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </main>

      {/* PO Dispatch Confirmation Dialog */}
      <Dialog open={isPoModalOpen} onOpenChange={setIsPoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              Purchase Order Dispatched!
            </DialogTitle>
            <DialogDescription className="text-xs">
              Official purchase order transmitted to distributor sales rep.
            </DialogDescription>
          </DialogHeader>

          {dispatchedPO && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-muted rounded-lg space-y-1">
                <div className="flex justify-between font-bold">
                  <span>PO Number:</span>
                  <span className="font-mono text-orange-600">{dispatchedPO.poNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Supplier:</span>
                  <span className="font-semibold text-foreground">{dispatchedPO.supplier}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Delivery Required By:</span>
                  <span className="font-semibold text-foreground">{dispatchedPO.deliveryDate}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total Value:</span>
                  <span className="font-bold text-foreground">${dispatchedPO.totalCost.toFixed(2)} NZD</span>
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                EDI docket sent to <code>orders@{dispatchedPO.supplier.toLowerCase().replace(/\s+/g, "")}.co.nz</code>. A copy is logged in CaterCalc inventory transactions.
              </p>
            </div>
          )}

          <div className="pt-2">
            <Button
              onClick={() => setIsPoModalOpen(false)}
              className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold"
            >
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
