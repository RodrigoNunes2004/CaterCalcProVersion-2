import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3000";
const OUT = path.resolve("marketing/landing-video-integration/screenshots");

const viewports = [
  { name: "desktop", width: 1920, height: 1080 },
  { name: "tablet", width: 834, height: 1112 },
  { name: "mobile", width: 390, height: 844 },
];

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  for (const vp of viewports) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    await page.goto(`${BASE}/landing`, { waitUntil: "networkidle" });
    const card = page.getByRole("heading", { name: "Introducing CaterCalc Pro" });
    await card.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-01-card-poster.png`),
      fullPage: false,
    });

    await page.getByText("Introducing CaterCalc Pro").first().click();
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-02-modal-before-play.png`),
      fullPage: false,
    });

    const video = page.locator("video").last();
    await video.click();
    await page.evaluate(() => {
      const v = document.querySelector("dialog video, [role='dialog'] video");
      if (v) {
        v.muted = true;
        return v.play();
      }
    });
    await page.waitForTimeout(2000);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-03-modal-during-playback.png`),
      fullPage: false,
    });
    await page.close();
  }

  await browser.close();
  console.log(JSON.stringify({ outputDir: OUT, viewports: viewports.map((v) => v.name) }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});