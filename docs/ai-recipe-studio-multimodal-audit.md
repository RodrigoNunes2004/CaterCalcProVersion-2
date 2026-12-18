# AI Recipe Studio — Multimodal, Culinary Intelligence & Photography Audit

**Date:** 2026-12-07  
**Branch / HEAD:** `fix/p0-recipe-costing-pr` @ `129f3ea` (+ dirty local WIP; Yield/Enterprise/inventory/marketing preserved, not in scope here)  
**Mode:** Investigation and planning only — **no implementation, migrations, paid AI, commit, or deploy**

---

## 1. Objective (audit scope)

Assess upgrading AI Recipe Studio into a multimodal culinary intelligence platform (text + images + camera + permanent recipe photography) while **reusing** Phase A/A.1 costing and existing AI generate/approve gates.

---

## 2. Current project state

| Area | Status |
|------|--------|
| AI Studio text brief → generate → cost → approve | **Implemented** (`AIStudioPage`, `/api/ai/*`) |
| Phase A / A.1 measurement-aware costing | **Present on this branch** (unit tests assert 180 g @ $7.20/kg → 1.296) |
| Multimodal / camera / clipboard paste | **Not implemented** |
| Permanent recipe photography UI/API | **Not implemented** (schema stubs only) |
| Neon development DB | Connected (`ep-dark-mouse-a7ko8gt8`); **empty schema** — migrations not applied ([neon-development-database-audit.md](./neon-development-database-audit.md)) |
| `pnpm run check` | Known **pre-existing** TS failures outside Yield-only paths |
| Production / unmerged assumptions | Do **not** assume multimodal or Yield Neon migrate are live |

### Module locations (verified)

| Module | Path |
|--------|------|
| Studio UI | `src/pages/AIStudioPage.tsx` |
| AI routes | `server/routes/ai.ts` |
| Generation pipeline | `server/services/aiRecipeGeneration/*` |
| Measurement / line cost | `server/lib/measurementUnits.ts`, `recipeLineCost.ts`, `recipeCostComputation.ts` |
| Integrity / ops | `server/lib/recipeCostingIntegrity.ts`, `aiRecipeOperational.ts` |
| List costing | `server/services/recipeListCosting.ts` |

---

## 3. P0 — Existing workflow assessment

### Flow (today)

1. Chef fills **text-only** brief on `/ai-studio` (`RequirePlan requiredPlan="ai"`).
2. `POST /api/ai/generate-recipe` → `generateProfessionalAiRecipe`.
3. Provider: Gemini text JSON **or** mock (`AI_RECIPE_PROVIDER`).
4. Culinary Zod + `validateAiRecipeCulinaryOutput`.
5. `resolveRecipeIngredientsForOrg` → match or **create** unpriced ingredient.
6. Persist recipe (`isAIGenerated`, `aiApprovalStatus: draft`, staged instructions flattened to `instructions`).
7. App-side `calculateRecipeCost` (never trusts model prices).
8. Chef approves via `POST /api/ai/recipes/:id/approve` (integrity gate).
9. Menus/events/prep blocked until approved + costing complete (`assertAiRecipeOperationalWithCosting`).

### Reuse vs modify

| Capability | Reuse | Modify / add |
|------------|-------|----------------|
| Brief fields, generate/approve APIs | Yes | Extend request schema for images/modes |
| Costing engine | **Yes — do not replace** | Surface chef actions for unpriced/ambiguous |
| Ingredient resolve | Partial | Stop/limit permanent auto-create; draft candidates |
| Instruction stages + regen API | Yes | Studio UI for edit/regen; richer stage metadata |
| Supplier AI `inlineData` image path | Pattern only | Recipe-specific vision + storage |
| Plan gate `requirePlan("ai")` | Yes | Split photography (non-AI) vs analysis (AI) entitlements later |

### Frontend gaps

- No Visual References / camera / paste.
- No call to `POST /api/ai/recipes/:id/regenerate-instructions` (API exists).
- No in-page ingredient match editor or instruction editor before approve.

### CI

`.github/workflows/ci.yml` runs `pnpm run check` and `pnpm test`. Vitest forces `AI_RECIPE_PROVIDER=mock`. Do not weaken TS/CI.

---

## 4. P0 — Costing regression assessment

### Phase A / A.1 on intended branch

**Confirmed present** on `fix/p0-recipe-costing-pr`:

| Assertion | Location |
|-----------|----------|
| 180 g @ NZ$7.20/kg → **1.296** | `server/lib/recipeLineCost.test.ts`, `recipeCostComputation.test.ts` |
| Display round ≈ **1.30** | `roundMoney2(1.296) === 1.3` |
| Scale 30→120 → 4× | line cost tests |
| Partial / unpriced → incomplete | costing + AI generation tests |
| Approved AI + partial costing → not operational | `aiRecipeGeneration.test.ts` |

Historical UI bug (NZ$1,296 / NZ$43.20 for 30 servings) matches **failed g↔kg conversion** (treating grams as kg-scale). Fix lives in `computeIngredientLineCost` + shared `measurementUnits` — **do not re-implement**.

### Remaining defects / gaps (exact)

| Issue | Where | Notes |
|-------|--------|------|
| Auto-create permanent ingredients at `$0` | `resolveIngredients.ts` → `storage.createIngredient` | Conflicts with “draft candidates only / no auto inventory from AI/images” |
| Match quality | same file | Substring / single-hit heuristics → `ambiguous` but still binds |
| Unpriced UX actions incomplete | `AIStudioPage.tsx` | Shows status; no “link existing / set price / fix unit” flows |
| Manual browser Cream Mustard Chicken E2E | docs checklist | Automated math green; interactive UI pass still optional before merge |
| `pnpm run check` failures | enterprise/AI/payments TS debt | Blocks clean CI check until fixed elsewhere |

---

## 5. P0 — Ingredient matching and pricing

### Why lines show unpriced

1. No org match → **new** ingredient with `costPerUnit: "0"`, `category: "ai-pending-match"` → `created_unpriced`.
2. Match found but `costPerUnit <= 0` → priced=false.
3. Conversion failure (`incompatible_units`, etc.) → line cost null even if price exists.
4. Inventory is **read** for name prioritisation only — **stock quantities are not mutated** on generate/approve (correct).

### Proposed chef actions (not implemented)

- Link existing ingredient  
- Review ambiguous match  
- Set missing price  
- Correct measurement / price unit  
- Review line cost  

### Policy alignment

Product rule: **do not auto-create permanent inventory from image recognition**. Current text pipeline **does** create ingredients — treat as **P0 correction** before multimodal shipping.

---

## 6. P0 — Professional culinary instructions

| Aspect | Today |
|--------|--------|
| Model output | `instructionStages[{ title, steps[] }]` (min 2) |
| Prompt | `culinarySystemPrompt.ts` — mise/prep/cook/finish/service |
| Persistence | Flattened markdown string in `recipes.instructions`; stages also in `aiPrompt` JSON |
| Regeneration | `regenerateRecipeInstructions` — resets approval to draft; should not silently change ingredients (verify on implement) |
| Studio edit UI | Missing |
| Allergen certainty | Fields exist; not strongly typed as confirmed vs possible |
| Food safety claims | Prompt asks for checkpoints; **no compliance certification** — chef verification required |

---

## 7. P1 — Multimodal recipe brief interface

**Not implemented.** `AIStudioPage.tsx` is text-brief only.

Proposed UI (from product mockups): **Visual References** above name/description — Upload / Take photo / Paste / drag-drop; thumbnails; purpose radios; preserve text-only; allow image-only with servings + ops params.

Details: [mobile-camera-integration-plan.md](./mobile-camera-integration-plan.md).

---

## 8. P1 — Image analysis modes

| Mode | Intent | Guardrails |
|------|--------|------------|
| A Dish inspiration | Propose catering recipe from finished dish photo | Visible vs inferred; no “original recipe recovered” claim |
| B Extract recipe | Screenshot / print / handwritten | Flag unreadable; no silent invented quantities |
| C Available ingredients | Identify mise → suggest recipes | Uncertain until confirmed; no auto inventory/stock |
| D Plating reference | Presentation / portioning / service | Do not change ingredients or costing solely from plating image |

---

## 9. P1 — AI provider image capability

| Item | Finding |
|------|---------|
| Default model | `GEMINI_RECIPE_MODEL` or `gemini-4-hydrogen` |
| Current call shape | Text-only `parts: [{ text }]` in `geminiAiRecipeProvider.ts` |
| Structured output | JSON parse + Zod `aiRecipeModelOutputSchema` |
| Mock | `mockAiRecipeProvider` — forced in test / optional in dev |
| Image precedent in repo | `server/services/aiSupplierPriceListService.ts` uses Gemini `inlineData` for price-list OCR |
| Multimodal for recipes | **Not wired** |

**Assessment (docs only — no paid API calls):** Default model id `gemini-4-hydrogen` appears on Google’s image-understanding capability list (JPEG/PNG/WebP/**HEIC/HEIF**; high per-prompt image caps; inline size limits apply). The **configured recipe path does not send images today** (text parts only). Extend the existing provider abstraction (do **not** replace without approval). Reuse `inlineData` pattern from supplier OCR; prefer structured JSON config where supported. Still enforce app-side Zod. Document operational limits, latency, and cost at implementation time. Cap product UX at ≤5 images / 10 MB regardless of provider headroom. CI must keep deterministic mock multimodal fixtures.

Treat OCR/image-derived text as **untrusted** (no override of system rules, secrets, tools, or approval).

Architecture: [ai-culinary-intelligence-architecture.md](./ai-culinary-intelligence-architecture.md).

---

## 10–11. P1 — Storage & permanent photography

| Finding | Detail |
|---------|--------|
| Object storage for recipes | Not found in app code |
| `@vercel/blob` / similar | Not used for recipe media |
| Schema stubs | `recipes.recipeImageUrl`, `recipeImageSource`, related fields — **unused** by Studio |
| Base64 in Postgres | Must not be used for originals |

Propose org-scoped object storage + Postgres metadata; temporary AI refs ≠ permanent photos; explicit **Save as recipe photo**. Full design: [recipe-image-architecture.md](./recipe-image-architecture.md).

---

## 12. P1 — Proposed data model

Separate (or purpose-discriminated) records for visual references vs recipe photographs: `organizationId`, optional `recipeId` / draft session id, `storageKey`, MIME/size/dims, `source`, `purpose`, `category`, caption/alt, `isPrimary`, `sortOrder`, audit fields. Prepare Drizzle migrations after approval; **do not execute now**. Neon-dev has **no** migrations applied yet.

---

## 13. P1 — Review & approval

Today: draft → approve with costing integrity; operational assert. Gaps: no visual refs in review UI; no ingredient link/price editors; regenerate-instructions API exists but Studio does not call it.

Target states: AI draft / image analysis done / culinary review pending|complete / costing incomplete / fully approved. Photography **not** mandatory for approval. Preserve manual recipe behaviour.

---

## 14. P2 — AI dish concept images

Plan only — explicit action, labelled concept, replaceable by real photo, usage-limited. **No implementation or paid generation** until separate approval.

---

## 15. Proposed entitlements (not Stripe changes)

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

Backend must enforce when built; **do not** modify Stripe products/prices/customer entitlements in this stage. Basic photography should **not** require an AI plan.

---

## 16–17. Responsive UX & tests

Preserve Ember Orange `#F56A3F`, dark mode, large touch targets, no horizontal overflow, reserved preview space. Test matrix: [ai-recipe-validation-test-matrix.md](./ai-recipe-validation-test-matrix.md). Reuse pnpm GHA; do not weaken `tsc`.

---

## 18. Database / environment safety

| Rule | Status |
|------|--------|
| Isolated PGLite or Neon **development** only | Neon-dev empty; PGLite verify DB used for Yield |
| No production fallback | Required |
| No `./dev.db` wipe | Required |
| No paid AI in this audit | Observed |
| Preserve unrelated WIP | Yield / Enterprise / inventory / marketing untouched by this doc pass |

---

## Proposed APIs & file list

See roadmap for endpoint table and exact file list: [ai-recipe-studio-implementation-roadmap.md](./ai-recipe-studio-implementation-roadmap.md).

**Reusable:** costing libs, AI generate/approve/regenerate pipeline, plan gate pattern, supplier `inlineData` precedent.  
**Must not duplicate:** costing engine.

---

## 19. Deliverables index

1. This file — multimodal / P0 audit  
2. [ai-culinary-intelligence-architecture.md](./ai-culinary-intelligence-architecture.md)  
3. [recipe-image-architecture.md](./recipe-image-architecture.md)  
4. [mobile-camera-integration-plan.md](./mobile-camera-integration-plan.md)  
5. [ai-recipe-validation-test-matrix.md](./ai-recipe-validation-test-matrix.md)  
6. [ai-recipe-studio-implementation-roadmap.md](./ai-recipe-studio-implementation-roadmap.md)  

---

## 20. Approval gate

**Stop.** No application code, migrations, Stripe changes, provider replacement, or paid generation until explicit approval.

### Remaining blockers before multimodal build

1. Decide P0 ingredient policy (draft candidates vs current auto-create in `resolveIngredients.ts`).  
2. Neon-dev baseline migrate (separate approval) if Postgres integration tests needed.  
3. Clear `tsc` debt or scope CI.  
4. Approve storage approach (Blob vs existing).  
5. Approve entitlement matrix vs current AI-only Studio gate.  
6. Phase A costing release verification (tests green; optional UI pass).  
