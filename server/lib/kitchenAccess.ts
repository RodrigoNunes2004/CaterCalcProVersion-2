export const ASSIGNABLE_KITCHEN_ROLES = [
  "owner",
  "sous_chef",
  "prep_cook",
  "bar_staff",
  "inventory_clerk",
] as const;

export type AssignableKitchenRole = (typeof ASSIGNABLE_KITCHEN_ROLES)[number];

const OWNER_ROLES = new Set(["owner", "admin", "exec_chef", "executive_chef"]);

export function isAssignableKitchenRole(role: unknown): role is AssignableKitchenRole {
  return (ASSIGNABLE_KITCHEN_ROLES as readonly string[]).includes(String(role || ""));
}

export function isOwnerRole(role: unknown): boolean {
  return OWNER_ROLES.has(String(role || "").toLowerCase().trim());
}
