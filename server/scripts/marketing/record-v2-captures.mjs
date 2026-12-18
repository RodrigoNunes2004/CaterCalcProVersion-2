import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const BASE_URL = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const OUT = path.resolve("marketing/corrected-assets-v2/recordings");
const SHOTS = path.resolve("marketing/corrected-assets-v2/screenshots");
const FFMPEG =
  process.env.FFMPEG_PATH ||
  "C:\\Users\\Rodrigo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";
const FFPROBE = FFMPEG.replace("ffmpeg.exe", "ffprobe.exe");

const clips = [
  {
    webm: "01-dashboard-tour-v2.webm",
    mp4: "01-dashboard-tour-v2.mp4",
    durationMs: 18000,
    async action(page) {
      await page.goto(`${BASE_URL}/analytics`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2000);
      await page.mouse.move(960, 400);
      await page.mouse.wheel(0, 420);
      await page.waitForTimeout(2500);
      await page.mouse.wheel(0, -200);
      await page.waitForTimeout(2000);
    },
  },
  {
    webm: "04-menu-profitability-v2.webm",
    mp4: "04-menu-profitability-v2.mp4",
    durationMs: 23000,
    async action(page) {
      await page.goto(`${BASE_URL}/menus`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1500);
      const card = page.locator('text=Premium Corporate Gala Menu').first();
      await card.scrollIntoViewIfNeeded();
      await page.waitForTimeout(800);
      const viewBtn = page
        .locator('div', { has: page.locator('text=Premium Corporate Gala Menu') })
        .locator('button', { hasText: 'View' })
        .first();
      if ((await viewBtn.count()) > 0) {
        await viewBtn.click();
        await page.waitForTimeout(2500);
        await page.mouse.wheel(0, 320);
        await page.waitForTimeout(3500);
      } else {
        await page.waitForTimeout(8000);
      }
    },
    screenshot: "18-premium-corporate-gala-menu-v2.png",
    shotAfter: true,
  },
  {
    webm: "08-purchasing-and-inventory-v2.webm",
    mp4: "08-purchasing-and-inventory-v2.mp4",
    durationMs: 23000,
    async action(page) {
      await page.goto(`${BASE_URL}/inventory`, { waitUntil: "networkidle" });
      await page.waitForTimeout(2000);
      await page.mouse.move(800, 500);
      await page.mouse.wheel(0, 500);
      await page.waitForTimeout(2500);
      await page.goto(`${BASE_URL}/enterprise`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1500);
      const po = page.getByText("Purchase Orders", { exact: false });
      if ((await po.count()) > 0) {
        await po.first().click();
        await page.waitForTimeout(1200);
      }
      await page.mouse.wheel(0, 400);
      await page.waitForTimeout(4500);
    },
    screenshot: "34-inventory-dashboard-v2.png",
    shotBefore: true,
  },
];

async function login(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1200);
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const cp = spawn(cmd, args, { windowsHide: true });
    let stderr = "";
    cp.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    cp.on("error", reject);
    cp.on("close", (code) => {
      if (code !== 0) reject(new Error(stderr));
      else resolve(stderr);
    });
  });
}

async function ffprobeJson(file) {
  const out = await new Promise((resolve, reject) => {
    const cp = spawn(
      FFPROBE,
      [
        "-v",
        "error",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,r_frame_rate,duration,codec_name,pix_fmt",
        "-of",
        "json",
        file,
      ],
      { windowsHide: true }
    );
    let stdout = "";
    cp.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    cp.on("close", (code) => (code === 0 ? resolve(stdout) : reject(new Error("ffprobe failed"))));
  });
  return JSON.parse(out);
}

async function recordClip(spec, report) {
  await fs.mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
  });
  const page = await context.newPage();
  try {
    await login(page);
    if (spec.shotBefore && spec.screenshot) {
      await fs.mkdir(SHOTS, { recursive: true });
    }
    await spec.action(page);
    if (spec.shotAfter && spec.screenshot) {
      await fs.mkdir(SHOTS, { recursive: true });
      await page.screenshot({
        path: path.join(SHOTS, spec.screenshot),
        fullPage: false,
      });
    }
    await page.waitForTimeout(1500);
    const raw = await page.video().path();
    await context.close();
    const webmPath = path.join(OUT, spec.webm);
    await fs.rename(raw, webmPath);
    const mp4Path = path.join(OUT, spec.mp4);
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
    const probe = await ffprobeJson(mp4Path);
    const stream = probe.streams?.[0] || {};
    report.clips.push({
      mp4: spec.mp4,
      webm: spec.webm,
      screenshot: spec.screenshot || null,
      probe: stream,
    });
  } catch (error) {
    report.errors.push({ clip: spec.mp4, error: String(error) });
    await context.close().catch(() => {});
  } finally {
    await browser.close();
  }
}

async function main() {
  const report = { generatedAt: new Date().toISOString(), baseUrl: BASE_URL, clips: [], errors: [] };
  for (const clip of clips) {
    await recordClip(clip, report);
  }
  const reportsDir = path.resolve("marketing/corrected-assets-v2/reports");
  await fs.mkdir(reportsDir, { recursive: true });
  await fs.writeFile(
    path.join(reportsDir, "recording-v2-manifest.json"),
    JSON.stringify(report, null, 2),
    "utf8"
  );
  console.log(JSON.stringify(report, null, 2));
  if (report.errors.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});