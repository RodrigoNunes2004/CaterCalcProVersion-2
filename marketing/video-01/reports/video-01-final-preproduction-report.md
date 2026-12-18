# Video 01 — Final pre-production report

**Completed:** 2026-12-03 (UTC)  
**Demo company preserved:** Harbour & Flame Catering — no reseed, no product feature changes, no HeyGen render.

## Screenshot corrections

| Action | Count |
|--------|------:|
| Misleading screenshots replaced | **2** |
| Active PNG screenshots in package | **50** |
| Superseded (archived) | **2** in `screenshots/_superseded/` |

| Superseded | Replacement |
|------------|-------------|
| `13-recipe-allergens-and-dietary-information.png` | `13-prep-label-dietary-and-allergen-workflow.png` (Prep List → Prep Label Generator) |
| `23-event-calendar.png` | `23-events-management-hub.png` (Events hub / Recent Events) |

## MP4 conversion (WebM originals preserved)

| Metric | Value |
|--------|-------|
| Successful MP4 exports | **11 / 11** |
| Codec / pixel format | H.264 / **yuv420p** |
| Resolution | **1920×1080** |
| Frame rate | **25 fps** (not upscaled to 30) |
| Encoder settings | `libx264`, `slow`, `crf 18`, `-movflags +faststart` |
| Tooling | FFmpeg 9.1 (Gyan full build via winget) |
| Verification | FFprobe per file — see `mp4-transcode-report.json` |

| Recording | Duration (s) | Resolution | FPS |
|-----------|-------------:|------------|----:|
| 01-dashboard-tour.mp4 | 13.36 | 1920×1080 | 25 |
| 02-recipe-costing.mp4 | 14.88 | 1920×1080 | 25 |
| 03-recipe-scaling.mp4 | 13.20 | 1920×1080 | 25 |
| 04-menu-profitability.mp4 | 12.36 | 1920×1080 | 25 |
| 05-event-management.mp4 | 11.40 | 1920×1080 | 25 |
| 06-event-quotation.mp4 | 12.44 | 1920×1080 | 25 |
| 07-preparation-planning.mp4 | 13.44 | 1920×1080 | 25 |
| 08-purchasing-and-inventory.mp4 | 11.44 | 1920×1080 | 25 |
| 09-ai-recipe-generation.mp4 | 13.32 | 1920×1080 | 25 |
| 10-ai-invoice-processing.mp4 | 13.96 | 1920×1080 | 25 |
| 11-business-analytics.mp4 | 11.64 | 1920×1080 | 25 |

**Video 01 edit note:** Prefer clips **01–09** and **11** for the 90s cut. **`10-ai-invoice-processing`** is retained for the full package only — **not** in the selected-assets AI scene (no verified OCR claim).

## 90-second timeline — selected assets

| Time | Scene | Screenshots | Primary MP4 | In → Out (s) |
|------|-------|-------------|-------------|-------------|
| 00:00–00:12 | Presenter intro | — | — | HeyGen host |
| 00:12–00:22 | Dashboard | `05-dashboard-overview`, `06-dashboard-financial-kpis` | `01-dashboard-tour.mp4` | 2 → 11 |
| 00:22–00:34 | Recipe costing & scaling | `10-recipe-angus-ribeye-overview`, `11-recipe-ingredients-and-costing`, `15-recipe-scaling-after` | `02-recipe-costing.mp4`, `03-recipe-scaling.mp4` | 2 → 12 |
| 00:34–00:45 | Menu profitability | `18-premium-corporate-gala-menu`, `19-menu-recipe-composition` | `04-menu-profitability.mp4` | 1 → 10 |
| 00:45–01:00 | Event planning & **pricing** | `23-events-management-hub`, `24-summer-corporate-gala-overview`, `26-event-costing-breakdown`, `28-event-quotation-financial-summary` | `05-event-management.mp4`, `06-event-quotation.mp4` | 2 → 13 |
| 01:00–01:12 | Inventory & purchasing | `34-inventory-dashboard`, `33-purchase-order-details` | `08-purchasing-and-inventory.mp4`, `07-preparation-planning.mp4` | 1 → 11 |
| 01:12–01:21 | AI **draft** workflow | `40-ai-recipe-generator`, `42-ai-generated-recipe-result` | `09-ai-recipe-generation.mp4` (alt: `03-recipe-scaling.mp4`) | 2 → 9 |
| 01:21–01:30 | Presenter close | `01-landing-page-hero` (optional still) | — | Book a Demo CTA |

Editor bundle: `marketing/video-01/selected-assets/` (per-scene folders + `scene-manifest.json`).

## Marketing claim boundaries (locked)

- No successful Stripe checkout or webhook claims; **Stripe excluded** from Video 01.
- Events = **management hub**, not calendar.
- **Event pricing and costing** language — not standalone quotation document unless shown.
- No dedicated **recipe editor allergen fields** claim.
- AI recipes = **drafts**; costing requires human review.
- No **verified invoice OCR** claim in Video 01.

## Professional recipe photographs — outstanding

| Recipe | ID | Status |
|--------|----|--------|
| Angus Ribeye with Red Wine Jus | `73cb1c71-7b84-40d9-820e-3e679f606d5c` | **Pending** |
| Seared Scallops with Cauliflower Purée | `ecff88a3-d6b4-41bb-a959-f6b32053edc8` | **Pending** |
| Crispy Skin Salmon | `624591bd-131d-48bf-aadd-52707d5f3aff` | **Pending** |
| Slow-Braised Lamb Shoulder | `ba939868-b4ec-4784-9bb6-81dab80c62da` | **Pending** |
| Wild Mushroom Risotto | `dc67f626-ed01-457a-9f73-26f7ea6e6249` | **Pending** |
| Roasted Pumpkin and Quinoa Bowl | `efd471b3-133a-43ad-a422-fd7d4e33454e` | **Pending** |
| Dark Chocolate Fondant | `fecdb904-01de-459c-842b-3cc1ecc8e031` | **Pending** |
| Vanilla Bean Panna Cotta | `2286693a-b201-4e18-afde-a3d76a47aadb` | **Pending** |

Brief: `recipe-images/featured-recipe-photography-brief.md` and `recipe-images/featured-recipes.json`.

## Remaining technical / visual issues

- Enterprise plan on demo org remains **manual fallback** (not checkout-proven); **intentionally omitted** from Video 01.
- Filenames `27-event-quotation-preview.png` / `28-event-quotation-financial-summary.png` are legacy labels; captures are **pricing breakdown** UI only.
- MP4 transcodes use **no audio track** (Playwright captures were silent).
- First recipe in catalogue may not always be Angus Ribeye when re-running full capture — selected package uses explicit Ribeye/scaling shots.
- `recipe-images/originals/` empty until licensed original photography is delivered.

## Deliverable archives

| Archive | Path |
|---------|------|
| Full production package | `D:\saasProjects\caterCalcProVersion-2\CaterCalcPro-Video-01-Production-Assets.zip` |
| Selected 90s editor package | `D:\saasProjects\caterCalcProVersion-2\CaterCalcPro-Video-01-Selected-Assets.zip` |

## Updated documents

- `storyboard/storyboard.md`
- `storyboard/heygen-asset-manifest.json`
- `reports/asset-inventory.md`
- `reports/screenshot-contact-sheet.pdf`
- `reports/mp4-transcode-report.json`
- `reports/screenshot-correction-report.json`
- `reports/video-01-completion-report.md` (summary alignment)