import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const OUT_DIR = path.resolve("marketing/video-02/recordings");
const STEADY_MS = 6000;
const FFMPEG =
  process.env.FFMPEG_PATH ||
  "C:\\Users\\Rodrigo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";
const FFPROBE = FFMPEG.replace("ffmpeg.exe", "ffprobe.exe");

const CLIPS = [
  {
    id: "angus-ribeye-recipe-details",
    webm: "angus-ribeye-red-wine-jus-recipe-details-6s.webm",
    mp4: "angus-ribeye-red-wine-jus-recipe-details-6s.mp4",
    frame: "angus-ribeye-red-wine-jus-recipe-details-frame.png",
    async settle(page) {
      await login(page);
      await page.goto(`${BASE}/recipes`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      const card = page
        .locator('[class*="hover:shadow-lg"]')
        .filter({ hasText: "Angus Ribeye with Red Wine Jus" });
      await card.first().click();
      await page.getByRole("heading", { name: /Angus Ribeye with Red Wine Jus/i }).waitFor({
        timeout: 15000,
      });
      await page.getByText("Total Cost", { exact: false }).waitFor({ timeout: 10000 });
      await page.waitForTimeout(1200);
    },
    analyze(text) {
      return {
        titleVisible: /Angus Ribeye with Red Wine Jus/i.test(text),
        servings10: /\b10\s*servings\b/i.test(text),
        batchCost15130:
          text.includes("151.30") &&
          (/Total Cost/i.test(text) || /NZ\$151\.30/i.test(text)),
        perServing1513:
          text.includes("15.13") && /Cost per Serving/i.test(text),
        currencyNote:
          text.includes("NZ$151.30") ?
            "NZ$ prefix on batch"
          : text.includes("$151.30") ?
            "US-style $ prefix (no NZ) on batch"
          : "batch cost 151.30 not found",
      };
    },
  },
  {
    id: "premium-corporate-gala-menu-dishes",
    webm: "premium-corporate-gala-menu-five-dishes-6s.webm",
    mp4: "premium-corporate-gala-menu-five-dishes-6s.mp4",
    frame: "premium-corporate-gala-menu-five-dishes-frame.png",
    async settle(page) {
      await login(page);
      await page.goto(`${BASE}/menus`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1000);
      const menuCard = page
        .locator('[class*="hover:shadow-lg"]')
        .filter({ hasText: "Premium Corporate Gala Menu" });
      await menuCard.getByRole("button", { name: "View" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor({ timeout: 15000 });
      await dialog
        .getByRole("heading", { name: /Premium Corporate Gala Menu/i })
        .waitFor({ timeout: 10000 });
      await dialog.getByText("Menu Recipes", { exact: true }).waitFor({ timeout: 15000 });
      await page.waitForTimeout(1500);

      const dishNames = [
        "Seared Scallops with Cauliflower Puree",
        "Angus Ribeye with Red Wine Jus",
        "Truffle Potato Puree",
        "Seasonal Roasted Vegetables",
        "Dark Chocolate Fondant",
      ];
      const batchLabel = dialog.getByText(
        /Menu batch cost \(sum of recipe default yields/i
      );
      if ((await batchLabel.count()) > 0) {
        await batchLabel.scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
      }

      for (const name of dishNames) {
        await dialog.getByText(name, { exact: true }).scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
      }

      await dialog.evaluate((el) => {
        const recipesHeader = Array.from(el.querySelectorAll("*")).find(
          (n) => n.textContent?.trim() === "Menu Recipes"
        );
        if (recipesHeader instanceof HTMLElement) {
          const top = recipesHeader.offsetTop - 24;
          el.scrollTop = Math.max(0, top);
        }
        el.scrollTop = Math.min(
          el.scrollTop,
          Math.max(0, el.scrollHeight - el.clientHeight - 160)
        );
      });
      await page.waitForTimeout(900);
    },
    analyze(text) {
      const dishes = [
        "Seared Scallops with Cauliflower Puree",
        "Angus Ribeye with Red Wine Jus",
        "Truffle Potato Puree",
        "Seasonal Roasted Vegetables",
        "Dark Chocolate Fondant",
      ];
      const dishesVisible = Object.fromEntries(
        dishes.map((d) => [d, text.includes(d)])
      );
      return {
        menuTitleVisible: text.includes("Premium Corporate Gala Menu"),
        fiveDishesVisible: dishes.every((d) => text.includes(d)),
        dishesVisible,
        batchCost47504:
          text.includes("475.04") || text.includes("$475.04") || text.includes("NZ$475.04"),
        batchCostLabelReadable:
          /Menu batch cost \(sum of recipe default yields/i.test(text) ||
          /not event scale/i.test(text),
        recipeCount5: /\b5\b/.test(text) && /recipes in this menu/i.test(text),
      };
    },
    getVisibleText(page) {
      return page.getByRole("dialog").innerText();
    },
  },
];

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1200);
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

async function probeDuration(file) {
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

async function captureClip(spec) {
  const browser = await chromium.launch({ headless: true });

  const warmup = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const warmupPage = await warmup.newPage();
  await spec.settle(warmupPage);
  await warmup.close();

  const recordContext = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT_DIR, size: { width: 1920, height: 1080 } },
  });
  const page = await recordContext.newPage();
  await spec.settle(page);

  const text =
    spec.getVisibleText ?
      await spec.getVisibleText(page)
    : await page.locator("body").innerText();
  const figures = spec.analyze(text);

  const framePath = path.join(OUT_DIR, spec.frame);
  await page.screenshot({ path: framePath, fullPage: false });

  const settleEnd = Date.now();
  await page.waitForTimeout(STEADY_MS);

  const rawVideo = await page.video().path();
  await recordContext.close();

  const webmPath = path.join(OUT_DIR, spec.webm);
  await fs.rename(rawVideo, webmPath);

  const rawWebmPath = webmPath.replace(/\.webm$/, ".full.webm");
  await fs.rename(webmPath, rawWebmPath);
  const fullDuration = await probeDuration(rawWebmPath);
  const trimStart = Math.max(0, fullDuration - STEADY_MS / 1000);

  const encodeTail = [
    "-y",
    "-ss",
    trimStart.toFixed(2),
    "-i",
    rawWebmPath,
    "-t",
    String(STEADY_MS / 1000),
  ];

  await run(FFMPEG, [
    ...encodeTail,
    "-c:v",
    "libvpx-vp9",
    "-b:v",
    "0",
    "-crf",
    "30",
    "-an",
    webmPath,
  ]);

  const mp4Path = path.join(OUT_DIR, spec.mp4);
  await run(FFMPEG, [
    ...encodeTail,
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

  await fs.unlink(rawWebmPath).catch(() => {});

  const mp4Duration = await probeDuration(mp4Path);
  await browser.close();

  return {
    id: spec.id,
    savedPaths: {
      mp4: mp4Path,
      webm: webmPath,
      verificationFrame: framePath,
    },
    viewport: "1920x1080",
    steadySeconds: STEADY_MS / 1000,
    mp4DurationSeconds: mp4Duration,
    figuresVisible: figures,
    rawCaptureDurationBeforeTrim: fullDuration,
    steadyHoldStartedMs: settleEnd,
  };
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const results = [];
  for (const clip of CLIPS) {
    console.error(`Capturing ${clip.id}...`);
    results.push(await captureClip(clip));
  }

  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE,
    clips: results,
  };
  const reportPath = path.join(OUT_DIR, "video-02-clean-shots-report.json");
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify({ reportPath, clips: results }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});