import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@/contexts/AuthContext";
import {
  type KitchenRole,
  normalizeKitchenRole,
  KITCHEN_ROLES,
  canViewFinancials,
  canManageBilling,
  canManageStaff,
  canEditRecipes,
  canUseInvoiceScanner,
} from "@/lib/kitchenRoles";

const PREVIEW_ROLE_KEY = "catercalc_preview_kitchen_role";

export function useKitchenRole() {
  const { user } = useAuth();
  const actualRole: KitchenRole = normalizeKitchenRole(user?.role);
  
  const [previewRole, setPreviewRoleState] = useState<KitchenRole | null>(() => {
    try {
      const stored = sessionStorage.getItem(PREVIEW_ROLE_KEY);
      return stored ? normalizeKitchenRole(stored) : null;
    } catch {
      return null;
    }
  });

  const setPreviewRole = useCallback((role: KitchenRole | null) => {
    try {
      if (role) {
        sessionStorage.setItem(PREVIEW_ROLE_KEY, role);
      } else {
        sessionStorage.removeItem(PREVIEW_ROLE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    setPreviewRoleState(role);
  }, []);

  const activeRole: KitchenRole = previewRole || actualRole;
  const isPreviewing = Boolean(previewRole && previewRole !== actualRole);

  const roleConfig = KITCHEN_ROLES[activeRole];

  return {
    actualRole,
    activeRole,
    roleConfig,
    isPreviewing,
    previewRole,
    setPreviewRole,
    clearPreviewRole: () => setPreviewRole(null),
    canViewCosts: canViewFinancials(activeRole),
    canManageBilling: canManageBilling(activeRole),
    canManageStaff: canManageStaff(activeRole),
    canEditRecipes: canEditRecipes(activeRole),
    canUseInvoiceScanner: canUseInvoiceScanner(activeRole),
    isLineCookOrPrep: activeRole === "prep_cook",
    isBarStaff: activeRole === "bar_staff",
    isInventoryClerk: activeRole === "inventory_clerk",
    isExecChef: activeRole === "owner",
  };
}
