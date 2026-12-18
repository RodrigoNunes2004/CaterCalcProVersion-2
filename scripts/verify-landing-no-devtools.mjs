import { chromium } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "https://cater-calc-pro-version-2.vercel.app";
const CARD_TITLE = "CaterCalcPro for Kitchen Tablets";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  await page.goto(`${BASE}/landing`, { waitUntil: "domcontentloaded", timeout: 60_000 });

  const devtoolsButton = page.locator(".tsqd-open-btn, button[aria-label*='Tanstack'], button[aria-label*='TanStack']");
  const devtoolsCount = await devtoolsButton.count();

  await page.getByText(CARD_TITLE, { exact: false }).first().click();
  await page.waitForTimeout(500);
  const video = page.locator("[role='dialog'] video");
  await video.waitFor({ timeout: 15000 });
  const src = await video.getAttribute("src");
  await video.evaluate((el) => el.play());
  await page.waitForTimeout(1500);
  const meta = await video.evaluate((el) => ({
    paused: el.paused,
    currentTime: el.currentTime,
    duration: el.duration,
  }));

  const report = {
    baseUrl: BASE,
    devtoolsButtonCount: devtoolsCount,
    devtoolsAbsent: devtoolsCount === 0,
    thirdVideo: { src, ...meta, plays: !meta.paused && meta.currentTime > 0 },
    at: new Date().toISOString(),
  };

  console.log(JSON.stringify(report, null, 2));
  await browser.close();

  if (!report.devtoolsAbsent || !report.thirdVideo.plays) {
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});