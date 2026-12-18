import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import CaterCalcLogo from "@/components/CaterCalcLogo";
import Navigation from "@/components/Navigator";

/**
 * Shared header for the signed-in app flow.
 * Uses the same logo as the landing page so route screens do not keep the old chef-hat mark.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 shadow-sm backdrop-blur-md print:hidden">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
          <div className="flex min-h-16 items-center justify-between gap-3 py-2 sm:min-h-20">
            <Link to="/" className="group shrink-0 focus:outline-none">
              <CaterCalcLogo variant="full" size="md" />
            </Link>
            <div className="min-w-0 shrink xl:overflow-visible overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <Navigation />
            </div>
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
