import { describe, expect, it } from "vitest";
import { ENTERPRISE_BANNER, contrastRatio } from "./enterpriseBannerTheme";

describe("Enterprise banner contrast (WCAG 2.2 AA)", () => {
  it("meets 4.5:1 for body text on both gradient ends (light)", () => {
    const { paragraph, bgStart, bgEnd, heading } = ENTERPRISE_BANNER.light;
    expect(contrastRatio(paragraph, bgStart)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(paragraph, bgEnd)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(heading, bgStart)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(heading, bgEnd)).toBeGreaterThanOrEqual(4.5);
  });

  it("meets 4.5:1 for body text on both gradient ends (dark)", () => {
    const { paragraph, bgStart, bgEnd, heading } = ENTERPRISE_BANNER.dark;
    expect(contrastRatio(paragraph, bgStart)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(paragraph, bgEnd)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(heading, bgStart)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(heading, bgEnd)).toBeGreaterThanOrEqual(4.5);
  });

  it("meets 4.5:1 for primary button label, outline label, and badges", () => {
    expect(contrastRatio("#FFFFFF", ENTERPRISE_BANNER.light.primaryButton)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", ENTERPRISE_BANNER.light.primaryButtonHover)).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(ENTERPRISE_BANNER.light.primaryButton, ENTERPRISE_BANNER.light.bgEnd),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(ENTERPRISE_BANNER.dark.badgeText, ENTERPRISE_BANNER.dark.bgStart),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(ENTERPRISE_BANNER.light.badgeText, ENTERPRISE_BANNER.light.badgeBg),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(ENTERPRISE_BANNER.dark.badgeText, ENTERPRISE_BANNER.dark.badgeBg),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("documents the previous failing muted-on-stone combination", () => {
    expect(contrastRatio("#71717A", "#44403C")).toBeLessThan(4.5);
  });
});
