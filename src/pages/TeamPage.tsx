import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  UserPlus,
  Shield,
  Copy,
  Check,
  Trash2,
  Mail,
  ChefHat,
  Eye,
  AlertCircle,
  ExternalLink,
  Sparkles,
  Lock,
  Unlock,
  CheckCircle2,
  Calendar,
  Building2,
  Wine,
  Package,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useKitchenRole } from "@/hooks/useKitchenRole";
import { usePlanAccess } from "@/hooks/usePlanAccess";
import { KITCHEN_ROLES, type KitchenRole } from "@/lib/kitchenRoles";
import { getAuthToken } from "@/lib/authToken";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Link } from "react-router-dom";

export default function TeamPage() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { planTier } = usePlanAccess();
  const {
    activeRole,
    actualRole,
    isPreviewing,
    setPreviewRole,
    clearPreviewRole,
    canManageStaff,
    canViewCosts,
    canManageBilling,
    canEditRecipes,
    canUseInvoiceScanner,
  } = useKitchenRole();

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<KitchenRole>("prep_cook");
  const [inviteStation, setInviteStation] = useState("Hot Line");
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [hasCopied, setHasCopied] = useState(false);

  // Fetch team members & pending invites
  const { data: teamData, isLoading, refetch } = useQuery({
    queryKey: ["team-members"],
    queryFn: async () => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/team/members", {
        credentials: "include",
        headers,
      });
      if (!res.ok) throw new Error("Failed to fetch team data");
      return res.json();
    },
  });

  // Invite mutation
  const inviteMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      email: string;
      role: string;
      station: string;
    }) => {
      const headers: HeadersInit = { "Content-Type": "application/json" };
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/team/invite", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to invite staff member");
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["team-members"] });
      setGeneratedLink(data.joinUrl);
      toast.success(data.message || "Invitation created successfully");
    },
    onError: (err: any) => {
      toast.error(err.message || "Could not create invitation");
    },
  });

  // Remove member mutation
  const removeMemberMutation = useMutation({
    mutationFn: async (memberId: string) => {
      const headers: HeadersInit = {};
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/team/members/${memberId}`, {
        method: "DELETE",
        credentials: "include",
        headers,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to remove staff member");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-members"] });
      toast.success("Staff member removed from kitchen");
    },
    onError: (err: any) => {
      toast.error(err.message || "Could not remove member");
    },
  });

  // Cancel invite mutation
  const cancelInviteMutation = useMutation({
    mutationFn: async (token: string) => {
      const headers: HeadersInit = {};
      const authToken = getAuthToken();
      if (authToken) headers["Authorization"] = `Bearer ${authToken}`;

      const res = await fetch(`/api/team/invites/${token}`, {
        method: "DELETE",
        credentials: "include",
        headers,
      });
      if (!res.ok) throw new Error("Failed to cancel invitation");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["team-members"] });
      toast.success("Invitation cancelled");
    },
  });

  const handleSendInvite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      toast.error("Please enter a staff email address");
      return;
    }
    inviteMutation.mutate({
      name: inviteName.trim(),
      email: inviteEmail.trim(),
      role: inviteRole,
      station: inviteStation,
    });
  };

  const handleCopyLink = (url: string) => {
    navigator.clipboard.writeText(url);
    setHasCopied(true);
    toast.success("Invite link copied to clipboard! You can send it via WhatsApp, SMS, or Email.");
    setTimeout(() => setHasCopied(false), 3000);
  };

  const seats = teamData?.seats || {
    totalAllowed: 5,
    used: 1,
    available: 4,
    isUnlimited: false,
    planTier: planTier || "starter",
  };

  return (
    <div className="bg-background">
      {/* Role Preview Banner */}
      {isPreviewing && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-amber-800 dark:text-amber-200">
          <div className="max-w-7xl mx-auto flex items-center justify-between text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                <strong>Role Preview Active:</strong> You are viewing CaterCalc Pro as a{" "}
                <span className="font-bold underline">{KITCHEN_ROLES[activeRole].label}</span>. Financial costs and master billing are masked.
              </span>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={clearPreviewRole}
              className="h-7 text-xs border-amber-600/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
            >
              Exit Preview
            </Button>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Title & Actions Section */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-orange-600/10 text-orange-600 dark:text-orange-400">
                <Users className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight">
                  Kitchen Staff & Roles
                </h1>
                <p className="text-sm text-muted-foreground">
                  Role-based access control (RBAC), station assignments, and instant team onboarding links.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Dialog
              open={isInviteModalOpen}
              onOpenChange={(open) => {
                setIsInviteModalOpen(open);
                if (!open) {
                  setGeneratedLink(null);
                  setInviteEmail("");
                  setInviteName("");
                }
              }}
            >
              <DialogTrigger asChild>
                <Button
                  className="bg-orange-600 hover:bg-orange-700 text-white font-semibold shadow-md"
                  disabled={!canManageStaff}
                >
                  <UserPlus className="h-4 w-4 mr-2" />
                  Invite Staff Member
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-orange-600" />
                    Invite Kitchen Staff
                  </DialogTitle>
                  <DialogDescription>
                    Send an invite link to your cooks, bar staff, or sous chefs. They will set their password and log directly into their station view.
                  </DialogDescription>
                </DialogHeader>

                {!generatedLink ? (
                  <form onSubmit={handleSendInvite} className="space-y-4 py-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="staff-name">Staff Name</Label>
                      <Input
                        id="staff-name"
                        placeholder="e.g. Chef Liam Chen"
                        value={inviteName}
                        onChange={(e) => setInviteName(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="staff-email">Staff Email Address *</Label>
                      <Input
                        id="staff-email"
                        type="email"
                        required
                        placeholder="liam.chen@kitchen.com"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label>Kitchen Role *</Label>
                      <Select
                        value={inviteRole}
                        onValueChange={(val) => setInviteRole(val as KitchenRole)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select role" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="sous_chef">
                            Sous Chef / Supervisor (Manage recipes, scaling, stock)
                          </SelectItem>
                          <SelectItem value="prep_cook">
                            Prep Cook / Line Cook (Prep lists, HACCP labels only)
                          </SelectItem>
                          <SelectItem value="bar_staff">
                            Bar / Beverage Staff (Cocktail recipes, bar counts)
                          </SelectItem>
                          <SelectItem value="inventory_clerk">
                            Stock / Receiving Clerk (Cycle counts, invoice scans)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        {KITCHEN_ROLES[inviteRole].accessSummary}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label>Primary Station</Label>
                      <Select
                        value={inviteStation}
                        onValueChange={setInviteStation}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Assign station" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Hot Line">Hot Line / Sauté & Grill</SelectItem>
                          <SelectItem value="Garde Manger">Garde Manger / Cold Larder</SelectItem>
                          <SelectItem value="Pastry">Pastry & Baking</SelectItem>
                          <SelectItem value="Butchery">Meat & Butchery</SelectItem>
                          <SelectItem value="Bar">Bar & Beverage Dispense</SelectItem>
                          <SelectItem value="Receiving">Dry Store & Walk-In Receiving</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <DialogFooter className="pt-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setIsInviteModalOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="submit"
                        className="bg-orange-600 hover:bg-orange-700 text-white font-semibold"
                        disabled={inviteMutation.isPending}
                      >
                        {inviteMutation.isPending ? "Generating..." : "Generate Invite Link"}
                      </Button>
                    </DialogFooter>
                  </form>
                ) : (
                  <div className="space-y-4 py-3">
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm">
                      <div className="flex items-center gap-2 font-bold mb-1">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Staff Invite Ready!
                      </div>
                      <p>
                        A one-time invitation token has been generated for <strong>{inviteEmail}</strong> as <strong>{KITCHEN_ROLES[inviteRole].label}</strong>.
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Shareable Onboarding Link</Label>
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={generatedLink}
                          className="text-xs font-mono bg-muted"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleCopyLink(generatedLink)}
                          className="shrink-0 font-semibold"
                        >
                          {hasCopied ? (
                            <>
                              <Check className="h-4 w-4 mr-1 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4 mr-1" />
                              Copy
                            </>
                          )}
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Send this link via WhatsApp, SMS, or email. The link opens the kitchen join portal on their tablet or phone.
                      </p>
                    </div>

                    <DialogFooter className="pt-2">
                      <Button
                        onClick={() => {
                          setIsInviteModalOpen(false);
                          setGeneratedLink(null);
                        }}
                        className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold"
                      >
                        Done
                      </Button>
                    </DialogFooter>
                  </div>
                )}
              </DialogContent>
            </Dialog>
          </div>
        </div>

        {/* Seat Limit & Tier Card */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-card border rounded-xl p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Staff Seat Usage
              </span>
              <span className="text-xs px-2 py-0.5 rounded-full font-bold bg-orange-600/10 text-orange-600 dark:text-orange-400">
                {seats.isUnlimited ? "Unlimited" : `${seats.used} of ${seats.totalAllowed} Seats`}
              </span>
            </div>
            <div className="text-2xl font-black text-foreground">
              {seats.isUnlimited ? "Unlimited Staff" : `${seats.used} / ${seats.totalAllowed}`}
            </div>
            <div className="mt-2 w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-orange-600 h-full rounded-full transition-all"
                style={{
                  width: seats.isUnlimited
                    ? "25%"
                    : `${Math.min(100, (seats.used / Math.max(1, seats.totalAllowed)) * 100)}%`,
                }}
              />
            </div>
            <p className="text-xs text-muted-foreground mt-2">
              {seats.isUnlimited
                ? "Enterprise plan includes unrestricted kitchen tablet logins."
                : `${seats.available} seat${seats.available === 1 ? "" : "s"} remaining on ${seats.planTier.toUpperCase()} plan.`}
            </p>
          </div>

          <div className="bg-card border rounded-xl p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Active Kitchen Role
              </span>
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded border ${KITCHEN_ROLES[activeRole].badgeClass}`}>
                {KITCHEN_ROLES[activeRole].label}
              </span>
            </div>
            <div className="text-lg font-bold text-foreground">
              {KITCHEN_ROLES[activeRole].shortLabel}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {activeRole === "owner" || activeRole === "sous_chef"
                ? "Financial costs, AvT variance, and recipes visible."
                : "Station prep checklists and labels active; costs hidden."}
            </p>
            <div className="mt-3">
              <Select
                value={activeRole}
                onValueChange={(val) => setPreviewRole(val === actualRole ? null : (val as KitchenRole))}
              >
                <SelectTrigger className="h-8 text-xs font-semibold">
                  <SelectValue placeholder="Preview other station roles" />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(KITCHEN_ROLES) as KitchenRole[]).map((r) => (
                    <SelectItem key={r} value={r}>
                      Preview as {KITCHEN_ROLES[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="bg-gradient-to-br from-orange-600/10 via-amber-600/5 to-transparent border border-orange-500/20 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-orange-600 dark:text-orange-400 uppercase tracking-wider">
                <Sparkles className="h-4 w-4" />
                <span>Enterprise Customization</span>
              </div>
              <h3 className="font-bold text-foreground mt-1 text-sm sm:text-base">
                Need Custom Supplier Parsers & Hardware?
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Custom Zebra/Rollo HACCP label templates, Bidfood/Sysco EDI parsers, and live POS terminal syncing.
              </p>
            </div>
            <div className="mt-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs font-bold border-orange-500/40 text-orange-600 dark:text-orange-400 hover:bg-orange-500/10"
                asChild
              >
                <Link to="/enterprise">Open Enterprise Suite & Scanner</Link>
              </Button>
            </div>
          </div>
        </div>

        {/* Preview capability deltas */}
        {isPreviewing && (
          <div className="bg-card border rounded-xl p-4 sm:p-5 shadow-sm">
            <h2 className="text-sm font-bold text-foreground mb-3">
              Preview Capability Impact ({KITCHEN_ROLES[activeRole].shortLabel})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
              <div className={`rounded-md border px-3 py-2 ${canViewCosts ? "border-emerald-500/40 bg-emerald-500/10" : "border-muted bg-muted/40"}`}>
                {canViewCosts ? "Visible" : "Hidden"}: Financial costs
              </div>
              <div className={`rounded-md border px-3 py-2 ${canEditRecipes ? "border-emerald-500/40 bg-emerald-500/10" : "border-muted bg-muted/40"}`}>
                {canEditRecipes ? "Allowed" : "Blocked"}: Recipe editing
              </div>
              <div className={`rounded-md border px-3 py-2 ${canUseInvoiceScanner ? "border-emerald-500/40 bg-emerald-500/10" : "border-muted bg-muted/40"}`}>
                {canUseInvoiceScanner ? "Allowed" : "Blocked"}: Invoice scanner
              </div>
              <div className={`rounded-md border px-3 py-2 ${canManageStaff ? "border-emerald-500/40 bg-emerald-500/10" : "border-muted bg-muted/40"}`}>
                {canManageStaff ? "Allowed" : "Blocked"}: Staff management
              </div>
              <div className={`rounded-md border px-3 py-2 ${canManageBilling ? "border-emerald-500/40 bg-emerald-500/10" : "border-muted bg-muted/40"}`}>
                {canManageBilling ? "Allowed" : "Blocked"}: Billing controls
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-3">
              Preview mode updates UI visibility only. Real enforcement still comes from your signed-in account role and location assignments.
            </p>
          </div>
        )}

        {/* Active Staff Members Table */}
        <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-foreground">
                Kitchen Team Members ({teamData?.members?.length || 1})
              </h2>
              <p className="text-xs text-muted-foreground">
                Active chefs, station cooks, and beverage staff with portal access.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/50 text-xs font-bold text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Kitchen Role</th>
                  <th className="px-5 py-3">Permissions</th>
                  <th className="px-5 py-3">Joined</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(teamData?.members || [
                  {
                    id: user?.id || "owner-1",
                    name: user?.name || "Executive Chef",
                    email: user?.email || "chef@catercalc.com",
                    role: user?.role || "owner",
                    createdAt: new Date().toISOString(),
                  },
                ]).map((member: any) => {
                  const roleKey = (member.role || "prep_cook") as KitchenRole;
                  const cfg = KITCHEN_ROLES[roleKey] || KITCHEN_ROLES.prep_cook;
                  const isCurrent = member.id === user?.id;

                  return (
                    <tr key={member.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 rounded-full bg-orange-600/15 text-orange-600 flex items-center justify-center font-bold text-sm shrink-0">
                            {(member.name || member.email || "C")[0].toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-foreground flex items-center gap-1.5 truncate">
                              <span>{member.name || "Kitchen Staff"}</span>
                              {isCurrent && (
                                <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded font-semibold text-muted-foreground">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-muted-foreground truncate">
                              {member.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`text-xs font-bold px-2 py-0.5 rounded border inline-block ${cfg.badgeClass}`}>
                          {cfg.label}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs text-muted-foreground max-w-xs truncate">
                          {cfg.accessSummary}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs text-muted-foreground">
                        {member.createdAt
                          ? new Date(member.createdAt).toLocaleDateString()
                          : "Active"}
                      </td>
                      <td className="px-5 py-4 text-right">
                        {!isCurrent && member.role !== "owner" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 text-destructive hover:bg-destructive/10"
                            disabled={!canManageStaff}
                            onClick={() => {
                              if (confirm(`Remove ${member.name || member.email} from the kitchen team?`)) {
                                removeMemberMutation.mutate(member.id);
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Pending Invitations Section */}
        {teamData?.pendingInvites && teamData.pendingInvites.length > 0 && (
          <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b">
              <h2 className="text-lg font-bold text-foreground">
                Pending Staff Invitations ({teamData.pendingInvites.length})
              </h2>
              <p className="text-xs text-muted-foreground">
                Links sent to staff members waiting for registration.
              </p>
            </div>
            <div className="divide-y divide-border">
              {teamData.pendingInvites.map((inv: any) => {
                const joinUrl = `${window.location.origin}/join?token=${inv.token}`;
                const cfg = KITCHEN_ROLES[inv.role as KitchenRole] || KITCHEN_ROLES.prep_cook;
                return (
                  <div
                    key={inv.token}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/20"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-foreground">{inv.name}</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.2 rounded border ${cfg.badgeClass}`}>
                          {cfg.shortLabel}
                        </span>
                        <span className="text-[11px] text-muted-foreground">({inv.station})</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{inv.email}</p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs font-semibold"
                        onClick={() => handleCopyLink(joinUrl)}
                      >
                        <Copy className="h-3.5 w-3.5 mr-1.5" />
                        Copy Link
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs text-destructive hover:bg-destructive/10"
                        onClick={() => cancelInviteMutation.mutate(inv.token)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Complete Kitchen Roles & Permission Guide Table */}
        <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-orange-600" />
              <h2 className="text-lg font-bold text-foreground">
                Role-Based Access Control (RBAC) Security Matrix
              </h2>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Strict information security safeguards food profit margins, wholesale vendor pricing, and secret recipe formulas from line staff.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-muted/50 text-[11px] font-bold text-muted-foreground uppercase border-b">
                <tr>
                  <th className="px-4 sm:px-6 py-3">Kitchen Role</th>
                  <th className="px-4 sm:px-6 py-3">What They See & Execute</th>
                  <th className="px-4 sm:px-6 py-3">What Is Securely Masked</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {(Object.keys(KITCHEN_ROLES) as KitchenRole[]).map((rKey) => {
                  const cfg = KITCHEN_ROLES[rKey];
                  return (
                    <tr key={rKey} className="hover:bg-muted/20">
                      <td className="px-4 sm:px-6 py-4 font-bold align-top">
                        <div className="flex flex-col gap-1">
                          <span className={`text-xs font-bold px-2 py-0.5 rounded border inline-block w-fit ${cfg.badgeClass}`}>
                            {cfg.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground font-normal">
                            {cfg.description}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 align-top">
                        <div className="flex items-start gap-1.5 text-foreground">
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                          <span>{cfg.accessSummary}</span>
                        </div>
                      </td>
                      <td className="px-4 sm:px-6 py-4 align-top text-muted-foreground">
                        <div className="flex items-start gap-1.5">
                          <Lock className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                          <span>{cfg.hiddenSummary}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  );
}
