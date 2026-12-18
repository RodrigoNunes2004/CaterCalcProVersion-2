import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const ROOT = path.resolve("marketing/video-01");
const SELECTED = path.join(ROOT, "selected-assets");
const SHOTS_ROOT = path.join(ROOT, "screenshots");
const REC_ROOT = path.join(ROOT, "recordings");
const REPORTS = path.join(ROOT, "reports");
const STORYBOARD = path.join(ROOT, "storyboard");
const REPO = process.cwd();

const timelineScenes = [
  {
    id: "00-presenter-intro",
    title: "Presenter introduction",
    start: "00:00",
    end: "00:12",
    presenterOnly: true,
    narrative: "HeyGen host introduction. No app footage required.",
    screenshots: [],
    recordings: [],
    inPoint: null,
    outPoint: null,
  },
  {
    id: "01-dashboard",
    title: "Dashboard and business overview",
    start: "00:12",
    end: "00:22",
    narrative: "Populated KPIs and upcoming events for Harbour & Flame.",
    screenshots: [
      "screenshots/dashboard/05-dashboard-overview.png",
      "screenshots/dashboard/06-dashboard-financial-kpis.png",
    ],
    recordings: ["recordings/01-dashboard-tour.mp4"],
    inPoint: 2,
    outPoint: 11,
    onScreenText: "Your catering operations at a glance",
    claimNotes: "No billing or Stripe footage in Video 01.",
  },
  {
    id: "02-recipe-costing",
    title: "Recipe costing and scaling",
    start: "00:22",
    end: "00:34",
    narrative: "Angus Ribeye ingredient costing and guest scaling to 120 covers.",
    screenshots: [
      "screenshots/recipes/10-recipe-angus-ribeye-overview.png",
      "screenshots/recipes/11-recipe-ingredients-and-costing.png",
      "screenshots/recipes/15-recipe-scaling-after.png",
    ],
    recordings: ["recordings/02-recipe-costing.mp4", "recordings/03-recipe-scaling.mp4"],
    inPoint: 2,
    outPoint: 12,
    onScreenText: "Scale recipes with live ingredient costs",
    claimNotes: "Do not imply dedicated allergen fields in the recipe editor. Use prep-label screenshot only as optional B-roll.",
  },
  {
    id: "03-menu-profitability",
    title: "Menu profitability",
    start: "00:34",
    end: "00:45",
    narrative: "Premium Corporate Gala menu composition.",
    screenshots: ["screenshots/menus/18-premium-corporate-gala-menu.png", "screenshots/menus/19-menu-recipe-composition.png"],
    recordings: ["recordings/04-menu-profitability.mp4"],
    inPoint: 1,
    outPoint: 10,
    onScreenText: "Build menus from costed recipes",
    claimNotes: "Per-guest sell price is reinforced in the events scene.",
  },
  {
    id: "04-event-pricing",
    title: "Event planning and pricing",
    start: "00:45",
    end: "01:00",
    narrative: "Summer Corporate Gala 2027 — events management hub and pricing breakdown (not a calendar; not a standalone quote document).",
    screenshots: [
      "screenshots/events/23-events-management-hub.png",
      "screenshots/events/24-summer-corporate-gala-overview.png",
      "screenshots/events/26-event-costing-breakdown.png",
      "screenshots/events/28-event-quotation-financial-summary.png",
    ],
    recordings: ["recordings/05-event-management.mp4", "recordings/06-event-quotation.mp4"],
    inPoint: 2,
    outPoint: 13,
    onScreenText: "Plan events with clear pricing",
    claimNotes: "Say event pricing and costing; 27/28 filenames are legacy naming for pricing breakdown captures.",
  },
  {
    id: "05-inventory-purchasing",
    title: "Inventory and purchasing",
    start: "01:00",
    end: "01:12",
    narrative: "Inventory levels, prep planning, and supplier purchase orders.",
    screenshots: [
      "screenshots/inventory/34-inventory-dashboard.png",
      "screenshots/purchasing/33-purchase-order-details.png",
    ],
    recordings: ["recordings/08-purchasing-and-inventory.mp4", "recordings/07-preparation-planning.mp4"],
    inPoint: 1,
    outPoint: 11,
    onScreenText: "Stock, prep, and supplier orders",
    claimNotes: null,
  },
  {
    id: "06-ai-draft",
    title: "AI draft recipe workflow",
    start: "01:12",
    end: "01:21",
    narrative: "AI Studio generates a draft recipe and costing for chef review. Invoice OCR clip excluded from Video 01.",
    screenshots: ["screenshots/ai/40-ai-recipe-generator.png", "screenshots/ai/42-ai-generated-recipe-result.png"],
    recordings: ["recordings/09-ai-recipe-generation.mp4"],
    alternateRecordings: ["recordings/03-recipe-scaling.mp4"],
    inPoint: 2,
    outPoint: 9,
    onScreenText: "Draft recipes with AI — review before production",
    claimNotes: "Do not claim verified invoice OCR or production-ready AI costing.",
  },
  {
    id: "07-presenter-close",
    title: "Presenter closing and Book a Demo",
    start: "01:21",
    end: "01:30",
    presenterOnly: true,
    narrative: "HeyGen close with Book a Demo CTA. Optional branding still: landing hero.",
    screenshots: ["screenshots/branding/01-landing-page-hero.png"],
    recordings: [],
    inPoint: null,
    outPoint: null,
    claimNotes: "Exclude Stripe checkout and subscription checkout from any closing montage.",
  },
];

async function listPng(dir) {
  const out = [];
  async function walk(c) {
    const entries = await fs.readdir(c, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(c, e.name);
      if (e.isDirectory() && e.name !== "_superseded") await walk(full);
      else if (e.isFile() && e.name.endsWith(".png")) out.push(full);
    }
  }
  await walk(dir);
  return out.sort();
}

async function generateContactSheet(screenshotFiles) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const cards = screenshotFiles
    .map((f) => {
      const name = path.basename(f);
      const url = `file:///${f.replace(/\\/g, "/")}`;
      return `<div class="card"><img src="${url}" /><div class="name">${name}</div></div>`;
    })
    .join("\n");
  const html = `<html><head><style>
  body { font-family: Arial, sans-serif; margin: 24px; }
  h1 { font-size: 20px; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .card { border: 1px solid #ddd; padding: 8px; border-radius: 6px; }
  img { width: 100%; height: 120px; object-fit: cover; }
  .name { font-size: 10px; margin-top: 6px; word-break: break-all; }
  </style></head><body>
  <h1>CaterCalcPro Video 01 — Screenshot Contact Sheet (post-correction)</h1>
  <div class="grid">${cards}</div></body></html>`;
  await page.setContent(html, { waitUntil: "networkidle" });
  await page.pdf({
    path: path.join(REPORTS, "screenshot-contact-sheet.pdf"),
    format: "A4",
    printBackground: true,
    margin: { top: "12mm", bottom: "12mm", left: "8mm", right: "8mm" },
  });
  await browser.close();
}

async function copySelectedAssets() {
  await fs.rm(SELECTED, { recursive: true, force: true });
  for (const scene of timelineScenes) {
    const dir = path.join(SELECTED, scene.id);
    await fs.mkdir(dir, { recursive: true });
    const manifest = {
      title: scene.title,
      timeline: `${scene.start}–${scene.end}`,
      narrative: scene.narrative,
      onScreenText: scene.onScreenText || null,
      claimNotes: scene.claimNotes || null,
      inPoint: scene.inPoint,
      outPoint: scene.outPoint,
      screenshots: scene.screenshots,
      recordings: scene.recordings,
      alternateRecordings: scene.alternateRecordings || [],
    };
    await fs.writeFile(path.join(dir, "scene-manifest.json"), JSON.stringify(manifest, null, 2), "utf8");

    for (const rel of [...scene.screenshots, ...scene.recordings, ...(scene.alternateRecordings || [])]) {
      const src = path.join(ROOT, ...rel.split("/"));
      const base = path.basename(rel);
      const sub = rel.startsWith("screenshots") ? "screenshots" : "recordings";
      const destDir = path.join(dir, sub);
      await fs.mkdir(destDir, { recursive: true });
      try {
        await fs.copyFile(src, path.join(destDir, base));
      } catch (error) {
        await fs.writeFile(
          path.join(dir, "MISSING.txt"),
          `Failed to copy ${rel}: ${error}\n`,
          { flag: "a" }
        );
      }
    }
  }
  await fs.copyFile(path.join(STORYBOARD, "storyboard.md"), path.join(SELECTED, "storyboard.md"));
  await fs.copyFile(path.join(STORYBOARD, "heygen-asset-manifest.json"), path.join(SELECTED, "heygen-asset-manifest.json"));
}

function zipFolder(sourceDir, zipPath) {
  return new Promise((resolve, reject) => {
    if (process.platform === "win32") {
      const ps = `Compress-Archive -Path '${sourceDir}\\*' -DestinationPath '${zipPath}' -Force`;
      const cp = spawn("powershell", ["-NoProfile", "-Command", ps], { stdio: "inherit" });
      cp.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`zip failed ${code}`))));
    } else {
      const cp = spawn("zip", ["-r", zipPath, "."], { cwd: sourceDir, stdio: "inherit" });
      cp.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`zip failed ${code}`))));
    }
  });
}

async function buildHeygenManifest(screenshots, mp4Report) {
  const mp4Map = Object.fromEntries((mp4Report?.results || []).map((r) => [r.mp4, r]));
  const assetIssues = {
    "23-events-management-hub.png": null,
    "13-prep-label-dietary-and-allergen-workflow.png": "Prep label workflow only; not recipe editor allergen fields.",
    "27-event-quotation-preview.png": "Legacy filename — capture is event pricing breakdown, not a quote document.",
    "28-event-quotation-financial-summary.png": "Event pricing summary; not a standalone quotation preview page.",
    "44-ai-invoice-upload.png": "Exclude from Video 01 primary narrative.",
    "45-ai-invoice-processing-result.png": "Do not claim verified invoice OCR.",
    "50-subscription-and-feature-overview.png": "Stripe checkout excluded from Video 01.",
    "03-company-profile.png": "Billing page — exclude from Video 01.",
  };

  const superseded = new Set(["23-event-calendar.png", "13-recipe-allergens-and-dietary-information.png"]);

  const assets = screenshots.map((f) => {
    const name = path.basename(f);
    const rel = path.relative(REPO, f).replace(/\\/g, "/");
    return {
      assetFilename: name,
      relativePath: rel,
      module: f.split(path.sep).slice(-2, -1)[0],
      type: "screenshot",
      resolution: "1920x1080",
      verifiedFunctionality: !superseded.has(name),
      recommendedStoryboardPlacement: superseded.has(name) ? "superseded" : "Scene support or B-roll",
      recommendedOnScreenText: "",
      issues: assetIssues[name] ?? (superseded.has(name) ? "Superseded — do not use in Video 01." : null),
    };
  });

  for (const r of mp4Report?.results || []) {
    assets.push({
      assetFilename: r.mp4,
      relativePath: `marketing/video-01/recordings/${r.mp4}`,
      module: "recordings",
      type: "recording",
      resolution: r.resolution,
      recordingDurationSeconds: r.durationSeconds,
      frameRate: r.frameRate,
      codec: r.codec,
      pixFmt: r.pixFmt,
      verifiedFunctionality: true,
      recommendedStoryboardPlacement: r.mp4 === "10-ai-invoice-processing.mp4" ? "B-roll only — not Video 01 primary" : "Primary clip candidate",
      recommendedOnScreenText: "",
      issues: r.mp4 === "10-ai-invoice-processing.mp4" ? "Do not claim verified invoice OCR in Video 01." : null,
      webmPreserved: `marketing/video-01/recordings/${r.webm}`,
    });
  }

  const scenes = timelineScenes
    .filter((s) => !s.presenterOnly)
    .map((s, i) => ({
      sceneNumber: i + 1,
      sceneTitle: s.title,
      targetTimelineStart: s.start,
      targetTimelineEnd: s.end,
      screenshotFilePaths: s.screenshots.map((p) => p.replace(/^screenshots\//, "screenshots/")),
      recordingFilePaths: s.recordings.map((p) => path.basename(p)),
      alternateRecordingFilePaths: (s.alternateRecordings || []).map((p) => path.basename(p)),
      suggestedClipInPoint: s.inPoint,
      suggestedClipOutPoint: s.outPoint,
      onScreenText: s.onScreenText || "",
      description: s.narrative,
      verifiedApplicationFunctionality: true,
      outstandingIssues: s.claimNotes,
    }));

  return {
    generatedAt: new Date().toISOString(),
    videoDuration: "90s",
    marketingClaimBoundaries: [
      "Do not claim successful Stripe checkout or webhook verification.",
      "Exclude Stripe checkout from Video 01.",
      "Describe events as an events management hub, not a calendar.",
      "Describe quotation functionality as event pricing and costing unless a real quotation document is shown.",
      "Do not imply dedicated allergen fields in the recipe editor.",
      "Describe AI-generated recipes as drafts requiring human review.",
      "Do not describe AI costing as fully automated or production-ready.",
      "Do not claim verified invoice OCR unless a genuine document workflow is demonstrated.",
    ],
    presenterSegments: [
      { start: "00:00", end: "00:12", title: "Presenter introduction" },
      { start: "01:21", end: "01:30", title: "Presenter closing and Book a Demo" },
    ],
    scenes,
    assets,
  };
}

async function writeStoryboardMd() {
  const blocks = timelineScenes
    .map(
      (s) =>
        `### ${s.start}–${s.end} — ${s.title}\n\n${s.narrative}\n\n` +
        (s.recordings.length
          ? `- **Recordings:** ${s.recordings.map((r) => path.basename(r)).join(", ")}${s.inPoint != null ? ` (trim ${s.inPoint}s–${s.outPoint}s)` : ""}\n`
          : "") +
        (s.screenshots.length ? `- **Screenshots:** ${s.screenshots.map((p) => path.basename(p)).join(", ")}\n` : "") +
        (s.claimNotes ? `- **Claim notes:** ${s.claimNotes}\n` : "")
    )
    .join("\n");

  const md = `# CaterCalcPro Video 01 Storyboard (final pre-production)

- **Duration:** 90 seconds, 16:9
- **Presenter:** Nathan Smith (HeyGen host layer)
- **Footage:** Real Harbour & Flame Catering demo captures (\`owner@harbourflame.example\`)
- **Frame rate:** Recordings captured and delivered at **25 fps** (WebM originals preserved; H.264 MP4 siblings added)

## Marketing claim boundaries

- Do **not** claim successful Stripe checkout or webhook verification.
- **Exclude** Stripe checkout and billing checkout from Video 01.
- Events are an **events management hub**, not a calendar product.
- **Event pricing and costing** language — not “quotation preview” unless showing a real client-facing document.
- Recipe editor has **no dedicated allergen fields**; prep labels / proposals may reference dietary workflow.
- AI recipes are **drafts** requiring human review; costing is not fully automated or production-ready without review.
- **Do not** claim verified invoice OCR in Video 01 primary narrative.

## Timeline

${blocks}

## Superseded assets (do not use)

- \`_superseded/23-event-calendar.png\` → replaced by \`23-events-management-hub.png\`
- \`_superseded/13-recipe-allergens-and-dietary-information.png\` → replaced by \`13-prep-label-dietary-and-allergen-workflow.png\`

## Editor notes

- Primary clips: see \`selected-assets/\` per-scene folders and \`heygen-asset-manifest.json\`.
- MP4 files live beside WebM under \`recordings/\` (H.264, yuv420p, faststart).
- Professional recipe photographs: pending — see \`recipe-images/featured-recipe-photography-brief.md\`.
`;
  await fs.writeFile(path.join(STORYBOARD, "storyboard.md"), md, "utf8");
}

async function writeAssetInventory(mp4Report, screenshotCount) {
  const lines = [
    "# Asset Inventory",
    "",
    `- Screenshots (active): **${screenshotCount}** (2 superseded in \`screenshots/_superseded/\`)`,
    `- Recordings WebM: **11** (preserved)`,
    `- Recordings MP4: **${mp4Report.successful}** (H.264, 1920×1080, 25 fps, yuv420p)`,
    "",
    "## MP4 recording metadata",
    "",
    ...(mp4Report.results || []).map(
      (r) =>
        `- ${r.mp4}: ${r.durationSeconds}s, ${r.resolution}, ${r.frameRate} fps, ${r.codec}/${r.pixFmt} (source: ${r.webm})`
    ),
    "",
    "## Selected package",
    "",
    "- Editor-ready subset: `marketing/video-01/selected-assets/`",
    "- See `reports/video-01-final-preproduction-report.md` for scene mapping.",
  ];
  await fs.writeFile(path.join(REPORTS, "asset-inventory.md"), lines.join("\n"), "utf8");
}

async function main() {
  let mp4Report = { successful: 0, results: [] };
  try {
    mp4Report = JSON.parse(await fs.readFile(path.join(REPORTS, "mp4-transcode-report.json"), "utf8"));
  } catch {
    /* optional */
  }

  const screenshots = await listPng(SHOTS_ROOT);
  await generateContactSheet(screenshots);
  const heygen = await buildHeygenManifest(screenshots, mp4Report);
  await fs.writeFile(path.join(STORYBOARD, "heygen-asset-manifest.json"), JSON.stringify(heygen, null, 2), "utf8");
  await writeStoryboardMd();
  await writeAssetInventory(mp4Report, screenshots.length);
  await copySelectedAssets();

  const prodZip = path.join(REPO, "CaterCalcPro-Video-01-Production-Assets.zip");
  const selectedZip = path.join(REPO, "CaterCalcPro-Video-01-Selected-Assets.zip");
  await zipFolder(ROOT, prodZip);
  await zipFolder(SELECTED, selectedZip);

  console.log(
    JSON.stringify(
      {
        screenshots: screenshots.length,
        mp4: mp4Report.successful,
        contactSheet: path.join(REPORTS, "screenshot-contact-sheet.pdf"),
        productionZip: prodZip,
        selectedZip,
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});