# Deferred migration `0005_ai_recipe_draft_ingredients`

## Why deferred

Prepared SQL would:

- Make `recipe_ingredients.ingredient_id` nullable
- Add draft columns: `draft_name`, `match_status`, `price_status`, `line_key`
- Add supporting indexes

Phase B/C AI recipe drafting already persists unresolved ingredient candidates inside `recipes.ai_prompt` (`ingredientResolution.lines`) and only writes normalised `recipe_ingredients` rows when an ingredient is linked/created. First-class draft rows are therefore **not required** by shipping AI Studio behaviour.

The SQL was moved to `drizzle/deferred/` and **removed from** `drizzle/meta/_journal.json` so `drizzle-kit migrate` (Neon/production) and PGLite journal apply never run it accidentally. Active chain is `0000`–`0004`, then `0006` (Yield as `0004`; recipe images as `0006`).

## Required by existing features?

| Feature | Needs deferred 0005? |
|---------|----------------------|
| Recipe costing / menus / events | No |
| Culinary AI Studio draft flow | No — uses `ai_prompt` JSON |
| Yield batches (`0004`) | No |
| Recipe images (`0006`) | No |

`shared/schema.ts` does **not** model nullable `ingredientId` or the draft columns on `recipe_ingredients`. Applying deferred SQL without a matching schema/code change would diverge DB from the app.

## Deployment handling

1. **Do not** copy deferred SQL into the active `drizzle/` journal for Neon migrate or production.
2. Run only journaled migrations (`0000`–`0004`, `0006`).
3. When first-class draft rows are approved: generate a **new** chronological migration (new tag — do not revive tag `0005` if any environment skipped it), update `shared/schema.ts` in the same change set, then migrate.

## Isolated DB verification (local)

On a fresh PGLite dir after journal apply:

- `__drizzle_migrations` hashes match active journal tags only (no `0005_…`)
- `recipe_ingredients.ingredient_id` remains NOT NULL
- Columns `draft_name` / `match_status` / `price_status` / `line_key` are absent on `recipe_ingredients`

Verification script: `server/scripts/verify-deferred-0005-pglite.mjs`
