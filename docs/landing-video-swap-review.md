# Landing walkthrough video swap — review notes

**Date:** 2026-12-08  
**Scope:** Landing-page media references + `public/videos` assets only  
**Status:** Ready for review (not production-deployed)

## Baseline → change

| Slot | Previous (rollback) | New |
|------|---------------------|-----|
| Introducing | v3 mp4 / poster / vtt | **v5** from `CaterCalcPro-Introducing-Final-V5.*` |
| Recipe Costing | v4 mp4 / poster / vtt | **v5** from `CaterCalcPro-Recipe-Costing-Review-V5.*` |
| Kitchen Tablets | v7 mp4 / poster / vtt | **v8** from `CaterCalcPro-Kitchen-Tablets-V8.*` |

Previous assets remain under `public/videos/video-0{1,2,3}/` for rollback.

## Final public references

1. `/videos/video-01/catercalcpro-introducing-final-v5.mp4`  
   poster: `...-v5-poster.png` · captions: `...-v5.vtt`
2. `/videos/video-02/catercalcpro-recipe-costing-review-v5.mp4`  
   poster: `...-v5-poster.png` · captions: `...-v5.vtt`
3. `/videos/video-03/catercalcpro-kitchen-tablets-v8.mp4`  
   poster: `...-v8-poster.png` · captions: `...-v8.vtt`

SRT→WebVTT conversion preserves cue counts (21 / 15 / 12).

## Verification performed

- `pnpm run build` — pass  
- All nine new assets + rollback V3 asset HTTP 200 on local `:3001`  
- Desktop modal: all three players load correct src/poster/VTT; unmuted playback; seek works  
- Introduction V5 watched in landing player: captions sync across open → walkthrough → Nathan close → Book a Demo end; playback reaches `ended` at 70.36 s  
- Mobile 390×844: posters + Intro V5 modal playback with captions  
- Layout/player/CTA/navigation structure unchanged aside from media URLs + Intro duration label `1:10 min`

## Remaining / known

- App plates inside Intro V5 / Costing V5 / Tablets V8 still show the pre-nav-redesign header (clipped Exec Chef / missing logout) — footage issue, not this landing swap.  
- Production / Vercel Blob deploy not performed.  
- Human ear check of final audio mix in the browser is recommended once more on the reviewer’s machine.
