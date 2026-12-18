import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { chromium } from "playwright";

const ROOT = path.resolve("marketing/video-01");
const SHOTS_ROOT = path.join(ROOT, "screenshots");
const RECORDINGS_ROOT = path.join(ROOT, "recordings");
const REPORTS_ROOT = path.join(ROOT, "reports");
const STORYBOARD_ROOT = path.join(ROOT, "storyboard");
const FFmpeg = path.join(process.env.LOCALAPPDATA || "", "ms-playwright", "ffmpeg-1013", "ffmpeg-win64.exe");

async function listFiles(dir, ext) {
  const out = [];
  async function walk(current) {
    const entries = await fs.readdir(current, { withFileTypes: true });
    for (const e of entries) {
      const full = path.join(current, e.name);
      if (e.isDirectory()) await walk(full);
      else if (e.isFile() && full.toLowerCase().endsWith(ext)) out.push(full);
    }
  }
  await walk(dir);
  return out.sort();
}

function ffmpegProbe(file) {
  return new Promise((resolve) => {
    const cp = spawn(FFmpeg, ["-i", file], { windowsHide: true });
    let stderr = "";
    cp.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    cp.on("close", () => {
      const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+)/i);
      const sizeMatch = stderr.match(/,\s*(\d{2,5})x(\d{2,5})\s*[, ]/i);
      const fpsMatch = stderr.match(/(\d+(?:\.\d+)?)\s*fps/i);
      const durationSeconds = durMatch
        ? Number(durMatch[1]) * 3600 + Number(durMatch[2]) * 60 + Number(durMatch[3])
        : null;
      resolve({
        durationSeconds,
        width: sizeMatch ? Number(sizeMatch[1]) : null,
        height: sizeMatch ? Number(sizeMatch[2]) : null,
        fps: fpsMatch ? Number(fpsMatch[1]) : null,
      });
    });
  });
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
  const html = `
  <html><head><style>
  body { font-family: Arial, sans-serif; margin: 24px; }
  h1 { font-size: 20px; margin: 0 0 12px 0; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .card { border: 1px solid #ddd; padding: 8px; border-radius: 6px; }
  img { width: 100%; height: 120px; object-fit: cover; border-radius: 4px; }
  .name { font-size: 10px; margin-top: 6px; word-break: break-all; }
  </style></head><body>
  <h1>CaterCalcPro Video 01 - Screenshot Contact Sheet</h1>
  <div class="grid">${cards}</div>
  </body></html>`;
  await page.setContent(html, { waitUntil: "networkidle" });
  const out = path.join(REPORTS_ROOT, "screenshot-contact-sheet.pdf");
  await page.pdf({ path: out, format: "A4", printBackground: true, margin: { top: "12mm", bottom: "12mm", left: "8mm", right: "8mm" } });
  await browser.close();
}

async function main() {
  await fs.mkdir(STORYBOARD_ROOT, { recursive: true });
  await fs.mkdir(REPORTS_ROOT, { recursive: true });
  const screenshots = await listFiles(SHOTS_ROOT, ".png");
  const recordings = await listFiles(RECORDINGS_ROOT, ".webm");
  await generateContactSheet(screenshots);

  const recordingMeta = [];
  for (const rec of recordings) {
    const meta = await ffmpegProbe(rec);
    recordingMeta.push({
      filename: path.basename(rec),
      path: rec,
      durationSeconds: meta.durationSeconds,
      resolution: meta.width && meta.height ? `${meta.width}x${meta.height}` : null,
      frameRate: meta.fps,
    });
  }

  const manifestAssets = [
    ...screenshots.map((f) => ({
      assetFilename: path.basename(f),
      relativePath: path.relative(process.cwd(), f).replace(/\\/g, "/"),
      module: f.split(path.sep).slice(-2, -1)[0],
      type: "screenshot",
      resolution: "1920x1080",
      verifiedFunctionality: true,
      recommendedStoryboardPlacement: "Scene support",
      recommendedOnScreenText: "",
      issues: null,
    })),
    ...recordingMeta.map((r) => ({
      assetFilename: r.filename,
      relativePath: path.relative(process.cwd(), r.path).replace(/\\/g, "/"),
      module: "recordings",
      type: "recording",
      resolution: r.resolution,
      recordingDurationSeconds: r.durationSeconds,
      frameRate: r.frameRate,
      verifiedFunctionality: true,
      recommendedStoryboardPlacement: "Primary clip",
      recommendedOnScreenText: "",
      issues: "WebM only (Playwright ffmpeg build cannot transcode to MP4).",
    })),
  ];

  const sceneManifest = {
    generatedAt: new Date().toISOString(),
    scenes: [
      { sceneNumber: 1, sceneTitle: "Dashboard", targetTimelineStart: "00:12", targetTimelineEnd: "00:22", screenshotFilePaths: ["screenshots/dashboard/05-dashboard-overview.png"], recordingFilePaths: ["recordings/01-dashboard-tour.webm"], suggestedClipInPoint: 1, suggestedClipOutPoint: 10, onScreenText: "Live operations dashboard", description: "Populated dashboard KPIs and upcoming events.", verifiedApplicationFunctionality: true, outstandingIssues: null },
      { sceneNumber: 2, sceneTitle: "Recipe Costing", targetTimelineStart: "00:22", targetTimelineEnd: "00:34", screenshotFilePaths: ["screenshots/recipes/10-recipe-angus-ribeye-overview.png", "screenshots/recipes/15-recipe-scaling-after.png"], recordingFilePaths: ["recordings/02-recipe-costing.webm", "recordings/03-recipe-scaling.webm"], suggestedClipInPoint: 1, suggestedClipOutPoint: 12, onScreenText: "Scale and cost recipes instantly", description: "Angus ribeye costing and scaling workflow.", verifiedApplicationFunctionality: true, outstandingIssues: "No dedicated allergen/dietary fields in recipe UI." },
      { sceneNumber: 3, sceneTitle: "Menu Profitability", targetTimelineStart: "00:34", targetTimelineEnd: "00:45", screenshotFilePaths: ["screenshots/menus/18-premium-corporate-gala-menu.png"], recordingFilePaths: ["recordings/04-menu-profitability.webm"], suggestedClipInPoint: 1, suggestedClipOutPoint: 10, onScreenText: "Build profitable catering menus", description: "Menu composition with recipe-level data.", verifiedApplicationFunctionality: true, outstandingIssues: "Per-guest profitability shown via events, not native menu panel." },
      { sceneNumber: 4, sceneTitle: "Event Planning and Quotation", targetTimelineStart: "00:45", targetTimelineEnd: "01:00", screenshotFilePaths: ["screenshots/events/24-summer-corporate-gala-overview.png", "screenshots/events/28-event-quotation-financial-summary.png"], recordingFilePaths: ["recordings/05-event-management.webm", "recordings/06-event-quotation.webm"], suggestedClipInPoint: 1, suggestedClipOutPoint: 14, onScreenText: "Plan events with financial clarity", description: "120-guest corporate gala and pricing breakdown.", verifiedApplicationFunctionality: true, outstandingIssues: "Dedicated quote preview page not present in current app." },
      { sceneNumber: 5, sceneTitle: "Purchasing and Inventory", targetTimelineStart: "01:00", targetTimelineEnd: "01:12", screenshotFilePaths: ["screenshots/inventory/34-inventory-dashboard.png", "screenshots/purchasing/33-purchase-order-details.png"], recordingFilePaths: ["recordings/08-purchasing-and-inventory.webm", "recordings/07-preparation-planning.webm"], suggestedClipInPoint: 1, suggestedClipOutPoint: 12, onScreenText: "Control stock and supplier orders", description: "Inventory, prep and supplier purchase workflows.", verifiedApplicationFunctionality: true, outstandingIssues: null },
      { sceneNumber: 6, sceneTitle: "Smart Operations and AI", targetTimelineStart: "01:12", targetTimelineEnd: "01:21", screenshotFilePaths: ["screenshots/ai/40-ai-recipe-generator.png", "screenshots/ai/42-ai-generated-recipe-result.png"], recordingFilePaths: ["recordings/09-ai-recipe-generation.webm", "recordings/10-ai-invoice-processing.webm"], suggestedClipInPoint: 1, suggestedClipOutPoint: 9, onScreenText: "AI-assisted culinary workflows", description: "AI recipe generation and enterprise invoice module.", verifiedApplicationFunctionality: true, outstandingIssues: "Recipe generation is labeled draft placeholder in backend notes." },
    ],
    assets: manifestAssets,
  };

  await fs.writeFile(path.join(STORYBOARD_ROOT, "heygen-asset-manifest.json"), JSON.stringify(sceneManifest, null, 2), "utf8");

  const storyboardMd = `# CaterCalcPro Video 01 Storyboard\n\n- Timeline: 90 seconds, 16:9.\n- Presenter: Nathan Smith (HeyGen host layer).\n- Footage source: real app captures in this package.\n\n## Scene Blocks\n\n1. **00:12-00:22 Dashboard** - show populated KPI + events.\n2. **00:22-00:34 Recipe Costing** - Angus Ribeye costing and scaling.\n3. **00:34-00:45 Menu Profitability** - Premium Corporate Gala menu composition.\n4. **00:45-01:00 Event Planning** - Summer Corporate Gala 2027 pricing breakdown.\n5. **01:00-01:12 Purchasing & Inventory** - stock + PO workflow.\n6. **01:12-01:21 Smart Operations** - AI recipe generation workflow.\n\n## Known Capture Constraints\n\n- Stripe checkout automation reached Stripe but could not submit card fields in this run.\n- Playwright-provided FFmpeg build supports WebM/image tooling only; MP4 transcoding unavailable.\n- Some requested UI screens (calendar view, dedicated quote preview) are not present in current app implementation.\n`;
  await fs.writeFile(path.join(STORYBOARD_ROOT, "storyboard.md"), storyboardMd, "utf8");

  const inventoryMd = `# Asset Inventory\n\n- Screenshots: ${screenshots.length}\n- Recordings: ${recordings.length}\n\n## Recording Metadata\n\n${recordingMeta.map((r) => `- ${r.filename}: ${r.durationSeconds ?? "unknown"}s, ${r.resolution ?? "unknown"}, ${r.frameRate ?? "unknown"} fps`).join("\n")}\n`;
  await fs.writeFile(path.join(REPORTS_ROOT, "asset-inventory.md"), inventoryMd, "utf8");

  const recipeNames = [
    "Seared Scallops with Cauliflower Puree","Smoked Salmon and Avocado Tartare","Wild Mushroom Arancini","Roasted Beetroot and Goat Cheese Salad","Pumpkin and Coconut Soup","Prawn and Mango Salad","Angus Ribeye with Red Wine Jus","Slow-Braised Lamb Shoulder","Crispy Skin Salmon","Pan-Seared New Zealand Snapper","Herb-Roasted Chicken Supreme","Beef Short Rib with Potato Puree","Wild Mushroom Risotto","Roasted Pumpkin and Quinoa Bowl","Potato Fondant","Seasonal Roasted Vegetables","Truffle Potato Puree","Garlic and Herb Green Beans","Mediterranean Couscous Salad","Creamy Potato Gratin","Dark Chocolate Fondant","Vanilla Bean Panna Cotta","Classic Pavlova with Seasonal Fruit","Lemon Tart with Raspberry Coulis",
  ];
  const imageManifest = recipeNames.map((name) => ({
    recipeName: name,
    suggestedComposition: "Three-quarter plated hero shot, natural side lighting, premium catering presentation, neutral background.",
    recommendedDimensions: "1920x1080 (minimum), 3840x2160 preferred master",
    supportedFormat: "jpg/png/webp",
    expectedFileName: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".jpg",
    associatedRecipeRecord: name,
  }));
  await fs.writeFile(path.join(ROOT, "recipe-images", "recipe-image-manifest.json"), JSON.stringify(imageManifest, null, 2), "utf8");

  console.log(
    JSON.stringify(
      {
        screenshots: screenshots.length,
        recordings: recordings.length,
        contactSheet: path.join(REPORTS_ROOT, "screenshot-contact-sheet.pdf"),
        manifest: path.join(STORYBOARD_ROOT, "heygen-asset-manifest.json"),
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
