# AI Recipe Studio — implementation roadmap

**Date:** 2026-12-07  
**Branch:** `fix/p0-recipe-costing-pr` @ `129f3ea` (dirty WIP — Yield / Enterprise / inventory / marketing **preserve**)  
**Gate:** Investigation complete. **Do not implement until explicit approval.**

Companion docs: [multimodal audit](./ai-recipe-studio-multimodal-audit.md) · [culinary architecture](./ai-culinary-intelligence-architecture.md) · [image architecture](./recipe-image-architecture.md) · [mobile camera](./mobile-camera-integration-plan.md) · [test matrix](./ai-recipe-validation-test-matrix.md)

---

## Phase summary (product roadmap alignment)

| Phase | Scope | Status |
|-------|--------|--------|
| **A** | Measurement-aware costing | **Implemented** on this branch — release verification pending |
| **B** | Ingredient matching & inventory pricing | **Implemented** (2026-12-07) — draft candidates; no auto-create — see [phase-b doc](./ai-recipe-phase-b-ingredient-matching.md) |
| **C** | Professional culinary instructions | **Implemented** (2026-12-07) — staged instructions + Studio review — see [phase-c doc](./ai-recipe-phase-c-culinary-instructions.md) |
| **D.1** | Recipe photography & secure storage | **Implemented** (2026-12-07) — local/mock storage; see [phase-d1](./ai-recipe-phase-d1-image-storage.md) |
| **D.2** | Mobile camera, upload, screenshot paste | **Implemented** (2026-12-07) — see [phase-d2](./ai-recipe-phase-d2-mobile-camera-upload.md) |
| **D.3** | Multimodal AI recipe generation | **Implemented** (2026-12-07) — mock verification; see [phase-d3](./ai-recipe-phase-d3-multimodal-generation.md) |
| **D.4** | Recipe extraction & ingredient recognition | **Implemented** (2026-12-07) — mock verification; see [phase-d4](./ai-recipe-phase-d4-recipe-extraction.md) |
| **D.5** | Recipe library & kitchen tablet photography | **P1** — proposed |
| **E** | AI-generated dish concept images | **P2** — future; plan only; no paid generation |

---

## Current implementation assessment (verdict)

- **Text AI Studio** end-to-end works: brief → Gemini/mock → validate → resolve → persist → app costing → approve → operational gates.
- **Phase A/A.1 costing math is correct** in unit tests (`180 g @ $7.20/kg → 1.296`). Historical Cream Mustard Chicken NZ$1,296 UI bug is explained by pre-fix unit conversion; **do not rebuild costing**.
- **Multimodal (D.3/D.4):** implemented with mock provider; live Gemini vision unpaid/unverified. **Permanent photography (D.5) / Blob:** not implemented.
- **Schema stubs** `recipeImageUrl` / `recipeImageSource` exist; unused by Studio.
- **Neon-dev:** migrated 2026-12-07 on `ep-dark-mouse-a7ko8gt8` with active chain `0000`–`0003` + `0006` (`0005` deferred off-journal; no Yield). See [neon-development-migration-verification.md](./neon-development-migration-verification.md).
- **Working tree:** large unrelated WIP — multimodal work must be isolated when approved.

---

## Phase A — Costing (verification only)

**Do not re-implement.** Before release of costing PR:

1. `pnpm test` for `recipeLineCost`, `recipeCostComputation`, integrity, AI generation suites.
2. Optional browser: butter-only incomplete recipe → known subtotal ≈ NZ$1.30; cost-per-serving nullable when incomplete.
3. Confirm menus/events/prep still blocked on incomplete/unapproved AI recipes.

**Remaining related defects:** none in conversion math; gaps are ingredient auto-create UX (Phase B) and broader `tsc` debt.

---

## Phase B — Ingredient matching (P0) — DONE

See [ai-recipe-phase-b-ingredient-matching.md](./ai-recipe-phase-b-ingredient-matching.md).

Draft candidates live in `ai_prompt.ingredientResolution`; permanent create only via explicit chef API. Prepared SQL `drizzle/0005_ai_recipe_draft_ingredients.sql` is **not applied** and is recommended **deferred** for Neon (retain file; prefer journal deferral or schema alignment before apply).

---

## Phase C — Culinary instructions (P0) — DONE

See [ai-recipe-phase-c-culinary-instructions.md](./ai-recipe-phase-c-culinary-instructions.md).

Studio review UI, culinary review gate, independent regen with costing preservation.

---

## Phase D.1 — Photography storage (P1)

See [recipe-image-architecture.md](./recipe-image-architecture.md).

1. Choose storage (**approval required** if new paid provider, e.g. Vercel Blob).
2. Drizzle table `recipe_images` via `drizzle/0006_recipe_images.sql` (journaled; **not run** on Neon until approved). No dependency on Yield.
3. Upload API: MIME/signature, size, decode limits, EXIF strip, compress, thumbs, org-scoped keys.
4. AuthZ retrieval; orphan cleanup; quotas/rate limits.
5. Do **not** put large base64 in Postgres.

---

## Phase D.2 — Camera / upload / paste (P1)

See [mobile-camera-integration-plan.md](./mobile-camera-integration-plan.md).

1. Shared Visual References / photo controls: Upload, Take photo (`capture="environment"`), Paste (Ctrl/Cmd+V).
2. Preview, retake, replace, remove, progress, retry, captions, a11y.
3. Place Visual References **above** name/description on Studio.
4. Same capture UX for permanent recipe photos (non-AI gated).

---

## Phase D.3 — Multimodal generation (P1)

1. Confirm configured Gemini model image+JSON capability **without** paid probe in planning; document limits/latency/cost when verifiable from docs.
2. Extend provider interface; keep mock for CI.
3. Request schema: image refs + mode; text-only preserved.
4. Image-only briefs allowed with servings + operational params.
5. Prompt-injection hardening for OCR text.
6. Continue through existing validate → resolve (Phase B) → **existing costing**.

---

## Phase D.4 — Extract & recognise (P1)

Modes B (extract screenshot/handwritten) and C (available ingredients):

- Preserve readable source; flag gaps; no silent invented quantities.
- Ingredient IDs uncertain until confirmed; **no** auto inventory create.
- Plating mode D: presentation only; no silent cost/ingredient change.

---

## Phase D.5 — Library & tablet photography (P1)

Wire optional photography into RecipeForm, DetailView, Card, Manager, Studio draft, kitchen tablet views.

- Cover + gallery categories; reorder; primary flag.
- Explicit **Save as recipe photo** from temporary AI refs.
- Photography optional for approval; independent of costing/inventory/approval status.

---

## Phase E — Concept images (P2)

Explicit user action only; label AI concept; never imply real kitchen result; usage limits; **no implementation until separate approval**; **no paid calls now**.

---

## Proposed API endpoints (after approval)

| Method | Path | Purpose |
|--------|------|---------|
| Existing | `POST /api/ai/generate-recipe` | Extend with `imageIds[]`, `imagePurpose` |
| Existing | `POST /api/ai/recipes/:id/approve` | Unchanged gates |
| Existing | `POST /api/ai/recipes/:id/regenerate-instructions` | Wire UI |
| New | `POST /api/recipe-images/upload` (or signed URL flow) | Auth upload + process |
| New | `GET /api/recipe-images/:id` | Authz retrieval |
| New | `DELETE /api/recipe-images/:id` | Soft/hard delete + storage |
| New | `PATCH /api/recipes/:id/images` | Primary, order, captions, promote ref |
| New | `POST /api/ai/visual-references` | Draft-session refs |
| Optional | `POST /api/ai/recipes/:id/link-ingredient` | Chef match actions |

Exact paths should follow existing `server/routes` conventions.

---

## Exact implementation file list (expected)

### Reuse (little or no change)

- `server/lib/measurementUnits.ts`
- `server/lib/recipeLineCost.ts`
- `server/lib/recipeCostComputation.ts`
- `server/lib/recipeCostingIntegrity.ts`
- `server/lib/aiRecipeOperational.ts`
- `server/services/recipeListCosting.ts`

### Modify

- `src/pages/AIStudioPage.tsx`
- `server/routes/ai.ts`
- `server/services/aiRecipeGeneration/generateAiRecipeService.ts`
- `server/services/aiRecipeGeneration/geminiAiRecipeProvider.ts`
- `server/services/aiRecipeGeneration/mockAiRecipeProvider.ts`
- `server/services/aiRecipeGeneration/resolveIngredients.ts`
- `server/services/aiRecipeGeneration/regenerateInstructions.ts`
- `server/services/aiRecipeGeneration/culinarySystemPrompt.ts`
- `server/services/aiRecipeGeneration/validateAiRecipe.ts`
- `shared/schema.ts` (+ new Drizzle SQL under `drizzle/`)
- Recipe UI: Form / DetailView / Card / Manager / tablet views (paths as in repo)

### Add

- Shared image picker / camera / paste component(s)
- Image processing + storage service
- Recipe / visual-reference image routes
- Vitest fixtures (synthetic images + mock multimodal responses)

---

## Proposed data model

See [recipe-image-architecture.md](./recipe-image-architecture.md). Prefer separate **visual_reference** vs **recipe_photograph** records (or one table with `purpose`). Org FKs, indexes on `(organizationId, recipeId)`, cascade/orphan policy documented before migrate.

**Migrations:** prepare only; **do not execute** until approved. Neon-dev currently has **zero** applied migrations — baseline `0000`–`0003` prerequisite for any new tables on Neon.

---

## Storage & cost considerations

- Prefer existing object storage if present; else Vercel Blob **with approval**.
- Cap 5 images/request, 10 MB/original, JPEG/PNG/WebP; resize for AI.
- HEIC: guidance or conversion path.
- Draft ref TTL to control storage spend.
- Review Vercel request body limits → signed direct upload if needed.

---

## Security & tenant isolation

- Org ownership on metadata + key prefix
- Authenticated upload/GET; cross-org deny tests
- EXIF/GPS strip; magic-byte validation
- Untrusted image/OCR content; no secrets to providers
- Rate limits + quotas
- No inventory qty mutation from vision

---

## Subscription entitlements (proposed only)

| Feature | Starter | Pro | AI | Enterprise |
|---------|---------|-----|----|------------|
| Recipe cover photograph | ✓ | ✓ | ✓ | ✓ |
| Image upload | ✓ | ✓ | ✓ | ✓ |
| Mobile camera capture | ✓ | ✓ | ✓ | ✓ |
| Paste screenshot as recipe photo | ✓ | ✓ | ✓ | ✓ |
| Multiple recipe photographs | — | ✓ | ✓ | ✓ |
| Text-based AI generation | — | — | ✓ | ✓ |
| Generate recipe from photograph | — | — | ✓ | ✓ |
| Extract recipe from screenshot | — | — | ✓ | ✓ |
| Extract handwritten recipe | — | — | ✓ | ✓ |
| AI ingredient recognition | — | — | ✓ | ✓ |
| AI dish concept images | — | — | Limited | Limited |
| Centralised kitchen visual standards | — | — | — | ✓ |

**Do not** change Stripe products/prices/customer entitlements in this phase. Enforce approved limits server-side when implementing.

---

## Dependencies on unmerged / parallel work

| Dependency | Impact |
|------------|--------|
| Costing PR branch content | Required foundation — already here |
| Yield Calculator WIP | Preserve; independent |
| Enterprise / inventory / marketing WIP | Preserve; independent |
| Neon-dev migrate | Optional for Postgres IT; empty until approved |
| `tsc` / CI debt | Release blocker for clean check; unrelated fixes |

---

## Remaining release blockers

1. Selective commit/PR for Phase B/C (await approval — **not committed**).  
2. Optional apply of `0005` draft-ingredient migration (only if first-class rows desired).  
3. Phase **D** storage provider decision + authorisation.  
4. Entitlement split (photography vs AI analysis) vs current `RequirePlan="ai"` Studio.  
5. Optional: Neon baseline migrate; interactive Cream Mustard Chicken costing UI verify.  
6. Pre-existing TypeScript failures in `pnpm run check` (unchanged baseline debt).  
7. Historical `ai-pending-match` ingredient cleanup — manual/ops only after read-only audit.  

---

## Recommended chef workflow (current after B/C)

1. Enter text recipe brief in AI Recipe Studio  
2. Generate structured professional draft  
3. Resolve draft/ambiguous ingredients (link / create / price / remove)  
4. Review & edit culinary instructions; mark safety-verified culinary review  
5. Approve when workflow is `ready_for_approval`  
6. Use in menus, events, production  
7. *(Future D)* Photograph / attach permanent kitchen visuals  

---

## Stop (Phase D.5 gate)

Phase D.3/D.4 complete for review with mocked provider verification. **Do not** implement permanent photo library wiring (D.5), AI concept images (E), Neon migrations, Vercel Blob provisioning, paid AI calls, commits, pushes, or deploys until explicitly approved.
