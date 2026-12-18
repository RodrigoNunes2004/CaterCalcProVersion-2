# Marketing video debug icon audit

**Date:** 2026-12-07  
**Status:** Audit complete — **awaiting approval** before any remaster  
**Application fix:** permanent Devtools removal (see [`react-query-devtools-permanent-removal.md`](./react-query-devtools-permanent-removal.md))  
**Restriction honored:** no master overwrites, no HeyGen regeneration, no AI credits spent

## Classification

| Question | Answer |
|----------|--------|
| A. Embedded in recorded video footage? | **Yes** |
| B. Rendered by the app over the landing video player? | **No** (player is a plain `<video>` / `LandingWalkthroughVideo`; no Devtools overlay) |
| C. Present in both? | **A only** for approved masters; live app after this fix has **neither** |

Independent ffmpeg frame extracts from the MP4 files (outside the app) show the TanStack tropical island launcher baked into screen-recording segments.

## Landing page video references

From `src/pages/LandingPage.tsx`:

| Slot | Served asset |
|------|----------------|
| Introducing | `/videos/video-01/catercalcpro-introducing-final-v3.mp4` |
| Recipe Costing | `/videos/video-02/catercalcpro-recipe-costing-review-v4.mp4` |
| Kitchen Tablets | `/videos/video-03/catercalcpro-kitchen-tablets-v7.mp4` |

Workspace masters inspected under `D:\saasProjects\catercalc-video-production\output\`.

## Affected assets

### 1. CaterCalcPro-Introducing-Final-V3.mp4

| Field | Value |
|-------|--------|
| Path | `output/video-01/CaterCalcPro-Introducing-Final-V3.mp4` |
| Duration | ~70.4s |
| Icon position | Bottom-right of in-app screen recordings |
| Sample timestamps | **t≈30s** (Guest Scaling) — island visible |
| Screen recording class | Desktop app walkthrough segments |
| Evidence | `docs/marketing-video-debug-audit-frames/intro-v3-t30.png`, `intro-v3-t30-br-crop.png` |
| Original recording project | Available under `assets/recordings/originals/` (also contaminated — see raw checks) |
| Recommended correction | Re-capture contaminated UI segments on Devtools-free build; reassemble V3→V4 without touching Nathan/Dylan tracks |

### 2. CaterCalcPro-Recipe-Costing-Review-V3.mp4

| Field | Value |
|-------|--------|
| Path | `output/video-02/CaterCalcPro-Recipe-Costing-Review-V3.mp4` |
| Duration | 60.0s |
| Icon position | Bottom-right |
| Sample timestamps | **t≈15s** (recipe detail), **t≈30s** (guest scaling) |
| Evidence | `costing-v3-t15.png`, `costing-v3-t15-br-crop.png`, `costing-v3-t30.png` |
| Notes | Confirmed tropical island crop at BR |
| Recommended correction | Prefer landing-referenced **V4** path after clean re-record; keep V3 as archive |

### 3. CaterCalcPro-Recipe-Costing-Review-V4.mp4

| Field | Value |
|-------|--------|
| Path | `output/video-02/CaterCalcPro-Recipe-Costing-Review-V4.mp4` |
| Duration | 60.0s |
| Landing reference | **Yes** (current site) |
| Icon position | Bottom-right |
| Sample timestamps | **t≈30s** (Corporate Lunches modal) |
| Evidence | `costing-v4-t30.png`, `costing-v4-t30-br-crop.png` |
| Recommended correction | Replace UI plates with clean recordings; bump to V5 for landing |

### 4. CaterCalcPro-Kitchen-Tablets-V6.mp4

| Field | Value |
|-------|--------|
| Path | `output/video-03/CaterCalcPro-Kitchen-Tablets-V6.mp4` |
| Duration | ~37.3s |
| Icon position | Bottom-right of tablet UI recording |
| Sample timestamps | **t≈18s** (scaled Angus Ribeye) |
| Evidence | `kitchen-v6-t18.png`, `kitchen-v6-t18-br-crop.png` |
| Footage sources | `assets/video-03/footage/` + edit manifests — contaminated |

### 5. CaterCalcPro-Kitchen-Tablets-V7.mp4

| Field | Value |
|-------|--------|
| Path | `output/video-03/CaterCalcPro-Kitchen-Tablets-V7.mp4` |
| Duration | ~36.6s |
| Landing reference | **Yes** (current site) |
| Icon position | Bottom-right |
| Sample timestamps | **t≈18s** |
| Evidence | `kitchen-v7-t18.png`, `kitchen-v7-t18-br-crop.png` |
| Recommended correction | Re-record tablet UI plates; bump to V8 for landing |

## Raw recording contamination

Spot-checked source captures (not just finals):

| Source | Result |
|--------|--------|
| `assets/recordings/originals/v4/v4-guest-scaling.mp4` | Island present (BR) |
| `assets/recordings/originals/02-recipe-costing.mp4` | Island present (BR) |
| Kitchen tablet footage sample | Island present |

**Conclusion:** Prefer **new clean screen recordings** from the corrected application over attempting to patch old masters. Do not rely on cropping alone (icon sits inside UI frame).

## Preserve on remaster (do not regenerate)

- Nathan Smith presenter footage  
- Dylan narration  
- Approved scripts & subtitles  
- Branding / logo assets  
- Book a Demo CTA  
- Verified recipe costing figures ($151.30 / $15.13 / $1815.60 scale examples, etc.)  
- Existing video timing where possible  

## Proposed correction strategy (awaiting approval)

1. Ship / preview the permanent Devtools removal (this PR branch).  
2. Re-record only contaminated UI plates (desktop + kitchen tablet) on the fixed build.  
3. Reassemble Introducing / Recipe Costing / Kitchen Tablets using existing presenter + narration stems.  
4. Produce new versioned masters (e.g. Introducing V4, Costing V5, Tablets V8) **beside** current files — never overwrite V3/V4/V6/V7 masters.  
5. Update landing `videoUrl` / poster / VTT paths only after stakeholder sign-off.  
6. Re-run frame audit on new masters before publish.

## Out of scope for this task

- Overwriting approved masters  
- HeyGen presenter or narration regeneration  
- Spending AI credits  
- Replacing production video assets now  

## Evidence index

All stills under `docs/marketing-video-debug-audit-frames/`.
