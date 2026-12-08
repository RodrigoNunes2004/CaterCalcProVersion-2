import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import CaterCalcLogo from "@/components/CaterCalcLogo";
import Navigation from "@/components/Navigator";

/**
 * Shared authenticated application chrome.
 *
 * Layout contract (see docs/global-navigation-layout-contract.md):
 * - Header spans the full viewport width (no max-w-* on the header itself).
 * - Three stable sections: brand (left) | primary nav (center) | account (right).
 * - Page bodies may still use max-w-7xl; the header must not inherit that constraint.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header
        data-testid="app-header"
        className="sticky top-0 z-40 w-full border-b border-border bg-background/95 shadow-sm backdrop-blur-md print:hidden"
      >
        <div className="flex w-full min-h-16 items-center gap-2 px-3 py-2 sm:min-h-20 sm:gap-3 sm:px-4 lg:px-6">
          <Link
            to="/"
            data-testid="nav-brand"
            className="group shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500/60 rounded-md"
            aria-label="CaterCalcPro home"
          >
            <span className="hidden sm:inline">
              <CaterCalcLogo variant="full" size="md" />
            </span>
            <span className="inline sm:hidden">
              <CaterCalcLogo variant="icon" size="sm" />
            </span>
          </Link>
          <Navigation />
        </div>
      </header>
      {children}
    </div>
  );
}
