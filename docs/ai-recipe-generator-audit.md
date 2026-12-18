# AI Recipe Generator — Read-only audit (Phase 1)

## Confirmed root cause

The unacceptable **Modern buffet Special** recipe was produced by a **hardcoded stub endpoint**, not a failed Gemini call.

**Evidence:** `server/routes/ai.ts` (prior to upgrade) explicitly:

- Set fixed instructions (`Prepare ingredients` … `Plate and serve`).
- Set `prepTime: 30`, `cookTime: 45` for every request.
- Looped `ingredientsOnHand` and attached **`quantity: "100"`** with `notes: "AI generated placeholder quantity"`.
- Created missing ingredients with **`costPerUnit: "0"`** then ran `calculateRecipeCost` — producing authoritative-looking totals on invalid data.

Comment in file: *"intentionally isolated… can be swapped with a real AI provider later."*

## Workflow map

| Layer | Path | Role |
|--------|------|------|
| Frontend | `src/pages/AIStudioPage.tsx` | POST `/api/ai/generate-recipe` |
| Frontend | `src/components/RecipeDetailView.tsx` | Displays persisted recipe + costing |
| API | `server/routes/ai.ts` | AI plan gate, generate / approve / regenerate-instructions |
| Costing | `server/services/pricingEngine.ts` → `storage.calculateRecipeCosts` | App-side math only |
| Prep deduction | `server/routes/prepLists.ts` | Unrelated to generation; runs on prep **Done** only |
| Other AI | `server/services/aiProposalService.ts`, `aiSupplierPriceListService.ts` | Gemini for proposals / invoice OCR — **not** recipe generator |

## Provider configuration

| Variable | Purpose |
|----------|---------|
| `GEMINI_API_KEY` | Gemini (same as invoice scanner) — **never log value** |
| `AI_RECIPE_PROVIDER` | `gemini` or `mock` (CI uses `mock`) |
| `GEMINI_RECIPE_MODEL` | Optional model id override |

## Plan gating

`server/routes/ai.ts` → `requirePlan("ai")` + `requireBillingAccess`.

## Tests (before upgrade)

No dedicated AI recipe tests. CI: `.github/workflows/ci.yml` runs `pnpm run check` and `pnpm test`.

## Photography / images (audit summary)

- `shared/schema.ts` — no recipe image fields before upgrade (added in migration phase).
- No object storage integration for recipe photos in app code at audit time.
- Landing copy references barcode/stocktake imagery only.

## Security / product risks (pre-upgrade)

1. Placeholder recipes persisted as production records.
2. Zero-cost auto-created ingredients understate risk.
3. No approval gate for menus/events.
4. Misleading cost UI when ingredients unpriced.