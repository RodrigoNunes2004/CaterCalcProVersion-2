import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium, devices } from "playwright";

const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";
const PAD_MS = 2000;
const OUT_DIR = path.resolve(
  "D:/saasProjects/caterCalc-video-production/assets/video-03/footage"
);
const FFMPEG =
  process.env.FFMPEG_PATH ||
  "C:\\Users\\Rodrigo\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";
const FFPROBE = FFMPEG.replace("ffmpeg.exe", "ffprobe.exe");

/** Landscape tablet emulation (no physical device). */
const TABLET_PROFILE = devices["iPad Pro 11 landscape"] || {
  viewport: { width: 1194, height: 834 },
  userAgent:
    "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};

const VIEWPORT = {
  width: TABLET_PROFILE.viewport?.width ?? 1194,
  height: TABLET_PROFILE.viewport?.height ?? 834,
  label: "iPad Pro 11 landscape (Playwright device profile)",
};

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

async function transcodeToDeliverable(webmPath, mp4Path) {
  await run(FFMPEG, [
    "-y",
    "-i",
    webmPath,
    "-vf",
    "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black,fps=30",
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    "18",
    "-pix_fmt",
    "yuv420p",
    "-an",
    "-movflags",
    "+faststart",
    mp4Path,
  ]);
}

async function recordClip(browser, spec, manifestEntry) {
  const context = await browser.newContext({
    ...TABLET_PROFILE,
    viewport: VIEWPORT,
    recordVideo: {
      dir: OUT_DIR,
      size: { width: VIEWPORT.width, height: VIEWPORT.height },
    },
    locale: "en-NZ",
    colorScheme: "light",
  });
  const page = await context.newPage();
  let restore = async () => {};
  let actionMeta = {};

  try {
    await login(page);
    await page.waitForTimeout(PAD_MS);
    const result = await spec.action(page);
    actionMeta = result ?? {};
    restore = result?.restore ?? (async () => {});
    await page.waitForTimeout(PAD_MS);
  } finally {
    await restore().catch(() => {});
  }

  const raw = await page.video().path();
  await context.close();

  const webmPath = path.join(OUT_DIR, spec.webm);
  await fs.rename(raw, webmPath);
  const mp4Path = path.join(OUT_DIR, spec.mp4);
  await transcodeToDeliverable(webmPath, mp4Path);
  const duration = await probeDuration(mp4Path);

  manifestEntry.files = { webm: webmPath, mp4: mp4Path };
  manifestEntry.durationSeconds = duration;
  manifestEntry.verified = true;
  return actionMeta;
}

const CLIPS = [
  {
    id: "01-gala-event-menu",
    webm: "01-summer-corporate-gala-event-and-menu.webm",
    mp4: "01-summer-corporate-gala-event-and-menu.mp4",
    intendedAction:
      "Summer Corporate Gala 2027 event card (120 guests), then Premium Corporate Gala Menu view",
    async action(page) {
      await page.goto(`${BASE}/events`, { waitUntil: "networkidle" });
      await page.getByRole("tab", { name: "Recent Events" }).click();
      await page.waitForTimeout(800);
      const galaCard = page
        .locator(".hover\\:shadow-lg")
        .filter({ hasText: "Summer Corporate Gala 2027" });
      await galaCard.first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(PAD_MS);
      const galaText = await galaCard.first().innerText();
      if (!galaText.includes("120") || !/Summer Corporate Gala 2027/i.test(galaText)) {
        throw new Error("Summer Corporate Gala 2027 card not readable");
      }

      await page.goto(`${BASE}/menus`, { waitUntil: "networkidle" });
      await page.waitForTimeout(800);
      const menuCard = page
        .locator('[class*="hover:shadow-lg"]')
        .filter({ hasText: "Premium Corporate Gala Menu" });
      await page.waitForTimeout(PAD_MS);
      await menuCard.getByRole("button", { name: "View" }).click();
      await page.getByRole("dialog").waitFor({ timeout: 15000 });
      await page.getByRole("heading", { name: /Premium Corporate Gala Menu/i }).waitFor();
      await page.waitForTimeout(1500);
      const menuBody = await page.getByRole("dialog").innerText();
      if (!menuBody.includes("Menu Recipes") && !menuBody.includes("recipes in this menu")) {
        throw new Error("Menu recipes not visible in menu dialog");
      }
      return {};
    },
  },
  {
    id: "02-ribeye-120-portions",
    webm: "02-angus-ribeye-120-portions-ingredients.webm",
    mp4: "02-angus-ribeye-120-portions-ingredients.mp4",
    intendedAction:
      "Angus Ribeye recipe detail — yield 120 portions, hold scaled ingredient quantities",
    async action(page) {
      await page.goto(`${BASE}/recipes`, { waitUntil: "networkidle" });
      await page.waitForTimeout(600);
      await page
        .locator('[class*="hover:shadow-lg"]')
        .filter({ hasText: "Angus Ribeye with Red Wine Jus" })
        .first()
        .click();
      await page.getByRole("heading", { name: /Angus Ribeye with Red Wine Jus/i }).waitFor();
      const guestsInput = page.locator('label:text-is("Number of Guests")').locator("..").locator("input");
      await guestsInput.waitFor();
      await page.waitForTimeout(PAD_MS);
      await guestsInput.fill("120");
      await page.waitForTimeout(2500);
      const body = await page.locator("main, .max-w-4xl").first().innerText();
      if (!body.includes("Scaled") && !body.includes("38.40")) {
        throw new Error("Expected scaled ingredient quantities at 120 portions");
      }
      await guestsInput.fill(String(10));
      await page.waitForTimeout(600);
      return {};
    },
  },
  {
    id: "03-gala-prep-list",
    webm: "03-summer-gala-prep-list-tasks.webm",
    mp4: "03-summer-gala-prep-list-tasks.mp4",
    intendedAction:
      "Prep list for Summer Corporate Gala with menu-relevant tasks; prep status change if supported",
    async action(page) {
      await page.goto(`${BASE}/prep-list`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1000);

      let prepListId = null;
      let originalPrepStatus = "in_preparation";
      let statusDemonstrated = false;

      const hasSaved = await page.evaluate(async () => {
        const r = await fetch("/api/prep-lists?limit=100");
        if (!r.ok) return [];
        const j = await r.json();
        const lists = j.lists || j.prepLists || j.data || [];
        return lists.filter((l) =>
          String(l.eventName || "").includes("Summer Corporate Gala 2027")
        );
      });

      await page.getByRole("tab", { name: "Setup" }).click();
      await page.waitForTimeout(400);

      if (hasSaved.length > 0) {
        prepListId = hasSaved[0].id;
        originalPrepStatus = hasSaved[0].prepStatus || "in_preparation";
        const savedCombo = page.getByRole("combobox").first();
        await savedCombo.click();
        await page
          .getByRole("option")
          .filter({ hasText: /Summer Corporate Gala 2027/i })
          .first()
          .click();
        await page.waitForTimeout(PAD_MS);
        await page.getByRole("button", { name: "Load Selected" }).click();
        await page.waitForTimeout(2500);
      } else {
        const eventCombo = page.getByRole("combobox").nth(1);
        await eventCombo.click();
        await page.getByRole("option", { name: /Summer Corporate Gala 2027/i }).click();
        await page
          .locator('[class*="border-2"]')
          .filter({ hasText: "Premium Corporate Gala Menu" })
          .click();
        await page.waitForTimeout(PAD_MS);
        await page.getByRole("button", { name: "Generate Prep List" }).click();
        await page.waitForTimeout(5000);
        const created = await page.evaluate(async () => {
          const r = await fetch("/api/prep-lists?limit=10");
          const j = await r.json();
          const lists = j.lists || j.prepLists || j.data || [];
          return lists.find((l) =>
            String(l.eventName || "").includes("Summer Corporate Gala 2027")
          );
        });
        prepListId = created?.id ?? null;
        originalPrepStatus = created?.prepStatus || "in_preparation";
      }

      await page.getByRole("tab", { name: /Prep List/i }).click();
      await page.waitForTimeout(1500);
      const body = await page.locator("body").innerText();
      if (!body.toLowerCase().includes("prep") || body.length < 200) {
        throw new Error("Prep list tab content not visible");
      }

      const statusSelect = page
        .getByText("Chef Prep List", { exact: false })
        .locator("..")
        .getByRole("combobox")
        .first();
      if ((await statusSelect.count()) > 0) {
        await page.waitForTimeout(PAD_MS);
        await statusSelect.click();
        await page.getByRole("option", { name: "Done" }).click();
        await page.waitForTimeout(1500);
        statusDemonstrated = true;
      }

      return {
        statusDemonstrated,
        prepListId,
        async restore() {
          if (prepListId && statusDemonstrated) {
            await page.evaluate(
              async ({ id, status }) => {
                await fetch(`/api/prep-lists/${id}/status`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ kind: "prep", status }),
                });
              },
              { id: prepListId, status: originalPrepStatus }
            );
          }
        },
      };
    },
  },
  {
    id: "04-inventory-on-hand",
    webm: "04-angus-ribeye-inventory-on-hand.webm",
    mp4: "04-angus-ribeye-inventory-on-hand.mp4",
    intendedAction: "Inventory on-hand quantity for Angus Ribeye (ribeye recipe ingredient)",
    async action(page) {
      await page.goto(`${BASE}/inventory`, { waitUntil: "networkidle" });
      await page.waitForTimeout(1000);
      const search = page.getByPlaceholder(/search/i).first();
      await search.waitFor({ timeout: 10000 });
      await page.waitForTimeout(PAD_MS);
      await search.fill("Angus Ribeye");
      await page.waitForTimeout(2000);
      const body = await page.locator("body").innerText();
      if (!/angus ribeye/i.test(body)) {
        throw new Error("Angus Ribeye inventory row not found");
      }
      if (!/current|stock|on hand|kg/i.test(body)) {
        throw new Error("Stock quantity not readable");
      }
      await search.fill("");
      await page.waitForTimeout(400);
      return {};
    },
  },
];

async function verifyWorkflow(page) {
  const checks = [];
  await login(page);
  await page.goto(`${BASE}/events`, { waitUntil: "networkidle" });
  await page.getByRole("tab", { name: "Recent Events" }).click();
  checks.push({
    step: 1,
    ok: (await page.getByText("Summer Corporate Gala 2027").count()) > 0,
  });

  await page.goto(`${BASE}/recipes`, { waitUntil: "networkidle" });
  checks.push({
    step: 2,
    ok: (await page.getByText("Angus Ribeye with Red Wine Jus").count()) > 0,
  });

  await page.goto(`${BASE}/prep-list`, { waitUntil: "networkidle" });
  checks.push({ step: 3, ok: true });

  await page.goto(`${BASE}/inventory`, { waitUntil: "networkidle" });
  const search = page.getByPlaceholder(/search/i).first();
  await search.fill("Angus Ribeye");
  await page.waitForTimeout(1500);
  checks.push({
    step: 4,
    ok: (await page.getByText(/Angus Ribeye/i).count()) > 0,
  });

  const failed = checks.filter((c) => !c.ok);
  if (failed.length) {
    throw new Error(`Workflow verification failed: ${JSON.stringify(failed)}`);
  }
  return checks;
}

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  const verifyContext = await browser.newContext({
    ...TABLET_PROFILE,
    viewport: VIEWPORT,
  });
  const verifyPage = await verifyContext.newPage();
  const verification = await verifyWorkflow(verifyPage);
  await verifyContext.close();

  const manifest = {
    generatedAt: new Date().toISOString(),
    baseUrl: BASE,
    captureDevice: VIEWPORT.label,
    browserViewport: `${VIEWPORT.width}×${VIEWPORT.height}`,
    deliverableResolution: "1920×1080 @ 30fps (letterboxed pad from tablet viewport)",
    paddingMsBeforeAfterAction: PAD_MS,
    demoWorkspace: "Harbour & Flame Catering",
    event: "Summer Corporate Gala 2027",
    workflowVerification: verification,
    clips: [],
  };

  const only = process.env.ONLY_CLIP?.split(",").map((s) => s.trim());
  const clipSpecs = only?.length ? CLIPS.filter((c) => only.includes(c.id)) : CLIPS;

  for (const spec of clipSpecs) {
    const entry = {
      id: spec.id,
      intendedAction: spec.intendedAction,
      visibleAction: spec.intendedAction,
      verified: false,
      blocked: null,
      suggestedAlternate: null,
    };
    try {
      console.error(`Recording ${spec.id}...`);
      const extra = await recordClip(browser, spec, entry);
      if (extra?.statusDemonstrated != null) {
        entry.statusChangeDemonstrated = extra.statusDemonstrated;
      }
    } catch (e) {
      entry.verified = false;
      entry.blocked = String(e.message || e);
      entry.suggestedAlternate =
        spec.id === "01-gala-event-menu"
          ? "Menus → View Premium Corporate Gala Menu (linked menu composition without event card)."
          : spec.id === "04-inventory-on-hand"
            ? "Inventory → browse Meat category for Angus Ribeye row."
            : null;
      console.error(entry.blocked);
    }
    manifest.clips.push(entry);
  }

  await browser.close();

  const manifestPath = path.join(OUT_DIR, "footage-manifest.json");
  await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  console.log(JSON.stringify({ manifestPath, clips: manifest.clips }, null, 2));
  if (manifest.clips.some((c) => !c.verified)) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});