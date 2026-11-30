import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, CheckCircle2, AlertCircle, FileText, ShieldCheck } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface EventProposalDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  eventId: string;
  eventName: string;
  hasAi: boolean;
}

interface Proposal {
  id: string;
  version: number;
  status: string;
  title: string;
  coverNarrative: string;
  dietaryStatement: string;
  allAllergensReviewed: boolean;
  finalAcceptedText?: string | null;
  quoteId?: string | null;
  createdAt: string;
}

interface ProposalResponse {
  proposals: Proposal[];
  activeProposal: Proposal | null;
}

export default function EventProposalDialog({
  isOpen,
  onOpenChange,
  eventId,
  eventName,
  hasAi,
}: EventProposalDialogProps) {
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [data, setData] = useState<ProposalResponse>({ proposals: [], activeProposal: null });

  const load = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/events/${eventId}/proposals`);
      if (!res.ok) throw new Error("Failed to load event proposals");
      const payload = await res.json();
      setData({
        proposals: payload?.proposals || [],
        activeProposal: payload?.activeProposal || null,
      });
    } catch (err: any) {
      setError(err.message || "Failed to load proposal data");
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    if (isOpen && eventId && hasAi) {
      void load();
    }
  }, [isOpen, eventId, hasAi, load]);

  const active = data.activeProposal;
  const publishable = active && active.status !== "published" && active.status !== "accepted";
  const acceptable = active && active.status === "published";

  const claimCount = useMemo(() => {
    if (!active) return 0;
    try {
      const claims = JSON.parse((active as any).unverifiedAllergenClaimsJson || "[]");
      return Array.isArray(claims) ? claims.filter((c: any) => !c.reviewed).length : 0;
    } catch {
      return active.allAllergensReviewed ? 0 : 1;
    }
  }, [active]);

  const handleGenerate = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch(`/api/events/${eventId}/proposals/generate`, { method: "POST" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to generate proposal draft");
      }
      setSuccess("Proposal draft generated.");
      await load();
    } catch (err: any) {
      setError(err.message || "Failed to generate proposal");
    } finally {
      setBusy(false);
    }
  };

  const handleReviewAll = async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const claims = JSON.parse((active as any).unverifiedAllergenClaimsJson || "[]");
      const signoffs = (Array.isArray(claims) ? claims : []).map((c: any) => ({
        claimId: c.id,
        reviewed: true,
        notes: "Reviewed and approved by event staff.",
      }));
      const res = await apiFetch(`/api/proposals/${active.id}/review-allergens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signoffs }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to review allergen claims");
      }
      setSuccess("Allergen claims marked as reviewed.");
      await load();
    } catch (err: any) {
      setError(err.message || "Failed to review allergen claims");
    } finally {
      setBusy(false);
    }
  };

  const handlePublish = async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch(`/api/proposals/${active.id}/publish`, { method: "POST" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to publish proposal");
      }
      setSuccess("Proposal published successfully.");
      await load();
    } catch (err: any) {
      setError(err.message || "Failed to publish proposal");
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch(`/api/proposals/${active.id}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acceptanceNote: "Accepted by client." }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to accept proposal");
      }
      setSuccess("Proposal accepted and snapshot locked.");
      await load();
    } catch (err: any) {
      setError(err.message || "Failed to accept proposal");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-violet-600" />
              <DialogTitle>AI Event Proposal & Menu Narrative</DialogTitle>
            </div>
            {active ? <Badge variant="secondary">{active.status}</Badge> : null}
          </div>
          <DialogDescription>
            Generate, review, and publish a client-facing proposal for {eventName}.
          </DialogDescription>
        </DialogHeader>

        {!hasAi ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            This workflow requires the AI plan tier.
          </div>
        ) : loading && !active ? (
          <div className="py-8 text-center text-sm text-muted-foreground">Loading proposal data...</div>
        ) : (
          <div className="space-y-4">
            {error ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4" />
                {error}
              </div>
            ) : null}
            {success ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4" />
                {success}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button onClick={handleGenerate} disabled={busy}>
                <Sparkles className="h-4 w-4 mr-2" />
                Generate Draft
              </Button>
              {active && !active.allAllergensReviewed ? (
                <Button variant="outline" onClick={handleReviewAll} disabled={busy}>
                  <ShieldCheck className="h-4 w-4 mr-2" />
                  Mark Claims Reviewed
                </Button>
              ) : null}
              {publishable ? (
                <Button variant="outline" onClick={handlePublish} disabled={busy}>
                  Publish Proposal
                </Button>
              ) : null}
              {acceptable ? (
                <Button variant="outline" onClick={handleAccept} disabled={busy}>
                  Accept & Lock Snapshot
                </Button>
              ) : null}
            </div>

            {active ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Version</p>
                    <p className="font-semibold">v{active.version}</p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Allergen Gate</p>
                    <p className="font-semibold">
                      {active.allAllergensReviewed ? "Reviewed" : `${claimCount} claim(s) pending`}
                    </p>
                  </div>
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground">Quote Linked</p>
                    <p className="font-semibold">{active.quoteId ? "Yes" : "No"}</p>
                  </div>
                </div>

                <div className="rounded-md border p-4 space-y-3">
                  <h4 className="font-semibold flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    {active.title}
                  </h4>
                  <p className="text-sm text-muted-foreground whitespace-pre-wrap">{active.coverNarrative}</p>
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Dietary Statement</p>
                    <p className="text-sm">{active.dietaryStatement || "No dietary statement provided."}</p>
                  </div>
                  {active.finalAcceptedText ? (
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">Accepted Snapshot</p>
                      <pre className="mt-1 max-h-48 overflow-auto rounded bg-muted p-3 text-xs whitespace-pre-wrap">
                        {active.finalAcceptedText}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                No proposal draft yet. Generate a draft from the locked quote.
              </div>
            )}

            {data.proposals.length > 0 ? (
              <div className="rounded-md border">
                <div className="px-3 py-2 text-xs font-semibold text-muted-foreground border-b">
                  Proposal Versions
                </div>
                <div className="max-h-48 overflow-auto">
                  {data.proposals.map((p) => (
                    <div key={p.id} className="px-3 py-2 text-sm border-b last:border-b-0 flex items-center justify-between">
                      <div>
                        <p className="font-medium">{p.title}</p>
                        <p className="text-xs text-muted-foreground">
                          v{p.version} • {new Date(p.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant="outline">{p.status}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
