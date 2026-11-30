import React, { useState, useEffect, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FileSpreadsheet, Download, CheckCircle2, AlertCircle, ShieldCheck } from "lucide-react";

interface XeroExportDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventName: string;
  hasPro: boolean;
}

interface XeroPreview {
  eventId: string;
  eventName: string;
  eventDate: string;
  quoteId: string | null;
  invoiceNumber: string;
  xeroContactName: string;
  xeroContactEmail: string | null;
  invoiceDate: string;
  dueDate: string | null;
  subtotalExclGst: number;
  gstAmount: number;
  totalInclGst: number;
  depositDeducted: number;
  amountDue: number;
  lineItems: Array<{
    description: string;
    quantity: number;
    unitAmount: number;
    taxType: string;
    lineTotal: number;
  }>;
  taxTreatment: string;
  validatedAgainstTestOrg: boolean;
  existingExport: any | null;
}

export default function XeroExportDialog({
  isOpen,
  onOpenChange,
  eventId,
  eventName,
  hasPro,
}: XeroExportDialogProps) {
  const [preview, setPreview] = useState<XeroPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<{ success: boolean; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchPreview = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    setValidationResult(null);
    try {
      const res = await fetch(`/api/events/${eventId}/xero-export`);
      if (!res.ok) throw new Error("Failed to load Xero invoice preview");
      const data = await res.json();
      setPreview(data);
      if (data.validatedAgainstTestOrg) {
        setValidationResult({
          success: true,
          message: "Previously validated against Xero test organisation.",
        });
      }
    } catch (err: any) {
      setError(err.message || "Failed to load preview");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (isOpen && eventId) fetchPreview();
  }, [isOpen, eventId, fetchPreview]);

  const handleValidateTestOrg = async () => {
    setValidating(true);
    setError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/xero-export/validate`, { method: "POST" });
      if (!res.ok) throw new Error("Validation against test organization failed");
      const data = await res.json();
      setValidationResult(data);
      fetchPreview();
    } catch (err: any) {
      setError(err.message || "Validation failed");
    } finally {
      setValidating(false);
    }
  };

  const handleDownloadCsv = () => {
    if (!preview?.validatedAgainstTestOrg) {
      setError("Please validate format before downloading.");
      return;
    }
    window.location.href = `/api/events/${eventId}/xero-export/download`;
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
              <DialogTitle className="text-xl font-bold">Xero Sales Invoice Export</DialogTitle>
            </div>
            {preview?.validatedAgainstTestOrg ? (
              <Badge className="bg-sky-100 text-sky-800 border-sky-200">Validated</Badge>
            ) : (
              <Badge className="bg-slate-100 text-slate-800 border-slate-200">Draft</Badge>
            )}
          </div>
          <DialogDescription>
            Produce a reviewable Xero-ready sales invoice for {eventName} with explicit deposit deduction.
          </DialogDescription>
        </DialogHeader>

        {!hasPro ? (
          <div className="p-8 text-center bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
            <h3 className="font-bold text-slate-900">Pro Commercial Feature</h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Xero integration and validation requires Pro Commercial.
            </p>
          </div>
        ) : loading && !preview ? (
          <div className="py-12 text-center text-slate-500">Generating Xero invoice preview...</div>
        ) : error ? (
          <div className="p-4 bg-red-50 text-red-700 rounded-lg text-sm">{error}</div>
        ) : preview ? (
          <div className="space-y-6">
            {validationResult && (
              <div
                className={`p-4 rounded-xl text-sm flex items-center space-x-3 ${
                  validationResult.success
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-amber-50 text-amber-800 border border-amber-200"
                }`}
              >
                <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600" />
                <div>
                  <span className="font-semibold block">Validation</span>
                  <span className="text-xs">{validationResult.message}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">Invoice Number</span>
                <div className="text-sm font-bold text-slate-900 font-mono mt-0.5">{preview.invoiceNumber}</div>
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">Contact</span>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">{preview.xeroContactName}</div>
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">Tax</span>
                <div className="text-sm font-medium text-slate-900 mt-0.5">{preview.taxTreatment}</div>
              </div>
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase">Event Date</span>
                <div className="text-sm font-medium text-slate-900 mt-0.5">
                  {new Date(preview.eventDate).toLocaleDateString()}
                </div>
              </div>
            </div>

            <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-2 max-w-md ml-auto">
              <div className="flex justify-between text-sm">
                <span>Subtotal:</span>
                <span>NZ${preview.subtotalExclGst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span>GST:</span>
                <span>NZ${preview.gstAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm font-semibold">
                <span>Total:</span>
                <span>NZ${preview.totalInclGst.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-sm text-emerald-700">
                <span>Deposit Deducted:</span>
                <span>- NZ${preview.depositDeducted.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-base font-bold">
                <span>Amount Due:</span>
                <span>NZ${preview.amountDue.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-slate-200">
              <Button variant="outline" className="border-slate-300" onClick={handleValidateTestOrg} disabled={validating}>
                <ShieldCheck className="w-4 h-4 mr-2 text-sky-600" />
                {validating ? "Validating..." : "Validate Against Test Org"}
              </Button>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={handleDownloadCsv}
                disabled={!preview.validatedAgainstTestOrg}
              >
                <Download className="w-4 h-4 mr-2" />
                Download Xero CSV
              </Button>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
