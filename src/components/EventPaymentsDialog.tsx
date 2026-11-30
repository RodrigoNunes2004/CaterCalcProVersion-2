import React, { useState, useEffect, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  CreditCard,
  Plus,
  DollarSign,
  Send,
  CheckCircle2,
  AlertCircle,
  Clock,
  ShieldCheck,
} from "lucide-react";

interface EventPaymentsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventName: string;
  hasPro: boolean;
}

interface PaymentRecord {
  id: string;
  paymentNumber: string;
  status: string;
  paymentType: string;
  amount: string;
  currency: string;
  clientName?: string;
  clientEmail?: string;
  paidAt?: string;
  notes?: string;
  createdAt: string;
}

interface ReminderRecord {
  id: string;
  reminderType: string;
  status: string;
  scheduledFor: string;
  recipientEmail: string;
  subject: string;
}

interface PaymentSummary {
  eventId: string;
  quoteId: string | null;
  quoteNumber: string | null;
  quoteTotalInclGst: number;
  totalPaid: number;
  outstandingBalance: number;
  paymentStatus: "unpaid" | "deposit_paid" | "partially_paid" | "fully_paid" | "refunded";
  payments: PaymentRecord[];
  reminders: ReminderRecord[];
}

export default function EventPaymentsDialog({
  isOpen,
  onOpenChange,
  eventId,
  eventName,
  hasPro,
}: EventPaymentsDialogProps) {
  const [summary, setSummary] = useState<PaymentSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [paymentType, setPaymentType] = useState("manual_deposit");
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [stripeAmount, setStripeAmount] = useState("");
  const [stripeLinkUrl, setStripeLinkUrl] = useState<string | null>(null);
  const [generatingLink, setGeneratingLink] = useState(false);

  const fetchSummary = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/events/${eventId}/payments`);
      if (!res.ok) throw new Error("Failed to load payment history");
      const data = await res.json();
      setSummary(data);
      if (data.outstandingBalance > 0 && !stripeAmount) {
        setStripeAmount(data.outstandingBalance.toString());
        setAmount(data.outstandingBalance.toString());
      }
    } catch (err: any) {
      setError(err.message || "Failed to load payments");
    } finally {
      setLoading(false);
    }
  }, [eventId, stripeAmount]);

  useEffect(() => {
    if (isOpen && eventId) fetchSummary();
  }, [isOpen, eventId, fetchSummary]);

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || isNaN(Number(amount))) {
      setError("Please enter a valid amount");
      return;
    }
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`/api/events/${eventId}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: parseFloat(amount),
          paymentType,
          clientName,
          clientEmail,
          notes,
          quoteId: summary?.quoteId,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to record payment");
      }
      const data = await res.json();
      setSummary(data.summary);
      setSuccessMsg("Payment successfully recorded!");
      setAmount("");
      setNotes("");
    } catch (err: any) {
      setError(err.message || "Failed to record payment");
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateStripeLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasPro) {
      setError("Stripe payment links and webhook sync require Pro Commercial");
      return;
    }
    if (!stripeAmount || isNaN(Number(stripeAmount))) {
      setError("Enter valid amount for payment link");
      return;
    }
    setGeneratingLink(true);
    setError(null);
    setStripeLinkUrl(null);
    try {
      const res = await fetch(`/api/events/${eventId}/payments/stripe-link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: parseFloat(stripeAmount),
          description: `Balance payment for ${eventName}`,
          clientEmail: clientEmail || summary?.payments[0]?.clientEmail,
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || "Failed to generate Stripe link");
      }
      const data = await res.json();
      setStripeLinkUrl(data.paymentUrl);
      setSuccessMsg("Stripe payment link generated successfully!");
      fetchSummary();
    } catch (err: any) {
      setError(err.message || "Failed to generate payment link");
    } finally {
      setGeneratingLink(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "fully_paid":
        return <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">Fully Paid</Badge>;
      case "deposit_paid":
        return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Deposit Paid</Badge>;
      case "partially_paid":
        return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Partially Paid</Badge>;
      default:
        return <Badge className="bg-slate-100 text-slate-800 border-slate-200">Unpaid</Badge>;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <CreditCard className="w-5 h-5 text-sky-600" />
              <DialogTitle className="text-xl font-bold">Payments, Deposits & Balances</DialogTitle>
            </div>
            {summary && getStatusBadge(summary.paymentStatus)}
          </div>
          <DialogDescription>
            Manage customer deposits, payment history, Stripe checkout links, and automated reminders for {eventName}.
          </DialogDescription>
        </DialogHeader>

        {loading && !summary ? (
          <div className="py-12 text-center text-slate-500">Loading payment summary...</div>
        ) : error ? (
          <div className="p-4 bg-red-50 text-red-700 rounded-lg text-sm flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        ) : summary ? (
          <div className="space-y-6">
            {successMsg && (
              <div className="p-3 bg-emerald-50 text-emerald-700 rounded-lg text-sm flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Quote Total</span>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  NZ${summary.quoteTotalInclGst.toFixed(2)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Paid</span>
                <div className="text-2xl font-bold text-emerald-600 mt-1">
                  NZ${summary.totalPaid.toFixed(2)}
                </div>
              </div>
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Outstanding</span>
                <div className="text-2xl font-bold text-amber-600 mt-1">
                  NZ${summary.outstandingBalance.toFixed(2)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4">
                <h3 className="font-semibold text-slate-900 flex items-center space-x-2">
                  <DollarSign className="w-4 h-4 text-sky-600" />
                  <span>Record Manual Payment</span>
                </h3>
                <form onSubmit={handleRecordPayment} className="space-y-3">
                  <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" required />
                  <select
                    className="w-full h-10 px-3 rounded-md border border-slate-300 text-sm bg-white"
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value)}
                  >
                    <option value="manual_deposit">Deposit</option>
                    <option value="manual_balance">Balance</option>
                    <option value="manual_correction">Correction</option>
                    <option value="refund">Refund</option>
                  </select>
                  <Input type="text" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Client Name" />
                  <Input type="email" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="Client Email" />
                  <Input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" />
                  <Button type="submit" className="w-full bg-sky-600 hover:bg-sky-700 text-white" disabled={loading}>
                    <Plus className="w-4 h-4 mr-1.5" />
                    Record Payment
                  </Button>
                </form>
              </div>

              <div className="bg-slate-50 p-5 rounded-xl border border-slate-200 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-slate-900 flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Stripe Payment Link (Pro)</span>
                  </h3>
                </div>
                {hasPro ? (
                  <form onSubmit={handleGenerateStripeLink} className="space-y-3">
                    <Input
                      type="number"
                      step="0.01"
                      value={stripeAmount}
                      onChange={(e) => setStripeAmount(e.target.value)}
                      placeholder="Link Amount"
                      required
                    />
                    <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white" disabled={generatingLink}>
                      <Send className="w-4 h-4 mr-1.5" />
                      Generate Stripe Payment Link
                    </Button>
                    {stripeLinkUrl && (
                      <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs">
                        <span className="font-semibold text-emerald-900 block">Payment Link Ready:</span>
                        <a href={stripeLinkUrl} target="_blank" rel="noopener noreferrer" className="text-sky-600 underline font-medium block truncate">
                          {window.location.origin}
                          {stripeLinkUrl}
                        </a>
                      </div>
                    )}
                  </form>
                ) : (
                  <div className="py-8 text-center text-slate-500 text-sm">
                    Upgrade to Pro to generate Stripe links and webhook sync.
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="font-semibold text-slate-900">Payment History</h3>
              {summary.payments.length === 0 ? (
                <div className="p-8 text-center bg-white border border-slate-200 rounded-xl text-slate-500 text-sm">
                  No payments recorded yet.
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold text-xs">
                        <th className="p-3">Reference</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Amount</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summary.payments.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-medium text-xs text-slate-900">{p.paymentNumber}</td>
                          <td className="p-3 capitalize text-slate-700">{p.paymentType.replace(/_/g, " ")}</td>
                          <td className="p-3 font-bold text-emerald-600">NZ${parseFloat(p.amount).toFixed(2)}</td>
                          <td className="p-3">{p.status}</td>
                          <td className="p-3 text-slate-500 text-xs">
                            {p.paidAt ? new Date(p.paidAt).toLocaleDateString() : new Date(p.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-slate-900 flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-sky-600" />
                  <span>Scheduled Reminders</span>
                </h3>
              </div>
              {summary.reminders.length === 0 ? (
                <div className="p-6 text-center bg-white border border-slate-200 rounded-xl text-slate-500 text-sm">
                  No reminders scheduled.
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold text-xs">
                        <th className="p-3">Type</th>
                        <th className="p-3">Recipient</th>
                        <th className="p-3">Subject</th>
                        <th className="p-3">Scheduled For</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {summary.reminders.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="p-3 capitalize font-medium">{r.reminderType.replace(/_/g, " ")}</td>
                          <td className="p-3 text-slate-600">{r.recipientEmail}</td>
                          <td className="p-3 text-slate-800 font-medium">{r.subject}</td>
                          <td className="p-3 text-slate-500 text-xs">{new Date(r.scheduledFor).toLocaleDateString()}</td>
                          <td className="p-3">{r.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
