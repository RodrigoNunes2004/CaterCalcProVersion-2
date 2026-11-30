import React, { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import {
  ChefHat,
  Menu as MenuIcon,
  Calendar,
  Package,
  Calculator,
  Plus,
  Menu as HamburgerIcon,
  Scale,
  LogOut,
  CreditCard,
  BarChart3,
  Sparkles,
  Users,
  Building2,
  ChevronDown,
  ShieldCheck,
  Eye,
  SlidersHorizontal,
  FileSpreadsheet,
  ScanLine,
  Truck,
  TrendingUp,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import * as VisuallyHidden from "@radix-ui/react-visually-hidden";
import ThemeToggle from "@/components/ThemeToggle";
import { usePlanAccess } from "@/hooks/usePlanAccess";
import { useKitchenRole } from "@/hooks/useKitchenRole";
import { KITCHEN_ROLES, type KitchenRole } from "@/lib/kitchenRoles";
import PlanBadge from "@/components/PlanBadge";

interface NavigationProps {
  showCreateButton?: boolean;
  createButtonText?: string;
  createButtonAction?: () => void;
}

export default function Navigation({
  showCreateButton = false,
  createButtonText = "Create",
  createButtonAction,
}: NavigationProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { canAccess, planTier, isLoading: planAccessLoading } = usePlanAccess();
  const {
    activeRole,
    actualRole,
    roleConfig,
    isPreviewing,
    setPreviewRole,
    clearPreviewRole,
    canViewCosts,
    canManageBilling,
  } = useKitchenRole();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    navigate("/");
    setIsMobileMenuOpen(false);
  };

  const isActive = (path: string): boolean => {
    return location.pathname === path;
  };

  const handleNavigation = (path: string) => {
    navigate(path);
    setIsMobileMenuOpen(false);
  };

  // Primary operations visible on top navbar
  const primaryNavItems = [
    { path: "/recipes", label: "Recipes", icon: ChefHat },
    { path: "/menus", label: "Menus", icon: MenuIcon },
    { path: "/events", label: "Events", icon: Calendar },
    { path: "/inventory", label: "Inventory", icon: Package },
    { path: "/prep-list", label: "Prep Lists", icon: Calculator },
  ];

  // Secondary tools in dropdown to keep navbar crisp and prevent overflow
  const secondaryTools = [
    {
      path: "/enterprise",
      label: "Enterprise Suite",
      description: "AI invoice scanner, POS depletion & PO dispatch",
      icon: Building2,
      badge: "High Value",
    },
    {
      path: "/ai-studio",
      label: "AI Recipe Studio",
      description: "Recipe synthesizer & menu drafting",
      icon: Sparkles,
      badge: "AI Tier",
    },
    {
      path: "/analytics",
      label: "Analytics & AvT Variance",
      description: "Food cost variance & NZ GST breakdown",
      icon: BarChart3,
    },
    {
      path: "/guest-scaler",
      label: "Banquet Scaler",
      description: "1-Click multi-course cover scaling",
      icon: Users,
    },
    {
      path: "/unit-converter",
      label: "Culinary Unit Converter",
      description: "Volume-to-weight ingredient density math",
      icon: Scale,
    },
    {
      path: "/supplier-pricing",
      label: "Supplier Pricing",
      description: "Import supplier lists, price alerts & margin impact",
      icon: TrendingUp,
      badge: "Pro Tier",
    },
    {
      path: "/driver-runs",
      label: "Driver Runs",
      description: "Delivery run sheets and stop status tracking",
      icon: Truck,
      badge: "Pro Tier",
    },
  ];

  return (
    <>
      {/* Desktop / Tablet Navigation Header */}
      <div className="hidden lg:flex items-center space-x-1.5 xl:space-x-2">
        {/* Primary nav buttons */}
        <div className="flex items-center space-x-1">
          {primaryNavItems.map(({ path, label, icon: Icon }) => {
            const active = isActive(path);
            return (
              <Button
                key={path}
                variant={active ? "default" : "ghost"}
                size="sm"
                onClick={() => navigate(path)}
                className={`h-9 px-2.5 xl:px-3 text-xs xl:text-sm font-semibold transition-all ${
                  active
                    ? "bg-orange-600 hover:bg-orange-700 text-white shadow-sm"
                    : "text-foreground hover:bg-muted"
                }`}
              >
                <Icon className="h-4 w-4 mr-1.5 shrink-0" />
                <span>{label}</span>
              </Button>
            );
          })}
        </div>

        {/* Tools Dropdown Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={`h-9 px-2.5 text-xs xl:text-sm font-semibold flex items-center gap-1 border-dashed ${
                location.pathname.startsWith("/enterprise") ||
                location.pathname.startsWith("/ai-studio") ||
                location.pathname.startsWith("/analytics") ||
                location.pathname.startsWith("/unit-converter") ||
                location.pathname.startsWith("/guest-scaler") ||
                location.pathname.startsWith("/supplier-pricing") ||
                location.pathname.startsWith("/driver-runs")
                  ? "border-orange-500 text-orange-600 dark:text-orange-400 bg-orange-500/10"
                  : ""
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
              <span>Tools</span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 p-2">
            <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground font-bold px-2 py-1">
              Culinary & Management Tools
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {secondaryTools.map((tool) => {
              const ToolIcon = tool.icon;
              return (
                <DropdownMenuItem
                  key={tool.path}
                  onClick={() => navigate(tool.path)}
                  className="p-2 cursor-pointer rounded-md focus:bg-orange-500/10"
                >
                  <div className="flex items-start gap-2.5">
                    <div className="p-1.5 rounded bg-muted text-orange-600 dark:text-orange-400 shrink-0 mt-0.5">
                      <ToolIcon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs text-foreground">
                          {tool.label}
                        </span>
                        {tool.badge && (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400">
                            {tool.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {tool.description}
                      </p>
                    </div>
                  </div>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Optional Action / Create Button */}
        {showCreateButton && (
          <Button
            size="sm"
            className="h-9 px-3 bg-orange-600 hover:bg-orange-700 text-white font-semibold shadow-sm"
            onClick={createButtonAction}
          >
            <Plus className="h-4 w-4 mr-1 shrink-0" />
            <span className="hidden xl:inline">{createButtonText}</span>
            <span className="xl:hidden">New</span>
          </Button>
        )}

        {/* Team & Staff Link */}
        <Button
          variant={isActive("/team") ? "default" : "outline"}
          size="sm"
          onClick={() => navigate("/team")}
          className={`h-9 px-2.5 text-xs font-semibold ${
            isActive("/team")
              ? "bg-orange-600 text-white"
              : "text-foreground hover:bg-muted"
          }`}
          title="Kitchen Staff & Roles"
        >
          <Users className="h-4 w-4 mr-1 text-orange-600 dark:text-orange-400" />
          <span>Staff</span>
        </Button>

        {/* Plan / Subscription Badge */}
        <Link to="/billing" className="focus:outline-none" title="View Plan & Billing">
          <PlanBadge planTier={planTier} loading={planAccessLoading} />
        </Link>

        {/* Role Switcher / Preview Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className={`h-9 px-2 text-xs font-medium flex items-center gap-1.5 ${
                isPreviewing
                  ? "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  : ""
              }`}
              title="Switch or preview kitchen role"
            >
              <Eye className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="max-w-[85px] truncate font-semibold">
                {roleConfig.shortLabel}
              </span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 p-2">
            <DropdownMenuLabel className="text-xs font-bold text-muted-foreground">
              Station Role View
            </DropdownMenuLabel>
            <p className="text-[11px] text-muted-foreground px-2 pb-2">
              Preview the kitchen portal from different station perspectives:
            </p>
            <DropdownMenuSeparator />
            {(Object.keys(KITCHEN_ROLES) as KitchenRole[]).map((rKey) => {
              const cfg = KITCHEN_ROLES[rKey];
              const isSelected = activeRole === rKey;
              return (
                <DropdownMenuItem
                  key={rKey}
                  onClick={() => setPreviewRole(rKey === actualRole ? null : rKey)}
                  className={`flex flex-col items-start p-2 cursor-pointer rounded ${
                    isSelected ? "bg-muted font-bold" : ""
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="text-xs font-semibold">{cfg.label}</span>
                    {isSelected && (
                      <span className="text-[10px] bg-orange-600 text-white px-1.5 py-0.5 rounded font-bold">
                        Active
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground truncate w-full">
                    {cfg.hiddenSummary === "None (Full unrestricted access)"
                      ? "Full financials & setup"
                      : cfg.hiddenSummary}
                  </span>
                </DropdownMenuItem>
              );
            })}
            {isPreviewing && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={clearPreviewRole}
                  className="text-xs text-orange-600 dark:text-orange-400 font-bold justify-center"
                >
                  Exit Preview (Return to {KITCHEN_ROLES[actualRole].shortLabel})
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        <ThemeToggle />

        {/* User Account / Logout */}
        <Button
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="h-9 px-2 text-muted-foreground hover:text-destructive"
          title="Sign out"
        >
          <LogOut className="h-4 w-4" />
        </Button>
      </div>

      {/* Mobile & Tablet Compact Top Controls (hidden on lg+) */}
      <div className="lg:hidden flex items-center space-x-1.5 sm:space-x-2 shrink-0">
        <Link to="/billing">
          <PlanBadge planTier={planTier} loading={planAccessLoading} />
        </Link>
        <ThemeToggle />
        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-9 px-2.5 rounded-lg border-muted-foreground/30"
              aria-label="Open mobile menu"
            >
              <HamburgerIcon className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[88vw] max-w-sm overflow-y-auto p-4 sm:p-6 bg-background">
            <VisuallyHidden.Root>
              <SheetTitle>Kitchen Navigation Menu</SheetTitle>
            </VisuallyHidden.Root>

            <div className="flex flex-col space-y-4 mt-2">
              {/* Kitchen Station & Role Header */}
              <div className="pb-3 border-b border-border">
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground font-semibold">Logged in as</p>
                    <p className="text-sm font-bold text-foreground truncate">
                      {user?.name || user?.email || "Chef"}
                    </p>
                  </div>
                  <div className={`text-[11px] font-bold px-2 py-0.5 rounded border ${roleConfig.badgeClass}`}>
                    {roleConfig.label}
                  </div>
                </div>

                {/* Role Switcher for Testing on Tablet */}
                <div className="mt-3 bg-muted/60 p-2 rounded-lg">
                  <div className="flex items-center justify-between text-xs mb-1.5 font-semibold">
                    <span className="text-muted-foreground">Station View</span>
                    {isPreviewing && (
                      <button
                        onClick={clearPreviewRole}
                        className="text-[10px] text-orange-600 font-bold hover:underline"
                      >
                        Reset to Exec
                      </button>
                    )}
                  </div>
                  <select
                    value={activeRole}
                    onChange={(e) =>
                      setPreviewRole(
                        e.target.value === actualRole ? null : (e.target.value as KitchenRole)
                      )
                    }
                    className="w-full text-xs bg-background border border-border rounded px-2 py-1 font-medium text-foreground focus:outline-none"
                  >
                    {(Object.keys(KITCHEN_ROLES) as KitchenRole[]).map((r) => (
                      <option key={r} value={r}>
                        {KITCHEN_ROLES[r].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Primary Kitchen Operations */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Kitchen Operations
                </p>
                <div className="space-y-1">
                  {primaryNavItems.map(({ path, label, icon: Icon }) => (
                    <Button
                      key={path}
                      variant={isActive(path) ? "default" : "ghost"}
                      size="sm"
                      onClick={() => handleNavigation(path)}
                      className={`w-full justify-start h-10 text-sm font-semibold ${
                        isActive(path)
                          ? "bg-orange-600 hover:bg-orange-700 text-white font-bold"
                          : "text-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4 mr-3 shrink-0" />
                      <span>{label}</span>
                    </Button>
                  ))}
                </div>
              </div>

              {/* Advanced Tools & Enterprise */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Tools & Enterprise
                </p>
                <div className="space-y-1">
                  {secondaryTools.map(({ path, label, icon: Icon, badge }) => (
                    <Button
                      key={path}
                      variant={isActive(path) ? "default" : "ghost"}
                      size="sm"
                      onClick={() => handleNavigation(path)}
                      className={`w-full justify-start h-10 text-sm font-semibold ${
                        isActive(path)
                          ? "bg-orange-600 hover:bg-orange-700 text-white font-bold"
                          : "text-foreground"
                      }`}
                    >
                      <Icon className="h-4 w-4 mr-3 shrink-0 text-orange-600 dark:text-orange-400" />
                      <span className="truncate flex-1 text-left">{label}</span>
                      {badge && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400 font-bold shrink-0">
                          {badge}
                        </span>
                      )}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Organization & Team */}
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Organization
                </p>
                <div className="space-y-1">
                  <Button
                    variant={isActive("/team") ? "default" : "ghost"}
                    size="sm"
                    onClick={() => handleNavigation("/team")}
                    className="w-full justify-start h-10 text-sm font-semibold text-foreground"
                  >
                    <Users className="h-4 w-4 mr-3 shrink-0 text-orange-600 dark:text-orange-400" />
                    <span>Kitchen Staff & Roles</span>
                  </Button>
                  <Button
                    variant={isActive("/billing") ? "default" : "ghost"}
                    size="sm"
                    onClick={() => handleNavigation("/billing")}
                    className="w-full justify-start h-10 text-sm font-semibold text-foreground"
                  >
                    <CreditCard className="h-4 w-4 mr-3 shrink-0 text-orange-600 dark:text-orange-400" />
                    <span>Billing & Subscriptions</span>
                  </Button>
                </div>
              </div>

              {/* Quick Create Action */}
              {showCreateButton && (
                <div className="pt-2">
                  <Button
                    className="w-full bg-orange-600 hover:bg-orange-700 h-10 font-bold text-white shadow"
                    onClick={() => {
                      if (createButtonAction) createButtonAction();
                      setIsMobileMenuOpen(false);
                    }}
                  >
                    <Plus className="h-4 w-4 mr-2 shrink-0" />
                    <span>{createButtonText}</span>
                  </Button>
                </div>
              )}

              {/* Sign Out */}
              <div className="pt-2 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full justify-start h-10 text-destructive hover:bg-destructive/10 border-destructive/30 font-semibold"
                  onClick={handleLogout}
                >
                  <LogOut className="h-4 w-4 mr-3 shrink-0" />
                  <span>Sign Out</span>
                </Button>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Floating Bottom Quick-Action Bar for Busy Kitchen Staff on Phones (< 640px) */}
      <div className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-background/95 backdrop-blur-md border-t border-border px-3 py-1.5 flex items-center justify-around shadow-lg print:hidden">
        <button
          onClick={() => navigate("/prep-list")}
          className={`flex flex-col items-center py-1 px-2 rounded text-[11px] font-semibold ${
            isActive("/prep-list") ? "text-orange-600" : "text-muted-foreground"
          }`}
        >
          <Calculator className="h-4 w-4 mb-0.5" />
          <span>Prep</span>
        </button>
        <button
          onClick={() => navigate("/inventory")}
          className={`flex flex-col items-center py-1 px-2 rounded text-[11px] font-semibold ${
            isActive("/inventory") ? "text-orange-600" : "text-muted-foreground"
          }`}
        >
          <Package className="h-4 w-4 mb-0.5" />
          <span>Stock</span>
        </button>
        <button
          onClick={() => navigate("/enterprise")}
          className={`flex flex-col items-center py-1 px-2 rounded text-[11px] font-semibold ${
            isActive("/enterprise") ? "text-orange-600" : "text-muted-foreground"
          }`}
        >
          <ScanLine className="h-4 w-4 mb-0.5" />
          <span>Scan</span>
        </button>
        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center py-1 px-2 rounded text-[11px] font-semibold text-muted-foreground"
        >
          <MenuIcon className="h-4 w-4 mb-0.5" />
          <span>Menu</span>
        </button>
      </div>
    </>
  );
}
