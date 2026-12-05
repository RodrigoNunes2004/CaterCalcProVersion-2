import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const FFPROBE =
  process.env.FFPROBE_PATH ||
  "C:\\Users\\Rodrigo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffprobe.exe";

const SLOTS = [
  {
    id: "overview",
    cardTitle: "Introducing CaterCalc Pro",
    mp4Path: "public/videos/video-01/catercalcpro-introducing-final-v3.mp4",
    expectedDuration: null,
  },
  {
    id: "recipe-costing",
    cardTitle: "Recipe Costing & Guest Scaling",
    mp4Path: "public/videos/video-02/catercalcpro-recipe-costing-review-v4.mp4",
    expectedDuration: 60,
  },
  {
    id: "tablet",
    cardTitle: "CaterCalcPro for Kitchen Tablets",
    mp4Path: "public/videos/video-03/catercalcpro-kitchen-tablets-v7.mp4",
    expectedDuration: 36.639,
    captionsCuesMin: 8,
  },
];

function probeDuration(file) {
  return new Promise((resolve, reject) => {
    const cp = spawn(
      FFPROBE,
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
      { windowsHide: true }
    );
    let out = "";
    cp.stdout.on("data", (d) => {
      out += d.toString();
    });
    cp.on("close", (code) =>
      code === 0 ? resolve(parseFloat(out.trim())) : reject(new Error("ffprobe failed"))
    );
  });
}

async function main() {
  const report = { baseUrl: BASE, slots: [], at: new Date().toISOString() };

  for (const slot of SLOTS) {
    const abs = path.resolve(slot.mp4Path);
    const duration = await probeDuration(abs);
    report.slots.push({
      id: slot.id,
      fileDuration: duration,
      durationOk:
        slot.expectedDuration == null
          ? true
          : Math.abs(duration - slot.expectedDuration) < 0.15,
    });
  }

  const browser = await chromium.launch({ headless: true });
  const viewports = [
    { name: "desktop", width: 1920, height: 1080 },
    { name: "mobile", width: 390, height: 844 },
  ];

  for (const vp of viewports) {
    for (const slot of SLOTS) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.goto(`${BASE}/landing`, { waitUntil: "networkidle" });
      await page.getByText(slot.cardTitle, { exact: false }).first().click();
      await page.waitForTimeout(500);
      const video = page.locator("[role='dialog'] video");
      await video.waitFor({ timeout: 10000 });
      const src = await video.getAttribute("src");
      await video.click();
      await page.evaluate(() => {
        const v = document.querySelector("[role='dialog'] video");
        if (v) {
          v.muted = true;
          return v.play();
        }
      });
      await page.waitForTimeout(1500);
      const meta = await page.evaluate(() => {
        const v = document.querySelector("[role='dialog'] video");
        if (!v) return null;
        const t = v.textTracks?.[0];
        return {
          duration: v.duration,
          paused: v.paused,
          currentTime: v.currentTime,
          captions: t
            ? { mode: t.mode, label: t.label, cues: t.cues?.length ?? 0 }
            : null,
        };
      });
      const entry = report.slots.find((s) => s.id === slot.id);
      entry.playback = entry.playback || {};
      entry.playback[vp.name] = { src, ...meta, plays: meta && !meta.paused && meta.currentTime > 0 };
      await page.keyboard.press("Escape");
      await page.close();
    }
  }

  await browser.close();
  const outPath = path.resolve("marketing/landing-video-integration/video-03-playback-report.json");
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
  const tablet = report.slots.find((s) => s.id === "tablet");
  if (!tablet.durationOk || !tablet.playback?.desktop?.plays) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});