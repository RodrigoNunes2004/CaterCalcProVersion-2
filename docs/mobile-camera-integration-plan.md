# Mobile camera integration plan — AI Recipe Studio & recipe photography

**Status:** Phase D.2 implemented (2026-12-07) — see [ai-recipe-phase-d2-mobile-camera-upload.md](./ai-recipe-phase-d2-mobile-camera-upload.md)  
**Product intent:** Chefs on kitchen tablets / phones capture dishes and attach to recipe brief or permanent photography — native browser first, no separate mobile app for v1.

---

## Goals

1. **Take photo** — rear-facing camera where supported (`capture="environment"` / `getUserMedia` constraints).
2. **Upload** — gallery / files on mobile and desktop.
3. **Paste** — Ctrl/Cmd+V clipboard images; mobile clipboard where available; file-picker fallback.
4. **Review** — preview → confirm / retake / replace → attach to brief or recipe.
5. **No unnecessary permissions** — no screen recording; no auto screen capture.

---

## Capture approaches

| Approach | Pros | Cons | Recommendation |
|----------|------|------|----------------|
| `<input type="file" accept="image/*" capture="environment">` | Simple; OS camera UI; works on iOS/Android | Limited in-app UX | **Default for v1** |
| `getUserMedia` + custom viewfinder | In-app Step 1/2 UX | Permission UX, Safari quirks, more code | Optional enhancement after file-input path |
| Native app | Full control | Out of scope | Not for initial implementation |

Product mock: **Step 1 — Capture** → **Step 2 — Review** → **Use this photo** / Attach to recipe brief.

---

## Failure modes (must handle)

- Camera permission denied  
- Capture cancelled  
- Unsupported MIME / HEIC without conversion  
- Clipboard API unavailable → show paste instruction + file picker  
- Upload failure → retry without losing caption/purpose  

---

## Accessibility & responsive

- Large touch targets for Take photo / Upload / Paste  
- Keyboard: focusable remove/replace; paste shortcuts documented  
- iPhone Safari, Android Chrome, iPad portrait/landscape, kitchen tablets  
- Avoid layout shift from image previews (fixed aspect / reserved space)  
- Preserve Ember Orange `#F56A3F` and existing dark mode  

---

## Entitlement note (proposed, not Stripe-changed)

Camera capture and basic upload are **standard recipe photography**, not AI-gated.  
AI **analysis** of those images remains AI-plan gated.

---

## Implementation file candidates (after approval)

- Shared image picker component (Studio Visual References + Recipe photography)  
- `AIStudioPage.tsx` — Visual References + purpose radios  
- Recipe form/detail/card/manager/tablet views — permanent photos  
- Upload API + processing (see [recipe-image-architecture.md](./recipe-image-architecture.md))  

---

## Non-goals (v1)

- Separate App Store / Play Store app  
- Background continuous camera  
- Automatic promotion of captures to cover photo without confirmation  
