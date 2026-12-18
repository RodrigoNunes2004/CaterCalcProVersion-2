import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const SHOTS = path.resolve("marketing/video-01/screenshots");
const SUPERSEDED = path.join(SHOTS, "_superseded");

const replacements = [
  {
    oldName: "23-event-calendar.png",
    newName: "23-events-management-hub.png",
    folder: "events",
    note: "Events management hub (Recent Events + pipeline tabs); not a calendar product.",
    async capture(page) {
      await page.goto(`${BASE_URL}/events`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1400);
      await page.click('button:has-text("Recent Events")').catch(() => {});
      await page.waitForTimeout(700);
      const summer = page.getByText("Summer Corporate Gala 2027", { exact: false });
      if ((await summer.count()) > 0) {
        await summer.first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
      }
    },
  },
  {
    oldName: "13-recipe-allergens-and-dietary-information.png",
    newName: "13-prep-label-dietary-and-allergen-workflow.png",
    folder: "recipes",
    note: "Prep label generator surfaces allergen declarations; recipe editor has no dedicated allergen fields.",
    async capture(page) {
      await page.goto(`${BASE_URL}/prep-list`, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(1600);
      const labelSection = page.getByText("Prep Label Generator", { exact: false });
      if ((await labelSection.count()) > 0) {
        await labelSection.first().scrollIntoViewIfNeeded();
        await page.waitForTimeout(500);
      }
    },
  },
];

async function login(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
}

async function main() {
  await fs.mkdir(SUPERSEDED, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  await login(page);

  const report = { generatedAt: new Date().toISOString(), replacements: [] };

  for (const item of replacements) {
    const oldPath = path.join(SHOTS, item.folder, item.oldName);
    const newPath = path.join(SHOTS, item.folder, item.newName);
    try {
      await fs.access(oldPath);
      await fs.rename(oldPath, path.join(SUPERSEDED, item.oldName));
    } catch {
      /* already moved or missing */
    }
    await item.capture(page);
    await page.screenshot({ path: newPath, fullPage: false });
    report.replacements.push({
      superseded: item.oldName,
      replacement: item.newName,
      path: newPath,
      note: item.note,
      status: "captured",
    });
  }

  await context.close();
  await browser.close();

  const out = path.resolve("marketing/video-01/reports/screenshot-correction-report.json");
  await fs.writeFile(out, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});