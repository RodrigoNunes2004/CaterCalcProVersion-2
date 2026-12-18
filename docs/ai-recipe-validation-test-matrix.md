# AI Recipe Studio — validation & regression test matrix

**Status:** Updated after Phase B/C implementation (2026-12-07)  
**CI:** Reuse existing pnpm GitHub Actions; do not weaken TypeScript checking.

### Latest automated runs (isolated)

#### Test-count discrepancy (74 vs 99 vs 111)

| Report | Cause |
|--------|--------|
| **74** | Phase B/C verification ran while Yield/Enterprise **untracked test files were stashed** — fewer files collected |
| **~99** | Intermediate / partial WIP set depending on which untracked tests were present |
| **111** | Full working tree including Yield + enterprise extension tests (`pnpm test` → 21 files / 111 tests, 2026-12-07) |

No tests were removed and CI was not weakened.

#### Phase D.1/D.2 additions

- `server/services/recipeImages/imageValidation.test.ts`
- `server/services/recipeImages/recipeImageService.test.ts`
- `server/services/recipeImages/cameraInputConfig.test.ts`

#### Latest counts (2026-12-07 post D.1/D.2)

- `pnpm test`: **24 files / 129 tests passed**
- Phase A butter offline: `node scripts/verify-phase-a-butter-cost.mjs` → `VERIFY_OK … 1.296`
- `pnpm run build`: **passed** (after clearing stuck `dist/`)
- `pnpm run check`: still fails on pre-existing debt; **no remaining errors** in Phase D recipe-image files after typing fixes
- Unauthenticated upload → **401** (tenant/auth gate smoke)
- Browser `/ai-studio` on isolated server redirected to billing (`requiredPlan=ai`) — full Cream Mustard Chicken UI pass needs AI-plan fixture login (not completed this session)

#### Migration `0005` assessment

`drizzle/0005_ai_recipe_draft_ingredients.sql` remains **optional**. Phase B persists drafts in `ai_prompt` JSON successfully. Keep the file for a future first-class `recipe_ingredients` draft column path; **do not execute or delete** without approval. Journal currently includes `0004_yield_batches` only; `0005`/`0006` are prepared SQL artefacts pending Neon approval.

---

## A. Costing regressions (existing — keep green)

| Case | Expected |
|------|----------|
| 180 g @ NZ$7.20/kg | NZ$1.296 before display rounding |
| 350 g @ NZ$8.70/kg | NZ$3.045 |
| 90 g @ NZ$7.40/kg | NZ$0.666 |
| 1.8 L @ NZ$3.60/L | NZ$6.48 |
| 750 g @ NZ$3.50/kg | NZ$2.625 |
| Missing ingredient prices | Incomplete costing; known subtotal only |
| Incompatible units | Incomplete / conversion failure surfaced |
| Manual recipe costing | Unchanged shared engine |

**Locations:** `server/lib/recipeLineCost*.ts`, `recipeCostComputation*`, `measurementUnits*`, related Vitest suites.

Cream Mustard Chicken (30 servings) display NZ$1,296 / NZ$43.20 was a **pre-fix unit-conversion defect**; Phase A/A.1 tests encode the butter case. Re-run suite before release; do not re-implement costing.

---

## B. Image functionality (proposed)

| Test | Notes |
|------|--------|
| Valid JPEG/PNG/WebP upload | Happy path |
| Unsupported type rejection | e.g. PDF, SVG if disallowed |
| MIME vs magic-byte mismatch | Fail closed |
| Oversized file (>10 MB) | Reject |
| Oversized decoded image | Protect memory |
| Max images per request (5) | Reject 6th |
| Clipboard paste attach | Synthetic clipboard fixture |
| Camera input `capture` attr / config | Unit/DOM |
| Capture cancellation | No orphan metadata |
| Replace / delete image | Storage + DB |
| Upload retry | Idempotent keys |
| EXIF/GPS stripped | Assert metadata gone |
| Cross-org GET | 403/404 |
| Orphan cleanup job | Expired drafts |

Fixtures: synthetic images only — **no customer photos**.

---

## C. AI functionality (proposed)

| Test | Notes |
|------|--------|
| Text-only generation | Existing path + mock provider |
| Image-only brief | Servings/ops params still required |
| Combined text + images | |
| Multiple references | |
| Screenshot extract mode | Flag unreadable |
| Handwritten extract | Ambiguity warnings |
| Unreadable image | No fabricated recipe |
| Uncertain ingredient IDs | Draft candidates |
| Malicious text in image | Does not bypass approval / secrets |
| Structured schema validation | |
| Provider timeout | Controlled error |
| Mock provider deterministic | CI only |
| No silent fallback inventing recipes | |

**Do not** call paid AI in CI.

---

## D. Culinary & operational (proposed + existing)

| Test | Notes |
|------|--------|
| Instruction persistence | Stages / flattened text |
| Independent instruction regen | Ingredients/prices/photos unchanged unless proposed |
| Chef review / approve | Server-side |
| Financial integrity gate | `verifyRecipeCostingIntegrity` |
| Ingredient match / duplicates | Prefer link over create |
| No inventory qty mutation | Generation + vision |
| Photography ≠ costing | Upload/delete independent |
| Manual recipe workflows | Regression |

---

## E. Environment isolation

- PGLite verify DB or authorised Neon-dev only  
- Never production fallback  
- Stripe / Xero / email / SMS / paid AI / unauthorised Blob writes disabled or mocked  
- Preserve `./dev.db`  

---

## F. CI expectations

- Existing `pnpm` workflow continues  
- New suites under Vitest with mock provider  
- `tsc` failures elsewhere remain **release blockers** until fixed separately — do not weaken checks for multimodal  

---

## G. Phase D.3 / D.4 multimodal (mock)

| Area | Cases |
|------|--------|
| Provider | text_only; single/multi image modes; MIME/inlineData construction; timeout/rejection contract; malformed JSON; no silent multimodal fallback |
| Image security | cross-org; expired; deleted; invalid id; remote URL rejection; max attachments; payload limits; prompt-injection captions |
| Extraction | screenshot/print/handwritten mocks; multi-page; missing qty/units/yield; unreadable; editable review; confirmed conversion |
| Culinary/costing | Phase B/A/C gates; butter 180 g @ $7.20/kg → 1.296; no inventory mutation |
| Auth | unauthenticated; starter restricted; AI/enterprise allowed; org isolation |
