import React from "react";
import { useAuth } from "@/contexts/AuthContext";
import { getAuthToken } from "@/lib/authToken";

/**
 * `/` switches between marketing landing and the authenticated home shell.
 * Public visitors must not wait on `/api/auth/me` (or Vercel storage cold-start).
 * Only block when a client token suggests an existing session to restore.
 */
export function LandingOrHome({
  landing,
  home,
}: {
  landing: React.ReactNode;
  home: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  const hasClientToken = Boolean(getAuthToken());

  if (user) {
    return <>{home}</>;
  }

  if (isLoading && hasClientToken) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        data-testid="auth-bootstrap-spinner"
        role="status"
        aria-label="Restoring session"
      >
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600" />
      </div>
    );
  }

  return <>{landing}</>;
}
