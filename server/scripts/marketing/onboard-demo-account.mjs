import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const BASE_URL = "http://localhost:3001";
const COMPANY = "Harbour & Flame Catering";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const REPORT_PATH = path.resolve("marketing/video-01/reports/onboarding-status.json");

async function elementExists(page, selector) {
  try {
    return (await page.locator(selector).count()) > 0;
  } catch {
    return false;
  }
}

async function login(page) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: "domcontentloaded" });
  if (!(await elementExists(page, 'input[type="email"]'))) return false;
  await page.fill('input[type="email"]', EMAIL);
  await page.fill('input[type="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForTimeout(1500);
  return !page.url().includes("/login");
}

async function register(page) {
  await page.goto(`${BASE_URL}/register`, { waitUntil: "domcontentloaded" });
  if (!(await elementExists(page, 'input[id="company"]'))) return false;
  await page.fill('input[id="company"]', COMPANY);
  await page.fill('input[id="email"]', EMAIL);
  await page.fill('input[id="password"]', PASSWORD);
  await page.click('label:has-text("Enterprise ERP")');
  await page.click('button[type="submit"]');
  await page.waitForTimeout(2000);
  return !page.url().includes("/register");
}

async function fetchJson(page, url, init) {
  return page.evaluate(async ({ urlIn, initIn }) => {
    const res = await fetch(urlIn, initIn || {});
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  }, { urlIn: url, initIn: init || null });
}

async function tryCheckout(page) {
  const result = {
    attempted: false,
    reachedStripe: false,
    stripeTestModeVisible: false,
    checkoutSubmitted: false,
    returnedToApp: false,
    error: null,
  };
  try {
    await page.goto(`${BASE_URL}/billing?highlight=enterprise`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1200);
    const statusBefore = await fetchJson(page, "/api/billing/status");
    const tierBefore = statusBefore.data?.planTier || null;
    if (tierBefore === "enterprise") {
      return { ...result, attempted: false, returnedToApp: true };
    }

    const checkoutButton = page.locator('button:has-text("Choose Enterprise")');
    if ((await checkoutButton.count()) === 0) {
      return { ...result, error: "Enterprise checkout button not found" };
    }
    result.attempted = true;
    await checkoutButton.first().click();
    await page.waitForTimeout(2500);
    result.reachedStripe = page.url().includes("stripe.com");
    if (!result.reachedStripe) {
      return { ...result, error: "Did not navigate to Stripe checkout" };
    }

    const bodyText = (await page.textContent("body")) || "";
    result.stripeTestModeVisible = /test mode/i.test(bodyText);

    const fillFrameInput = async (name, value) => {
      for (const frame of page.frames()) {
        const locator = frame.locator(`input[name="${name}"]`);
        if ((await locator.count()) > 0) {
          await locator.first().fill(value);
          return true;
        }
      }
      return false;
    };

    await fillFrameInput("cardnumber", "4242424242424242");
    await fillFrameInput("exp-date", "1229");
    await fillFrameInput("cvc", "123");
    await fillFrameInput("billingName", "Demo Customer");

    const submitBtn = page.locator('button:has-text("Subscribe"), button:has-text("Pay"), button:has-text("Start trial"), button:has-text("Submit")');
    if ((await submitBtn.count()) > 0) {
      await submitBtn.first().click();
      result.checkoutSubmitted = true;
      await page.waitForTimeout(6000);
    }

    if (page.url().includes("localhost:3001")) {
      result.returnedToApp = true;
    }
    return result;
  } catch (error) {
    return { ...result, error: String(error) };
  }
}

async function main() {
  await fs.mkdir(path.dirname(REPORT_PATH), { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();

  const report = {
    baseUrl: BASE_URL,
    company: COMPANY,
    email: EMAIL,
    loginSucceeded: false,
    registerSucceeded: false,
    billingConfig: null,
    billingStatusAfter: null,
    checkout: null,
    generatedAt: new Date().toISOString(),
  };

  report.loginSucceeded = await login(page);
  if (!report.loginSucceeded) {
    report.registerSucceeded = await register(page);
    if (!report.registerSucceeded) {
      report.loginSucceeded = await login(page);
    }
  }

  report.billingConfig = await fetchJson(page, "/api/billing/config");
  report.checkout = await tryCheckout(page);
  await page.goto(`${BASE_URL}/billing`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  report.billingStatusAfter = await fetchJson(page, "/api/billing/status");

  await fs.writeFile(REPORT_PATH, JSON.stringify(report, null, 2), "utf8");
  await context.close();
  await browser.close();
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
