import { describe, expect, it } from "vitest";
import { isStorageIndependentApiPath } from "./apiBootstrap.js";

describe("isStorageIndependentApiPath", () => {
  it("allows auth/me and health without storage init", () => {
    expect(isStorageIndependentApiPath("/auth/me")).toBe(true);
    expect(isStorageIndependentApiPath("auth/me")).toBe(true);
    expect(isStorageIndependentApiPath("/health")).toBe(true);
    expect(isStorageIndependentApiPath("/health/ready")).toBe(true);
  });

  it("keeps login/register and data APIs behind storage init", () => {
    expect(isStorageIndependentApiPath("/auth/login")).toBe(false);
    expect(isStorageIndependentApiPath("/auth/register")).toBe(false);
    expect(isStorageIndependentApiPath("/auth/logout")).toBe(false);
    expect(isStorageIndependentApiPath("/recipes")).toBe(false);
    expect(isStorageIndependentApiPath("/billing/status")).toBe(false);
  });
});
