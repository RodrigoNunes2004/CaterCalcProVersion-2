import { describe, expect, it } from "vitest";
import { isAssignableKitchenRole, isOwnerRole } from "./kitchenAccess.ts";

describe("kitchen access", () => {
  it("allowlists assignable roles", () => {
    expect(isAssignableKitchenRole("owner")).toBe(true);
    expect(isAssignableKitchenRole("prep_cook")).toBe(true);
    expect(isAssignableKitchenRole("admin")).toBe(false);
    expect(isAssignableKitchenRole("owner; drop table users")).toBe(false);
  });

  it("treats only owner aliases as owners", () => {
    expect(isOwnerRole("owner")).toBe(true);
    expect(isOwnerRole("Admin")).toBe(true);
    expect(isOwnerRole("sous_chef")).toBe(false);
    expect(isOwnerRole("manager")).toBe(false);
  });
});
