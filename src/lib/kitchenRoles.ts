export type KitchenRole =
  | "owner"
  | "sous_chef"
  | "prep_cook"
  | "bar_staff"
  | "inventory_clerk";

export interface KitchenRoleConfig {
  id: KitchenRole;
  label: string;
  shortLabel: string;
  badgeClass: string;
  description: string;
  accessSummary: string;
  hiddenSummary: string;
  allowedStations: string[];
}

export const KITCHEN_ROLES: Record<KitchenRole, KitchenRoleConfig> = {
  owner: {
    id: "owner",
    label: "Owner / Executive Chef",
    shortLabel: "Exec Chef",
    badgeClass: "bg-orange-600/15 text-orange-600 dark:text-orange-400 border-orange-600/30",
    description: "Complete master administrative access over all kitchen operations, financials, and staff.",
    accessSummary: "Everything: Recipes, wholesale unit costs, AvT variance, billing, team invites, NZ GST exports.",
    hiddenSummary: "None (Full unrestricted access)",
    allowedStations: ["Hot Line", "Garde Manger", "Pastry", "Butchery", "Bar", "Receiving"],
  },
  sous_chef: {
    id: "sous_chef",
    label: "Sous Chef / Kitchen Supervisor",
    shortLabel: "Sous Chef",
    badgeClass: "bg-amber-600/15 text-amber-600 dark:text-amber-400 border-amber-600/30",
    description: "Supervises line execution, scales banquet portions, monitors stock, and coordinates stations.",
    accessSummary: "Manage recipes, event scaling, stock adjustments, purchase lists, assign prep stations.",
    hiddenSummary: "Billing, Stripe subscription details, organization deletion.",
    allowedStations: ["Hot Line", "Garde Manger", "Pastry", "Butchery"],
  },
  prep_cook: {
    id: "prep_cook",
    label: "Prep Cook / Line Cook",
    shortLabel: "Line Cook",
    badgeClass: "bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 border-emerald-600/30",
    description: "Focuses on station prep execution, allergen safety, and thermal HACCP label printing.",
    accessSummary: "Station prep checklists (check off items), HACCP label printer, read recipe method instructions.",
    hiddenSummary: "Wholesale ingredient costs, profit margins, billing, recipe deletion, financial analytics.",
    allowedStations: ["Hot Line", "Garde Manger", "Pastry", "Butchery"],
  },
  bar_staff: {
    id: "bar_staff",
    label: "Bar / Beverage Staff",
    shortLabel: "Bar Staff",
    badgeClass: "bg-purple-600/15 text-purple-600 dark:text-purple-400 border-purple-600/30",
    description: "Manages beverage stock, cocktail batch specs, syrup preps, and bar cycle counts.",
    accessSummary: "Bar inventory counts, cocktail recipes, syrup/garnish batching, bar station prep lists.",
    hiddenSummary: "Hot line recipes, food supplier invoices, profit margins, master billing.",
    allowedStations: ["Bar", "Cellar", "Dispense"],
  },
  inventory_clerk: {
    id: "inventory_clerk",
    label: "Stock / Receiving Clerk",
    shortLabel: "Receiving",
    badgeClass: "bg-blue-600/15 text-blue-600 dark:text-blue-400 border-blue-600/30",
    description: "Conducts cold-room cycle counts, scans delivery dockets, and receives distributor orders.",
    accessSummary: "Cold room cycle counts, physical inventory entry, invoice scanner, receiving purchase orders.",
    hiddenSummary: "Recipe secret methods, menu profit margins, billing, event financial revenue.",
    allowedStations: ["Dry Storage", "Walk-In Cooler", "Deep Freeze", "Receiving Dock"],
  },
};

export function normalizeKitchenRole(role?: string | null): KitchenRole {
  if (!role) return "owner";
  const r = role.toLowerCase().trim();
  if (r === "owner" || r === "admin" || r === "exec_chef" || r === "executive_chef") return "owner";
  if (r === "sous_chef" || r === "supervisor" || r === "manager") return "sous_chef";
  if (r === "prep_cook" || r === "cook" || r === "line_cook" || r === "staff") return "prep_cook";
  if (r === "bar_staff" || r === "bar" || r === "bartender") return "bar_staff";
  if (r === "inventory_clerk" || r === "receiving" || r === "stock") return "inventory_clerk";
  return "prep_cook";
}

export function canViewFinancials(role: KitchenRole): boolean {
  return role === "owner" || role === "sous_chef";
}

export function canManageBilling(role: KitchenRole): boolean {
  return role === "owner";
}

export function canManageStaff(role: KitchenRole): boolean {
  return role === "owner" || role === "sous_chef";
}

export function canEditRecipes(role: KitchenRole): boolean {
  return role === "owner" || role === "sous_chef";
}

export function canUseInvoiceScanner(role: KitchenRole): boolean {
  return role === "owner" || role === "sous_chef" || role === "inventory_clerk";
}

export function canAccessBarOnly(role: KitchenRole): boolean {
  return role === "bar_staff";
}
