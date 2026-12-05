# Recipe costing integrity fix (Phase A + A.1)

## Confirmed root cause

`storage.calculateRecipeCosts` previously multiplied recipe line quantity by `ingredients.costPerUnit` without converting to the ingredient pricing unit (`defaultUnit`). Example: **180 g × $7.20/kg → $1,296** instead of **~$1.30**.

## Phase A (core)

- Shared `computeIngredientLineCost` / `recipeLineCost.ts`
- Refactored `calculateRecipeCosts` and event inventory overlay
- AI approval + menu gates with live `verifyRecipeCostingIntegrity`
- Studio, detail, and Cost Calculator incomplete-cost UX

## Phase A.1 (downstream consistency)

### Recipe library list API

`GET /api/recipes` now attaches **authoritative costing summaries** via `enrichRecipeListWithCosting`:

- **One batch query** for ingredient lines on the current page (`batchLoadRecipeIngredientLines`)
- **In-memory** `computeRecipeCostsFromIngredientLines` for most recipes
- **Full** `calculateRecipeCosts` only when a recipe has **sub-recipes** (avoids wrong totals, limits extra work)

Returned fields per recipe: `totalCost`, `knownSubtotal`, `costPerServing`, `costingComplete`, `costingStatus`, priced/unpriced/conversion counts.

### UI

- **RecipeManager** grid shows known subtotal / complete total (not raw DB fields)
- **RecipeCard** uses `knownSubtotal`, honours `costingComplete`
- **RecipeForm** separates **recipe unit** vs **pricing unit** (e.g. 180 **g** at $7.20/**kg**)
- **GuestScaler** / **CostCalculator** handle `costPerServing: null`

### Operational gates (server)

| Entry point | Enforcement |
|-------------|-------------|
| Menus create/update | `assertAiRecipeOperationalWithCosting` + live integrity |
| Events add recipe | `assertRecipeEligibleForOperations` |
| Prep list generate | `assertRecipeEligibleForOperations` per menu recipe |
| AI approve | `verifyRecipeCostingIntegrity` |

Manual recipes are not blocked by AI approval rules; AI drafts must be approved **and** fully costed.

### Shared architecture

```
measurementUnits.ts
    → recipeLineCost.ts (line math)
    → recipeCostComputation.ts (recipe batch)
    → storage.calculateRecipeCosts (+ sub-recipes)
    → recipeListCosting.ts (list enrichment)
    → pricingEngine / menus / events / UI
```

Pricing basis: `ingredients.costPerUnit` is **per `ingredients.defaultUnit`**.

## Before / after (butter)

| Surface | Before | After |
|---------|--------|-------|
| List / card | Often missing or wrong | $1.30 known subtotal, complete when all lines priced |
| RecipeForm | 180×7.20 = $1,296 | $1.296 → **$1.30** display |
| Partial AI draft | $1,296 headline | Known subtotal only; approve blocked |

## Performance

- List page: **1 ingredient batch query** + O(n) pure math per recipe (no per-recipe ingredient DB round-trips)
- Sub-recipe recipes: up to one full `calculateRecipeCosts` each (typically few)

## Remaining risks (documented, out of A.1 scope)

| Consumer | Finding |
|----------|---------|
| `PrepListGenerator.tsx` | Purchase export still uses **mock $2.50/unit** (not recipe engine) |
| `HomePage.tsx` | Placeholder `totalCost = 0` on recipe list |
| `MenuManager.tsx` | Displays server menu totals; partial menu sums **known subtotals** (may understate until all recipes complete) |
| Analytics / Xero CSV | Event snapshots **immutable** — see historical impact doc |
| Enterprise PO/invoice lines | Independent of recipe costing |

## Proposed commit message

```
fix(costing): measurement-aware recipe totals across library, form, and gates

Convert recipe quantities to ingredient pricing units in the shared costing
engine; enrich recipe list API without per-row ingredient queries; align
RecipeForm/Card/Manager with known subtotals; block operational use of
incomplete AI costing on menus, events, and prep lists.
```

## Proposed PR description

**Summary**

- Fixes g/kg and ml/L costing for manual and AI recipes via shared helpers.
- Recipe library returns authoritative costing on `GET /api/recipes`.
- Recipe form distinguishes recipe unit vs pricing unit.
- Server-side blocks for incomplete AI costing on menus, events, prep lists, and approval.

**Test plan**

- `pnpm run check && pnpm test && pnpm run build`
- Manual: butter 180 g @ $7.20/kg through form → library → detail → scale → menu → event
- AI draft with unpriced lines: subtotal only, approval rejected

**Out of scope**

Phase B–D (matching, dual approval, photography). Prep list mock purchase costs unchanged.