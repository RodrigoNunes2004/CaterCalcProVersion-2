import React, { useRef, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import {
  Plus,
  Menu as HamburgerIcon,
  LogOut,
  CreditCard,
  Users,
  ChevronDown,
  Eye,
  SlidersHorizontal,
  Calculator,
  Package,
  ScanLine,
  Menu as MenuIcon,
  MoreHorizontal,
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
import { useNavCollapse } from "@/hooks/useNavCollapse";
import { KITCHEN_ROLES, type KitchenRole } from "@/lib/kitchenRoles";
import {
  PRIMARY_NAV_ITEMS,
  SECONDARY_TOOLS,
  TOOL_PATH_PREFIXES,
  splitPrimaryNav,
  type NavItem,
} from "@/lib/navigationConfig";
import PlanBadge from "@/components/PlanBadge";

interface NavigationProps {
  showCreateButton?: boolean;
  createButtonText?: string;
  createButtonAction?: () => void;
}

function toolRouteActive(pathname: string): boolean {
  return TOOL_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export default function Navigation({
  showCreateButton = false,
  createButtonText = "Create",
  createButtonAction,
}: NavigationProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { planTier, isLoading: planAccessLoading } = usePlanAccess();
  const {
    activeRole,
    actualRole,
    roleConfig,
    isPreviewing,
    setPreviewRole,
    clearPreviewRole,
  } = useKitchenRole();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const centerRef = useRef<HTMLDivElement>(null);
  /** Desktop strip uses content-width collapse; sheet mode is CSS lg:hidden. */
  const collapseMode = useNavCollapse(centerRef, true);
  const { visible: visiblePrimary, overflow: overflowPrimary } =
    splitPrimaryNav(collapseMode === "sheet" ? "full" : collapseMode);

  const handleLogout = async () => {
    await logout();
    navigate("/");
    setIsMobileMenuOpen(false);
  };

  const isActive = (path: string): boolean => location.pathname === path;

  const handleNavigation = (path: string) => {
    navigate(path);
    setIsMobileMenuOpen(false);
  };

  const primaryButton = (item: NavItem) => {
    const { path, label, icon: Icon } = item;
    const active = isActive(path);
    return (
      <Button
        key={path}
        data-testid={`nav-link-${label.toLowerCase().replace(/\s+/g, "-")}`}
        variant={active ? "default" : "ghost"}
        size="sm"
        onClick={() => navigate(path)}
        className={`h-9 shrink-0 px-2.5 xl:px-3 text-xs xl:text-sm font-semibold transition-all ${
          active
            ? "bg-orange-600 hover:bg-orange-700 text-white shadow-sm"
            : "text-foreground hover:bg-muted"
        }`}
      >
        <Icon className="h-4 w-4 mr-1.5 shrink-0" />
        <span className="whitespace-nowrap">{label}</span>
      </Button>
    );
  };

  const toolsDropdown = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          data-testid="nav-tools"
          variant="outline"
          size="sm"
          aria-label="Open tools menu"
          className={`h-9 shrink-0 px-2.5 text-xs xl:text-sm font-semibold flex items-center gap-1 border-dashed ${
            toolRouteActive(location.pathname)
              ? "border-orange-500 text-orange-600 dark:text-orange-400 bg-orange-500/10"
              : ""
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-orange-600 dark:text-orange-400" />
          <span>Tools</span>
          <ChevronDown className="h-3 w-3 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 p-2">
        <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground font-bold px-2 py-1">
          Culinary & Management Tools
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {SECONDARY_TOOLS.map((tool) => {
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-foreground">
                      {tool.label}
                    </span>
                    {tool.badge && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-600 dark:text-orange-400 shrink-0">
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
  );

  const moreMenu =
    overflowPrimary.length > 0 ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            data-testid="nav-more"
            variant="outline"
            size="sm"
            aria-label="More navigation items"
            className={`h-9 shrink-0 px-2.5 text-xs font-semibold ${
              overflowPrimary.some((i) => isActive(i.path))
                ? "border-orange-500 text-orange-600 dark:text-orange-400 bg-orange-500/10"
                : ""
            }`}
          >
            <MoreHorizontal className="h-4 w-4 mr-1" />
            <span>More</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 p-1">
          <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">
            More operations
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {overflowPrimary.map((item) => {
            const Icon = item.icon;
            return (
              <DropdownMenuItem
                key={item.path}
                onClick={() => navigate(item.path)}
                className="cursor-pointer"
              >
                <Icon className="h-4 w-4 mr-2 text-orange-600 dark:text-orange-400" />
                {item.label}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  const roleMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          data-testid="nav-role-trigger"
          variant="outline"
          size="sm"
          className={`h-9 shrink-0 px-2.5 text-xs font-medium flex items-center gap-1.5 max-w-none ${
            isPreviewing
              ? "border-amber-500 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              : ""
          }`}
          title="Switch or preview kitchen role"
          aria-label={`Kitchen role: ${roleConfig.shortLabel}`}
        >
          <Eye className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span className="whitespace-nowrap font-semibold">{roleConfig.shortLabel}</span>
          <ChevronDown className="h-3 w-3 opacity-60 shrink-0" />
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
              <div className="flex items-center justify-between w-full gap-2">
                <span className="text-xs font-semibold">{cfg.label}</span>
                {isSelected && (
                  <span className="text-[10px] bg-orange-600 text-white px-1.5 py-0.5 rounded font-bold shrink-0">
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
  );

  const logoutButton = (opts?: { labeled?: boolean; className?: string }) => (
    <Button
      data-testid="nav-logout"
      variant={opts?.labeled ? "outline" : "ghost"}
      size="sm"
      onClick={handleLogout}
      className={
        opts?.className ??
        "h-9 shrink-0 px-2 text-muted-foreground hover:text-destructive"
      }
      title="Sign out"
      aria-label="Sign out"
    >
      <LogOut className={`h-4 w-4 ${opts?.labeled ? "mr-2" : ""}`} />
      {opts?.labeled ? <span>Sign Out</span> : null}
    </Button>
  );

  return (
    <>
      {/* Desktop / large tablet: three-section flexible layout */}
      <nav
        data-testid="nav-desktop"
        className="hidden lg:flex flex-1 items-center gap-2 min-w-0"
        aria-label="Primary"
      >
        <div
          ref={centerRef}
          data-testid="nav-primary"
          className="flex flex-1 items-center justify-center gap-1 xl:gap-1.5 min-w-0 overflow-visible"
        >
          <div className="flex items-center gap-1 flex-wrap justify-center">
            {visiblePrimary.map(primaryButton)}
            {toolsDropdown}
            {moreMenu}
            {showCreateButton && (
              <Button
                size="sm"
                className="h-9 shrink-0 px-3 bg-orange-600 hover:bg-orange-700 text-white font-semibold shadow-sm"
                onClick={createButtonAction}
              >
                <Plus className="h-4 w-4 mr-1 shrink-0" />
                <span className="hidden xl:inline">{createButtonText}</span>
                <span className="xl:hidden">New</span>
              </Button>
            )}
          </div>
        </div>

        <div
          data-testid="nav-account"
          className="flex shrink-0 items-center gap-1.5 xl:gap-2"
        >
          <Button
            data-testid="nav-staff"
            variant={isActive("/team") ? "default" : "outline"}
            size="sm"
            onClick={() => navigate("/team")}
            className={`h-9 shrink-0 px-2.5 text-xs font-semibold ${
              isActive("/team")
                ? "bg-orange-600 text-white"
                : "text-foreground hover:bg-muted"
            }`}
            title="Kitchen Staff & Roles"
          >
            <Users className="h-4 w-4 mr-1 text-orange-600 dark:text-orange-400" />
            <span className="whitespace-nowrap">Staff</span>
          </Button>

          <Link
            to="/billing"
            className="focus:outline-none shrink-0"
            title="View Plan & Billing"
            data-testid="nav-plan-badge"
          >
            <PlanBadge planTier={planTier} loading={planAccessLoading} />
          </Link>

          {roleMenu}
          <ThemeToggle />
          {logoutButton()}
        </div>
      </nav>

      {/* Compact top controls (< lg): plan, theme, logout, hamburger */}
      <div
        data-testid="nav-compact"
        className="lg:hidden flex flex-1 items-center justify-end gap-1.5 sm:gap-2 min-w-0"
      >
        <Link to="/billing" className="shrink-0" data-testid="nav-plan-badge-compact">
          <PlanBadge planTier={planTier} loading={planAccessLoading} />
        </Link>
        <ThemeToggle />
        {logoutButton()}
        <Sheet open={isMobileMenuOpen} onOpenChange={setIsMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button
              data-testid="nav-mobile-trigger"
              variant="outline"
              size="sm"
              className="h-9 w-9 shrink-0 px-0 rounded-lg border-muted-foreground/30"
              aria-label="Open navigation menu"
            >
              <HamburgerIcon className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="right"
            className="w-[88vw] max-w-sm overflow-y-auto p-4 sm:p-6 bg-background"
          >
            <VisuallyHidden.Root>
              <SheetTitle>Kitchen Navigation Menu</SheetTitle>
            </VisuallyHidden.Root>

            <div className="flex flex-col space-y-4 mt-2">
              <div className="pb-3 border-b border-border">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground font-semibold">
                      Logged in as
                    </p>
                    <p className="text-sm font-bold text-foreground truncate">
                      {user?.name || user?.email || "Chef"}
                    </p>
                  </div>
                  <div
                    className={`text-[11px] font-bold px-2 py-0.5 rounded border shrink-0 ${roleConfig.badgeClass}`}
                  >
                    {roleConfig.label}
                  </div>
                </div>

                <div className="mt-3 bg-muted/60 p-2 rounded-lg">
                  <div className="flex items-center justify-between text-xs mb-1.5 font-semibold">
                    <span className="text-muted-foreground">Station View</span>
                    {isPreviewing && (
                      <button
                        type="button"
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
                        e.target.value === actualRole
                          ? null
                          : (e.target.value as KitchenRole),
                      )
                    }
                    className="w-full text-xs bg-background border border-border rounded px-2 py-1 font-medium text-foreground focus:outline-none"
                    aria-label="Station role view"
                  >
                    {(Object.keys(KITCHEN_ROLES) as KitchenRole[]).map((r) => (
                      <option key={r} value={r}>
                        {KITCHEN_ROLES[r].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Kitchen Operations
                </p>
                <div className="space-y-1">
                  {PRIMARY_NAV_ITEMS.map(({ path, label, icon: Icon }) => (
                    <Button
                      key={path}
                      variant={isActive(path) ? "default" : "ghost"}
                      size="sm"
                      onClick={() => handleNavigation(path)}
                      className={`w-full justify-start h-11 text-sm font-semibold ${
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

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Tools & Enterprise
                </p>
                <div className="space-y-1">
                  {SECONDARY_TOOLS.map(({ path, label, icon: Icon, badge }) => (
                    <Button
                      key={path}
                      variant={isActive(path) ? "default" : "ghost"}
                      size="sm"
                      onClick={() => handleNavigation(path)}
                      className={`w-full justify-start h-11 text-sm font-semibold ${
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

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Organization
                </p>
                <div className="space-y-1">
                  <Button
                    variant={isActive("/team") ? "default" : "ghost"}
                    size="sm"
                    onClick={() => handleNavigation("/team")}
                    className="w-full justify-start h-11 text-sm font-semibold text-foreground"
                  >
                    <Users className="h-4 w-4 mr-3 shrink-0 text-orange-600 dark:text-orange-400" />
                    <span>Kitchen Staff & Roles</span>
                  </Button>
                  <Button
                    variant={isActive("/billing") ? "default" : "ghost"}
                    size="sm"
                    onClick={() => handleNavigation("/billing")}
                    className="w-full justify-start h-11 text-sm font-semibold text-foreground"
                  >
                    <CreditCard className="h-4 w-4 mr-3 shrink-0 text-orange-600 dark:text-orange-400" />
                    <span>Billing & Subscriptions</span>
                  </Button>
                </div>
              </div>

              {showCreateButton && (
                <div className="pt-2">
                  <Button
                    className="w-full bg-orange-600 hover:bg-orange-700 h-11 font-bold text-white shadow"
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

              <div className="pt-2 border-t border-border">
                {logoutButton({
                  labeled: true,
                  className:
                    "w-full justify-start h-11 text-destructive hover:bg-destructive/10 border-destructive/30 font-semibold",
                })}
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Phone bottom quick actions */}
      <div
        data-testid="nav-bottom-bar"
        className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-background/95 backdrop-blur-md border-t border-border px-3 py-1.5 flex items-center justify-around shadow-lg print:hidden"
      >
        <button
          type="button"
          onClick={() => navigate("/prep-list")}
          className={`flex flex-col items-center py-1.5 px-2 min-w-[44px] rounded text-[11px] font-semibold ${
            isActive("/prep-list") ? "text-orange-600" : "text-muted-foreground"
          }`}
        >
          <Calculator className="h-4 w-4 mb-0.5" />
          <span>Prep</span>
        </button>
        <button
          type="button"
          onClick={() => navigate("/inventory")}
          className={`flex flex-col items-center py-1.5 px-2 min-w-[44px] rounded text-[11px] font-semibold ${
            isActive("/inventory") ? "text-orange-600" : "text-muted-foreground"
          }`}
        >
          <Package className="h-4 w-4 mb-0.5" />
          <span>Stock</span>
        </button>
        <button
          type="button"
          onClick={() => navigate("/enterprise")}
          className={`flex flex-col items-center py-1.5 px-2 min-w-[44px] rounded text-[11px] font-semibold ${
            isActive("/enterprise") ? "text-orange-600" : "text-muted-foreground"
          }`}
        >
          <ScanLine className="h-4 w-4 mb-0.5" />
          <span>Scan</span>
        </button>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center py-1.5 px-2 min-w-[44px] rounded text-[11px] font-semibold text-muted-foreground"
          aria-label="Open navigation menu"
        >
          <MenuIcon className="h-4 w-4 mb-0.5" />
          <span>Menu</span>
        </button>
      </div>
    </>
  );
}
