import { test, expect, type Page, type Locator } from "@playwright/test";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const shotDir = path.join(__dirname, "screenshots");

function visibleLogout(page: Page) {
  return page.locator('[data-testid="nav-logout"]:visible');
}

async function waitForNav(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("app-header")).toBeVisible({ timeout: 20_000 });
  // Auth bootstrap finishes when a visible logout control appears.
  await expect(visibleLogout(page).first()).toBeVisible({ timeout: 20_000 });
}

function rectFullyInside(inner: DOMRect, outer: DOMRect, tolerance = 1) {
  return (
    inner.left >= outer.left - tolerance &&
    inner.right <= outer.right + tolerance &&
    inner.top >= outer.top - tolerance &&
    inner.bottom <= outer.bottom + tolerance
  );
}

async function assertNotClipped(page: Page, locator: Locator, label: string) {
  const box = await locator.boundingBox();
  expect(box, `${label} should have a bounding box`).toBeTruthy();
  if (!box) return;

  const header = page.getByTestId("app-header");
  const headerBox = await header.boundingBox();
  expect(headerBox, "header bounding box").toBeTruthy();
  if (!headerBox) return;

  const inner = {
    left: box.x,
    right: box.x + box.width,
    top: box.y,
    bottom: box.y + box.height,
    width: box.width,
    height: box.height,
  };
  const outer = {
    left: headerBox.x,
    right: headerBox.x + headerBox.width,
    top: headerBox.y,
    bottom: headerBox.y + headerBox.height,
    width: headerBox.width,
    height: headerBox.height,
  };

  expect(
    rectFullyInside(inner as DOMRect, outer as DOMRect, 2),
    `${label} must sit fully inside the header (got ${JSON.stringify({ inner, outer })})`,
  ).toBe(true);
  expect(box.width, `${label} width`).toBeGreaterThan(8);
  expect(box.height, `${label} height`).toBeGreaterThan(8);
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: doc.scrollWidth,
      clientWidth: doc.clientWidth,
      bodyScrollWidth: document.body.scrollWidth,
    };
  });
  expect(
    overflow.scrollWidth,
    `document should not overflow horizontally: ${JSON.stringify(overflow)}`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

async function assertHeaderFullWidth(page: Page) {
  const metrics = await page.evaluate(() => {
    const header = document.querySelector('[data-testid="app-header"]') as HTMLElement | null;
    if (!header) return null;
    const hr = header.getBoundingClientRect();
    return {
      headerWidth: hr.width,
      viewportWidth: window.innerWidth,
    };
  });
  expect(metrics).toBeTruthy();
  if (!metrics) return;
  expect(Math.abs(metrics.headerWidth - metrics.viewportWidth)).toBeLessThanOrEqual(2);
}

test.describe("Global navigation layout contract", () => {
  test("desktop 1920: full-width header, role + logout unclipped, no overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await waitForNav(page);
    await expect(page.getByTestId("nav-desktop")).toBeVisible();
    await assertHeaderFullWidth(page);
    await assertNoHorizontalOverflow(page);
    await assertNotClipped(page, page.locator('[data-testid="nav-role-trigger"]:visible'), "role");
    await assertNotClipped(page, visibleLogout(page), "logout");
    await assertNotClipped(page, page.getByTestId("nav-tools"), "tools");
    await expect(page.getByTestId("nav-link-recipes")).toBeVisible();
    // No React Query Devtools launcher
    await expect(page.locator("[data-testid='react-query-devtools']")).toHaveCount(0);
    await expect(page.locator("button").filter({ hasText: /tanstack|devtools/i })).toHaveCount(0);
    await page.screenshot({
      path: path.join(shotDir, "desktop-1920.png"),
      fullPage: false,
    });
  });

  for (const width of [1600, 1440, 1366, 1280]) {
    test(`desktop ${width}: account controls remain inside header`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await waitForNav(page);
      await assertHeaderFullWidth(page);
      await assertNoHorizontalOverflow(page);
      await assertNotClipped(page, page.locator('[data-testid="nav-role-trigger"]:visible'), "role");
      await assertNotClipped(page, visibleLogout(page), "logout");
    });
  }

  test("tablet 1024: logout accessible; no clipped role when desktop strip shows", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await waitForNav(page);
    await assertHeaderFullWidth(page);
    await assertNoHorizontalOverflow(page);
    const desktop = page.getByTestId("nav-desktop");
    if (await desktop.isVisible()) {
      await assertNotClipped(page, visibleLogout(page), "logout");
      await assertNotClipped(page, page.locator('[data-testid="nav-role-trigger"]:visible'), "role");
    } else {
      await expect(visibleLogout(page)).toBeVisible();
      await expect(page.getByTestId("nav-mobile-trigger")).toBeVisible();
    }
    await page.screenshot({
      path: path.join(shotDir, "tablet-1024.png"),
      fullPage: false,
    });
  });

  test("tablet 834 / 768: compact controls + sheet navigation", async ({ page }) => {
    for (const width of [834, 768]) {
      await page.setViewportSize({ width, height: 1024 });
      await waitForNav(page);
      await assertHeaderFullWidth(page);
      await assertNoHorizontalOverflow(page);
      await expect(visibleLogout(page)).toBeVisible();
      await expect(page.getByTestId("nav-mobile-trigger")).toBeVisible();
      await assertNotClipped(page, visibleLogout(page), "logout");
      await page.getByTestId("nav-mobile-trigger").click();
      await expect(page.getByRole("button", { name: "Recipes" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign Out" })).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await page.screenshot({
      path: path.join(shotDir, "tablet-768.png"),
      fullPage: false,
    });
  });

  for (const width of [430, 390, 375, 320]) {
    test(`mobile ${width}: hamburger, logout, no overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await waitForNav(page);
      await assertHeaderFullWidth(page);
      await assertNoHorizontalOverflow(page);
      await expect(page.getByTestId("nav-mobile-trigger")).toBeVisible();
      await expect(visibleLogout(page)).toBeVisible();
      await assertNotClipped(page, visibleLogout(page), "logout");
      await assertNotClipped(
        page,
        page.getByTestId("nav-mobile-trigger"),
        "hamburger",
      );
    });
  }

  test("mobile 390 screenshot + tools/menu keyboard path", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await waitForNav(page);
    await page.getByTestId("nav-mobile-trigger").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Menus" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.screenshot({
      path: path.join(shotDir, "mobile-390.png"),
      fullPage: false,
    });
  });

  test("desktop tools dropdown opens", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForNav(page);
    await page.getByTestId("nav-tools").click();
    await expect(page.getByText("AI Recipe Studio")).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("logout with synthetic harness account clears session chrome", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForNav(page);
    await visibleLogout(page).click();
    // After logout AuthProvider clears user; Navigation still mounts but plan query disables.
    // Harness keeps AppShell mounted — assert logout handler completed without error and
    // page remains interactive (no crash).
    await expect(page.getByTestId("app-header")).toBeVisible();
    await assertNoHorizontalOverflow(page);
  });

  test("browser zoom 125% and 150% keep logout inside header at 1440", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForNav(page);
    for (const zoom of [1.25, 1.5]) {
      await page.evaluate((z) => {
        document.documentElement.style.zoom = String(z);
      }, zoom);
      await assertNotClipped(page, visibleLogout(page), `logout@${zoom}`);
      await assertNotClipped(
        page,
        page.locator('[data-testid="nav-role-trigger"]:visible'),
        `role@${zoom}`,
      );
    }
    await page.evaluate(() => {
      document.documentElement.style.zoom = "1";
    });
  });

  test("no unexpected floating black circular developer control from app", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await waitForNav(page);
    const suspects = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll("button, a, div"));
      return nodes
        .filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.position !== "fixed" && style.position !== "sticky") return false;
          const r = el.getBoundingClientRect();
          if (r.width < 28 || r.width > 64 || r.height < 28 || r.height > 64) return false;
          // Exclude known app chrome: sticky header and bottom phone bar.
          if (el.closest('[data-testid="app-header"]')) return false;
          if (el.closest('[data-testid="nav-bottom-bar"]')) return false;
          const radius = style.borderRadius;
          const circular =
            radius.includes("%") ||
            parseFloat(radius) >= Math.min(r.width, r.height) / 2 - 2;
          return circular;
        })
        .map((el) => ({
          tag: el.tagName,
          id: el.id,
          className: el.className?.toString?.().slice(0, 120) ?? "",
          testId: el.getAttribute("data-testid"),
        }));
    });
    expect(suspects, JSON.stringify(suspects)).toEqual([]);
  });
});
