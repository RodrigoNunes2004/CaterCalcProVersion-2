# Landing page — Video 03 (Kitchen Tablets V5)

## Assets (static `public/videos/video-03/`)

| File | Notes |
|------|--------|
| `catercalcpro-kitchen-tablets-v5.mp4` | **37.339 s**, 1920×1080, H.264 + AAC (~5.2 MB) |
| `catercalcpro-kitchen-tablets-v5-poster.png` | Frame @ ~8.5 s |
| `catercalcpro-kitchen-tablets-v5.vtt` | English captions from approved SRT (12 cues) |

Source: `caterCalc-video-production/output/video-03/CaterCalcPro-Kitchen-Tablets-V5.{mp4,srt}`

## Walkthrough deck

Third card only (`id: tablet`) — **CaterCalcPro for Kitchen Tablets**. Slots 1–2 unchanged (Video 01 + Video 02).

Player: `LandingWalkthroughVideo` — controls, poster-only card, no autoplay, default English captions.

## Verification

`scripts/verify-landing-walkthrough-videos.mjs` → `video-03-playback-report.json`

- Tablet slot duration **37.339 s** in modal (desktop + mobile)
- Captions `mode: showing`, 12 cues
- Video 01 and Video 02 still play with captions