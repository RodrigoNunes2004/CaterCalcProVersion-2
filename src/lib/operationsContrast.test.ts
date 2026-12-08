import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "./enterpriseBannerTheme";
import {
  avtVarianceClass,
  countAlertClass,
  opsAlertRow,
  opsPrimaryButton,
  opsWarningBadge,
  opsWarningIcon,
  priorityBadgeClass,
  signedVarianceClass,
} from "./operationsUi";

/**
 * Resolved shadcn tokens from src/index.css (hsl → sRGB).
 * Light muted-foreground on a full muted surface is 4.40:1, so content
 * secondary text stays on bg-background / bg-card, and muted headers use
 * text-foreground.
 */
const LIGHT_BG = "#ffffff";
const LIGHT_FG = "#09090b";
const LIGHT_MUTED_FG = "#71717a";
const LIGHT_MUTED = "#f4f4f5";
const DARK_BG = "#09090b";
const DARK_FG = "#fafafa";
const DARK_MUTED_FG = "#a1a1aa";
const DARK_MUTED = "#27272a";

describe("operations UI contrast", () => {
  it("keeps secondary text at 4.5:1 on page and card surfaces", () => {
    expect(contrastRatio(LIGHT_MUTED_FG, LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_MUTED_FG, DARK_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(LIGHT_FG, LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_FG, DARK_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(LIGHT_FG, LIGHT_MUTED)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(DARK_FG, DARK_MUTED)).toBeGreaterThanOrEqual(4.5);
  });

  it("records that muted-on-muted secondary text misses AA in light mode", () => {
    expect(contrastRatio(LIGHT_MUTED_FG, LIGHT_MUTED)).toBeLessThan(4.5);
  });

  it("meets 4.5:1 for variance, alert, and primary action colours", () => {
    expect(contrastRatio("#BE123C", LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FDA4AF", DARK_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#047857", LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#6EE7B7", DARK_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#92400E", LIGHT_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FDE68A", DARK_BG)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#C2410C")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#9A3412")).toBeGreaterThanOrEqual(4.5);
  });

  it("uses a neutral class for zero variance and zero below-par counts", () => {
    expect(signedVarianceClass(0)).toBe("text-foreground");
    expect(signedVarianceClass(-12)).toContain("text-rose-700");
    expect(signedVarianceClass(4)).toContain("text-emerald-700");
    expect(countAlertClass(0)).toBe("text-foreground");
    expect(countAlertClass(2)).toContain("text-amber-800");
    expect(avtVarianceClass(1)).toContain("text-emerald-700");
    expect(priorityBadgeClass("high")).toContain("text-rose-700");
    expect(priorityBadgeClass("medium")).toContain("text-amber-800");
    expect(priorityBadgeClass("low")).toContain("text-emerald-700");
  });

  it("keeps low-stock rows on the card surface with a warning badge and accessible reorder action", () => {
    expect(opsAlertRow).toContain("bg-card");
    expect(opsAlertRow).toContain("flex-wrap");
    expect(opsAlertRow).not.toContain("bg-red-50");
    expect(opsWarningIcon).toContain("text-amber-800");
    expect(opsWarningIcon).toContain("dark:text-amber-200");
    expect(opsWarningBadge).toContain("text-amber-800");
    expect(opsWarningBadge).toContain("dark:text-amber-200");
    expect(opsPrimaryButton).toContain("bg-orange-700");
    expect(opsPrimaryButton).toContain("text-white");
    expect(opsPrimaryButton).toContain("hover:bg-orange-800");
    expect(opsPrimaryButton).toContain("focus-visible:ring-2");

    const src = readFileSync("src/pages/InventoryPage.tsx", "utf8");
    const section = src.slice(src.indexOf('value="low-stock"'));
    expect(section).toContain("opsAlertRow");
    expect(section).toContain("opsPrimaryButton");
    expect(section).not.toMatch(/bg-red-50/);
    expect(section).not.toMatch(/border-red-200/);
  });

  it("does not keep the failing hardcoded surfaces on the listed screens", () => {
    const files = [
      "src/components/StocktakeCycleCount.tsx",
      "src/components/ActualVsTheoreticalCost.tsx",
      "src/components/MenuManager.tsx",
      "src/components/EventPrepGuide.tsx",
      "src/pages/HomePage.tsx",
      "src/pages/MenuPage.tsx",
      "src/pages/EventsPage.tsx",
    ];
    for (const file of files) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(/bg-white/);
      expect(src, file).not.toMatch(/text-stone-400/);
      expect(src, file).not.toMatch(/text-stone-900/);
      expect(src, file).not.toMatch(/text-gray-900/);
      expect(src, file).not.toMatch(/from-stone-900/);
    }
  });
});
