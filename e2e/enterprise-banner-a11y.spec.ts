import { test, expect, type Page } from "@playwright/test";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(__dirname, "fixtures", "enterprise-banner-a11y.html");
const shotDir = path.join(__dirname, "screenshots", "enterprise-banner");

function srgbChannel(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const n = hex.replace("#", "");
  const r = srgbChannel(parseInt(n.slice(0, 2), 16));
  const g = srgbChannel(parseInt(n.slice(2, 4), 16));
  const b = srgbChannel(parseInt(n.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(fg: string, bg: string): number {
  const L1 = luminance(fg);
  const L2 = luminance(bg);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}

function rgbToHex(rgb: string): string {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) throw new Error(`unexpected color: ${rgb}`);
  return (
    "#" +
    [m[1], m[2], m[3]]
      .map((x) => Number(x).toString(16).padStart(2, "0"))
      .join("")
  );
}

async function openFixture(page: Page, dark: boolean) {
  await page.goto(`file://${fixture.replaceAll("\\", "/")}`);
  if (dark) {
    await page.evaluate(() => document.documentElement.classList.add("dark"));
  } else {
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
  }
  await expect(page.getByTestId("enterprise-hub-banner")).toBeVisible();
}

async function assertBannerContrast(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const banner = document.querySelector('[data-testid="enterprise-hub-banner"]') as HTMLElement;
    const desc = document.querySelector('[data-testid="enterprise-hub-description"]') as HTMLElement;
    const heading = document.querySelector('[data-testid="enterprise-hub-heading"]') as HTMLElement;
    const badge = document.querySelector('[data-testid="enterprise-hub-badge"]') as HTMLElement;
    const primary = document.querySelector('[data-testid="enterprise-hub-primary"]') as HTMLElement;
    const sampleX = Math.round(banner.getBoundingClientRect().width * 0.15);
    const sampleY = Math.round(banner.getBoundingClientRect().height * 0.55);
    // Approximate lowest-contrast gradient region near start (warm side).
    return {
      bannerBg: getComputedStyle(banner).backgroundImage,
      descColor: getComputedStyle(desc).color,
      headingColor: getComputedStyle(heading).color,
      badgeColor: getComputedStyle(badge).color,
      badgeBg: getComputedStyle(badge).backgroundColor,
      primaryColor: getComputedStyle(primary).color,
      primaryBg: getComputedStyle(primary).backgroundColor,
      samplePoint: { sampleX, sampleY },
      // CSS vars used as the gradient endpoints for measurement
      bgStart: getComputedStyle(document.documentElement).getPropertyValue("--bg-start").trim(),
      bgEnd: getComputedStyle(document.documentElement).getPropertyValue("--bg-end").trim(),
    };
  });

  const desc = rgbToHex(metrics.descColor);
  const heading = rgbToHex(metrics.headingColor);
  const badge = rgbToHex(metrics.badgeColor);
  const badgeBg = rgbToHex(metrics.badgeBg);
  const primary = rgbToHex(metrics.primaryColor);
  const primaryBg = rgbToHex(metrics.primaryBg);
  const bgStart = metrics.bgStart.startsWith("#")
    ? metrics.bgStart
    : `#${metrics.bgStart}`;
  const bgEnd = metrics.bgEnd.startsWith("#") ? metrics.bgEnd : `#${metrics.bgEnd}`;

  expect(contrast(desc, bgStart), `${label} desc vs bgStart`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(desc, bgEnd), `${label} desc vs bgEnd`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(heading, bgStart), `${label} heading vs bgStart`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(badge, badgeBg), `${label} badge`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(primary, primaryBg), `${label} primary button`).toBeGreaterThanOrEqual(4.5);
}

test.describe("Enterprise banner accessibility", () => {
  test("light theme contrast + screenshot", async ({ page }) => {
    await openFixture(page, false);
    await assertBannerContrast(page, "light");
    await page.screenshot({
      path: path.join(shotDir, "light.png"),
      fullPage: true,
    });
  });

  test("dark theme contrast + screenshot", async ({ page }) => {
    await openFixture(page, true);
    await assertBannerContrast(page, "dark");
    await page.screenshot({
      path: path.join(shotDir, "dark.png"),
      fullPage: true,
    });
  });

  for (const width of [1920, 1440, 1280, 1024, 834, 768, 390, 320]) {
    test(`responsive ${width}px: no overflow, actions visible`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await openFixture(page, false);
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
      await expect(page.getByTestId("enterprise-hub-heading")).toBeVisible();
      await expect(page.getByTestId("enterprise-hub-description")).toBeVisible();
      await expect(page.getByTestId("enterprise-hub-primary")).toBeVisible();
    });
  }
});
