import React, { useState, useEffect } from "react";
import { useSearchParams, useNavigate, Link } from "react-router-dom";
import {
  ChefHat,
  CheckCircle2,
  Lock,
  ArrowRight,
  ShieldCheck,
  Building2,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import CaterCalcLogo from "@/components/CaterCalcLogo";
import { KITCHEN_ROLES, type KitchenRole } from "@/lib/kitchenRoles";
import { useAuth } from "@/contexts/AuthContext";
import { setAuthToken } from "@/lib/authToken";

export default function JoinKitchenPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const navigate = useNavigate();
  const { refreshUser } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviteData, setInviteData] = useState<any>(null);

  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("No invitation token provided. Please check the link from your Executive Chef.");
      setIsLoading(false);
      return;
    }

    const validateToken = async () => {
      try {
        const res = await fetch(`/api/team/invites/validate/${token}`);
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Invitation link is invalid or expired.");
          setIsLoading(false);
          return;
        }
        setInviteData(data);
        if (data.name) setName(data.name);
      } catch (err) {
        setError("Unable to connect to kitchen server. Please check your connection.");
      } finally {
        setIsLoading(false);
      }
    };

    validateToken();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("Password must be at least 8 characters long");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await fetch("/api/team/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          token,
          name: name.trim(),
          password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to join kitchen team");
        return;
      }

      if (data.token) {
        setAuthToken(data.token);
      }
      await refreshUser();

      toast.success(`Welcome to the team! Directing to station...`);
      navigate(inviteData?.role === "prep_cook" ? "/prep-list" : "/");
    } catch (err) {
      toast.error("Network error while creating account");
    } finally {
      setIsSubmitting(false);
    }
  };

  const roleConfig = inviteData ? KITCHEN_ROLES[inviteData.role as KitchenRole] || KITCHEN_ROLES.prep_cook : null;

  return (
    <div className="min-h-screen bg-[#0d0e12] flex flex-col justify-center py-12 sm:px-6 lg:px-8 font-nunito selection:bg-orange-600 selection:text-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link to="/" className="inline-block">
          <CaterCalcLogo variant="full" size="md" lightMode={false} />
        </Link>
        <h2 className="mt-4 text-2xl font-extrabold text-white tracking-tight">
          Join Kitchen Culinary Team
        </h2>
        <p className="mt-1 text-sm text-stone-400">
          Set up your staff login credentials to access your prep lists and station sheets.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md px-4">
        <div className="bg-[#14161f] py-8 px-5 sm:px-8 shadow-2xl rounded-2xl border border-stone-800 text-stone-200">
          {isLoading ? (
            <div className="py-8 text-center space-y-3">
              <div className="animate-spin rounded-full h-9 w-9 border-b-2 border-orange-500 mx-auto" />
              <p className="text-xs text-stone-400">Validating your kitchen invitation...</p>
            </div>
          ) : error ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-destructive/20 text-destructive flex items-center justify-center mx-auto">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h3 className="font-bold text-white text-base">Invitation Not Found</h3>
              <p className="text-xs text-stone-400">{error}</p>
              <Button asChild className="w-full bg-stone-800 hover:bg-stone-700 text-white">
                <Link to="/login">Go to Login</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Kitchen & Role Invitation Card */}
              <div className="p-4 bg-stone-900/80 border border-stone-700/60 rounded-xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider font-bold text-orange-400">
                    Kitchen Invitation
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded font-bold bg-orange-600/20 text-orange-400 border border-orange-500/30">
                    {roleConfig?.label}
                  </span>
                </div>
                <h4 className="text-base font-bold text-white">
                  {inviteData.organizationName}
                </h4>
                <p className="text-xs text-stone-400">
                  Invited by: <strong>{inviteData.invitedBy}</strong>
                </p>
                {inviteData.station && (
                  <p className="text-xs text-stone-300">
                    Assigned Station: <span className="font-semibold text-orange-300">{inviteData.station}</span>
                  </p>
                )}
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label className="text-xs text-stone-300">Your Full Name</Label>
                  <Input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Liam Chen"
                    className="bg-stone-900 border-stone-700 text-white text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-stone-300">Email Address (from invite)</Label>
                  <Input
                    disabled
                    value={inviteData.email}
                    className="bg-stone-900/50 border-stone-800 text-stone-400 text-sm font-mono cursor-not-allowed"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-stone-300">Create Password (min 8 characters)</Label>
                  <Input
                    type="password"
                    required
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="bg-stone-900 border-stone-700 text-white text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-stone-300">Confirm Password</Label>
                  <Input
                    type="password"
                    required
                    placeholder="••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="bg-stone-900 border-stone-700 text-white text-sm"
                  />
                </div>

                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold h-11 text-sm shadow-lg shadow-orange-950/40"
                >
                  {isSubmitting ? "Creating Your Account..." : "Join Kitchen & Launch Station"}
                </Button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
