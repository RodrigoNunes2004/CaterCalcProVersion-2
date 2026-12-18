import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const OUT = path.resolve("marketing/landing-video-integration/screenshots/video-02");

const viewports = [
  { name: "desktop", width: 1920, height: 1080 },
  { name: "mobile", width: 390, height: 844 },
];

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  for (const vp of viewports) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    await page.goto(`${BASE}/landing`, { waitUntil: "networkidle" });
    const title = page.getByRole("heading", { name: "Recipe Costing & Guest Scaling" });
    await title.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-01-recipe-costing-card.png`),
      fullPage: false,
    });

    await page.getByText("Recipe Costing & Guest Scaling").first().click();
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-02-modal-before-play.png`),
      fullPage: false,
    });

    const dialogVideo = page.locator("[role='dialog'] video");
    await dialogVideo.click();
    await page.evaluate(() => {
      const v = document.querySelector("[role='dialog'] video");
      if (!v) return;
      v.muted = false;
      v.volume = 1;
      return v.play();
    });
    await page.waitForTimeout(2500);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-03-modal-playing-with-captions.png`),
      fullPage: false,
    });

    const track = await page.evaluate(() => {
      const v = document.querySelector("[role='dialog'] video");
      if (!v?.textTracks?.length) return null;
      const t = v.textTracks[0];
      return { mode: t.mode, label: t.label, cues: t.cues?.length ?? 0 };
    });

    await page.evaluate(() => {
      const v = document.querySelector("[role='dialog'] video");
      if (v) {
        v.currentTime = 56;
        return v.play();
      }
    });
    await page.waitForTimeout(1200);
    await page.screenshot({
      path: path.join(OUT, `${vp.name}-04-modal-book-demo-end-card.png`),
      fullPage: false,
    });

    await page.close();
    console.log(JSON.stringify({ viewport: vp.name, captionsTrack: track }, null, 2));
  }

  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});