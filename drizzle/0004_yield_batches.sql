-- EP/AP yield engineering history (organisation-scoped; independent of inventory/recipes)
CREATE TABLE IF NOT EXISTS "yield_batches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
  "ingredient_name" text NOT NULL,
  "preparation_label" text,
  "batch_date" timestamp DEFAULT now() NOT NULL,
  "yield_source" varchar(20) NOT NULL,
  "purchased_weight_g" numeric(14, 4) NOT NULL,
  "usable_weight_g" numeric(14, 4) NOT NULL,
  "yield_percent" numeric(8, 4) NOT NULL,
  "loss_percent" numeric(8, 4) NOT NULL,
  "purchase_cost" numeric(12, 4) NOT NULL,
  "currency" varchar(8) NOT NULL DEFAULT 'NZD',
  "cost_per_usable_kg" numeric(12, 6),
  "portion_size_grams" numeric(10, 2),
  "portion_cost" numeric(12, 6),
  "input_json" text NOT NULL DEFAULT '{}',
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
