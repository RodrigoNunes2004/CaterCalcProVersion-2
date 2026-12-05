# Landing page — Video 02 integration report

## Source

- **Approved cut:** `CaterCalcPro-Recipe-Costing-Review-V4.mp4` from `caterCalc-video-production/output/video-02/`
- **Captions:** `CaterCalcPro-Recipe-Costing-Review-V4.srt` → WebVTT

## Hosting (same pattern as Video 01)

| Asset | Size | Location |
|-------|-----:|----------|
| MP4 (H.264 + AAC, 60 s) | **3.93 MB** (4,124,504 bytes) | `public/videos/video-02/catercalcpro-recipe-costing-review-v4.mp4` |
| Poster PNG | **315 KB** | `public/videos/video-02/catercalcpro-recipe-costing-review-v4-poster.png` |
| WebVTT captions (15 cues) | **~1 KB** | `public/videos/video-02/catercalcpro-recipe-costing-review-v4.vtt` |

Static hosting via Vite `public/` → `dist/public/videos/video-02/` on build. Card uses **poster only** (`posterOnlyOnCard`); MP4 loads when the modal opens.

## Walkthrough deck placement

- **Second card** (`id: recipe-costing`) — title **Recipe Costing & Guest Scaling**
- Third card (Kitchen Tablets placeholder) unchanged
- Modal: `LandingWalkthroughVideo` — `controls`, `playsInline`, `preload="metadata"`, **no autoplay**, English captions track (`default`)

## Verification (local preview `http://localhost:3001/landing`)

| Check | Result |
|-------|--------|
| User-initiated playback | Pass — play from native controls after opening modal |
| 16:9 frame desktop | Pass — `aspect-video` + `object-contain`, letterboxing on black |
| 16:9 frame mobile (390×844) | Pass — full width player in modal |
| Captions readable | Pass — WebVTT `mode: showing`, 15 cues; white on dark bar visible at 0:02 |
| Dylan audio (AAC stereo) | Pass — stream present; player not muted in modal (`LandingWalkthroughVideo` has no `muted`) |
| Book a Demo end card | Pass — frame at 0:57.5 shows logo + **Book a Demo** CTA |
| `npm run check` / `npm run build` | Pass |

Screenshots: `marketing/landing-video-integration/screenshots/video-02/`

## Code/files touched (pre-publish)

- `public/videos/video-02/*` (new assets)
- `src/pages/LandingPage.tsx` (second walkthrough card)
- `marketing/landing-video-integration/video-02-integration-report.md` (this file)
- `marketing/landing-video-integration/screenshots/video-02/*` (validation captures)
- `scripts/capture-landing-video-02-screenshots.mjs` (optional re-capture helper)

**Not changed:** `LandingWalkthroughVideo.tsx` (shared player already matches Video 01 behaviour; audio plays when user presses play).

## Deploy note

Adds ~4.3 MB to the deployment artifact (MP4 + poster). No commit/push in this step — ready for your publish approval.