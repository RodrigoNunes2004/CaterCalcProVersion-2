# Phase B — Ingredient matching & draft policy

**Date:** 2026-12-07  
**Branch:** `fix/p0-recipe-costing-pr`  
**Status:** Implemented (not committed)

---

## Root cause

`resolveRecipeIngredientsForOrg` previously called `storage.createIngredient` with `costPerUnit: "0"` and `category: "ai-pending-match"` whenever no inventory match was found. That created permanent org ingredients from AI suggestions and made missing prices look like $0 costs.

## Implementation

### Matching behaviour

| Outcome | Behaviour |
|---------|-----------|
| Exact / normalised exact match (single) | Bind `ingredientId` if same `organizationId` |
| Multiple exact matches or partial-only hits | `needs_review` — **no silent bind** |
| No hits | `draft_unmatched` candidate |
| Matched, `costPerUnit === 0`, no explicit-zero marker | `missing_price` |
| Matched with `category`/`supplier` explicit-zero marker | `verified` + `priceStatus: explicit_zero` |
| Matched, recipe unit vs price unit incompatible | `incompatible_units` |

**Never** auto-creates ingredients, inventory rows, stock quantities, or prices.

### Draft persistence strategy (no migration required for B/C)

Draft and resolution state is stored in `recipes.ai_prompt` JSON:

```json
{
  "ingredientResolution": {
    "lines": [{ "lineKey", "ingredientName", "quantity", "unit", "matchStatus", "ingredientId", "suggestedMatches", "priceStatus", "persistToRecipe", ... }],
    "updatedAt": "ISO"
  }
}
```

Only lines with `persistToRecipe` + `ingredientId` are written to `recipe_ingredients`.

### Prepared migration (not executed)

`drizzle/0005_ai_recipe_draft_ingredients.sql` — optional nullable `ingredient_id` + draft columns for first-class rows. **Do not apply** until approved. Neon-dev remains empty / unmigrated.

### Chef actions (API)

Under `/api/ai` (AI plan gated):

- `POST .../ingredients/:lineKey/link`
- `POST .../ingredients/:lineKey/create` (explicit; $0 requires `explicitZeroCost`)
- `POST .../ingredients/:lineKey/set-price`
- `POST .../ingredients/:lineKey/correct-unit`
- `POST .../ingredients/:lineKey/replace`
- `DELETE .../ingredients/:lineKey`
- `GET /ingredient-search?q=`
- `GET /recipes/:id/review`

Each successful action recalculates costing via existing `calculateRecipeCost` / Phase A engine.

### Historical impact assessment (read-only)

Previous AI runs may have created ingredients with:

- `category = 'ai-pending-match'`
- `cost_per_unit = 0`

**Do not auto-delete or merge.** Suggested read-only audit SQL (run only on authorised non-production DB after migrate):

```sql
SELECT organization_id, id, name, default_unit, cost_per_unit, category, created_at
FROM ingredients
WHERE category ILIKE '%ai-pending-match%'
ORDER BY created_at DESC;
```

Neon development currently has **no tables**, so impact there is **zero**. Production impact was **not queried** (safety constraint).

### Files

- `server/services/aiRecipeGeneration/resolveIngredients.ts`
- `server/services/aiRecipeGeneration/resolveIngredients.test.ts`
- `server/services/aiRecipeGeneration/ingredientResolutionService.ts`
- `server/services/aiRecipeGeneration/aiRecipeMetadata.ts`
- `server/services/aiRecipeGeneration/generateAiRecipeService.ts`
- `server/routes/ai.ts`
- `src/pages/AIStudioPage.tsx`
- `drizzle/0005_ai_recipe_draft_ingredients.sql` (prepared only)
