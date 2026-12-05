# Landing page — Video 01 integration report

## Hosting strategy

| Asset | Size | Location |
|-------|-----:|----------|
| MP4 | **8.56 MB** (8,971,522 bytes) | `public/videos/video-01/catercalcpro-introducing-final-v3.mp4` |
| Poster PNG | **1.01 MB** | `public/videos/video-01/catercalcpro-introducing-final-v3-poster.png` |
| WebVTT captions | **~2 KB** | `public/videos/video-01/catercalcpro-introducing-final-v3.vtt` |

**Decision:** Static hosting via Vite `public/` → copied to `dist/public` on build. Suitable for Vercel (`outputDirectory: dist/public`, filesystem route) without Blob or paid CDN for ~9 MB. Video loads on user interaction (modal open), not on initial landing paint. Card uses poster image only (`posterOnlyOnCard`) — no MP4 request until modal.

**Deployment considerations:** Adds ~10 MB to deployment artifact; within typical Vercel limits. If future videos grow large, consider external CDN/Blob; not required for Video 01.

## First video frame

- Walkthrough deck **first card** (`id: overview`) — Quick Preview section below hero.
- Modal player opens on card click; native `<video controls>` with English captions track.

## Validation

- `npm run check` — pass  
- `npm run build` — pass; assets present under `dist/public/videos/video-01/`  
- Screenshots: `marketing/landing-video-integration/screenshots/` (desktop, tablet, mobile — poster + modal before/during playback)

## Player behaviour

- 16:9 (`aspect-video`), `object-contain` in modal  
- `preload="metadata"`  
- No autoplay on Video 01  
- Native play/pause, volume, fullscreen, captions (CC)  
- Second and third walkthrough placeholders unchanged  