-- Phase B prepared migration (NOT EXECUTED in this implementation stage).
-- Purpose: optional first-class draft ingredient lines on recipe_ingredients
-- without requiring a permanent ingredients row.
--
-- Current Phase B/C implementation persists draft candidates in recipes.ai_prompt
-- (ingredientResolution.lines) and only writes recipe_ingredients when linked/created.
-- Apply this migration only after explicit approval (Neon-dev or production).

ALTER TABLE "recipe_ingredients"
  ALTER COLUMN "ingredient_id" DROP NOT NULL;

ALTER TABLE "recipe_ingredients"
  ADD COLUMN IF NOT EXISTS "draft_name" text,
  ADD COLUMN IF NOT EXISTS "match_status" varchar(30),
  ADD COLUMN IF NOT EXISTS "price_status" varchar(30),
  ADD COLUMN IF NOT EXISTS "line_key" varchar(64);

CREATE INDEX IF NOT EXISTS "recipe_ingredients_recipe_match_idx"
  ON "recipe_ingredients" ("recipe_id", "match_status");

CREATE INDEX IF NOT EXISTS "recipe_ingredients_line_key_idx"
  ON "recipe_ingredients" ("line_key");
