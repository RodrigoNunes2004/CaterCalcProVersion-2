# Deferred migrations (not in active journal)

SQL in this folder is **retained for future use** but is **not** executed by `drizzle-kit migrate`.

## `0005_ai_recipe_draft_ingredients.sql`

- **Deferred:** 2026-12-07 (PR #5 migration reconciliation)
- **Reason:** Phase B/C/D persist draft ingredient resolution in `recipes.ai_prompt` (`ingredientResolution`). Normalised nullable `recipe_ingredients` draft columns are not required yet.
- **Do not** re-add this file to `drizzle/meta/_journal.json` under the original tag after other environments may have skipped it.
- **When implementing** first-class draft rows later: generate a **new** chronologically ordered migration (e.g. next free tag after Yield `0007` if landed) and update `shared/schema.ts` in the same change set (`ingredientId` nullability + draft columns).

Yield remains outside this PR (future `0007_yield_batches` — Strategy B).
