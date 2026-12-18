-- Phase D.1 prepared migration — DO NOT execute against Neon without separate approval.
-- Binary image bytes are NOT stored in PostgreSQL; only metadata + storage keys.

CREATE TABLE IF NOT EXISTS "recipe_images" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "recipe_id" uuid,
  "draft_id" varchar(80),
  "generation_session_id" varchar(80),
  "storage_key" text NOT NULL,
  "thumbnail_storage_key" text,
  "mime_type" varchar(80) NOT NULL,
  "size_bytes" integer NOT NULL,
  "width" integer,
  "height" integer,
  "source" varchar(30) NOT NULL,
  "purpose" varchar(40) NOT NULL DEFAULT 'visual_reference',
  "analysis_intent" varchar(40) DEFAULT 'unspecified',
  "category" varchar(40) DEFAULT 'other',
  "caption" text,
  "alt_text" text,
  "original_filename" text,
  "content_hash" varchar(64),
  "is_primary" boolean DEFAULT false,
  "sort_order" integer DEFAULT 0,
  "analysis_status" varchar(30) DEFAULT 'not_analysed',
  "created_by" uuid,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  "expires_at" timestamp
);

DO $$ BEGIN
  ALTER TABLE "recipe_images"
    ADD CONSTRAINT "recipe_images_organization_id_organizations_id_fk"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE cascade;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "recipe_images"
    ADD CONSTRAINT "recipe_images_recipe_id_recipes_id_fk"
    FOREIGN KEY ("recipe_id") REFERENCES "recipes"("id") ON DELETE cascade;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "recipe_images_org_idx" ON "recipe_images" ("organization_id");
CREATE INDEX IF NOT EXISTS "recipe_images_recipe_idx" ON "recipe_images" ("recipe_id");
CREATE INDEX IF NOT EXISTS "recipe_images_draft_idx" ON "recipe_images" ("organization_id", "draft_id");
CREATE INDEX IF NOT EXISTS "recipe_images_expires_idx" ON "recipe_images" ("expires_at");
