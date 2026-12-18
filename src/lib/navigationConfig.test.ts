import { describe, expect, it } from "vitest";
import {
  PRIMARY_NAV_ITEMS,
  resolveNavCollapseMode,
  splitPrimaryNav,
} from "./navigationConfig";

describe("navigationConfig", () => {
  it("keeps all primary items in full mode", () => {
    const { visible, overflow } = splitPrimaryNav("full");
    expect(visible).toHaveLength(PRIMARY_NAV_ITEMS.length);
    expect(overflow).toHaveLength(0);
  });

  it("collapses low-priority Prep Lists first", () => {
    const { visible, overflow } = splitPrimaryNav("collapseLow");
    expect(overflow.map((i) => i.label)).toEqual(["Prep Lists"]);
    expect(visible.map((i) => i.label)).toContain("Inventory");
  });

  it("collapses medium and low into More", () => {
    const { visible, overflow } = splitPrimaryNav("collapseMedium");
    expect(visible.map((i) => i.label)).toEqual(["Recipes", "Menus", "Events"]);
    expect(overflow.map((i) => i.label)).toEqual(["Inventory", "Prep Lists"]);
  });

  it("resolves collapse from measured center slot width", () => {
    expect(resolveNavCollapseMode(900)).toBe("full");
    expect(resolveNavCollapseMode(700)).toBe("collapseLow");
    expect(resolveNavCollapseMode(560)).toBe("collapseMedium");
    expect(resolveNavCollapseMode(400)).toBe("sheet");
  });
});
