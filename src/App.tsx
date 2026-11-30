import React from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ThemeProvider } from "next-themes";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { RequirePlan } from "./components/RequirePlan";
import HomePage from "./pages/HomePage";
import RecipesPage from "./pages/RecipesPage";
import MenuPage from "./pages/MenuPage";
import EventsPage from "./pages/EventsPage";
import InventoryPage from "./pages/InventoryPage";
import PrepListPage from "./pages/PrepListPage";
import UnitConverterPage from "./pages/UnitConverterPage";
import GuestScalerPage from "./pages/GuestScalerPage";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import BillingPage from "./pages/BillingPage";
import AnalyticsPage from "./pages/AnalyticsPage";
import AIStudioPage from "./pages/AIStudioPage";
import TeamPage from "./pages/TeamPage";
import EnterprisePage from "./pages/EnterprisePage";
import JoinKitchenPage from "./pages/JoinKitchenPage";
import SupplierPricingPage from "./pages/SupplierPricingPage";
import DriverRunsPage from "./pages/DriverRunsPage";
import NotFound from "./pages/NotFound";
import AppShell from "./components/AppShell";
import "./index.css";

const queryClient = new QueryClient();

function LandingOrHome({
  landing,
  home,
}: {
  landing: React.ReactNode;
  home: React.ReactNode;
}) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-orange-600" />
      </div>
    );
  }
  return <>{user ? home : landing}</>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider
        attribute="class"
        defaultTheme="light"
        enableSystem
        disableTransitionOnChange={false}
        storageKey="catercalc-theme"
        // React 19 refuses to run <script> rendered by a component and logs a warning.
        // A non-JS type keeps next-themes quiet; index.html already applies the theme before paint.
        scriptProps={{ type: "application/json" }}
      >
        <AuthProvider>
          <Router
            future={{
              v7_startTransition: true,
              v7_relativeSplatPath: true,
            }}
          >
            <div className="min-h-screen bg-background" suppressHydrationWarning>
              <Routes>
                <Route path="/landing" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route
                  path="/analytics"
                  element={
                    <ProtectedRoute>
                      <RequirePlan requiredPlan="pro">
                        <AppShell>
                          <AnalyticsPage />
                        </AppShell>
                      </RequirePlan>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/ai-studio"
                  element={
                    <ProtectedRoute>
                      <RequirePlan requiredPlan="ai">
                        <AppShell>
                          <AIStudioPage />
                        </AppShell>
                      </RequirePlan>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/billing"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <BillingPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/"
                  element={
                    <LandingOrHome
                      landing={<LandingPage />}
                      home={
                        <AppShell>
                          <HomePage />
                        </AppShell>
                      }
                    />
                  }
                />
                <Route path="/join" element={<JoinKitchenPage />} />
                <Route
                  path="/team"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <TeamPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/enterprise"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <EnterprisePage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/recipes"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <RecipesPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/menus"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <MenuPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/events"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <EventsPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/inventory"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <InventoryPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/prep-list"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <PrepListPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/unit-converter"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <UnitConverterPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/guest-scaler"
                  element={
                    <ProtectedRoute>
                      <AppShell>
                        <GuestScalerPage />
                      </AppShell>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/supplier-pricing"
                  element={
                    <ProtectedRoute>
                      <RequirePlan requiredPlan="pro">
                        <AppShell>
                          <SupplierPricingPage />
                        </AppShell>
                      </RequirePlan>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/driver-runs"
                  element={
                    <ProtectedRoute>
                      <RequirePlan requiredPlan="pro">
                        <AppShell>
                          <DriverRunsPage />
                        </AppShell>
                      </RequirePlan>
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </div>
            {import.meta.env.DEV ? (
              <ReactQueryDevtools initialIsOpen={false} />
            ) : null}
          </Router>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
