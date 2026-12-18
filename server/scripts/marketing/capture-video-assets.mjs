import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const ROOT = path.resolve("marketing/video-01");
const SHOTS = path.join(ROOT, "screenshots");
const RECORDINGS = path.join(ROOT, "recordings");
const REPORT = path.join(ROOT, "reports", "capture-report.json");

const shotPaths = {
  "01-landing-page-hero.png": "branding",
  "02-landing-page-features.png": "branding",
  "03-landing-page-pricing.png": "branding",
  "04-company-profile.png": "branding",
  "05-dashboard-overview.png": "dashboard",
  "06-dashboard-financial-kpis.png": "dashboard",
  "07-dashboard-upcoming-events.png": "dashboard",
  "08-dashboard-cost-and-profit-trends.png": "dashboard",
  "09-recipe-catalogue.png": "recipes",
  "10-recipe-angus-ribeye-overview.png": "recipes",
  "11-recipe-ingredients-and-costing.png": "recipes",
  "12-recipe-preparation-instructions.png": "recipes",
  "13-prep-label-dietary-and-allergen-workflow.png": "recipes",
  "14-recipe-scaling-before.png": "recipes",
  "15-recipe-scaling-after.png": "recipes",
  "16-recipe-cost-per-portion.png": "recipes",
  "17-menu-catalogue.png": "menus",
  "18-premium-corporate-gala-menu.png": "menus",
  "19-menu-recipe-composition.png": "menus",
  "20-menu-cost-per-guest.png": "menus",
  "21-menu-selling-price-and-profitability.png": "menus",
  "22-events-overview.png": "events",
  "23-events-management-hub.png": "events",
  "24-summer-corporate-gala-overview.png": "events",
  "25-event-guest-count-and-menu.png": "events",
  "26-event-costing-breakdown.png": "events",
  "27-event-quotation-preview.png": "events",
  "28-event-quotation-financial-summary.png": "events",
  "29-preparation-list-overview.png": "preparation",
  "30-event-preparation-list.png": "preparation",
  "31-purchasing-requirements.png": "purchasing",
  "32-purchase-order-overview.png": "purchasing",
  "33-purchase-order-details.png": "purchasing",
  "34-inventory-dashboard.png": "inventory",
  "35-inventory-product-list.png": "inventory",
  "36-inventory-stock-levels.png": "inventory",
  "37-inventory-product-details.png": "inventory",
  "38-supplier-directory.png": "inventory",
  "39-supplier-product-catalogue.png": "inventory",
  "40-ai-recipe-generator.png": "ai",
  "41-ai-recipe-generation-prompt.png": "ai",
  "42-ai-generated-recipe-result.png": "ai",
  "43-ai-recipe-costing-result.png": "ai",
  "44-ai-invoice-upload.png": "ai",
  "45-ai-invoice-processing-result.png": "ai",
  "46-analytics-dashboard.png": "analytics",
  "47-food-cost-analysis.png": "analytics",
  "48-staff-management.png": "analytics",
  "49-integrations-overview.png": "analytics",
  "50-subscription-and-feature-overview.png": "analytics",
};

const recordingNames = [
  "01-dashboard-tour.webm",
  "02-recipe-costing.webm",
  "03-recipe-scaling.webm",
  "04-menu-profitability.webm",
  "05-event-management.webm",
  "06-event-quotation.webm",
  "07-preparation-planning.webm",
  "08-purchasing-and-inventory.webm",
  "09-ai-recipe-generation.webm",
  "10-ai-invoice-processing.webm",
  "11-business-analytics.webm",
];

async function ensureDirs() {
  await fs.mkdir(path.join(ROOT, "reports"), { recursive: true });
  await fs.mkdir(RECORDINGS, { recursive: true });
}

async function login(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
}

async function safeShot(page, fileName, report, note = "") {
  const folder = shotPaths[fileName];
  const out = path.join(SHOTS, folder, fileName);
  try {
    await page.screenshot({ path: out, fullPage: false });
    report.screenshots.push({ file: out, status: "captured", note });
  } catch (error) {
    report.screenshots.push({ file: out, status: "failed", note: String(error) });
  }
}

async function openFirstButton(page, text) {
  const btn = page.locator(`button:has-text("${text}")`);
  if ((await btn.count()) > 0) {
    await btn.first().click();
    await page.waitForTimeout(700);
    return true;
  }
  return false;
}

async function captureScreens(page, report) {
  await page.goto(`${BASE_URL}/landing`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await safeShot(page, "01-landing-page-hero.png", report);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(500);
  await safeShot(page, "02-landing-page-features.png", report);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(500);
  await safeShot(page, "03-landing-page-pricing.png", report);

  await page.goto(`${BASE_URL}/billing`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1000);
  await safeShot(page, "04-company-profile.png", report, "Billing page used as profile equivalent");
  await safeShot(page, "50-subscription-and-feature-overview.png", report);

  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await safeShot(page, "05-dashboard-overview.png", report);
  await safeShot(page, "06-dashboard-financial-kpis.png", report);
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(400);
  await safeShot(page, "07-dashboard-upcoming-events.png", report);

  await page.goto(`${BASE_URL}/analytics`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1600);
  await safeShot(page, "08-dashboard-cost-and-profit-trends.png", report);
  await safeShot(page, "46-analytics-dashboard.png", report);
  await page.mouse.wheel(0, 700);
  await page.waitForTimeout(400);
  await safeShot(page, "47-food-cost-analysis.png", report);

  await page.goto(`${BASE_URL}/recipes`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1300);
  await safeShot(page, "09-recipe-catalogue.png", report);
  await openFirstButton(page, "Edit");
  await page.waitForTimeout(800);
  await safeShot(page, "10-recipe-angus-ribeye-overview.png", report, "First recipe editor");
  await safeShot(page, "11-recipe-ingredients-and-costing.png", report);
  await safeShot(page, "12-recipe-preparation-instructions.png", report);
  await page.goto(`${BASE_URL}/prep-list`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1600);
  await safeShot(page, "13-prep-label-dietary-and-allergen-workflow.png", report, "Prep label allergen workflow");

  await page.goto(`${BASE_URL}/guest-scaler`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1300);
  const recipeSelect = page.locator('button[role="combobox"]').first();
  await recipeSelect.click();
  await page.locator('div[role="option"]:has-text("Angus Ribeye with Red Wine Jus")').first().click();
  await page.waitForTimeout(1200);
  await safeShot(page, "14-recipe-scaling-before.png", report);
  await page.fill('input[id="guests"]', "120");
  await page.waitForTimeout(1500);
  await safeShot(page, "15-recipe-scaling-after.png", report);
  await safeShot(page, "16-recipe-cost-per-portion.png", report);

  await page.goto(`${BASE_URL}/menus`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1300);
  await safeShot(page, "17-menu-catalogue.png", report);
  await openFirstButton(page, "View");
  await page.waitForTimeout(900);
  await safeShot(page, "18-premium-corporate-gala-menu.png", report);
  await safeShot(page, "19-menu-recipe-composition.png", report);
  await safeShot(page, "20-menu-cost-per-guest.png", report, "Menu details available; per-guest metric inferred from event costing");
  await safeShot(page, "21-menu-selling-price-and-profitability.png", report, "Selling price shown in events/quotes");

  await page.goto(`${BASE_URL}/events`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1400);
  await page.click('button:has-text("Recent Events")');
  await page.waitForTimeout(700);
  await safeShot(page, "22-events-overview.png", report);
  await safeShot(page, "23-events-management-hub.png", report, "Events management hub; not a calendar product");
  await safeShot(page, "24-summer-corporate-gala-overview.png", report);
  await safeShot(page, "25-event-guest-count-and-menu.png", report);
  await openFirstButton(page, "View Pricing Breakdown");
  await page.waitForTimeout(900);
  await safeShot(page, "26-event-costing-breakdown.png", report);
  await safeShot(page, "27-event-quotation-preview.png", report, "Quote preview not implemented; pricing breakdown used");
  await safeShot(page, "28-event-quotation-financial-summary.png", report);

  await page.goto(`${BASE_URL}/prep-list`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1300);
  await safeShot(page, "29-preparation-list-overview.png", report);
  await safeShot(page, "30-event-preparation-list.png", report);
  await safeShot(page, "31-purchasing-requirements.png", report);

  await page.goto(`${BASE_URL}/enterprise`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await safeShot(page, "32-purchase-order-overview.png", report);
  await safeShot(page, "33-purchase-order-details.png", report);
  await safeShot(page, "38-supplier-directory.png", report);
  await safeShot(page, "39-supplier-product-catalogue.png", report, "Supplier pricing and purchase order details");
  await safeShot(page, "44-ai-invoice-upload.png", report);
  await safeShot(page, "45-ai-invoice-processing-result.png", report);
  await safeShot(page, "49-integrations-overview.png", report);

  await page.goto(`${BASE_URL}/inventory`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1500);
  await safeShot(page, "34-inventory-dashboard.png", report);
  await safeShot(page, "35-inventory-product-list.png", report);
  await safeShot(page, "36-inventory-stock-levels.png", report);
  await safeShot(page, "37-inventory-product-details.png", report);

  await page.goto(`${BASE_URL}/ai-studio`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await safeShot(page, "40-ai-recipe-generator.png", report);
  await safeShot(page, "41-ai-recipe-generation-prompt.png", report);
  await page.click('button:has-text("Generate Recipe")');
  await page.waitForTimeout(2000);
  await safeShot(page, "42-ai-generated-recipe-result.png", report);
  await safeShot(page, "43-ai-recipe-costing-result.png", report);

  await page.goto(`${BASE_URL}/team`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  await safeShot(page, "48-staff-management.png", report);
}

async function recordClip(name, action, report) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: {
      dir: RECORDINGS,
      size: { width: 1920, height: 1080 },
    },
  });
  const page = await context.newPage();
  try {
    await login(page);
    await action(page);
    await page.waitForTimeout(2500);
    await context.close();
    const rawVideo = await page.video().path();
    const output = path.join(RECORDINGS, name);
    await fs.rename(rawVideo, output);
    report.recordings.push({ file: output, status: "captured" });
  } catch (error) {
    report.recordings.push({ file: path.join(RECORDINGS, name), status: "failed", error: String(error) });
    await context.close().catch(() => {});
  } finally {
    await browser.close();
  }
}

async function captureRecordings(report) {
  const actions = [
    async (p) => { await p.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(5000); },
    async (p) => { await p.goto(`${BASE_URL}/recipes`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(2000); await openFirstButton(p, "Edit"); await p.waitForTimeout(5000); },
    async (p) => { await p.goto(`${BASE_URL}/guest-scaler`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1500); await p.locator('button[role="combobox"]').first().click(); await p.locator('div[role="option"]:has-text("Angus Ribeye with Red Wine Jus")').first().click(); await p.waitForTimeout(1200); await p.fill('input[id="guests"]', "120"); await p.waitForTimeout(4000); },
    async (p) => { await p.goto(`${BASE_URL}/menus`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(2000); await openFirstButton(p, "View"); await p.waitForTimeout(5000); },
    async (p) => { await p.goto(`${BASE_URL}/events`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1800); await p.click('button:has-text("Recent Events")'); await p.waitForTimeout(5000); },
    async (p) => { await p.goto(`${BASE_URL}/events`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1800); await p.click('button:has-text("Recent Events")'); await p.waitForTimeout(1000); await openFirstButton(p, "View Pricing Breakdown"); await p.waitForTimeout(5000); },
    async (p) => { await p.goto(`${BASE_URL}/prep-list`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(6000); },
    async (p) => { await p.goto(`${BASE_URL}/inventory`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(2500); await p.mouse.wheel(0, 400); await p.waitForTimeout(3000); },
    async (p) => { await p.goto(`${BASE_URL}/ai-studio`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(1500); await p.click('button:has-text("Generate Recipe")'); await p.waitForTimeout(6000); },
    async (p) => { await p.goto(`${BASE_URL}/enterprise`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(6000); },
    async (p) => { await p.goto(`${BASE_URL}/analytics`, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(6000); },
  ];

  for (let i = 0; i < recordingNames.length; i += 1) {
    await recordClip(recordingNames[i], actions[i], report);
  }
}

async function main() {
  await ensureDirs();
  const report = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    screenshots: [],
    recordings: [],
  };

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  await login(page);
  await captureScreens(page, report);
  await context.close();
  await browser.close();

  await captureRecordings(report);
  await fs.writeFile(REPORT, JSON.stringify(report, null, 2), "utf8");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
