import { describe, expect, it } from "vitest";
import {
  clampRolloutPct,
  isFeatureFlagEffective,
  normalizeExtensionKey,
  sanitizeTargetLocations,
} from "./enterpriseExtensions.js";

describe("enterprise extension helpers", () => {
  it("normalizes extension keys safely", () => {
    expect(normalizeExtensionKey("  Demand Boost v2  ")).toBe("demand_boost_v2");
  });

  it("clamps rollout percentage to 0..100", () => {
    expect(clampRolloutPct(-20)).toBe(0);
    expect(clampRolloutPct(57.8)).toBe(58);
    expect(clampRolloutPct(999)).toBe(100);
  });

  it("keeps only accessible target locations", () => {
    const out = sanitizeTargetLocations(["loc-1", "loc-2", "loc-2"], new Set(["loc-2", "loc-3"]));
    expect(out).toEqual(["loc-2"]);
  });

  it("evaluates effective flag by status/rollout/location", () => {
    expect(
      isFeatureFlagEffective({
        status: "disabled",
        rolloutPct: 100,
        targetLocations: [],
        organizationId: "org-1",
        flagKey: "new_flow",
      })
    ).toBe(false);
    expect(
      isFeatureFlagEffective({
        status: "enabled",
        rolloutPct: 100,
        targetLocations: ["loc-1"],
        locationId: "loc-2",
        organizationId: "org-1",
        flagKey: "new_flow",
      })
    ).toBe(false);
  });
});
