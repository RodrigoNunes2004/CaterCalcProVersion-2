import React from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/contexts/AuthContext";
import AppShell from "@/components/AppShell";
import "@/index.css";

/**
 * Isolated navigation harness for Playwright layout regression.
 * Synthetic auth via mocked fetch — no production APIs or Devtools.
 */
async function boot() {
  const originalFetch = window.fetch.bind(window);
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    if (url.includes("/api/auth/me")) {
      return new Response(
        JSON.stringify({
          user: {
            id: "nav-harness-user",
            email: "nav-harness@example.com",
            name: "Harness Exec",
            role: "owner",
            organizationId: "nav-harness-org",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/api/billing/status")) {
      return new Response(
        JSON.stringify({
          plan: "enterprise",
          planTier: "ai",
          subscriptionStatus: "active",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url.includes("/api/auth/logout")) {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return originalFetch(input, init);
  }) as typeof fetch;

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
    },
  });

  const root = document.getElementById("root");
  if (!root) throw new Error("missing #root");

  createRoot(root).render(
    <React.StrictMode>
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <MemoryRouter initialEntries={["/recipes"]}>
              <AppShell>
                <main className="mx-auto max-w-7xl p-6" data-testid="harness-page">
                  <h1 className="text-xl font-bold">Navigation layout harness</h1>
                  <p className="text-sm text-muted-foreground mt-2">
                    Synthetic account — no production data.
                  </p>
                </main>
              </AppShell>
            </MemoryRouter>
          </AuthProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </React.StrictMode>,
  );
}

void boot();
