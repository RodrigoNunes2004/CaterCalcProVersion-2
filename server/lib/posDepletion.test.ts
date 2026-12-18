import { describe, expect, it } from "vitest";
import { computeRequiredIngredientQty, isReplayByExternalEventId, pickBestPosMapping } from "./posDepletion.js";

describe("POS depletion helpers", () => {
  it("prefers exact location + modifier mapping first", () => {
    const mappings = [
      { id: "fallback", locationId: null, modifierKey: null },
      { id: "loc-default", locationId: "loc-1", modifierKey: null },
      { id: "loc-mod", locationId: "loc-1", modifierKey: "no onions" },
    ];
    const selected = pickBestPosMapping(mappings, "loc-1", "no onions");
    expect(selected?.id).toBe("loc-mod");
  });

  it("computes ingredient requirement from sold quantity and yield ratio", () => {
    const required = computeRequiredIngredientQty(0.25, 4, 1.2);
    expect(required).toBeCloseTo(1.2, 6);
  });

  it("marks existing external event id as replay signal", () => {
    expect(isReplayByExternalEventId("evt-123")).toBe(true);
    expect(isReplayByExternalEventId("")).toBe(false);
    expect(isReplayByExternalEventId(null)).toBe(false);
  });
});
