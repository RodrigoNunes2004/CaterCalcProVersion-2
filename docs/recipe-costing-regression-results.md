# Recipe costing regression results

**Branch:** `fix/p0-recipe-costing-pr` (PR #5)  
**Last verified:** 2026-12-05 (local)

## Commands

| Command | Result |
|---------|--------|
| `pnpm run check` | **PASS** |
| `pnpm test` | **PASS** — 17 files, **75** tests |
| `pnpm run build` | **PASS** |

## Phase A.1 new tests

| File | Coverage |
|------|----------|
| `server/lib/recipeCostComputation.test.ts` | Butter g/kg form case; kg vs g equivalence; 30→120 scaling; partial lines |
| `server/services/recipeListCosting.test.ts` | List summary shape for RecipeCard consumers |
| `server/lib/recipeLineCost.test.ts` | (Phase A) conversion table + rounding |
| `server/services/aiRecipeGeneration.test.ts` | Operational gate incl. approved+partial |

## Key assertions

| Case | Expected |
|------|----------|
| 180 g @ $7.20/kg | line ≈ 1.296; display ≈ 1.30 |
| 0.18 kg @ $7.20/kg | same total as 180 g |
| Scale 30→120 servings | ≈ 4× batch known subtotal |
| Partial + unpriced salt | `costingComplete === false` |
| Approved AI + `aiCostingStatus: partial` | `isAiRecipeOperational === false` |

## CI

`.github/workflows/ci.yml` runs `pnpm run check` and `pnpm test` — all new `server/**/*.test.ts` files are included.

## Manual browser verification (checklist)

*Interactive UI pass requires a logged-in local `pnpm run dev` session. Computation paths below are covered by automated tests; run this checklist before merge if you want end-to-end UI confirmation.*

| Step | Expected |
|------|----------|
| 1. Manual recipe: butter $7.20/kg, 180 g | Form shows **~$1.30** known/total |
| 2. Save | No inventory mutation |
| 3. Recipe library card | Same **known subtotal** |
| 4. Recipe detail | Matches `/api/recipes/:id/calculate` |
| 5. Scale servings | Scaled known subtotal consistent |
| 6. Add to menu | Block if AI draft not approved/costed |
| 7. Event + prep list | Same gate for AI drafts |
| 8. AI recipe, unpriced lines | Subtotal only; approve disabled + 400 on API |
| 9. Inventory counts | Unchanged after generate/approve |

*Screenshots: capture from local dev when executing the checklist above (not committed in this branch).*

## Unrelated / pre-existing

- Chunk size warning on Vite build
- `PrepListGenerator` mock purchase pricing
- npm `verify-deps-before-run` warning during build