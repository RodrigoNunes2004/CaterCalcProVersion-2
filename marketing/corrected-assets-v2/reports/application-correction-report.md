# Application correction report — Video 01 v2 assets

**Date:** 2026-12-04  
**Demo org:** Harbour & Flame Catering (`e42eacdd-9c21-4611-b8cd-607af7a20b42`)  
**Git:** see `package-manifest.json` (branch/commit captured at packaging time)

## Executive summary

Corrected menu costing/profitability display and API enrichment, persisted recomputed menu totals for the demo org, and captured three replacement MP4 recordings (operational analytics dashboard, menu view with pricing insight, inventory + purchasing).

No production deploy, no commit, no Stripe/HeyGen actions.

---

## Root cause analysis

### 1. Menu total shown as $0.00

| Layer | Cause |
|-------|--------|
| **Data** | Marketing seed script inserted `totalCost: "0"` when creating menus and never recomputed after recipes were linked (`server/scripts/marketing/seed-video-demo.ts`). |
| **API** | `GET /api/menus` returned stored DB values without live costing. |
| **UI** | Displayed the zero stored value faithfully — not a formatting bug. |

**Fix:** `computeMenuAggregateTotals` + `enrichMenuResponse` on menu detail; list endpoint recomputes totals per menu; one-time `recompute-demo-menu-totals.ts` updated all six demo menus (e.g. Premium Corporate Gala Menu → **$475.04**).

### 2. Servings shown as `NaNm` / invalid times

| Layer | Cause |
|-------|--------|
| **API** | `GET /api/menus/:id` returned `menu_recipes` join rows (`{ recipeId, recipe: {...} }`), not flat recipe DTOs. |
| **UI** | `MenuManager` read `recipe.servings` and `recipe.prepTime + recipe.cookTime` on join rows → `undefined` arithmetic → **NaN** in labels. |

**Fix:** API now returns flattened `recipes[]` with numeric `servings`, `prepTime`, `cookTime`, `costPerServing`; UI uses `src/lib/numericDisplay.ts` guards.

### 3. Missing menu profitability

| Layer | Cause |
|-------|--------|
| **Product** | No profitability block in menu view; pricing lived only on events. |
| **Fix** | `pricingInsight` on menu detail from linked event `calculateEventCosts` (prefers **Summer Corporate Gala 2027** for gala menu). UI shows food cost %, **gross margin %** and amount (not net profit). |

### 4. Dashboard recording showed tools launcher

| Layer | Cause |
|-------|--------|
| **Routing** | Authenticated `/` renders `HomePage` (operations hub / launcher cards). |
| **Intent** | Narration targets business KPIs — **`/analytics`** is the operational performance dashboard (Pro+). |

**Fix:** Replacement recording uses `/analytics` only; no change to default home route (avoids unsolicited product UX change).

---

## Files modified

| File | Change |
|------|--------|
| `server/services/menuCosting.ts` | New enrichment, recipe flattening, pricing insight |
| `server/routes/menus.ts` | Recomputed list totals; enriched detail + persist |
| `src/components/MenuManager.tsx` | Safe formatting; pricing insight panel |
| `src/lib/numericDisplay.ts` | Shared numeric/currency formatters |
| `src/lib/numericDisplay.test.ts` | Regression tests |
| `vitest.config.ts` | Include `src/lib/**/*.test.ts` |
| `server/scripts/marketing/recompute-demo-menu-totals.ts` | Demo data repair (no reseed) |
| `server/scripts/marketing/record-v2-captures.mjs` | v2 recordings |
| `server/scripts/marketing/validate-demo-data.mjs` | API validation |
| `server/scripts/marketing/assemble-corrected-v2-package.mjs` | ZIP + checksums |

---

## Demonstration data changes

- **Updated only:** `menus.total_cost`, `avg_prep_time`, `total_recipes` for 6 existing menus (recompute script).
- **No new recipes/events/customers.** Recipe count API reports **26** (includes prior additions); inventory **60** lines.

---

## Before / after visuals

| Scene | Before (v1 package) | After (v2) |
|-------|---------------------|------------|
| Dashboard | `marketing/video-01/recordings/01-dashboard-tour.mp4` (home launcher) | `marketing/corrected-assets-v2/recordings/01-dashboard-tour-v2.mp4` + `screenshots/05-analytics-dashboard-v2.png` |
| Menu | v1 menu capture with $0 / NaN risk | `04-menu-profitability-v2.mp4` + `screenshots/18-premium-corporate-gala-menu-v2.png` |
| Inventory | v1 (retained unless regressed) | `08-purchasing-and-inventory-v2.mp4` + `screenshots/34-inventory-dashboard-v2.png` |

Legacy before stills: `marketing/video-01/screenshots/dashboard/05-dashboard-overview.png`, `menus/18-premium-corporate-gala-menu.png`.

---

## Regression testing

| Check | Result |
|-------|--------|
| `npm run check` (tsc) | **Pass** |
| `npm run test` | **40 passed** (incl. 4 new `numericDisplay` tests) |
| `npm run build` | **Pass** (run at packaging time) |
| `validate-demo-data.mjs` | `menuTotalCostPositive`, servings, costPerServing **pass** |

---

## v2 recordings (FFprobe summary)

See `reports/recording-v2-manifest.json` and `reports/package-manifest.json` for per-file codec, resolution **1920×1080**, **25 fps**, H.264 **yuv420p**.

| File | Role |
|------|------|
| `01-dashboard-tour-v2.mp4` | Analytics operational dashboard |
| `04-menu-profitability-v2.mp4` | Premium Corporate Gala menu view + costing |
| `08-purchasing-and-inventory-v2.mp4` | Inventory + enterprise PO workflow |

Original v1 WebM/MP4 files under `marketing/video-01/recordings/` **preserved**.

---

## Remaining issues / blockers

- Home route (`/`) still shows launcher — intentional; marketing should use `/analytics` for dashboard narration.
- Menu pricing insight ties to a **linked event**; menus without events show batch cost only.
- Recipe count 26 vs seed doc 24 — verify before claiming exact counts in voiceover (data drift, not a functional defect).

---

## Commercial video readiness

**Ready** for scene replacement (dashboard, menu, inventory/purchasing) subject to editorial review of new MP4s. Retain v1 clips for recipes, events, prep, and AI per scope.