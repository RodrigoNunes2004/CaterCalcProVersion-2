import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const OUT_DIR = path.resolve("marketing/video-02/recordings");
const WEBM = "premium-corporate-gala-pricing-insight-20s.webm";
const MP4 = "premium-corporate-gala-pricing-insight-20s.mp4";
const FFMPEG =
  process.env.FFMPEG_PATH ||
  "C:\\Users\\Rodrigo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const cp = spawn(cmd, args, { windowsHide: true });
    let err = "";
    cp.stderr.on("data", (d) => {
      err += d.toString();
    });
    cp.on("error", reject);
    cp.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err))));
  });
}

async function openPricingInsight(page) {
  await login(page);
  await page.goto(`${BASE}/menus`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  const menuCard = page
    .locator('[class*="hover:shadow-lg"]')
    .filter({ hasText: "Premium Corporate Gala Menu" });
  await menuCard.getByRole("button", { name: "View" }).click();
  await page.getByText("Summer Corporate Gala 2027", { exact: false }).waitFor({
    timeout: 15000,
  });
  await page.getByText("Pricing insight", { exact: false }).waitFor({ timeout: 10000 });
  await page.getByText("Pricing insight (Summer Corporate Gala 2027)").scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: true });

  const setupContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const setupPage = await setupContext.newPage();
  await openPricingInsight(setupPage);
  await setupContext.close();

  const recordContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT_DIR, size: { width: 1920, height: 1080 } },
  });
  const page = await recordContext.newPage();
  await openPricingInsight(page);

  const bodyText = await page.locator('[role="dialog"]').innerText();
  const checks = {
    eventName: bodyText.includes("Summer Corporate Gala 2027"),
    guests120: /120\s*guests/i.test(bodyText),
    perGuest85: bodyText.includes("$85.00") || bodyText.includes("85.00"),
    foodCostPerGuest3796:
      bodyText.includes("$37.96") || bodyText.includes("37.96"),
    grossMargin564532:
      bodyText.includes("$5,645.32") || bodyText.includes("5645.32"),
  };

  await page.screenshot({
    path: path.join(OUT_DIR, "premium-corporate-gala-pricing-insight-frame.png"),
    fullPage: false,
  });

  await page.waitForTimeout(20000);

  const rawVideo = await page.video().path();
  await recordContext.close();
  const webmPath = path.join(OUT_DIR, WEBM);
  await fs.rename(rawVideo, webmPath);
  const mp4Path = path.join(OUT_DIR, MP4);
  await run(FFMPEG, [
    "-y",
    "-i",
    webmPath,
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "25",
    "-an",
    "-movflags",
    "+faststart",
    mp4Path,
  ]);
  await browser.close();

  const report = {
    savedPaths: {
      mp4: mp4Path,
      webm: webmPath,
      verificationFrame: path.join(OUT_DIR, "premium-corporate-gala-pricing-insight-frame.png"),
    },
    steadyClipSeconds: 20,
    readabilityChecks: checks,
    allThreeFiguresReadable:
      checks.perGuest85 && checks.foodCostPerGuest3796 && checks.grossMargin564532,
    eventContextReadable: checks.eventName && checks.guests120,
  };

  await fs.writeFile(
    path.join(OUT_DIR, "capture-report.json"),
    JSON.stringify(report, null, 2),
    "utf8"
  );
  console.log(JSON.stringify(report, null, 2));
  if (!report.allThreeFiguresReadable) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});