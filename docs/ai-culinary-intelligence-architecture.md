# Culinary intelligence architecture — AI Recipe Studio

**Status:** Architecture proposal (2026-12-07)  
**Branch context:** `fix/p0-recipe-costing-pr`  
**Related audit:** [ai-recipe-studio-multimodal-audit.md](./ai-recipe-studio-multimodal-audit.md)

---

## Current architecture (as built)

```
AIStudioPage (text brief)
    → POST /api/ai/generate-recipe
        → generateProfessionalAiRecipe
            → Gemini|mock text JSON
            → validateAiRecipeCulinaryOutput
            → resolveRecipeIngredientsForOrg
            → persist recipes + lines
            → calculateRecipeCost (pricingEngine / recipeCostComputation)
    → POST /api/ai/recipes/:id/approve
        → verifyRecipeCostingIntegrity
    → Menus/events/prep
        → assertAiRecipeOperationalWithCosting
```

**Costing is application-owned.** Models must not supply authoritative prices.

---

## Target architecture (proposed)

Matches product diagram: upload / camera / clipboard → validate & process → secure storage → multimodal provider → structured validation → **existing costing engine** → chef review.

```
[Upload | Camera | Clipboard]
        ↓
Image validation (MIME, size, decode limits, EXIF strip, compress, thumbnails)
        ↓
Object storage (org-scoped keys) + Postgres metadata
        ↓
Multimodal AI provider (text-only | image-assisted | extract | recognise | plating)
        ↓
Structured recipe validation + uncertainty flags
        ↓
Ingredient resolve (draft candidates preferred) + existing costing engine
        ↓
Chef review / edit / approve (culinary + financial gates)
        ↓
Optional permanent recipe photography (explicit save)
```

### Provider capability note

Configured default `GEMINI_RECIPE_MODEL` / `gemini-4-hydrogen` supports image understanding via `inlineData` (JPEG/PNG/WebP in this integration; HEIC not accepted at upload). Phase D.3/D.4 send authorised image bytes for non-`text_only` modes. Do not replace provider without approval. Live paid vision probes remain out of scope until authorised.

### Provider interface extension (proposed)

Reuse `server/services/aiRecipeGeneration/` abstraction:

| Mode | Input | Output emphasis |
|------|--------|-----------------|
| Text-only | Existing brief | Current schema |
| Dish inspiration (A) | Brief + images | Observations vs inferences |
| Extract recipe (B) | Screenshot / handwritten | Readable source + gaps |
| Available ingredients (C) | Ingredient photos | Uncertain IDs until confirmed |
| Plating reference (D) | Plating image | Presentation notes; **no silent cost/ingredient change** |

Deterministic **mock** provider required for CI (extend with synthetic image fixtures, no real bytes to paid APIs).

### Security

- Treat OCR/image text as **untrusted** (no prompt injection → tools/secrets/bypass approval).
- Send minimal tenant context (no DB credentials, no cross-org data).
- Cap images per request; strip GPS/EXIF.

### Instruction model

Keep staged culinary instructions; prefer persisting structured stages (or keep flatten + metadata in `aiPrompt`) with Studio edit + independent regen that does not silently mutate ingredients/photos.

Allergens: distinguish **confirmed** (from linked ingredients) vs **possible/unverified** (from AI/vision).

---

## Integration with costing (non-negotiable)

- Continue `recipeLineCost` / `recipeCostComputation` / `measurementUnits`.
- Incomplete costing → block approve and operational use.
- Known subtotal ≠ complete recipe cost.
- Photography must not alter costing or inventory quantities.

---

## Unmerged / parallel work dependencies

| Workstream | Dependency |
|------------|------------|
| Phase A/A.1 costing | **Required** — already on this branch |
| Yield Calculator WIP | Independent; preserve in working tree |
| Enterprise / inventory WIP | Independent |
| Neon-dev migrations | Needed for Postgres integration tests only |

---

## Out of scope until approved

- Paid Gemini/image calls during planning  
- Replacing Gemini  
- Stripe product changes  
- P2 AI concept image generation (plan only)  
