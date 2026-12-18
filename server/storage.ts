import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { eq, like, ilike, desc, asc, and, or, count, sql, inArray } from "drizzle-orm";
import { randomUUID } from "crypto";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as schema from "../shared/schema.js";
import { ensureAuthTables, ensureOrganizationIdColumns } from "./lib/ensureAuthTables.js";
import { computeIngredientLineCost, roundMoney2 } from "./lib/recipeLineCost.js";
import { computeRecipeCostsFromIngredientLines } from "./lib/recipeCostComputation.js";
import {
  recipes,
  ingredients,
  recipeIngredients,
  recipeSubRecipes,
  events,
  eventRecipes,
  eventCostItems,
  eventQuotes,
  menus,
  menuRecipes,
  organizations,
  inventory,
  eventPayments,
  eventReminders,
  xeroInvoiceExports,
  eventDriverRuns,
  eventDriverRunStops,
  type Recipe,
  type Ingredient,
  type Event,
  type Menu,
  type InsertRecipe,
  type UpdateRecipe,
  type InsertIngredient,
  type UpdateIngredient,
  type InsertEvent,
  type UpdateEvent,
  type InsertMenu,
  type UpdateMenu,
  type InsertInventory,
  type RecipeWithIngredients,
  type EventWithRecipes,
  type MenuWithRecipes,
} from "../shared/schema.js";

export { isRealDatabaseUrl } from "./lib/databaseUrl.js";
import { isRealDatabaseUrl } from "./lib/databaseUrl.js";

// PGLite is used for local storage when DATABASE_URL is not provided or is a placeholder.
// PGLITE_DATA_DIR isolates verification DBs from the default ./dev.db (do not open the same
// directory from a second process while the server is running).
let pgliteClient: import("@electric-sql/pglite").PGlite | null = null;
let db: ReturnType<typeof drizzle>;

function resolvePgliteDataDir(): string {
  const fromEnv = String(process.env.PGLITE_DATA_DIR || "").trim();
  return fromEnv || "./dev.db";
}

const usingRealDatabaseUrl = isRealDatabaseUrl(process.env.DATABASE_URL);

try {
  if (usingRealDatabaseUrl) {
    const sql = neon(process.env.DATABASE_URL!);
    db = drizzle(sql, { schema });
  } else {
    const { PGlite } = await import("@electric-sql/pglite");
    const { drizzle: drizzlePGLite } = await import("drizzle-orm/pglite");
    const dataDir = resolvePgliteDataDir();
    console.log(`[Database] Using PGLite at ${dataDir}`);
    pgliteClient = new PGlite(dataDir);
    db = drizzlePGLite(pgliteClient, { schema }) as unknown as ReturnType<typeof drizzle>;
  }
} catch (err) {
  console.warn("[Database] Primary initialization encountered an issue:", err);
  // Never fall back to PGLite when a real Postgres/Neon URL was configured — that would
  // silently redirect production-like traffic to a local file DB.
  if (usingRealDatabaseUrl) {
    console.error(
      "[Database] Real DATABASE_URL failed; refusing PGLite fallback. Fix the connection or unset DATABASE_URL for local PGLite."
    );
    db = {} as any;
  } else {
    try {
      const { PGlite } = await import("@electric-sql/pglite");
      const { drizzle: drizzlePGLite } = await import("drizzle-orm/pglite");
      const dataDir = resolvePgliteDataDir();
      console.log(`[Database] Fallback PGLite at ${dataDir}`);
      pgliteClient = new PGlite(dataDir);
      db = drizzlePGLite(pgliteClient, { schema }) as unknown as ReturnType<typeof drizzle>;
    } catch (fallbackErr) {
      console.warn("[Database] Fallback PGlite failed:", fallbackErr);
      db = {} as any;
    }
  }
}

export { db };

/** Get PGLite client for raw SQL (development only). */
export function getPgliteClient() {
  return pgliteClient;
}

// Utility functions for data validation and generation
function isValidUUID(uuid: string): boolean {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidRegex.test(uuid);
}

function generateUUID(): string {
  return randomUUID();
}

function normalizeName(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validateEventData(eventData: any): any {
  // Ensure all required fields are present and properly formatted
  const validatedData = {
    name: eventData.name || "Untitled Event",
    description: eventData.description || "",
    eventDate:
      eventData.eventDate instanceof Date
        ? eventData.eventDate
        : new Date(eventData.eventDate),
    venue: eventData.venue || "",
    guestCount: Number(eventData.guestCount) || 0,
    status: eventData.status || "planning",
    budgetPercentage: eventData.budgetPercentage || "0",
    notes: eventData.notes || "",
    createdAt:
      eventData.createdAt instanceof Date ? eventData.createdAt : new Date(),
    updatedAt:
      eventData.updatedAt instanceof Date ? eventData.updatedAt : new Date(),
  };

  // Validate guest count
  if (validatedData.guestCount < 0) {
    validatedData.guestCount = 0;
  }

  // Validate status
  const validStatuses = ["planning", "confirmed", "completed", "cancelled"];
  if (!validStatuses.includes(validatedData.status)) {
    validatedData.status = "planning";
  }

  return validatedData;
}

// Initialize with sample data if database is empty
async function initializeSampleData(retryCount = 0, maxRetries = 3) {
  try {
    console.log(
      `Initializing sample data... (attempt ${retryCount + 1}/${
        maxRetries + 1
      })`
    );

    let devOrg: { id: string } | undefined;
    try {
      [devOrg] = await db.select().from(organizations).where(eq(organizations.name, "Development")).limit(1);
    } catch (err: any) {
      if (err?.message?.includes("organizations") || err?.message?.includes("does not exist")) {
        console.log("Auth tables not migrated yet. Run 'pnpm drizzle-kit push' for Neon/PostgreSQL.");
        return;
      }
      throw err;
    }
    if (!devOrg) {
      console.log("No Development org found, skipping sample data");
      return;
    }
    const orgId = devOrg.id;

    const existingEvents = await db.select().from(events).limit(1);
    const existingMenus = await db.select().from(menus).limit(1);
    const existingRecipes = await db.select().from(recipes).limit(2);

    if (existingEvents.length === 0) {
      console.log("No existing events found, creating sample events...");

      const sampleEventsData = [
        {
          organizationId: orgId,
          name: "Corporate Lunch Meeting",
          description: "Business lunch for 50 executives",
          eventDate: "2024-02-15",
          venue: "Conference Center",
          guestCount: 50,
          status: "confirmed",
          budgetPercentage: "15",
          notes: "Dietary restrictions: 3 vegetarians, 1 gluten-free",
        },
        {
          organizationId: orgId,
          name: "Wedding Reception",
          description: "Elegant wedding dinner for 120 guests",
          eventDate: "2024-03-20",
          venue: "Grand Ballroom",
          guestCount: 120,
          status: "planning",
          budgetPercentage: "25",
          notes: "Formal dinner service, cocktail hour included",
        },
      ];

      for (const eventData of sampleEventsData) {
        try {
          const validatedEvent = { ...validateEventData(eventData), organizationId: orgId };
          console.log(`Creating event: ${validatedEvent.name}`);
          await db.insert(events).values(validatedEvent);
          console.log(`✓ Event '${validatedEvent.name}' created successfully`);
        } catch (eventError) {
          console.error(
            `✗ Failed to create event '${eventData.name}':`,
            eventError
          );
          // Continue with other events even if one fails
        }
      }

      console.log("Sample events created");
    } else {
      console.log("Sample events already exist");
    }

    if (existingMenus.length === 0 && existingRecipes.length >= 2) {
      console.log("Creating sample menus...");
      try {
        const [r1, r2] = existingRecipes;
        const menuResult = await db
          .insert(menus)
          .values({
            organizationId: orgId,
            name: "Corporate Buffet",
            description: "Classic buffet for business events",
            category: "buffet",
            isActive: true,
            totalCost: "0",
            totalRecipes: 2,
            avgPrepTime: 20,
          } as any)
          .returning();
        const menuId = menuResult[0]?.id;
        if (menuId) {
          await db.insert(menuRecipes).values([
            { menuId, recipeId: r1.id, order: 0 },
            { menuId, recipeId: r2.id, order: 1 },
          ] as any);
          console.log("Sample menu 'Corporate Buffet' created");
        }
      } catch (menuError) {
        console.error("Failed to create sample menu:", menuError);
      }
    }
  } catch (error) {
    console.error(
      `Error initializing sample data (attempt ${retryCount + 1}):`,
      error
    );

    // Retry logic for transient errors
    if (retryCount < maxRetries) {
      console.log(`Retrying in 2 seconds... (${retryCount + 1}/${maxRetries})`);
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return initializeSampleData(retryCount + 1, maxRetries);
    } else {
      console.error(
        "Max retries reached. Sample data initialization failed permanently."
      );
      // Don't throw the error - let the app continue without sample data
    }
  }
}

// Safe initialization function that won't crash the app
async function safeInitializeSampleData() {
  try {
    await initializeSampleData();
  } catch (error) {
    console.error(
      "Sample data initialization failed, but app will continue:",
      error
    );
  }
}

// Ensure menus table exists (run migration for PGLite when 0001 not applied)
async function ensureMenusTable() {
  if (isRealDatabaseUrl(process.env.DATABASE_URL)) return; // Neon: use drizzle-kit migrate
  const client = getPgliteClient();
  if (!client) return;

  try {
    await db.select().from(menus).limit(1);
  } catch (err: any) {
    if (err?.message?.includes('relation "menus" does not exist')) {
      console.log("Running menus migration...");
      const migrationSql = `
        CREATE TABLE IF NOT EXISTS "menus" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "name" text NOT NULL,
          "description" text,
          "category" varchar(50) NOT NULL,
          "is_active" boolean DEFAULT true,
          "total_cost" numeric(10, 2) DEFAULT '0',
          "total_recipes" integer DEFAULT 0,
          "avg_prep_time" integer DEFAULT 0,
          "created_at" timestamp DEFAULT now() NOT NULL,
          "updated_at" timestamp DEFAULT now() NOT NULL
        );
        CREATE TABLE IF NOT EXISTS "menu_recipes" (
          "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
          "menu_id" uuid NOT NULL,
          "recipe_id" uuid NOT NULL,
          "order" integer DEFAULT 0,
          "notes" text,
          "created_at" timestamp DEFAULT now() NOT NULL
        );
        DO $$ BEGIN
          ALTER TABLE "menu_recipes" ADD CONSTRAINT "menu_recipes_menu_id_menus_id_fk" FOREIGN KEY ("menu_id") REFERENCES "public"."menus"("id") ON DELETE cascade ON UPDATE no action;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$;
        DO $$ BEGIN
          IF EXISTS (
            SELECT 1 FROM information_schema.tables
            WHERE table_schema = 'public' AND table_name = 'recipes'
          ) THEN
            ALTER TABLE "menu_recipes" ADD CONSTRAINT "menu_recipes_recipe_id_recipes_id_fk" FOREIGN KEY ("recipe_id") REFERENCES "public"."recipes"("id") ON DELETE cascade ON UPDATE no action;
          END IF;
        EXCEPTION WHEN duplicate_object THEN NULL;
        END $$;
      `;
      await client.exec(migrationSql);
      console.log("Menus migration completed");
    }
  }

  // Add menu_id column to events if missing (for event-menu association)
  try {
    await client.exec(`
      DO $$ BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'menu_id'
        ) THEN
          ALTER TABLE "events" ADD COLUMN "menu_id" uuid REFERENCES "menus"("id") ON DELETE SET NULL;
        END IF;
      END $$;
    `);
  } catch (_err) {
    // Ignore - column may already exist
  }
}

// Ensure inventory table exists (both local and production DBs)
async function ensureInventoryTable() {
  console.log("Running inventory migration...");
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "inventory" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "name" text NOT NULL,
      "category" varchar(50) DEFAULT 'General',
      "type" text,
      "location" text DEFAULT 'Storage',
      "current_stock" numeric(10, 4) NOT NULL DEFAULT 0,
      "unit" varchar(20) NOT NULL,
      "price_per_unit" numeric(10, 4) DEFAULT 0,
      "gst_inclusive" boolean DEFAULT false,
      "minimum_stock" numeric(10, 4) DEFAULT 0,
      "supplier" text,
      "expiry_date" timestamp,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "category" varchar(50) DEFAULT 'General';
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "type" text;
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "location" text DEFAULT 'Storage';
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "price_per_unit" numeric(10, 4) DEFAULT 0;
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "gst_inclusive" boolean DEFAULT false;
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "supplier" text;
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "expiry_date" timestamp;
  `);
  await db.execute(sql`
    ALTER TABLE "inventory" ADD COLUMN IF NOT EXISTS "notes" text;
  `);
  console.log("Inventory migration completed");

}

// Persisted prep/purchase workflow tables
async function ensurePrepWorkflowTables() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "prep_lists" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid,
      "event_name" text NOT NULL,
      "guest_count" integer NOT NULL DEFAULT 0,
      "portions_per_person" numeric(10, 2) NOT NULL DEFAULT 1,
      "prep_status" varchar(20) NOT NULL DEFAULT 'in_preparation',
      "purchase_status" varchar(20) NOT NULL DEFAULT 'in_preparation',
      "prep_inventory_applied" boolean NOT NULL DEFAULT false,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "prep_list_items" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "prep_list_id" uuid NOT NULL REFERENCES "prep_lists"("id") ON DELETE cascade,
      "kind" varchar(20) NOT NULL,
      "task" text NOT NULL,
      "ingredient" text NOT NULL,
      "ingredient_id" uuid,
      "quantity" numeric(12, 4) NOT NULL DEFAULT 0,
      "unit" varchar(30) NOT NULL,
      "category" varchar(60) DEFAULT 'other',
      "needed" numeric(12, 4),
      "current_stock" numeric(12, 4),
      "shortfall" numeric(12, 4),
      "is_manual" boolean NOT NULL DEFAULT false,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);
}

// Ensure organization billing columns exist (both local and production DBs)
async function ensureOrganizationBillingColumns() {
  await db.execute(sql`
    ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "stripe_customer_id" text;
  `);
  await db.execute(sql`
    ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "stripe_subscription_id" text;
  `);
  await db.execute(sql`
    ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "stripe_price_id" text;
  `);
  await db.execute(sql`
    ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "billing_email" text;
  `);
  await db.execute(sql`
    ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "subscription_current_period_end" timestamp;
  `);
  await db.execute(sql`
    ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "plan_tier" varchar(20) DEFAULT 'starter';
  `);
  await db.execute(sql`
    UPDATE "organizations"
    SET "plan_tier" = COALESCE("plan_tier", CASE WHEN "plan" = 'pro' THEN 'pro' ELSE 'starter' END);
  `);
}

// Non-breaking schema extensions for analytics + AI-compatible recipe metadata
async function ensureAdvancedFeatureTables() {
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_snapshots" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "total_cost" numeric(12, 2) NOT NULL DEFAULT 0,
      "target_price" numeric(12, 2) NOT NULL DEFAULT 0,
      "profit" numeric(12, 2) NOT NULL DEFAULT 0,
      "profit_margin" numeric(7, 2) NOT NULL DEFAULT 0,
      "guest_count" integer NOT NULL DEFAULT 0,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "inventory_transactions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "inventory_id" uuid NOT NULL REFERENCES "inventory"("id") ON DELETE cascade,
      "quantity_change" numeric(12, 4) NOT NULL,
      "reason" varchar(40) NOT NULL,
      "reference_id" uuid,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "is_ai_generated" boolean DEFAULT false;
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "ai_prompt" text;
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "passive_prep_time" integer;
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "ai_approval_status" varchar(20) DEFAULT 'approved';
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "ai_costing_status" varchar(20) DEFAULT 'complete';
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "cuisine" varchar(80);
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "service_style" varchar(80);
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "recipe_image_url" text;
  `);
  await db.execute(sql`
    ALTER TABLE "recipes" ADD COLUMN IF NOT EXISTS "recipe_image_source" varchar(30);
  `);
}

// Additive schema extensions for payments, quotes, Xero exports and driver runs.
async function ensureOperationalExtensionTables() {
  await db.execute(sql`
    ALTER TABLE "ingredients" ADD COLUMN IF NOT EXISTS "supplier" text;
  `);
  await db.execute(sql`
    ALTER TABLE "ingredients" ADD COLUMN IF NOT EXISTS "pack_size" numeric(10, 4);
  `);
  await db.execute(sql`
    ALTER TABLE "ingredients" ADD COLUMN IF NOT EXISTS "pack_unit" varchar(20);
  `);
  await db.execute(sql`
    ALTER TABLE "ingredients" ADD COLUMN IF NOT EXISTS "last_price_date" timestamp;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_cost_items" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "category" varchar(30) NOT NULL,
      "name" text NOT NULL,
      "description" text,
      "quantity" numeric(10, 2) NOT NULL DEFAULT '1',
      "unit" varchar(30) NOT NULL DEFAULT 'unit',
      "internal_unit_cost" numeric(10, 2) NOT NULL DEFAULT '0',
      "pricing_mode" varchar(20) NOT NULL DEFAULT 'custom',
      "client_unit_price" numeric(10, 2) NOT NULL DEFAULT '0',
      "show_on_quote" boolean NOT NULL DEFAULT true,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_quotes" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "quote_number" varchar(40) NOT NULL,
      "version" integer NOT NULL DEFAULT 1,
      "status" varchar(20) NOT NULL DEFAULT 'issued',
      "parent_quote_id" uuid,
      "superseded_by_quote_id" uuid,
      "superseded_at" timestamp,
      "revision_reason" text,
      "share_token" text,
      "share_token_expires_at" timestamp,
      "share_token_revoked_at" timestamp,
      "accepted_at" timestamp,
      "accepted_by_name" text,
      "accepted_by_email" text,
      "acceptance_note" text,
      "accepted_ip" varchar(100),
      "client_name" text NOT NULL,
      "client_email" text,
      "client_phone" text,
      "brand_name" text NOT NULL,
      "brand_email" text,
      "brand_phone" text,
      "brand_address" text,
      "event_name_snapshot" text NOT NULL,
      "event_date_snapshot" timestamp NOT NULL,
      "venue_snapshot" text,
      "guest_count_snapshot" integer NOT NULL DEFAULT 0,
      "client_line_items_json" text NOT NULL,
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "gst_enabled" boolean NOT NULL DEFAULT true,
      "gst_rate" numeric(5, 4) NOT NULL DEFAULT '0.1500',
      "subtotal_excl_gst" numeric(12, 2) NOT NULL,
      "gst_amount" numeric(12, 2) NOT NULL,
      "total_incl_gst" numeric(12, 2) NOT NULL,
      "price_per_guest_excl_gst" numeric(12, 2) NOT NULL,
      "price_per_guest_incl_gst" numeric(12, 2) NOT NULL,
      "valid_until" timestamp,
      "notes" text,
      "terms" text,
      "internal_cost_snapshot_json" text NOT NULL,
      "issued_by_user_id" uuid,
      "issued_at" timestamp DEFAULT now() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_payments" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "quote_id" uuid REFERENCES "event_quotes"("id") ON DELETE set null,
      "payment_number" varchar(40) NOT NULL,
      "status" varchar(20) NOT NULL DEFAULT 'completed',
      "payment_type" varchar(30) NOT NULL DEFAULT 'manual_deposit',
      "amount" numeric(12, 2) NOT NULL,
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "stripe_payment_intent_id" text,
      "stripe_charge_id" text,
      "stripe_checkout_session_id" text,
      "stripe_invoice_id" text,
      "stripe_event_id" text,
      "client_name" text,
      "client_email" text,
      "due_date" timestamp,
      "paid_at" timestamp,
      "notes" text,
      "recorded_by_user_id" uuid,
      "recorded_by_name" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_reminders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "reminder_type" varchar(30) NOT NULL DEFAULT 'balance_due',
      "status" varchar(20) NOT NULL DEFAULT 'scheduled',
      "scheduled_for" timestamp NOT NULL,
      "sent_at" timestamp,
      "recipient_email" text NOT NULL,
      "subject" text NOT NULL,
      "body" text NOT NULL,
      "stripe_payment_link_id" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_invoice_exports" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "quote_id" uuid REFERENCES "event_quotes"("id") ON DELETE set null,
      "invoice_number" varchar(40) NOT NULL,
      "xero_contact_name" text NOT NULL,
      "xero_contact_email" text,
      "invoice_date" timestamp NOT NULL,
      "due_date" timestamp,
      "status" varchar(20) NOT NULL DEFAULT 'draft',
      "subtotal_excl_gst" numeric(12, 2) NOT NULL,
      "gst_amount" numeric(12, 2) NOT NULL,
      "total_incl_gst" numeric(12, 2) NOT NULL,
      "deposit_deducted" numeric(12, 2) NOT NULL DEFAULT '0',
      "amount_due" numeric(12, 2) NOT NULL,
      "line_items_json" text NOT NULL DEFAULT '[]',
      "raw_export_json" text NOT NULL DEFAULT '{}',
      "validated_against_test_org" boolean NOT NULL DEFAULT false,
      "exported_at" timestamp,
      "exported_by_user_id" uuid,
      "exported_by_name" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_connections" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "status" varchar(30) NOT NULL DEFAULT 'disconnected',
      "tenant_id" varchar(80),
      "tenant_name" text,
      "tenant_type" varchar(30),
      "auth_event_id" varchar(120),
      "scopes" text NOT NULL DEFAULT '',
      "token_expires_at" timestamp,
      "token_encrypted" text,
      "connected_by_user_id" uuid,
      "disconnected_at" timestamp,
      "last_sync_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_oauth_states" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "user_id" uuid,
      "state" varchar(140) NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'pending',
      "redirect_uri" text NOT NULL,
      "scopes" text NOT NULL DEFAULT '',
      "token_encrypted" text,
      "tenants_json" text NOT NULL DEFAULT '[]',
      "expires_at" timestamp NOT NULL,
      "consumed_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  // locations must exist before any FK that references them (xero mappings, transfers, etc.)
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "locations" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "code" varchar(30) NOT NULL,
      "name" text NOT NULL,
      "timezone" varchar(80) NOT NULL DEFAULT 'Pacific/Auckland',
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "default_gst_rate" numeric(6, 4) NOT NULL DEFAULT '0.1500',
      "address" text,
      "is_active" boolean NOT NULL DEFAULT true,
      "branding_json" text NOT NULL DEFAULT '{}',
      "settings_json" text NOT NULL DEFAULT '{}',
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_location_mappings" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "connection_id" uuid NOT NULL REFERENCES "xero_connections"("id") ON DELETE cascade,
      "location_id" uuid NOT NULL REFERENCES "locations"("id") ON DELETE cascade,
      "sales_account_code" varchar(20) NOT NULL DEFAULT '200',
      "default_tax_type" varchar(40) NOT NULL DEFAULT 'OUTPUT2',
      "tracking_category_id" varchar(80),
      "tracking_option_id" varchar(80),
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_invoice_syncs" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "connection_id" uuid NOT NULL REFERENCES "xero_connections"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "event_id" uuid REFERENCES "events"("id") ON DELETE set null,
      "quote_id" uuid REFERENCES "event_quotes"("id") ON DELETE set null,
      "local_invoice_id" uuid REFERENCES "xero_invoice_exports"("id") ON DELETE set null,
      "local_invoice_number" varchar(60) NOT NULL,
      "external_reference" varchar(100) NOT NULL,
      "xero_invoice_id" varchar(80),
      "xero_invoice_number" varchar(60),
      "status" varchar(30) NOT NULL DEFAULT 'unsynced',
      "sync_attempts" integer NOT NULL DEFAULT 0,
      "last_http_status" integer,
      "last_error" text,
      "payload_hash" varchar(80) NOT NULL,
      "idempotency_key" varchar(128) NOT NULL,
      "payload_json" text NOT NULL DEFAULT '{}',
      "result_json" text NOT NULL DEFAULT '{}',
      "approved_by_user_id" uuid,
      "synced_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_sync_attempts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "sync_id" uuid NOT NULL REFERENCES "xero_invoice_syncs"("id") ON DELETE cascade,
      "attempt_number" integer NOT NULL DEFAULT 1,
      "idempotency_key" varchar(128) NOT NULL,
      "request_url" text NOT NULL,
      "method" varchar(10) NOT NULL DEFAULT 'POST',
      "status" varchar(30) NOT NULL DEFAULT 'pending',
      "http_status" integer,
      "error_message" text,
      "request_json" text NOT NULL DEFAULT '{}',
      "response_json" text NOT NULL DEFAULT '{}',
      "started_at" timestamp DEFAULT now() NOT NULL,
      "completed_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "xero_credit_notes" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "sync_id" uuid NOT NULL REFERENCES "xero_invoice_syncs"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "status" varchar(30) NOT NULL DEFAULT 'draft_review',
      "reason" text NOT NULL,
      "amount" numeric(12, 2) NOT NULL,
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "credit_date" timestamp NOT NULL,
      "xero_credit_note_id" varchar(80),
      "xero_credit_note_number" varchar(60),
      "allocation_status" varchar(30) NOT NULL DEFAULT 'pending',
      "allocation_json" text NOT NULL DEFAULT '{}',
      "reviewed_by_user_id" uuid,
      "reviewed_at" timestamp,
      "last_error" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS xero_oauth_states_state_unique
    ON "xero_oauth_states" ("state");
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS xero_location_mappings_org_location_unique
    ON "xero_location_mappings" ("organization_id", "location_id");
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS xero_invoice_syncs_org_external_ref_unique
    ON "xero_invoice_syncs" ("organization_id", "external_reference");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_driver_runs" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "run_date" timestamp NOT NULL,
      "title" text NOT NULL,
      "driver_name" text,
      "status" varchar(20) NOT NULL DEFAULT 'scheduled',
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_driver_run_stops" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "run_id" uuid NOT NULL REFERENCES "event_driver_runs"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "stop_order" integer NOT NULL DEFAULT 1,
      "time_window" varchar(50) NOT NULL,
      "delivery_address" text NOT NULL,
      "contact_name" text NOT NULL,
      "contact_phone" text NOT NULL,
      "drop_off_notes" text,
      "status" varchar(20) NOT NULL DEFAULT 'pending',
      "delivered_at" timestamp,
      "delivered_by_name" text,
      "items_summary_json" text NOT NULL DEFAULT '[]',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_csv_mappings" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "supplier_name" text NOT NULL,
      "mapping_name" text NOT NULL,
      "delimiter" varchar(5) NOT NULL DEFAULT ',',
      "has_header_row" boolean NOT NULL DEFAULT true,
      "column_map_json" text NOT NULL DEFAULT '{}',
      "default_unit" varchar(20),
      "last_used_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_import_batches" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "supplier_name" text NOT NULL,
      "filename" text NOT NULL,
      "content_hash" text NOT NULL,
      "mapping_id" uuid,
      "effective_date" timestamp,
      "status" varchar(30) NOT NULL DEFAULT 'pending_review',
      "row_count" integer NOT NULL DEFAULT 0,
      "matched_count" integer NOT NULL DEFAULT 0,
      "ambiguous_count" integer NOT NULL DEFAULT 0,
      "unmatched_count" integer NOT NULL DEFAULT 0,
      "unchanged_count" integer NOT NULL DEFAULT 0,
      "applied_count" integer NOT NULL DEFAULT 0,
      "alert_count" integer NOT NULL DEFAULT 0,
      "preview_snapshot_json" text NOT NULL DEFAULT '{}',
      "impact_snapshot_json" text NOT NULL DEFAULT '{}',
      "uploaded_by_user_id" uuid,
      "uploaded_by_name" text,
      "approved_by_user_id" uuid,
      "approved_by_name" text,
      "approved_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_price_history" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "ingredient_id" uuid,
      "inventory_id" uuid,
      "item_name" text NOT NULL,
      "supplier_name" text NOT NULL,
      "pack_size" numeric(10, 4) NOT NULL DEFAULT '1',
      "pack_unit" varchar(20) NOT NULL,
      "normalized_unit" varchar(20) NOT NULL,
      "old_pack_price" numeric(12, 4),
      "new_pack_price" numeric(12, 4),
      "old_unit_price" numeric(12, 4) NOT NULL,
      "new_unit_price" numeric(12, 4) NOT NULL,
      "change_amount" numeric(12, 4) NOT NULL,
      "change_percentage" numeric(8, 2) NOT NULL,
      "effective_date" timestamp NOT NULL,
      "source" varchar(30) NOT NULL DEFAULT 'manual',
      "import_batch_id" uuid,
      "notes" text,
      "changed_by_user_id" uuid,
      "changed_by_name" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_item_aliases" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "supplier_name" text NOT NULL,
      "supplier_sku" text,
      "supplier_item_name" text NOT NULL,
      "ingredient_id" uuid,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_alert_rules" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "price_increase_pct_threshold" numeric(8, 2) NOT NULL DEFAULT '5',
      "critical_increase_pct_threshold" numeric(8, 2) NOT NULL DEFAULT '12',
      "min_margin_pct_threshold" numeric(8, 2) NOT NULL DEFAULT '60',
      "margin_drop_pct_threshold" numeric(8, 2) NOT NULL DEFAULT '2',
      "alert_on_decrease" boolean NOT NULL DEFAULT false,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_price_alerts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "ingredient_id" uuid,
      "ingredient_name" text NOT NULL,
      "supplier_name" text NOT NULL,
      "price_history_id" uuid,
      "import_batch_id" uuid,
      "alert_type" varchar(40) NOT NULL,
      "severity" varchar(20) NOT NULL DEFAULT 'warning',
      "title" text NOT NULL,
      "detail" text NOT NULL,
      "old_value" numeric(12, 4) NOT NULL DEFAULT '0',
      "new_value" numeric(12, 4) NOT NULL DEFAULT '0',
      "delta_pct" numeric(8, 2) NOT NULL DEFAULT '0',
      "affected_draft_quote_ids_json" text NOT NULL DEFAULT '[]',
      "affected_confirmed_event_ids_json" text NOT NULL DEFAULT '[]',
      "status" varchar(20) NOT NULL DEFAULT 'open',
      "acknowledged_by_name" text,
      "acknowledged_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "ai_supplier_extractions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "supplier_name" text NOT NULL,
      "filename" text NOT NULL,
      "file_type" varchar(20) NOT NULL,
      "file_size" integer NOT NULL DEFAULT 0,
      "content_hash" text NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'pending_review',
      "row_count" integer NOT NULL DEFAULT 0,
      "high_confidence_count" integer NOT NULL DEFAULT 0,
      "low_confidence_count" integer NOT NULL DEFAULT 0,
      "review_required_count" integer NOT NULL DEFAULT 0,
      "routed_batch_id" uuid,
      "raw_extracted_json" text NOT NULL DEFAULT '[]',
      "reviewed_rows_json" text,
      "impact_snapshot_json" text NOT NULL DEFAULT '{}',
      "failure_reason" text,
      "extracted_by_user_id" uuid,
      "extracted_by_name" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "event_proposals" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "event_id" uuid NOT NULL REFERENCES "events"("id") ON DELETE cascade,
      "quote_id" uuid REFERENCES "event_quotes"("id") ON DELETE set null,
      "title" text NOT NULL,
      "version" integer NOT NULL DEFAULT 1,
      "status" varchar(20) NOT NULL DEFAULT 'draft',
      "cover_narrative" text NOT NULL,
      "menu_descriptions_json" text NOT NULL DEFAULT '[]',
      "service_overview" text,
      "dietary_statement" text NOT NULL DEFAULT '',
      "verified_dietary_notes_json" text NOT NULL DEFAULT '[]',
      "unverified_allergen_claims_json" text NOT NULL DEFAULT '[]',
      "all_allergens_reviewed" boolean NOT NULL DEFAULT false,
      "locked_quote_total" numeric(12, 2) NOT NULL,
      "locked_subtotal" numeric(12, 2) NOT NULL,
      "locked_gst" numeric(12, 2) NOT NULL,
      "locked_price_per_guest" numeric(12, 2) NOT NULL,
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "reviewed_by_user_id" uuid,
      "reviewed_by_name" text,
      "reviewed_at" timestamp,
      "published_at" timestamp,
      "final_accepted_text" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "location_users" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid NOT NULL REFERENCES "locations"("id") ON DELETE cascade,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE cascade,
      "role" varchar(30) NOT NULL DEFAULT 'staff',
      "status" varchar(20) NOT NULL DEFAULT 'active',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "inventory_transfers" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "from_location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "to_location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "status" varchar(30) NOT NULL DEFAULT 'requested',
      "requested_by_user_id" uuid,
      "approved_by_user_id" uuid,
      "dispatched_by_user_id" uuid,
      "received_by_user_id" uuid,
      "dispatched_at" timestamp,
      "received_at" timestamp,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "inventory_transfer_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "transfer_id" uuid NOT NULL REFERENCES "inventory_transfers"("id") ON DELETE cascade,
      "ingredient_id" uuid REFERENCES "ingredients"("id") ON DELETE set null,
      "ingredient_name" text NOT NULL,
      "unit" varchar(20) NOT NULL,
      "requested_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "dispatched_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "received_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "discrepancy_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_purchase_orders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "supplier_name" text NOT NULL,
      "po_number" varchar(50) NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'draft',
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "subtotal" numeric(12, 2) NOT NULL DEFAULT '0',
      "gst_amount" numeric(12, 2) NOT NULL DEFAULT '0',
      "total" numeric(12, 2) NOT NULL DEFAULT '0',
      "required_by" timestamp,
      "sent_at" timestamp,
      "created_by_user_id" uuid,
      "approved_by_user_id" uuid,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_purchase_order_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "purchase_order_id" uuid NOT NULL REFERENCES "supplier_purchase_orders"("id") ON DELETE cascade,
      "ingredient_id" uuid REFERENCES "ingredients"("id") ON DELETE set null,
      "sku" text,
      "item_name" text NOT NULL,
      "pack_size" numeric(10, 4) NOT NULL DEFAULT '1',
      "pack_unit" varchar(20) NOT NULL DEFAULT 'unit',
      "ordered_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "received_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "unit_cost" numeric(12, 4) NOT NULL DEFAULT '0',
      "line_total" numeric(12, 2) NOT NULL DEFAULT '0',
      "status" varchar(30) NOT NULL DEFAULT 'draft',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_invoices" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "supplier_name" text NOT NULL,
      "invoice_number" varchar(60) NOT NULL,
      "source_hash" text,
      "status" varchar(30) NOT NULL DEFAULT 'scanned',
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "tax_rate" numeric(6, 4) NOT NULL DEFAULT '0.1500',
      "subtotal" numeric(12, 2) NOT NULL DEFAULT '0',
      "gst_amount" numeric(12, 2) NOT NULL DEFAULT '0',
      "total" numeric(12, 2) NOT NULL DEFAULT '0',
      "invoice_date" timestamp,
      "matched_purchase_order_id" uuid REFERENCES "supplier_purchase_orders"("id") ON DELETE set null,
      "raw_extracted_json" text NOT NULL DEFAULT '{}',
      "reconciliation_json" text NOT NULL DEFAULT '{}',
      "created_by_user_id" uuid,
      "posted_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_invoice_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "invoice_id" uuid NOT NULL REFERENCES "supplier_invoices"("id") ON DELETE cascade,
      "purchase_order_line_id" uuid REFERENCES "supplier_purchase_order_lines"("id") ON DELETE set null,
      "sku" text,
      "item_name" text NOT NULL,
      "qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "unit" varchar(20) NOT NULL DEFAULT 'unit',
      "unit_cost" numeric(12, 4) NOT NULL DEFAULT '0',
      "gst_amount" numeric(12, 2) NOT NULL DEFAULT '0',
      "line_total" numeric(12, 2) NOT NULL DEFAULT '0',
      "match_status" varchar(30) NOT NULL DEFAULT 'unmatched',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    ALTER TABLE "supplier_purchase_order_lines"
    ADD COLUMN IF NOT EXISTS "sku" text;
  `);

  await db.execute(sql`
    ALTER TABLE "supplier_invoices"
    ADD COLUMN IF NOT EXISTS "source_hash" text;
  `);

  await db.execute(sql`
    ALTER TABLE "supplier_invoice_lines"
    ADD COLUMN IF NOT EXISTS "sku" text;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_order_drafts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "supplier_name" text NOT NULL,
      "draft_number" varchar(50) NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'draft',
      "expected_delivery" timestamp,
      "currency" varchar(10) NOT NULL DEFAULT 'NZD',
      "subtotal" numeric(12, 2) NOT NULL DEFAULT '0',
      "gst_amount" numeric(12, 2) NOT NULL DEFAULT '0',
      "total" numeric(12, 2) NOT NULL DEFAULT '0',
      "approved_by_user_id" uuid,
      "approved_at" timestamp,
      "created_by_user_id" uuid,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_order_draft_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "draft_id" uuid NOT NULL REFERENCES "supplier_order_drafts"("id") ON DELETE cascade,
      "ingredient_id" uuid REFERENCES "ingredients"("id") ON DELETE set null,
      "sku" text,
      "item_name" text NOT NULL,
      "pack_size" numeric(10, 4) NOT NULL DEFAULT '1',
      "pack_unit" varchar(20) NOT NULL DEFAULT 'unit',
      "ordered_qty" numeric(12, 4) NOT NULL DEFAULT '0',
      "unit_cost" numeric(12, 4) NOT NULL DEFAULT '0',
      "line_total" numeric(12, 2) NOT NULL DEFAULT '0',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_po_dispatch_attempts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "purchase_order_id" uuid NOT NULL REFERENCES "supplier_purchase_orders"("id") ON DELETE cascade,
      "idempotency_key" text NOT NULL,
      "outcome" varchar(30) NOT NULL DEFAULT 'unknown',
      "attempted_at" timestamp NOT NULL DEFAULT now(),
      "resolved_at" timestamp,
      "external_dispatch_ref" text,
      "transport" varchar(30) NOT NULL DEFAULT 'email',
      "attempted_by_user_id" uuid,
      "details_json" text NOT NULL DEFAULT '{}',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_receipt_events" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "invoice_id" uuid NOT NULL REFERENCES "supplier_invoices"("id") ON DELETE cascade,
      "idempotency_key" text NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'posted',
      "posted_at" timestamp NOT NULL DEFAULT now(),
      "posted_by_user_id" uuid,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "supplier_invoice_price_approvals" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "invoice_line_id" uuid NOT NULL REFERENCES "supplier_invoice_lines"("id") ON DELETE cascade,
      "ingredient_id" uuid REFERENCES "ingredients"("id") ON DELETE set null,
      "old_unit_cost" numeric(12, 4) NOT NULL DEFAULT '0',
      "new_unit_cost" numeric(12, 4) NOT NULL DEFAULT '0',
      "reason" text,
      "approved_by_user_id" uuid,
      "approved_by_name" text,
      "approved_at" timestamp NOT NULL DEFAULT now(),
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS supplier_purchase_orders_org_po_unique
    ON "supplier_purchase_orders" ("organization_id", "po_number");
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS supplier_invoices_org_supplier_invoice_unique
    ON "supplier_invoices" ("organization_id", "supplier_name", "invoice_number");
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS supplier_invoices_org_source_hash_unique
    ON "supplier_invoices" ("organization_id", "source_hash")
    WHERE "source_hash" IS NOT NULL;
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS supplier_po_dispatch_attempts_po_idempotency_unique
    ON "supplier_po_dispatch_attempts" ("purchase_order_id", "idempotency_key");
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS supplier_receipt_events_invoice_idempotency_unique
    ON "supplier_receipt_events" ("invoice_id", "idempotency_key");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "accounting_sync_jobs" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "provider" varchar(40) NOT NULL DEFAULT 'xero',
      "entity_type" varchar(40) NOT NULL,
      "entity_id" uuid,
      "status" varchar(30) NOT NULL DEFAULT 'queued',
      "attempts" integer NOT NULL DEFAULT 0,
      "last_error" text,
      "external_id" text,
      "payload_json" text NOT NULL DEFAULT '{}',
      "result_json" text NOT NULL DEFAULT '{}',
      "started_at" timestamp,
      "completed_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "pos_connections" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "provider" varchar(40) NOT NULL,
      "external_location_id" text,
      "status" varchar(30) NOT NULL DEFAULT 'active',
      "credentials_ref" text,
      "settings_json" text NOT NULL DEFAULT '{}',
      "last_synced_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS pos_connections_org_provider_external_location_unique
    ON "pos_connections" ("organization_id", "provider", "external_location_id");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "pos_sales_events" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "connection_id" uuid REFERENCES "pos_connections"("id") ON DELETE set null,
      "external_ticket_id" text,
      "external_event_id" text,
      "sold_at" timestamp NOT NULL DEFAULT now(),
      "status" varchar(30) NOT NULL DEFAULT 'processed',
      "raw_event_json" text NOT NULL DEFAULT '{}',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS pos_sales_events_org_external_event_unique
    ON "pos_sales_events" ("organization_id", "external_event_id");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "pos_depletion_mappings" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "menu_item_key" text NOT NULL,
      "menu_item_name" text NOT NULL,
      "recipe_id" uuid REFERENCES "recipes"("id") ON DELETE set null,
      "modifier_key" text,
      "yield_ratio" numeric(8, 4) NOT NULL DEFAULT '1',
      "is_active" boolean NOT NULL DEFAULT true,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS pos_depletion_mappings_org_location_item_modifier_unique
    ON "pos_depletion_mappings" ("organization_id", "location_id", "menu_item_key", "modifier_key");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "pos_depletion_logs" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "sales_event_id" uuid REFERENCES "pos_sales_events"("id") ON DELETE set null,
      "ingredient_id" uuid REFERENCES "ingredients"("id") ON DELETE set null,
      "ingredient_name" text NOT NULL,
      "quantity_change" numeric(12, 4) NOT NULL DEFAULT '0',
      "unit" varchar(20) NOT NULL DEFAULT 'unit',
      "status" varchar(30) NOT NULL DEFAULT 'processed',
      "reason" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "corporate_portal_accounts" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "client_name" text NOT NULL,
      "client_email" text NOT NULL,
      "company_name" text,
      "status" varchar(30) NOT NULL DEFAULT 'active',
      "default_location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "preferences_json" text NOT NULL DEFAULT '{}',
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS corporate_portal_accounts_org_client_email_unique
    ON "corporate_portal_accounts" ("organization_id", "client_email");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "corporate_orders" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "portal_account_id" uuid NOT NULL REFERENCES "corporate_portal_accounts"("id") ON DELETE set null,
      "order_number" varchar(50) NOT NULL,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "event_date" timestamp,
      "cutoff_at" timestamp,
      "status" varchar(30) NOT NULL DEFAULT 'submitted',
      "notes" text,
      "requested_by_name" text,
      "requested_by_email" text,
      "acknowledged_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS corporate_orders_org_order_number_unique
    ON "corporate_orders" ("organization_id", "order_number");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "corporate_order_lines" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "order_id" uuid NOT NULL REFERENCES "corporate_orders"("id") ON DELETE cascade,
      "item_name" text NOT NULL,
      "recipe_id" uuid REFERENCES "recipes"("id") ON DELETE set null,
      "quantity" numeric(12, 4) NOT NULL DEFAULT '0',
      "unit" varchar(20) NOT NULL DEFAULT 'unit',
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "dispatch_manifests" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "location_id" uuid REFERENCES "locations"("id") ON DELETE set null,
      "order_id" uuid REFERENCES "corporate_orders"("id") ON DELETE set null,
      "driver_run_id" uuid REFERENCES "event_driver_runs"("id") ON DELETE set null,
      "status" varchar(30) NOT NULL DEFAULT 'scheduled',
      "scheduled_at" timestamp,
      "dispatched_at" timestamp,
      "delivered_at" timestamp,
      "tracking_ref" text,
      "notes" text,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS dispatch_manifests_org_tracking_ref_unique
    ON "dispatch_manifests" ("organization_id", "tracking_ref");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "enterprise_extensions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "extension_key" varchar(80) NOT NULL,
      "display_name" text NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'pilot',
      "config_json" text NOT NULL DEFAULT '{}',
      "success_metric" text,
      "owner_name" text,
      "last_evaluated_at" timestamp,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS enterprise_extensions_org_extension_key_unique
    ON "enterprise_extensions" ("organization_id", "extension_key");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "enterprise_feature_flags" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "flag_key" varchar(120) NOT NULL,
      "status" varchar(30) NOT NULL DEFAULT 'disabled',
      "rollout_pct" integer NOT NULL DEFAULT 0,
      "target_locations_json" text NOT NULL DEFAULT '[]',
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    );
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS enterprise_feature_flags_org_flag_key_unique
    ON "enterprise_feature_flags" ("organization_id", "flag_key");
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "enterprise_extension_metrics" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE cascade,
      "extension_id" uuid NOT NULL REFERENCES "enterprise_extensions"("id") ON DELETE cascade,
      "metric_key" varchar(120) NOT NULL,
      "metric_value" numeric(14, 4) NOT NULL DEFAULT '0',
      "measured_at" timestamp NOT NULL DEFAULT now(),
      "details_json" text NOT NULL DEFAULT '{}',
      "created_at" timestamp DEFAULT now() NOT NULL
    );
  `);

  // yield_batches is created by ensureYieldBatchesTable (called earlier in initStorage).
}

async function ensureYieldBatchesTable() {
  await db.execute(sql`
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
  `);
}

/**
 * PGLite-only: apply active drizzle journal SQL in order so core kitchen tables
 * (recipes/events/ingredients) exist before extension ensure* helpers that FK them.
 * Neon/Postgres continues to use drizzle-kit migrate.
 */
async function applyActiveDrizzleMigrations(): Promise<void> {
  if (isRealDatabaseUrl(process.env.DATABASE_URL)) return;
  const client = getPgliteClient();
  if (!client) return;

  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const drizzleDir = path.join(root, "drizzle");
  const journalPath = path.join(drizzleDir, "meta", "_journal.json");
  if (!existsSync(journalPath)) {
    console.warn("Drizzle journal missing; skipping PGLite journal apply");
    return;
  }

  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: Array<{ tag: string }>;
  };

  await client.exec(`
    CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
      "id" serial PRIMARY KEY,
      "hash" text NOT NULL UNIQUE,
      "created_at" bigint
    );
  `);

  for (const entry of journal.entries) {
    const tag = entry.tag;
    const sqlPath = path.join(drizzleDir, `${tag}.sql`);
    if (!existsSync(sqlPath)) {
      console.warn(`Missing migration SQL for journal tag ${tag}`);
      continue;
    }
    const already = await client.query(
      `SELECT 1 FROM "__drizzle_migrations" WHERE "hash" = $1 LIMIT 1`,
      [tag]
    );
    if ((already.rows?.length || 0) > 0) continue;

    const sqlText = readFileSync(sqlPath, "utf8");
    console.log(`Applying drizzle migration ${tag} to PGLite...`);
    // Apply statement-by-statement (matches local bootstrap-pglite verify scripts).
    // Per-statement "already exists" is OK because ensureAuthTables / ensureMenusTable
    // may have created overlapping objects before the journal runs.
    for (const stmt of sqlText.split("--> statement-breakpoint")) {
      const s = stmt.trim();
      if (!s) continue;
      try {
        await client.exec(s);
      } catch (err: any) {
        const msg = String(err?.message || err);
        const isDrop = /^\s*ALTER\s+TABLE[\s\S]*DROP\s+CONSTRAINT/i.test(s);
        // Idempotent with ensure* helpers and partial re-applies on PGLite.
        if (
          /already exists/i.test(msg) ||
          (isDrop && (/does not exist/i.test(msg) || err?.code === "42704"))
        ) {
          console.warn(`Migration ${tag}: skipped idempotent statement (${msg.split("\n")[0]})`);
          continue;
        }
        console.error(`Failed applying drizzle migration ${tag}:`, err);
        throw err;
      }
    }
    await client.query(
      `INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2)
       ON CONFLICT ("hash") DO NOTHING`,
      [tag, Date.now()]
    );
    console.log(`Applied drizzle migration ${tag}`);
  }
}

let initStoragePromise: Promise<void> | null = null;

// Run schema sync then sample data (single-flight — import IIFE and index.ts both call this)
export async function initStorage(): Promise<void> {
  if (initStoragePromise) return initStoragePromise;
  initStoragePromise = (async () => {
    await ensureAuthTables();
    await applyActiveDrizzleMigrations();
    await ensureMenusTable();
    await ensureInventoryTable();
    await ensureYieldBatchesTable();
    await ensurePrepWorkflowTables();
    await ensureOrganizationBillingColumns();
    try {
      await ensureAdvancedFeatureTables();
    } catch (err) {
      console.warn("Advanced feature tables skipped (missing parent relations):", err);
    }
    try {
      await ensureOperationalExtensionTables();
    } catch (err) {
      console.warn("Operational extension tables skipped:", err);
    }
    await ensureOrganizationIdColumns();
    await safeInitializeSampleData();
  })();
  try {
    await initStoragePromise;
  } catch (err) {
    initStoragePromise = null;
    throw err;
  }
}

(async () => {
  try {
    await initStorage();
  } catch (err) {
    console.warn("Background initStorage warning:", err);
  }
})();


// Storage service layer
export const storage = {
  // Recipe operations (organizationId required for multi-tenant isolation)
  async getRecipes(
    options: {
      organizationId: string;
      page?: number;
      limit?: number;
      search?: string;
      category?: string;
    }
  ) {
    const { organizationId, page = 1, limit = 50, search, category } = options;
    const offset = (page - 1) * limit;

    const conditions = [eq(recipes.organizationId, organizationId)];

    if (search) {
      conditions.push(
        or(
          ilike(recipes.name, `%${search}%`),
          ilike(recipes.description, `%${search}%`)
        )!
      );
    }

    if (category) {
      conditions.push(eq(recipes.category, category));
    }

    const whereClause = and(...conditions);

    const recipesResult = await db
      .select()
      .from(recipes)
      .where(whereClause)
      .orderBy(desc(recipes.createdAt))
      .limit(limit)
      .offset(offset);

    const totalResult = await db
      .select({ count: count() })
      .from(recipes)
      .where(whereClause);

    const total = totalResult[0]?.count || 0;

    return {
      recipes: recipesResult,
      total: Number(total),
      page,
      limit,
    };
  },

  async getRecipe(id: string, organizationId: string): Promise<any> {
    const recipe = await db
      .select()
      .from(recipes)
      .where(and(eq(recipes.id, id), eq(recipes.organizationId, organizationId)))
      .limit(1);
    if (recipe.length === 0) return null;

    const recipeIngreds = await db
      .select()
      .from(recipeIngredients)
      .leftJoin(ingredients, eq(recipeIngredients.ingredientId, ingredients.id))
      .where(eq(recipeIngredients.recipeId, id));

    const subRecipes = await db
      .select()
      .from(recipeSubRecipes)
      .leftJoin(recipes, eq(recipeSubRecipes.subRecipeId, recipes.id))
      .where(eq(recipeSubRecipes.parentRecipeId, id));

    return this.mapRecipeWithRelations(recipe[0], recipeIngreds, subRecipes);
  },

  mapRecipeWithRelations(recipeRow: any, recipeIngreds: any[], subRecipes: any[]) {
    return {
      ...recipeRow,
      ingredients: recipeIngreds.map((ri: any) => ({
        id: ri.recipe_ingredients.id,
        recipeId: ri.recipe_ingredients.recipeId,
        ingredientId: ri.recipe_ingredients.ingredientId,
        quantity: ri.recipe_ingredients.quantity,
        unit: ri.recipe_ingredients.unit,
        notes: ri.recipe_ingredients.notes,
        createdAt: ri.recipe_ingredients.createdAt,
        ingredient: ri.ingredients!,
      })),
      subRecipes: subRecipes.map((sr: any) => ({
        id: sr.recipe_sub_recipes.id,
        parentRecipeId: sr.recipe_sub_recipes.parentRecipeId,
        subRecipeId: sr.recipe_sub_recipes.subRecipeId,
        quantity: sr.recipe_sub_recipes.quantity,
        createdAt: sr.recipe_sub_recipes.createdAt,
        subRecipe: sr.recipes!,
      })),
    };
  },

  async batchLoadRecipeIngredientLines(recipeIds: string[], organizationId: string) {
    const map = new Map<string, any[]>();
    if (!recipeIds.length) return map;

    const rows = await db
      .select()
      .from(recipeIngredients)
      .innerJoin(recipes, eq(recipeIngredients.recipeId, recipes.id))
      .leftJoin(ingredients, eq(recipeIngredients.ingredientId, ingredients.id))
      .where(
        and(
          eq(recipes.organizationId, organizationId),
          inArray(recipeIngredients.recipeId, recipeIds)
        )
      );

    for (const row of rows) {
      const recipeId = String(row.recipe_ingredients.recipeId);
      const list = map.get(recipeId) || [];
      list.push({
        ingredientId: row.recipe_ingredients.ingredientId,
        quantity: row.recipe_ingredients.quantity,
        unit: row.recipe_ingredients.unit,
        notes: row.recipe_ingredients.notes,
        ingredient: row.ingredients,
      });
      map.set(recipeId, list);
    }

    return map;
  },

  async recipeIdsWithSubRecipes(recipeIds: string[]): Promise<Set<string>> {
    const parents = new Set<string>();
    if (!recipeIds.length) return parents;

    const rows = await db
      .select({ parentRecipeId: recipeSubRecipes.parentRecipeId })
      .from(recipeSubRecipes)
      .where(inArray(recipeSubRecipes.parentRecipeId, recipeIds));

    for (const row of rows) {
      parents.add(String(row.parentRecipeId));
    }
    return parents;
  },

  async createRecipe(data: InsertRecipe & { organizationId: string }): Promise<any> {
    const result = await db
      .insert(recipes)
      .values(data as any)
      .returning();
    return result[0];
  },

  async updateRecipe(id: string, organizationId: string, data: UpdateRecipe): Promise<any> {
    const result = await db
      .update(recipes)
      .set(data)
      .where(and(eq(recipes.id, id), eq(recipes.organizationId, organizationId)))
      .returning();
    return result[0] || null;
  },

  async deleteRecipe(id: string, organizationId: string): Promise<boolean> {
    const result = await db.delete(recipes).where(and(eq(recipes.id, id), eq(recipes.organizationId, organizationId)));
    return (result as any).rowCount > 0;
  },

  // Ingredient operations
  async getIngredients(
    options: {
      organizationId: string;
      page?: number;
      limit?: number;
      search?: string;
      category?: string;
    }
  ) {
    const { organizationId, page = 1, limit = 50, search, category } = options;
    const offset = (page - 1) * limit;

    const conditions = [eq(ingredients.organizationId, organizationId)];

    if (search) {
      conditions.push(ilike(ingredients.name, `%${search}%`));
    }

    if (category) {
      conditions.push(eq(ingredients.category, category));
    }

    const whereClause = and(...conditions);

    const ingredientsResult = await db
      .select()
      .from(ingredients)
      .where(whereClause)
      .orderBy(asc(ingredients.name))
      .limit(limit)
      .offset(offset);

    const totalResult = await db
      .select({ count: count() })
      .from(ingredients)
      .where(whereClause);

    const total = totalResult[0]?.count || 0;

    return {
      ingredients: ingredientsResult,
      total: Number(total),
      page,
      limit,
    };
  },

  async getIngredient(id: string, organizationId: string): Promise<any> {
    const [ingredient] = await db
      .select()
      .from(ingredients)
      .where(and(eq(ingredients.id, id), eq(ingredients.organizationId, organizationId)))
      .limit(1);
    return ingredient || null;
  },

  async createIngredient(data: InsertIngredient & { organizationId: string }): Promise<any> {
    const result = await db
      .insert(ingredients)
      .values(data as any)
      .returning();
    return result[0];
  },

  async updateIngredient(id: string, organizationId: string, data: UpdateIngredient): Promise<any> {
    const result = await db
      .update(ingredients)
      .set(data)
      .where(and(eq(ingredients.id, id), eq(ingredients.organizationId, organizationId)))
      .returning();
    return result[0] || null;
  },

  async deleteIngredient(id: string, organizationId: string): Promise<boolean> {
    const result = await db.delete(ingredients).where(and(eq(ingredients.id, id), eq(ingredients.organizationId, organizationId)));
    return (result as any).rowCount > 0;
  },

  async searchIngredients(query: string, organizationId: string, limit: number = 10): Promise<any[]> {
    return await db
      .select()
      .from(ingredients)
      .where(and(eq(ingredients.organizationId, organizationId), ilike(ingredients.name, `%${query}%`)))
      .orderBy(asc(ingredients.name))
      .limit(limit);
  },

  async getIngredientCategories(organizationId: string): Promise<string[]> {
    const result = await db
      .selectDistinct({ category: ingredients.category })
      .from(ingredients)
      .where(eq(ingredients.organizationId, organizationId))
      .orderBy(asc(ingredients.category));

    return result.map((r) => r.category).filter(Boolean) as string[];
  },

  async bulkCreateIngredients(data: (InsertIngredient & { organizationId: string })[]): Promise<any[]> {
    const result = await db
      .insert(ingredients)
      .values(data as any)
      .returning();
    return result;
  },

  // Inventory operations (for prep list stock checking)
  async getInventory(organizationId: string): Promise<Array<{ name: string; currentStock: number; unit: string; minimumStock: number }>> {
    try {
      const rows = await db
        .select({
          name: inventory.name,
          currentStock: inventory.currentStock,
          unit: inventory.unit,
          minimumStock: inventory.minimumStock,
        })
        .from(inventory)
        .where(eq(inventory.organizationId, organizationId));
      return rows.map((r) => ({
        name: r.name,
        currentStock: parseFloat(String(r.currentStock ?? 0)),
        unit: r.unit,
        minimumStock: parseFloat(String(r.minimumStock ?? 0)),
      }));
    } catch (err) {
      return [];
    }
  },

  async createInventoryItem(data: {
    organizationId: string;
    name: string;
    category?: string;
    type?: string;
    location?: string;
    currentStock?: number;
    unit: string;
    pricePerUnit?: number;
    gstInclusive?: boolean;
    minimumStock?: number;
    supplier?: string;
    expiryDate?: Date | null;
    notes?: string;
  }): Promise<any> {
    const result = await db
      .insert(inventory)
      .values({ ...data, updatedAt: new Date() } as any)
      .returning();
    return result[0];
  },

  async updateInventoryItem(id: string, organizationId: string, data: Partial<InsertInventory>): Promise<any> {
    const result = await db
      .update(inventory)
      .set({ ...data, updatedAt: new Date() } as any)
      .where(and(eq(inventory.id, id), eq(inventory.organizationId, organizationId)))
      .returning();
    return result[0] || null;
  },

  async getInventoryItems(organizationId: string): Promise<any[]> {
    return db
      .select()
      .from(inventory)
      .where(eq(inventory.organizationId, organizationId))
      .orderBy(asc(inventory.name));
  },

  async getInventoryItemsPage(
    organizationId: string,
    options: {
      search?: string;
      location?: string;
      category?: string;
      limit: number;
      offset: number;
    }
  ): Promise<{ items: any[]; total: number }> {
    const clauses = [eq(inventory.organizationId, organizationId)];
    const search = (options.search || "").trim();
    const location = (options.location || "").trim();
    const category = (options.category || "").trim();

    if (search) {
      const likeQuery = `%${search}%`;
      clauses.push(
        or(
          ilike(inventory.name, likeQuery),
          ilike(inventory.category, likeQuery),
          ilike(inventory.supplier, likeQuery),
          ilike(inventory.location, likeQuery)
        ) as any
      );
    }
    if (location && location !== "all") {
      clauses.push(eq(inventory.location, location));
    }
    if (category && category !== "all") {
      clauses.push(eq(inventory.category, category));
    }

    const whereExpr = and(...clauses);
    const items = await db
      .select()
      .from(inventory)
      .where(whereExpr)
      .orderBy(asc(inventory.name))
      .limit(options.limit)
      .offset(options.offset);

    const [{ value: totalRaw }] = await db
      .select({ value: count() })
      .from(inventory)
      .where(whereExpr);

    return { items, total: Number(totalRaw || 0) };
  },

  async getInventoryLocationsSummary(
    organizationId: string
  ): Promise<Array<{ location: string; count: number; totalStock: number }>> {
    const rows = await db
      .select({
        location: inventory.location,
        count: count(),
        totalStock: sql<string>`COALESCE(SUM(${inventory.currentStock}), 0)`,
      })
      .from(inventory)
      .where(eq(inventory.organizationId, organizationId))
      .groupBy(inventory.location)
      .orderBy(asc(inventory.location));

    return rows.map((r) => ({
      location: String(r.location || "Storage"),
      count: Number(r.count || 0),
      totalStock: Number(r.totalStock || 0),
    }));
  },

  async findInventoryItemByNaturalKey(
    organizationId: string,
    name: string,
    location: string,
    unit: string
  ): Promise<any | null> {
    const rows = await db
      .select()
      .from(inventory)
      .where(
        and(
          eq(inventory.organizationId, organizationId),
          eq(inventory.name, name),
          eq(inventory.location, location),
          eq(inventory.unit, unit)
        )
      )
      .limit(1);
    return rows[0] || null;
  },

  async deleteInventoryItem(id: string, organizationId: string): Promise<boolean> {
    const result = await db
      .delete(inventory)
      .where(and(eq(inventory.id, id), eq(inventory.organizationId, organizationId)));
    return (result as any).rowCount > 0;
  },

  async createPrepListRecord(data: {
    organizationId: string;
    eventId: string;
    eventName: string;
    guestCount: number;
    portionsPerPerson: number;
    prepTasks: Array<{
      task: string;
      ingredient: string;
      ingredientId?: string;
      quantity: number;
      unit: string;
      category: string;
      isManual?: boolean;
    }>;
    purchaseItems: Array<{
      ingredient: string;
      ingredientId?: string;
      needed: number;
      unit: string;
      currentStock: number;
      shortfall: number;
      category?: string;
    }>;
  }): Promise<any> {
    const created = await db.execute(sql`
      INSERT INTO "prep_lists" (
        "organization_id",
        "event_id",
        "event_name",
        "guest_count",
        "portions_per_person"
      )
      VALUES (
        ${data.organizationId},
        ${data.eventId},
        ${data.eventName},
        ${data.guestCount},
        ${String(data.portionsPerPerson)}
      )
      RETURNING *
    `);
    const prepList = (created as any).rows?.[0];
    if (!prepList?.id) return null;

    for (const task of data.prepTasks) {
      await db.execute(sql`
        INSERT INTO "prep_list_items" (
          "prep_list_id",
          "kind",
          "task",
          "ingredient",
          "ingredient_id",
          "quantity",
          "unit",
          "category",
          "is_manual"
        )
        VALUES (
          ${prepList.id},
          'prep',
          ${task.task},
          ${task.ingredient},
          ${task.ingredientId ?? null},
          ${String(task.quantity ?? 0)},
          ${task.unit},
          ${task.category || "other"},
          ${task.isManual ? true : false}
        )
      `);
    }

    for (const item of data.purchaseItems) {
      await db.execute(sql`
        INSERT INTO "prep_list_items" (
          "prep_list_id",
          "kind",
          "task",
          "ingredient",
          "ingredient_id",
          "quantity",
          "unit",
          "category",
          "needed",
          "current_stock",
          "shortfall"
        )
        VALUES (
          ${prepList.id},
          'purchase',
          ${`Buy ${Math.round((item.shortfall ?? 0) * 100) / 100} ${item.unit} ${item.ingredient}`},
          ${item.ingredient},
          ${item.ingredientId ?? null},
          ${String(item.shortfall ?? 0)},
          ${item.unit},
          ${item.category || "other"},
          ${String(item.needed ?? 0)},
          ${String(item.currentStock ?? 0)},
          ${String(item.shortfall ?? 0)}
        )
      `);
    }

    return this.getPrepListRecord(prepList.id, data.organizationId);
  },

  async getPrepListRecord(id: string, organizationId: string): Promise<any> {
    const listResult = await db.execute(sql`
      SELECT *
      FROM "prep_lists"
      WHERE "id" = ${id} AND "organization_id" = ${organizationId}
      LIMIT 1
    `);
    const prepList = (listResult as any).rows?.[0];
    if (!prepList) return null;

    const itemsResult = await db.execute(sql`
      SELECT *
      FROM "prep_list_items"
      WHERE "prep_list_id" = ${id}
      ORDER BY "created_at" ASC
    `);
    const items = ((itemsResult as any).rows ?? []) as any[];
    const prepTasks = items
      .filter((r) => r.kind === "prep")
      .map((r) => ({
        id: String(r.id),
        task: String(r.task),
        ingredient: String(r.ingredient),
        ingredientId: r.ingredient_id ? String(r.ingredient_id) : undefined,
        quantity: parseFloat(String(r.quantity ?? 0)) || 0,
        unit: String(r.unit ?? ""),
        category: String(r.category ?? "other"),
        isManual: !!r.is_manual,
      }));
    const purchaseList = items
      .filter((r) => r.kind === "purchase")
      .map((r) => ({
        id: String(r.id),
        ingredient: String(r.ingredient),
        ingredientId: r.ingredient_id ? String(r.ingredient_id) : undefined,
        needed: parseFloat(String(r.needed ?? 0)) || 0,
        unit: String(r.unit ?? ""),
        currentStock: parseFloat(String(r.current_stock ?? 0)) || 0,
        shortfall: parseFloat(String(r.shortfall ?? 0)) || 0,
        category: String(r.category ?? "other"),
      }));

    return {
      id: String(prepList.id),
      eventId: prepList.event_id ? String(prepList.event_id) : "",
      eventName: String(prepList.event_name),
      guestCount: Number(prepList.guest_count ?? 0),
      portionsPerPerson: parseFloat(String(prepList.portions_per_person ?? 1)) || 1,
      generatedAt: prepList.created_at ? new Date(prepList.created_at).toISOString() : new Date().toISOString(),
      prepStatus: String(prepList.prep_status ?? "in_preparation"),
      purchaseStatus: String(prepList.purchase_status ?? "in_preparation"),
      prepInventoryApplied: !!prepList.prep_inventory_applied,
      prepTasks,
      purchaseList,
      summary: {
        totalIngredients: prepTasks.length,
        totalPrepTasks: prepTasks.length,
        itemsToPurchase: purchaseList.length,
        estimatedPrepTime: Math.ceil(prepTasks.length * 5),
      },
    };
  },

  async getPrepLists(
    organizationId: string,
    options?: { limit?: number; offset?: number }
  ): Promise<any[]> {
    const limit = Math.max(1, Number(options?.limit ?? 50));
    const offset = Math.max(0, Number(options?.offset ?? 0));
    const result = await db.execute(sql`
      SELECT *
      FROM "prep_lists"
      WHERE "organization_id" = ${organizationId}
      ORDER BY "created_at" DESC
      LIMIT ${limit}
      OFFSET ${offset}
    `);
    const rows = ((result as any).rows ?? []) as any[];
    return rows.map((r) => ({
      id: String(r.id),
      eventId: r.event_id ? String(r.event_id) : "",
      eventName: String(r.event_name ?? ""),
      guestCount: Number(r.guest_count ?? 0),
      portionsPerPerson: parseFloat(String(r.portions_per_person ?? 1)) || 1,
      generatedAt: r.created_at ? new Date(r.created_at).toISOString() : new Date().toISOString(),
      prepStatus: String(r.prep_status ?? "in_preparation"),
      purchaseStatus: String(r.purchase_status ?? "in_preparation"),
      prepInventoryApplied: !!r.prep_inventory_applied,
    }));
  },

  async updatePrepListStatus(data: {
    id: string;
    organizationId: string;
    kind: "prep" | "purchase";
    status: "in_preparation" | "done" | "archived";
  }): Promise<any> {
    if (data.kind === "prep") {
      await db.execute(sql`
        UPDATE "prep_lists"
        SET "prep_status" = ${data.status}, "updated_at" = now()
        WHERE "id" = ${data.id} AND "organization_id" = ${data.organizationId}
      `);
    } else {
      await db.execute(sql`
        UPDATE "prep_lists"
        SET "purchase_status" = ${data.status}, "updated_at" = now()
        WHERE "id" = ${data.id} AND "organization_id" = ${data.organizationId}
      `);
    }
    return this.getPrepListRecord(data.id, data.organizationId);
  },

  async markPrepInventoryApplied(id: string, organizationId: string): Promise<void> {
    await db.execute(sql`
      UPDATE "prep_lists"
      SET "prep_inventory_applied" = true, "updated_at" = now()
      WHERE "id" = ${id} AND "organization_id" = ${organizationId}
    `);
  },

  async deletePrepList(id: string, organizationId: string): Promise<boolean> {
    const result = await db.execute(sql`
      DELETE FROM "prep_lists"
      WHERE "id" = ${id} AND "organization_id" = ${organizationId}
      RETURNING "id"
    `);
    return !!((result as any).rows?.[0]?.id);
  },

  async addManualPrepTask(data: {
    prepListId: string;
    organizationId: string;
    task: string;
    ingredient: string;
    quantity: number;
    unit: string;
    category?: string;
  }): Promise<any> {
    const exists = await db.execute(sql`
      SELECT 1
      FROM "prep_lists"
      WHERE "id" = ${data.prepListId} AND "organization_id" = ${data.organizationId}
      LIMIT 1
    `);
    if (!((exists as any).rows?.[0])) return null;

    await db.execute(sql`
      INSERT INTO "prep_list_items" (
        "prep_list_id",
        "kind",
        "task",
        "ingredient",
        "quantity",
        "unit",
        "category",
        "is_manual"
      )
      VALUES (
        ${data.prepListId},
        'prep',
        ${data.task},
        ${data.ingredient},
        ${String(data.quantity)},
        ${data.unit},
        ${data.category || "other"},
        true
      )
    `);
    return this.getPrepListRecord(data.prepListId, data.organizationId);
  },

  async updateManualPrepTask(data: {
    prepListId: string;
    taskId: string;
    organizationId: string;
    task: string;
    ingredient: string;
    quantity: number;
    unit: string;
    category?: string;
  }): Promise<any> {
    const exists = await db.execute(sql`
      SELECT 1
      FROM "prep_lists"
      WHERE "id" = ${data.prepListId} AND "organization_id" = ${data.organizationId}
      LIMIT 1
    `);
    if (!((exists as any).rows?.[0])) return null;

    await db.execute(sql`
      UPDATE "prep_list_items"
      SET
        "task" = ${data.task},
        "ingredient" = ${data.ingredient},
        "quantity" = ${String(data.quantity)},
        "unit" = ${data.unit},
        "category" = ${data.category || "other"}
      WHERE
        "id" = ${data.taskId}
        AND "prep_list_id" = ${data.prepListId}
        AND "kind" = 'prep'
        AND "is_manual" = true
    `);
    return this.getPrepListRecord(data.prepListId, data.organizationId);
  },

  async deleteManualPrepTask(data: {
    prepListId: string;
    taskId: string;
    organizationId: string;
  }): Promise<any> {
    const exists = await db.execute(sql`
      SELECT 1
      FROM "prep_lists"
      WHERE "id" = ${data.prepListId} AND "organization_id" = ${data.organizationId}
      LIMIT 1
    `);
    if (!((exists as any).rows?.[0])) return null;

    await db.execute(sql`
      DELETE FROM "prep_list_items"
      WHERE
        "id" = ${data.taskId}
        AND "prep_list_id" = ${data.prepListId}
        AND "kind" = 'prep'
        AND "is_manual" = true
    `);
    return this.getPrepListRecord(data.prepListId, data.organizationId);
  },

  async addManualPurchaseItem(data: {
    prepListId: string;
    organizationId: string;
    ingredient: string;
    needed: number;
    unit: string;
    currentStock: number;
    shortfall: number;
    category?: string;
  }): Promise<any> {
    const exists = await db.execute(sql`
      SELECT 1
      FROM "prep_lists"
      WHERE "id" = ${data.prepListId} AND "organization_id" = ${data.organizationId}
      LIMIT 1
    `);
    if (!((exists as any).rows?.[0])) return null;

    await db.execute(sql`
      INSERT INTO "prep_list_items" (
        "prep_list_id",
        "kind",
        "task",
        "ingredient",
        "quantity",
        "unit",
        "category",
        "needed",
        "current_stock",
        "shortfall",
        "is_manual"
      )
      VALUES (
        ${data.prepListId},
        'purchase',
        ${`Buy ${Math.round((data.shortfall ?? 0) * 100) / 100} ${data.unit} ${data.ingredient}`},
        ${data.ingredient},
        ${String(data.shortfall ?? 0)},
        ${data.unit},
        ${data.category || "other"},
        ${String(data.needed ?? 0)},
        ${String(data.currentStock ?? 0)},
        ${String(data.shortfall ?? 0)},
        true
      )
    `);
    return this.getPrepListRecord(data.prepListId, data.organizationId);
  },

  async updatePurchaseItem(data: {
    prepListId: string;
    itemId: string;
    organizationId: string;
    ingredient: string;
    needed: number;
    unit: string;
    currentStock: number;
    shortfall: number;
    category?: string;
  }): Promise<any> {
    const exists = await db.execute(sql`
      SELECT 1
      FROM "prep_lists"
      WHERE "id" = ${data.prepListId} AND "organization_id" = ${data.organizationId}
      LIMIT 1
    `);
    if (!((exists as any).rows?.[0])) return null;

    await db.execute(sql`
      UPDATE "prep_list_items"
      SET
        "task" = ${`Buy ${Math.round((data.shortfall ?? 0) * 100) / 100} ${data.unit} ${data.ingredient}`},
        "ingredient" = ${data.ingredient},
        "quantity" = ${String(data.shortfall ?? 0)},
        "unit" = ${data.unit},
        "category" = ${data.category || "other"},
        "needed" = ${String(data.needed ?? 0)},
        "current_stock" = ${String(data.currentStock ?? 0)},
        "shortfall" = ${String(data.shortfall ?? 0)}
      WHERE
        "id" = ${data.itemId}
        AND "prep_list_id" = ${data.prepListId}
        AND "kind" = 'purchase'
    `);
    return this.getPrepListRecord(data.prepListId, data.organizationId);
  },

  async deletePurchaseItem(data: {
    prepListId: string;
    itemId: string;
    organizationId: string;
  }): Promise<any> {
    const exists = await db.execute(sql`
      SELECT 1
      FROM "prep_lists"
      WHERE "id" = ${data.prepListId} AND "organization_id" = ${data.organizationId}
      LIMIT 1
    `);
    if (!((exists as any).rows?.[0])) return null;

    await db.execute(sql`
      DELETE FROM "prep_list_items"
      WHERE
        "id" = ${data.itemId}
        AND "prep_list_id" = ${data.prepListId}
        AND "kind" = 'purchase'
    `);
    return this.getPrepListRecord(data.prepListId, data.organizationId);
  },

  // Event operations
  async getEvents(
    options: {
      organizationId: string;
      page?: number;
      limit?: number;
      search?: string;
      status?: string;
    }
  ) {
    const { organizationId, page = 1, limit = 50, search, status } = options;
    const offset = (page - 1) * limit;

    const conditions = [eq(events.organizationId, organizationId)];

    if (search) {
      conditions.push(
        or(
          ilike(events.name, `%${search}%`),
          ilike(events.description, `%${search}%`),
          ilike(events.venue, `%${search}%`)
        )!
      );
    }

    if (status) {
      conditions.push(eq(events.status, status));
    }

    const whereClause = and(...conditions);

    const eventsResult = await db
      .select()
      .from(events)
      .where(whereClause)
      .orderBy(desc(events.eventDate))
      .limit(limit)
      .offset(offset);

    const totalResult = await db
      .select({ count: count() })
      .from(events)
      .where(whereClause);

    const total = totalResult[0]?.count || 0;

    return {
      events: eventsResult,
      total: Number(total),
      page,
      limit,
    };
  },

  async getEvent(id: string, organizationId: string): Promise<any> {
    const event = await db
      .select()
      .from(events)
      .where(and(eq(events.id, id), eq(events.organizationId, organizationId)))
      .limit(1);
    if (event.length === 0) return null;

    const eventRecipesResult = await db
      .select()
      .from(eventRecipes)
      .leftJoin(recipes, eq(eventRecipes.recipeId, recipes.id))
      .where(eq(eventRecipes.eventId, id));

    return {
      ...event[0],
      recipes: eventRecipesResult.map((er: any) => ({
        id: er.event_recipes.id,
        eventId: er.event_recipes.eventId,
        recipeId: er.event_recipes.recipeId,
        plannedServings: er.event_recipes.plannedServings,
        notes: er.event_recipes.notes,
        createdAt: er.event_recipes.createdAt,
        recipe: er.recipes!,
      })),
    };
  },

  async createEvent(data: InsertEvent & { organizationId: string }): Promise<any> {
    const result = await db
      .insert(events)
      .values(data as any)
      .returning();
    const newEvent = result[0];
    if (!newEvent) return null;

    const menuId = (data as any).menuId;
    if (menuId && newEvent.id && newEvent.guestCount && data.organizationId) {
      const menu = await this.getMenu(menuId, data.organizationId);
      if (menu?.recipes?.length) {
        for (const mr of menu.recipes) {
          const recipeId = mr.recipeId ?? mr.recipe?.id;
          if (recipeId) {
            await this.addRecipeToEvent({
              eventId: newEvent.id,
              recipeId,
              plannedServings: Number(newEvent.guestCount) || 1,
              notes: mr.notes ?? null,
            });
          }
        }
      }
    }
    return newEvent;
  },

  async updateEvent(id: string, organizationId: string, data: UpdateEvent): Promise<any> {
    const result = await db
      .update(events)
      .set(data)
      .where(and(eq(events.id, id), eq(events.organizationId, organizationId)))
      .returning();
    return result[0] || null;
  },

  async deleteEvent(id: string, organizationId: string): Promise<boolean> {
    try {
      const existingEvent = await db
        .select()
        .from(events)
        .where(and(eq(events.id, id), eq(events.organizationId, organizationId)))
        .limit(1);
      if (existingEvent.length === 0) {
        return false;
      }

      await db.delete(events).where(and(eq(events.id, id), eq(events.organizationId, organizationId)));
      return true;
    } catch (error) {
      console.error("Error deleting event:", error);
      return false;
    }
  },

  // Additional methods expected by route files
  async getRecipeWithIngredients(id: string, organizationId: string): Promise<any> {
    return this.getRecipe(id, organizationId);
  },

  async getEventWithRecipes(id: string, organizationId: string): Promise<any> {
    return this.getEvent(id, organizationId);
  },

  // Recipe ingredient management
  async addIngredientToRecipe(data: any): Promise<void> {
    await db.insert(recipeIngredients).values(data);
  },

  async removeIngredientFromRecipe(
    recipeId: string,
    ingredientId: string
  ): Promise<boolean> {
    const result = await db
      .delete(recipeIngredients)
      .where(
        and(
          eq(recipeIngredients.recipeId, recipeId),
          eq(recipeIngredients.ingredientId, ingredientId)
        )
      );
    return (result as any).rowCount > 0;
  },

  // Sub-recipe management
  async addSubRecipeToRecipe(data: any): Promise<void> {
    await db.insert(recipeSubRecipes).values(data);
  },

  // Event recipe management
  async addRecipeToEvent(data: any): Promise<any> {
    const result = await db.insert(eventRecipes).values(data).returning();
    return result[0] as any;
  },

  async removeRecipeFromEvent(
    eventId: string,
    recipeId: string
  ): Promise<boolean> {
    const result = await db
      .delete(eventRecipes)
      .where(
        and(
          eq(eventRecipes.eventId, eventId),
          eq(eventRecipes.recipeId, recipeId)
        )
      );
    return (result as any).rowCount > 0;
  },

  async updateEventRecipe(
    eventId: string,
    recipeId: string,
    data: any
  ): Promise<any> {
    const result = await db
      .update(eventRecipes)
      .set(data)
      .where(
        and(
          eq(eventRecipes.eventId, eventId),
          eq(eventRecipes.recipeId, recipeId)
        )
      )
      .returning();
    return result[0] as any;
  },

  // Calculation methods
  async calculateRecipeCosts(recipeId: string, params: { organizationId: string } & Record<string, any>): Promise<any> {
    const recipe = await this.getRecipe(recipeId, params.organizationId);
    if (!recipe) return null;

    const originalServings = Number(recipe.servings) || 1;
    let targetServings = originalServings;

    if (params?.targetServings && params.targetServings > 0) {
      targetServings = params.targetServings;
    } else if (params?.guestCount && params.guestCount > 0) {
      const servingsPerGuest = params?.servingsPerGuest ?? 1;
      targetServings = params.guestCount * servingsPerGuest;
    }

    const baseCalc = computeRecipeCostsFromIngredientLines({
      originalServings,
      targetServings,
      lines: recipe.ingredients || [],
    });

    let originalCost = baseCalc.originalCost;
    let scaledCost = baseCalc.scaledCost;
    let costingComplete = baseCalc.costingComplete;
    let costingStatus = baseCalc.costingStatus;
    const ingredients = baseCalc.ingredients;

    // Add sub-recipe costs (sub-recipes used as ingredients)
    if (recipe.subRecipes && recipe.subRecipes.length > 0) {
      for (const sr of recipe.subRecipes) {
          const subRecipe = sr.subRecipe ?? (await this.getRecipe(sr.subRecipeId, params.organizationId));
        if (subRecipe) {
          const subQuantity = parseFloat(String(sr.quantity)) || 0;
          const subServings = Number(subRecipe.servings) || 1;
          const subTargetServings = subQuantity * subServings * baseCalc.scaleFactor;
          const subCostResult = await this.calculateRecipeCosts(subRecipe.id, {
            organizationId: params.organizationId,
            targetServings: subTargetServings,
          });
          if (subCostResult) {
            originalCost += subCostResult.originalCost * subQuantity;
            scaledCost += subCostResult.scaledCost;
            if (!subCostResult.costingComplete) {
              costingComplete = false;
              costingStatus = "partial";
            }
          }
        }
      }
    }

    const knownSubtotal = baseCalc.knownSubtotal;
    const costPerServing =
      costingComplete && targetServings > 0 ? scaledCost / targetServings : null;

    return {
      id: recipeId,
      name: recipe.name,
      originalCost: roundMoney2(originalCost),
      scaledCost: roundMoney2(scaledCost),
      totalCost: roundMoney2(scaledCost),
      knownSubtotal: roundMoney2(knownSubtotal),
      costPerServing: costPerServing != null ? roundMoney2(costPerServing) : null,
      costingComplete,
      costingStatus,
      pricedIngredientCount: baseCalc.pricedIngredientCount,
      unpricedIngredientCount: baseCalc.unpricedIngredientCount,
      conversionErrorCount: baseCalc.conversionErrorCount,
      scaleFactor: baseCalc.scaleFactor,
      originalServings,
      targetServings,
      ingredients,
    };
  },

  async calculateEventCosts(eventId: string, organizationId: string): Promise<any> {
    const event = await this.getEvent(eventId, organizationId);
    if (!event) {
      return {
        totalCost: 0,
        costPerGuest: 0,
        targetPrice: 0,
        targetPricePerGuest: 0,
        profitAmount: 0,
        profitPercentage: 0,
        costCoveragePercentage: 0,
        breakdown: [],
      };
    }

    const inventoryRows = await this.getInventoryItems(organizationId);
    const inventoryByName = new Map<string, any>();
    for (const item of inventoryRows || []) {
      const key = normalizeName(item.name);
      if (key) inventoryByName.set(key, item);
    }

    const guestCount = Number(event.guestCount) || 0;
    const budgetPercentage = Number(event.budgetPercentage) || 0;
    const costCoveragePercentage = Math.max(0, Math.min(100, budgetPercentage));
    const coverageRatio = costCoveragePercentage > 0 ? costCoveragePercentage / 100 : 0;

    const breakdown: Array<{
      recipeId: string;
      recipeName: string;
      plannedServings: number;
      baseCost: number;
      adjustedCost: number;
    }> = [];

    let totalCost = 0;
    for (const er of event.recipes || []) {
      const recipeId = String(er.recipeId || er.recipe?.id || "");
      if (!recipeId) continue;
      const plannedServings = Number(er.plannedServings) || guestCount || 1;
      const calc = await this.calculateRecipeCosts(recipeId, {
        organizationId,
        targetServings: plannedServings,
      });
      if (!calc) continue;

      const baseCost = Number(calc.totalCost) || 0;
      let adjustedCost = 0;

      let inventoryOverlayComplete = true;

      for (const ingredient of calc.ingredients || []) {
        const ingredientName = String(ingredient.name || "");
        const quantity = Number(ingredient.scaledQuantity) || 0;
        const recipeUnit = String(ingredient.unit || "");
        const inv = inventoryByName.get(normalizeName(ingredientName));
        const invUnitCost = Number(inv?.pricePerUnit ?? inv?.price_per_unit ?? 0) || 0;
        const invUnit = String(inv?.unit || "");

        if (inv && invUnitCost > 0 && invUnit) {
          const overlayLine = computeIngredientLineCost({
            quantity,
            recipeUnit,
            unitPrice: invUnitCost,
            priceUnit: invUnit,
          });
          if (overlayLine.conversionStatus === "ok" && overlayLine.lineCost != null) {
            adjustedCost += overlayLine.lineCost;
          } else {
            inventoryOverlayComplete = false;
            if (ingredient.lineCost != null && ingredient.conversionStatus === "ok") {
              adjustedCost += ingredient.lineCost;
            }
          }
        } else if (ingredient.lineCost != null && ingredient.conversionStatus === "ok") {
          adjustedCost += ingredient.lineCost;
        } else {
          inventoryOverlayComplete = false;
        }
      }

      if (!inventoryOverlayComplete || !Number.isFinite(adjustedCost)) {
        adjustedCost = baseCost;
      }

      totalCost += adjustedCost;
      breakdown.push({
        recipeId,
        recipeName: String(er.recipe?.name || "Recipe"),
        plannedServings,
        baseCost: Math.round(baseCost * 100) / 100,
        adjustedCost: Math.round(adjustedCost * 100) / 100,
      });
    }

    totalCost = Math.round(totalCost * 100) / 100;
    const costPerGuest = guestCount > 0 ? Math.round((totalCost / guestCount) * 100) / 100 : 0;
    const targetPrice =
      coverageRatio > 0 ? Math.round((totalCost / coverageRatio) * 100) / 100 : totalCost;
    const targetPricePerGuest =
      guestCount > 0 ? Math.round((targetPrice / guestCount) * 100) / 100 : 0;
    const profitAmount = Math.round((targetPrice - totalCost) * 100) / 100;
    const profitPercentage =
      targetPrice > 0
        ? Math.round(((profitAmount / targetPrice) * 100) * 100) / 100
        : 0;

    return {
      eventId: String(event.id),
      eventName: String(event.name),
      guestCount,
      totalCost,
      costPerGuest,
      targetPrice,
      targetPricePerGuest,
      profitAmount,
      profitPercentage,
      costCoveragePercentage,
      breakdown,
    };
  },

  async generateShoppingList(
    recipes: any[],
    guestCount?: number
  ): Promise<any> {
    // Placeholder implementation
    return {
      items: [],
      totalCost: 0,
    };
  },

  async generateEventShoppingList(eventId: string): Promise<any> {
    // Placeholder implementation
    return {
      items: [],
      totalCost: 0,
    };
  },

  async adjustRecipeProportions(
    recipeId: string,
    modifiedIngredientId: string,
    newQuantity: number
  ): Promise<any> {
    // Placeholder implementation
    return null;
  },

  async getRecipeNutrition(recipeId: string): Promise<any> {
    // Placeholder implementation
    return {
      totalWeight: 0,
      ingredients: [],
    };
  },

  async compareEvents(eventIds: string[]): Promise<any> {
    // Placeholder implementation
    return {
      comparison: [],
    };
  },

  async getOrganizationBilling(organizationId: string): Promise<any> {
    const result = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);
    return result[0] || null;
  },

  async getOrganizationBillingByStripeCustomerId(
    stripeCustomerId: string
  ): Promise<any | null> {
    const customerId = String(stripeCustomerId || "").trim();
    if (!customerId) return null;
    const result = await db
      .select()
      .from(organizations)
      .where(eq(organizations.stripeCustomerId, customerId))
      .limit(1);
    return result[0] || null;
  },

  async updateOrganizationBillingById(
    organizationId: string,
    data: {
      plan?: string;
      planTier?: string;
      subscriptionStatus?: string;
      stripeCustomerId?: string | null;
      stripeSubscriptionId?: string | null;
      stripePriceId?: string | null;
      billingEmail?: string | null;
      subscriptionCurrentPeriodEnd?: Date | null;
    }
  ): Promise<any> {
    const result = await db
      .update(organizations)
      .set({
        ...data,
        updatedAt: new Date(),
      } as any)
      .where(eq(organizations.id, organizationId))
      .returning();
    return result[0] || null;
  },

  async updateOrganizationBillingByStripeCustomerId(
    stripeCustomerId: string,
    data: {
      plan?: string;
      planTier?: string;
      subscriptionStatus?: string;
      stripeSubscriptionId?: string | null;
      stripePriceId?: string | null;
      billingEmail?: string | null;
      subscriptionCurrentPeriodEnd?: Date | null;
    }
  ): Promise<any> {
    const customerId = String(stripeCustomerId || "").trim();
    if (!customerId) return null;
    const result = await db
      .update(organizations)
      .set({
        ...data,
        updatedAt: new Date(),
      } as any)
      .where(eq(organizations.stripeCustomerId, customerId))
      .returning();
    return result[0] || null;
  },

  // Utility methods for data management
  async initializeSampleData(): Promise<{ success: boolean; message: string }> {
    try {
      await initializeSampleData();
      return { success: true, message: "Sample data initialized successfully" };
    } catch (error) {
      return {
        success: false,
        message: `Failed to initialize sample data: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  },

  async clearAllData(): Promise<{ success: boolean; message: string }> {
    try {
      // Clear all tables in the correct order (respecting foreign key constraints)
      await db.delete(menuRecipes);
      await db.delete(eventRecipes);
      await db.delete(recipeSubRecipes);
      await db.delete(recipeIngredients);
      await db.delete(menus);
      await db.delete(events);
      await db.delete(recipes);
      await db.delete(ingredients);

      return { success: true, message: "All data cleared successfully" };
    } catch (error) {
      return {
        success: false,
        message: `Failed to clear data: ${
          error instanceof Error ? error.message : "Unknown error"
        }`,
      };
    }
  },

  async getDatabaseStatus(): Promise<{
    events: number;
    recipes: number;
    ingredients: number;
    menus: number;
    isHealthy: boolean;
  }> {
    try {
      const [eventsCount, recipesCount, ingredientsCount, menusCount] =
        await Promise.all([
          db.select({ count: count() }).from(events),
          db.select({ count: count() }).from(recipes),
          db.select({ count: count() }).from(ingredients),
          db.select({ count: count() }).from(menus),
        ]);

      return {
        events: Number(eventsCount[0]?.count || 0),
        recipes: Number(recipesCount[0]?.count || 0),
        ingredients: Number(ingredientsCount[0]?.count || 0),
        menus: Number(menusCount[0]?.count || 0),
        isHealthy: true,
      };
    } catch (error) {
      console.error("Database status check failed:", error);
      return {
        events: 0,
        recipes: 0,
        ingredients: 0,
        menus: 0,
        isHealthy: false,
      };
    }
  },

  // Menu operations
  async getMenus(
    options: {
      organizationId: string;
      page?: number;
      limit?: number;
      search?: string;
      category?: string;
    }
  ) {
    const { organizationId, page = 1, limit = 50, search, category } = options;
    const offset = (page - 1) * limit;

    const conditions = [eq(menus.organizationId, organizationId)];

    if (search) {
      conditions.push(
        or(
          ilike(menus.name, `%${search}%`),
          ilike(menus.description, `%${search}%`)
        )!
      );
    }

    if (category) {
      conditions.push(eq(menus.category, category));
    }

    const whereClause = and(...conditions);

    const menusResult = await db
      .select()
      .from(menus)
      .where(whereClause)
      .orderBy(desc(menus.createdAt))
      .limit(limit)
      .offset(offset);

    const totalResult = await db
      .select({ count: count() })
      .from(menus)
      .where(whereClause);

    const total = totalResult[0]?.count || 0;

    // Add recipe count per menu
    const menusWithCount = await Promise.all(
      menusResult.map(async (menu) => {
        const [countRow] = await db
          .select({ count: count() })
          .from(menuRecipes)
          .where(eq(menuRecipes.menuId, menu.id));
        return { ...menu, totalRecipes: Number(countRow?.count || 0) };
      })
    );

    return {
      menus: menusWithCount,
      total: Number(total),
      page,
      limit,
    };
  },

  async getMenuRecipeIds(menuId: string, organizationId: string): Promise<string[]> {
    const [menu] = await db
      .select({ id: menus.id })
      .from(menus)
      .where(and(eq(menus.id, menuId), eq(menus.organizationId, organizationId)))
      .limit(1);
    if (!menu) return [];

    const rows = await db
      .select({ recipeId: menuRecipes.recipeId })
      .from(menuRecipes)
      .where(eq(menuRecipes.menuId, menuId))
      .orderBy(asc(menuRecipes.order));

    return rows.map((r) => String(r.recipeId));
  },

  async getLatestEventQuote(eventId: string, organizationId: string) {
    const [quote] = await db
      .select()
      .from(eventQuotes)
      .where(and(eq(eventQuotes.eventId, eventId), eq(eventQuotes.organizationId, organizationId)))
      .orderBy(desc(eventQuotes.version))
      .limit(1);
    return quote || null;
  },

  async getMenu(id: string, organizationId: string): Promise<any> {
    const menu = await db.select().from(menus).where(and(eq(menus.id, id), eq(menus.organizationId, organizationId))).limit(1);
    if (menu.length === 0) return null;

    const menuRecipesResult = await db
      .select()
      .from(menuRecipes)
      .leftJoin(recipes, eq(menuRecipes.recipeId, recipes.id))
      .where(eq(menuRecipes.menuId, id))
      .orderBy(asc(menuRecipes.order));

    const recipesWithDetails = await Promise.all(
      menuRecipesResult.map(async (mr: any) => {
        const fullRecipe = await this.getRecipe(mr.recipes!.id, organizationId);
        return {
          id: mr.menu_recipes.id,
          menuId: mr.menu_recipes.menuId,
          recipeId: mr.menu_recipes.recipeId,
          order: mr.menu_recipes.order,
          notes: mr.menu_recipes.notes,
          createdAt: mr.menu_recipes.createdAt,
          recipe: fullRecipe || mr.recipes!,
        };
      })
    );

    return {
      ...menu[0],
      recipes: recipesWithDetails,
    };
  },

  async createMenu(data: InsertMenu & { organizationId: string }): Promise<any> {
    const result = await db
      .insert(menus)
      .values(data as any)
      .returning();
    return result[0];
  },

  async updateMenu(id: string, organizationId: string, data: UpdateMenu): Promise<any> {
    const result = await db
      .update(menus)
      .set(data)
      .where(and(eq(menus.id, id), eq(menus.organizationId, organizationId)))
      .returning();
    return result[0] || null;
  },

  async deleteMenu(id: string, organizationId: string): Promise<boolean> {
    try {
      const existingMenu = await db
        .select()
        .from(menus)
        .where(and(eq(menus.id, id), eq(menus.organizationId, organizationId)))
        .limit(1);
      if (existingMenu.length === 0) {
        return false;
      }

      await db.delete(menus).where(and(eq(menus.id, id), eq(menus.organizationId, organizationId)));
      return true;
    } catch (error) {
      console.error("Error deleting menu:", error);
      return false;
    }
  },

  // Menu recipe management
  async addRecipeToMenu(data: any): Promise<any> {
    const result = await db.insert(menuRecipes).values(data).returning();
    return result[0] as any;
  },

  async removeRecipeFromMenu(
    menuId: string,
    recipeId: string
  ): Promise<boolean> {
    const result = await db
      .delete(menuRecipes)
      .where(
        and(eq(menuRecipes.menuId, menuId), eq(menuRecipes.recipeId, recipeId))
      );
    return (result as any).rowCount > 0;
  },

  async updateMenuRecipe(
    menuId: string,
    recipeId: string,
    data: any
  ): Promise<any> {
    const result = await db
      .update(menuRecipes)
      .set(data)
      .where(
        and(eq(menuRecipes.menuId, menuId), eq(menuRecipes.recipeId, recipeId))
      )
      .returning();
    return result[0] as any;
  },
};
