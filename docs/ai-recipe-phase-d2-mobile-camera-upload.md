# Phase D.2 — Upload, camera, clipboard & Visual References

**Date:** 2026-12-07  
**Status:** Implemented (not committed)

---

## Component

`src/components/RecipeImageAttachments.tsx`

Reusable for future RecipeForm / Detail / Card / Manager / tablet (D.5). Naming matches repository `Recipe*` component conventions.

### Controls

- Upload image — `input type=file accept=image/*` (multi)
- Take photo — `input type=file accept=image/* capture="environment"`
- Paste image — Clipboard API button + Ctrl/Cmd+V when panel focused
- Drag-and-drop zone
- Thumbnails, caption, remove, clear all, progress, cancel, retry

Does **not** use `getUserMedia` / `getDisplayMedia` (no camera streaming, no screen capture).

## AI Studio integration

Visual References section placed **above** recipe name/description on `AIStudioPage`.

- Images stored as `visual_reference` with draft session id
- Explicit note: **not analysed by AI** in this phase
- Text-only generation preserved
- Image-only generation **not** enabled

## Physical-device checklist (manual)

Browser automation cannot claim physical camera verification.

| Device | Check |
|--------|--------|
| iPhone Safari | Take photo opens rear camera; cancel works; HEIC may need convert-to-JPEG |
| Android Chrome | Take photo + gallery; upload preview |
| iPad Safari | Portrait + landscape; large touch targets |
| Kitchen tablet | Upload + take photo without horizontal overflow |
| Desktop | Drag-drop, Ctrl/Cmd+V paste, multi-select |

## Desktop verification targets

- Multi upload, drag-drop, paste, preview, remove, replace/retry, reload (draft list refresh), responsive layouts.

## Files

- `src/components/RecipeImageAttachments.tsx`
- `src/components/RecipeImageAttachments.camera.test.ts`
- `src/pages/AIStudioPage.tsx`
