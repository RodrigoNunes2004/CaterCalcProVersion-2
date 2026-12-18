import type { LucideIcon } from "lucide-react";
import {
  ChefHat,
  Menu as MenuIcon,
  Calendar,
  Package,
  Calculator,
  Building2,
  Sparkles,
  BarChart3,
  Users,
  Scale,
  TrendingUp,
  Truck,
} from "lucide-react";

export type NavItem = {
  path: string;
  label: string;
  icon: LucideIcon;
  /** Lower priority items collapse into More first on constrained widths. */
  priority: "high" | "medium" | "low";
};

export type ToolItem = {
  path: string;
  label: string;
  description: string;
  icon: LucideIcon;
  badge?: string;
};

/** Primary kitchen operations — order is visual left-to-right. */
export const PRIMARY_NAV_ITEMS: NavItem[] = [
  { path: "/recipes", label: "Recipes", icon: ChefHat, priority: "high" },
  { path: "/menus", label: "Menus", icon: MenuIcon, priority: "high" },
  { path: "/events", label: "Events", icon: Calendar, priority: "high" },
  { path: "/inventory", label: "Inventory", icon: Package, priority: "medium" },
  { path: "/prep-list", label: "Prep Lists", icon: Calculator, priority: "low" },
];

export const SECONDARY_TOOLS: ToolItem[] = [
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

export const TOOL_PATH_PREFIXES = SECONDARY_TOOLS.map((t) => t.path);

/**
 * Progressive collapse thresholds based on the measured center-nav slot width
 * (not the full viewport). Tuned against the real primary+Tools control widths.
 */
export type NavCollapseMode = "full" | "collapseLow" | "collapseMedium" | "sheet";

export function resolveNavCollapseMode(centerSlotWidthPx: number): NavCollapseMode {
  if (centerSlotWidthPx < 520) return "sheet";
  if (centerSlotWidthPx < 640) return "collapseMedium";
  if (centerSlotWidthPx < 780) return "collapseLow";
  return "full";
}

export function splitPrimaryNav(mode: NavCollapseMode): {
  visible: NavItem[];
  overflow: NavItem[];
} {
  if (mode === "full" || mode === "sheet") {
    return { visible: PRIMARY_NAV_ITEMS, overflow: [] };
  }
  if (mode === "collapseLow") {
    return {
      visible: PRIMARY_NAV_ITEMS.filter((i) => i.priority !== "low"),
      overflow: PRIMARY_NAV_ITEMS.filter((i) => i.priority === "low"),
    };
  }
  return {
    visible: PRIMARY_NAV_ITEMS.filter((i) => i.priority === "high"),
    overflow: PRIMARY_NAV_ITEMS.filter((i) => i.priority !== "high"),
  };
}
