# Recipe photography — audit

## Schema

- **Before:** `recipes` had no image columns.
- **After (reserved):** `recipe_image_url`, `recipe_image_source` on `recipes` (+ storage ALTER in `ensureInventoryExtensionTables`).

## UI

- `RecipeDetailView` — no photo upload/cover yet.
- `RecipeManager` / `RecipesPage` — list/grid without thumbnails.
- No Multer/S3/Supabase storage routes for recipe media found.

## Reuse candidates

- Supplier pricing upload patterns (`aiSupplierPriceListService` — base64 to Gemini).
- Static assets under `src/assets/images` for marketing only.

## PDF export

No recipe PDF with embedded photo located in quick audit — verify before Pro “PDF images” feature.

## Subscription gating

Existing `requirePlan("ai")` on `/api/ai/*`. Image generation should reuse AI tier + new usage counter (not implemented).