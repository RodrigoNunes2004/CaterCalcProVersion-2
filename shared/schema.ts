import {
  pgTable,
  text,
  timestamp,
  boolean,
  uuid,
  decimal,
  integer,
  varchar,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { z } from "zod";

// Organizations table (multi-tenant: every catering business is one org)
export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  plan: varchar("plan", { length: 20 }).default("trial"), // trial | pro | enterprise
  planTier: varchar("plan_tier", { length: 20 }).default("starter"), // starter | pro | ai
  trialEndsAt: timestamp("trial_ends_at"),
  subscriptionStatus: varchar("subscription_status", {
    length: 20,
  }).default("trialing"), // trialing | active | cancelled
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  stripePriceId: text("stripe_price_id"),
  billingEmail: text("billing_email"),
  subscriptionCurrentPeriodEnd: timestamp("subscription_current_period_end"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Users table (belongs to organization)
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name"),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: varchar("role", { length: 20 }).notNull().default("owner"), // owner | manager | staff
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Recipes table
export const recipes = pgTable("recipes", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  description: text("description"),
  servings: integer("servings").notNull().default(1),
  instructions: text("instructions"),
  category: varchar("category", { length: 50 }).default("main"), // appetizer, main, dessert, beverage
  prepTime: integer("prep_time"), // in minutes
  cookTime: integer("cook_time"), // in minutes
  passivePrepTime: integer("passive_prep_time"),
  isSubRecipe: boolean("is_sub_recipe").default(false),
  isAIGenerated: boolean("is_ai_generated").default(false),
  aiPrompt: text("ai_prompt"),
  aiApprovalStatus: varchar("ai_approval_status", { length: 20 }).default("approved"),
  aiCostingStatus: varchar("ai_costing_status", { length: 20 }).default("complete"),
  cuisine: varchar("cuisine", { length: 80 }),
  serviceStyle: varchar("service_style", { length: 80 }),
  recipeImageUrl: text("recipe_image_url"),
  recipeImageSource: varchar("recipe_image_source", { length: 30 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Ingredients table
export const ingredients = pgTable("ingredients", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(), // unique per org, not globally
  defaultUnit: varchar("default_unit", { length: 20 }).notNull(), // cups, grams, oz, etc.
  costPerUnit: decimal("cost_per_unit", { precision: 10, scale: 2 }).notNull(),
  category: varchar("category", { length: 50 }), // dairy, meat, vegetable, etc.
  supplier: text("supplier"),
  packSize: decimal("pack_size", { precision: 10, scale: 4 }),
  packUnit: varchar("pack_unit", { length: 20 }),
  lastPriceDate: timestamp("last_price_date"),
  density: decimal("density", { precision: 8, scale: 4 }), // for volume to weight conversions (g/ml)
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Recipe-Ingredient relationships
export const recipeIngredients = pgTable("recipe_ingredients", {
  id: uuid("id").defaultRandom().primaryKey(),
  recipeId: uuid("recipe_id")
    .references(() => recipes.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id")
    .references(() => ingredients.id, { onDelete: "cascade" })
    .notNull(),
  quantity: decimal("quantity", { precision: 10, scale: 4 }).notNull(),
  unit: varchar("unit", { length: 20 }).notNull(),
  notes: text("notes"), // optional notes for this ingredient in this recipe
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Sub-recipe relationships (for complex recipes that use other recipes as ingredients)
export const recipeSubRecipes = pgTable("recipe_sub_recipes", {
  id: uuid("id").defaultRandom().primaryKey(),
  parentRecipeId: uuid("parent_recipe_id")
    .references(() => recipes.id, { onDelete: "cascade" })
    .notNull(),
  subRecipeId: uuid("sub_recipe_id")
    .references(() => recipes.id, { onDelete: "cascade" })
    .notNull(),
  quantity: decimal("quantity", { precision: 10, scale: 4 }).notNull(), // how many servings of sub-recipe needed
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Recipe / AI visual reference images.
 * Binary bytes live in object storage (local/mock; Blob only with approval).
 * Metadata only in Postgres — never large base64.
 */
export const recipeImages = pgTable("recipe_images", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "cascade" }),
  draftId: varchar("draft_id", { length: 80 }),
  generationSessionId: varchar("generation_session_id", { length: 80 }),
  storageKey: text("storage_key").notNull(),
  thumbnailStorageKey: text("thumbnail_storage_key"),
  mimeType: varchar("mime_type", { length: 80 }).notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  width: integer("width"),
  height: integer("height"),
  /** upload | camera | clipboard | ai_concept */
  source: varchar("source", { length: 30 }).notNull(),
  /** visual_reference | recipe_photo */
  purpose: varchar("purpose", { length: 40 }).notNull().default("visual_reference"),
  /** dish_inspiration | recipe_extraction | available_ingredients | plating_reference | unspecified */
  analysisIntent: varchar("analysis_intent", { length: 40 }).default("unspecified"),
  category: varchar("category", { length: 40 }).default("other"),
  caption: text("caption"),
  altText: text("alt_text"),
  originalFilename: text("original_filename"),
  contentHash: varchar("content_hash", { length: 64 }),
  isPrimary: boolean("is_primary").default(false),
  sortOrder: integer("sort_order").default(0),
  analysisStatus: varchar("analysis_status", { length: 30 }).default("not_analysed"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at"),
});

// Events table for managing catering events
export const events = pgTable("events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  description: text("description"),
  eventType: varchar("event_type", { length: 50 }), // buffet, morning-tea, canapes, etc.
  eventDate: timestamp("event_date").notNull(),
  guestCount: integer("guest_count").notNull(),
  venue: text("venue"),
  menuId: uuid("menu_id").references(() => menus.id, { onDelete: "set null" }), // optional menu associated with event
  budgetPercentage: decimal("budget_percentage", {
    precision: 5,
    scale: 2,
  }).default("0"), // optional profit margin percentage
  status: varchar("status", { length: 20 }).default("planning"), // planning, confirmed, completed
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Event-Recipe relationships (which recipes are planned for which events)
export const eventRecipes = pgTable("event_recipes", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  recipeId: uuid("recipe_id")
    .references(() => recipes.id, { onDelete: "cascade" })
    .notNull(),
  plannedServings: integer("planned_servings").notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Event non-food cost & charge items
export const eventCostItems = pgTable("event_cost_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  category: varchar("category", { length: 30 }).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  quantity: decimal("quantity", { precision: 10, scale: 2 }).notNull().default("1"),
  unit: varchar("unit", { length: 30 }).notNull().default("unit"),
  internalUnitCost: decimal("internal_unit_cost", { precision: 10, scale: 2 })
    .notNull()
    .default("0"),
  pricingMode: varchar("pricing_mode", { length: 20 }).notNull().default("custom"),
  clientUnitPrice: decimal("client_unit_price", { precision: 10, scale: 2 })
    .notNull()
    .default("0"),
  showOnQuote: boolean("show_on_quote").notNull().default(true),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Immutable issued client quotes for events
export const eventQuotes = pgTable("event_quotes", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  quoteNumber: varchar("quote_number", { length: 40 }).notNull(),
  version: integer("version").notNull().default(1),
  status: varchar("status", { length: 20 }).notNull().default("issued"),
  parentQuoteId: uuid("parent_quote_id"),
  supersededByQuoteId: uuid("superseded_by_quote_id"),
  supersededAt: timestamp("superseded_at"),
  revisionReason: text("revision_reason"),
  shareToken: text("share_token"),
  shareTokenExpiresAt: timestamp("share_token_expires_at"),
  shareTokenRevokedAt: timestamp("share_token_revoked_at"),
  acceptedAt: timestamp("accepted_at"),
  acceptedByName: text("accepted_by_name"),
  acceptedByEmail: text("accepted_by_email"),
  acceptanceNote: text("acceptance_note"),
  acceptedIp: varchar("accepted_ip", { length: 100 }),
  clientName: text("client_name").notNull(),
  clientEmail: text("client_email"),
  clientPhone: text("client_phone"),
  brandName: text("brand_name").notNull(),
  brandEmail: text("brand_email"),
  brandPhone: text("brand_phone"),
  brandAddress: text("brand_address"),
  eventNameSnapshot: text("event_name_snapshot").notNull(),
  eventDateSnapshot: timestamp("event_date_snapshot").notNull(),
  venueSnapshot: text("venue_snapshot"),
  guestCountSnapshot: integer("guest_count_snapshot").notNull().default(0),
  clientLineItemsJson: text("client_line_items_json").notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  gstEnabled: boolean("gst_enabled").notNull().default(true),
  gstRate: decimal("gst_rate", { precision: 5, scale: 4 }).notNull().default("0.1500"),
  subtotalExclGst: decimal("subtotal_excl_gst", { precision: 12, scale: 2 }).notNull(),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull(),
  totalInclGst: decimal("total_incl_gst", { precision: 12, scale: 2 }).notNull(),
  pricePerGuestExclGst: decimal("price_per_guest_excl_gst", { precision: 12, scale: 2 }).notNull(),
  pricePerGuestInclGst: decimal("price_per_guest_incl_gst", { precision: 12, scale: 2 }).notNull(),
  validUntil: timestamp("valid_until"),
  notes: text("notes"),
  terms: text("terms"),
  internalCostSnapshotJson: text("internal_cost_snapshot_json").notNull(),
  issuedByUserId: uuid("issued_by_user_id"),
  issuedAt: timestamp("issued_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Menus table for managing menu collections
export const menus = pgTable("menus", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(),
  description: text("description"),
  category: varchar("category", { length: 50 }).notNull(), // corporate, wedding, casual, etc.
  isActive: boolean("is_active").default(true),
  totalCost: decimal("total_cost", { precision: 10, scale: 2 }).default("0"),
  totalRecipes: integer("total_recipes").default(0),
  avgPrepTime: integer("avg_prep_time").default(0), // in minutes
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Inventory (stock levels for prep list / shopping list)
export const inventory = pgTable("inventory", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  name: text("name").notNull(), // product/ingredient name for matching recipes
  category: varchar("category", { length: 50 }).default("General"),
  type: text("type"),
  location: text("location").default("Storage"),
  currentStock: decimal("current_stock", { precision: 10, scale: 4 }).notNull().default("0"),
  unit: varchar("unit", { length: 20 }).notNull(),
  pricePerUnit: decimal("price_per_unit", { precision: 10, scale: 4 }).default("0"),
  gstInclusive: boolean("gst_inclusive").default(false),
  minimumStock: decimal("minimum_stock", { precision: 10, scale: 4 }).default("0"),
  supplier: text("supplier"),
  expiryDate: timestamp("expiry_date"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Event cost snapshots (historical analytics, immutable point-in-time numbers)
export const eventSnapshots = pgTable("event_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  totalCost: decimal("total_cost", { precision: 12, scale: 2 }).notNull().default("0"),
  targetPrice: decimal("target_price", { precision: 12, scale: 2 }).notNull().default("0"),
  profit: decimal("profit", { precision: 12, scale: 2 }).notNull().default("0"),
  profitMargin: decimal("profit_margin", { precision: 7, scale: 2 }).notNull().default("0"),
  guestCount: integer("guest_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Inventory movement ledger for reporting and spend analysis
export const inventoryTransactions = pgTable("inventory_transactions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  inventoryId: uuid("inventory_id")
    .references(() => inventory.id, { onDelete: "cascade" })
    .notNull(),
  quantityChange: decimal("quantity_change", { precision: 12, scale: 4 }).notNull(),
  reason: varchar("reason", { length: 40 }).notNull(), // prep_deduction | manual | restock
  referenceId: uuid("reference_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Menu-Recipe relationships (which recipes are included in which menus)
export const menuRecipes = pgTable("menu_recipes", {
  id: uuid("id").defaultRandom().primaryKey(),
  menuId: uuid("menu_id")
    .references(() => menus.id, { onDelete: "cascade" })
    .notNull(),
  recipeId: uuid("recipe_id")
    .references(() => recipes.id, { onDelete: "cascade" })
    .notNull(),
  order: integer("order").default(0), // for ordering recipes within a menu
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Customer payments and balances
export const eventPayments = pgTable("event_payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  quoteId: uuid("quote_id").references(() => eventQuotes.id, {
    onDelete: "set null",
  }),
  paymentNumber: varchar("payment_number", { length: 40 }).notNull(),
  status: varchar("status", { length: 20 }).notNull().default("completed"),
  paymentType: varchar("payment_type", { length: 30 }).notNull().default("manual_deposit"),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  stripeChargeId: text("stripe_charge_id"),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  stripeInvoiceId: text("stripe_invoice_id"),
  stripeEventId: text("stripe_event_id"),
  clientName: text("client_name"),
  clientEmail: text("client_email"),
  dueDate: timestamp("due_date"),
  paidAt: timestamp("paid_at"),
  notes: text("notes"),
  recordedByUserId: uuid("recorded_by_user_id"),
  recordedByName: text("recorded_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const eventReminders = pgTable("event_reminders", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  reminderType: varchar("reminder_type", { length: 30 }).notNull().default("balance_due"),
  status: varchar("status", { length: 20 }).notNull().default("scheduled"),
  scheduledFor: timestamp("scheduled_for").notNull(),
  sentAt: timestamp("sent_at"),
  recipientEmail: text("recipient_email").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  stripePaymentLinkId: text("stripe_payment_link_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const xeroInvoiceExports = pgTable("xero_invoice_exports", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  quoteId: uuid("quote_id").references(() => eventQuotes.id, {
    onDelete: "set null",
  }),
  invoiceNumber: varchar("invoice_number", { length: 40 }).notNull(),
  xeroContactName: text("xero_contact_name").notNull(),
  xeroContactEmail: text("xero_contact_email"),
  invoiceDate: timestamp("invoice_date").notNull(),
  dueDate: timestamp("due_date"),
  status: varchar("status", { length: 20 }).notNull().default("draft"),
  subtotalExclGst: decimal("subtotal_excl_gst", { precision: 12, scale: 2 }).notNull(),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull(),
  totalInclGst: decimal("total_incl_gst", { precision: 12, scale: 2 }).notNull(),
  depositDeducted: decimal("deposit_deducted", { precision: 12, scale: 2 }).notNull().default("0"),
  amountDue: decimal("amount_due", { precision: 12, scale: 2 }).notNull(),
  lineItemsJson: text("line_items_json").notNull().default("[]"),
  rawExportJson: text("raw_export_json").notNull().default("{}"),
  validatedAgainstTestOrg: boolean("validated_against_test_org").notNull().default(false),
  exportedAt: timestamp("exported_at"),
  exportedByUserId: uuid("exported_by_user_id"),
  exportedByName: text("exported_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const xeroConnections = pgTable("xero_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  status: varchar("status", { length: 30 }).notNull().default("disconnected"),
  tenantId: varchar("tenant_id", { length: 80 }),
  tenantName: text("tenant_name"),
  tenantType: varchar("tenant_type", { length: 30 }),
  authEventId: varchar("auth_event_id", { length: 120 }),
  scopes: text("scopes").notNull().default(""),
  tokenExpiresAt: timestamp("token_expires_at"),
  tokenEncrypted: text("token_encrypted"),
  connectedByUserId: uuid("connected_by_user_id"),
  disconnectedAt: timestamp("disconnected_at"),
  lastSyncAt: timestamp("last_sync_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const xeroOauthStates = pgTable("xero_oauth_states", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  userId: uuid("user_id"),
  state: varchar("state", { length: 140 }).notNull(),
  status: varchar("status", { length: 30 }).notNull().default("pending"),
  redirectUri: text("redirect_uri").notNull(),
  scopes: text("scopes").notNull().default(""),
  tokenEncrypted: text("token_encrypted"),
  tenantsJson: text("tenants_json").notNull().default("[]"),
  expiresAt: timestamp("expires_at").notNull(),
  consumedAt: timestamp("consumed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  oauthStateUnique: uniqueIndex("xero_oauth_states_state_unique").on(table.state),
}));

export const xeroLocationMappings = pgTable("xero_location_mappings", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  connectionId: uuid("connection_id")
    .references(() => xeroConnections.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id")
    .references(() => locations.id, { onDelete: "cascade" })
    .notNull(),
  salesAccountCode: varchar("sales_account_code", { length: 20 }).notNull().default("200"),
  defaultTaxType: varchar("default_tax_type", { length: 40 }).notNull().default("OUTPUT2"),
  trackingCategoryId: varchar("tracking_category_id", { length: 80 }),
  trackingOptionId: varchar("tracking_option_id", { length: 80 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  orgLocationMapUnique: uniqueIndex("xero_location_mappings_org_location_unique").on(
    table.organizationId,
    table.locationId
  ),
}));

export const xeroInvoiceSyncs = pgTable("xero_invoice_syncs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  connectionId: uuid("connection_id")
    .references(() => xeroConnections.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  eventId: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  quoteId: uuid("quote_id").references(() => eventQuotes.id, { onDelete: "set null" }),
  localInvoiceId: uuid("local_invoice_id").references(() => xeroInvoiceExports.id, { onDelete: "set null" }),
  localInvoiceNumber: varchar("local_invoice_number", { length: 60 }).notNull(),
  externalReference: varchar("external_reference", { length: 100 }).notNull(),
  xeroInvoiceId: varchar("xero_invoice_id", { length: 80 }),
  xeroInvoiceNumber: varchar("xero_invoice_number", { length: 60 }),
  status: varchar("status", { length: 30 }).notNull().default("unsynced"),
  syncAttempts: integer("sync_attempts").notNull().default(0),
  lastHttpStatus: integer("last_http_status"),
  lastError: text("last_error"),
  payloadHash: varchar("payload_hash", { length: 80 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  payloadJson: text("payload_json").notNull().default("{}"),
  resultJson: text("result_json").notNull().default("{}"),
  approvedByUserId: uuid("approved_by_user_id"),
  syncedAt: timestamp("synced_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  orgExternalRefUnique: uniqueIndex("xero_invoice_syncs_org_external_ref_unique").on(
    table.organizationId,
    table.externalReference
  ),
}));

export const xeroSyncAttempts = pgTable("xero_sync_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  syncId: uuid("sync_id")
    .references(() => xeroInvoiceSyncs.id, { onDelete: "cascade" })
    .notNull(),
  attemptNumber: integer("attempt_number").notNull().default(1),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  requestUrl: text("request_url").notNull(),
  method: varchar("method", { length: 10 }).notNull().default("POST"),
  status: varchar("status", { length: 30 }).notNull().default("pending"),
  httpStatus: integer("http_status"),
  errorMessage: text("error_message"),
  requestJson: text("request_json").notNull().default("{}"),
  responseJson: text("response_json").notNull().default("{}"),
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const xeroCreditNotes = pgTable("xero_credit_notes", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  syncId: uuid("sync_id")
    .references(() => xeroInvoiceSyncs.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  status: varchar("status", { length: 30 }).notNull().default("draft_review"),
  reason: text("reason").notNull(),
  amount: decimal("amount", { precision: 12, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  creditDate: timestamp("credit_date").notNull(),
  xeroCreditNoteId: varchar("xero_credit_note_id", { length: 80 }),
  xeroCreditNoteNumber: varchar("xero_credit_note_number", { length: 60 }),
  allocationStatus: varchar("allocation_status", { length: 30 }).notNull().default("pending"),
  allocationJson: text("allocation_json").notNull().default("{}"),
  reviewedByUserId: uuid("reviewed_by_user_id"),
  reviewedAt: timestamp("reviewed_at"),
  lastError: text("last_error"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const eventDriverRuns = pgTable("event_driver_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  runDate: timestamp("run_date").notNull(),
  title: text("title").notNull(),
  driverName: text("driver_name"),
  status: varchar("status", { length: 20 }).notNull().default("scheduled"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const eventDriverRunStops = pgTable("event_driver_run_stops", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  runId: uuid("run_id")
    .references(() => eventDriverRuns.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  stopOrder: integer("stop_order").notNull().default(1),
  timeWindow: varchar("time_window", { length: 50 }).notNull(),
  deliveryAddress: text("delivery_address").notNull(),
  contactName: text("contact_name").notNull(),
  contactPhone: text("contact_phone").notNull(),
  dropOffNotes: text("drop_off_notes"),
  status: varchar("status", { length: 20 }).notNull().default("pending"),
  deliveredAt: timestamp("delivered_at"),
  deliveredByName: text("delivered_by_name"),
  itemsSummaryJson: text("items_summary_json").notNull().default("[]"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supplierCsvMappings = pgTable("supplier_csv_mappings", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  supplierName: text("supplier_name").notNull(),
  mappingName: text("mapping_name").notNull(),
  delimiter: varchar("delimiter", { length: 5 }).notNull().default(","),
  hasHeaderRow: boolean("has_header_row").notNull().default(true),
  columnMapJson: text("column_map_json").notNull().default("{}"),
  defaultUnit: varchar("default_unit", { length: 20 }),
  lastUsedAt: timestamp("last_used_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supplierImportBatches = pgTable("supplier_import_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  supplierName: text("supplier_name").notNull(),
  filename: text("filename").notNull(),
  contentHash: text("content_hash").notNull(),
  mappingId: uuid("mapping_id"),
  effectiveDate: timestamp("effective_date"),
  status: varchar("status", { length: 30 }).notNull().default("pending_review"),
  rowCount: integer("row_count").notNull().default(0),
  matchedCount: integer("matched_count").notNull().default(0),
  ambiguousCount: integer("ambiguous_count").notNull().default(0),
  unmatchedCount: integer("unmatched_count").notNull().default(0),
  unchangedCount: integer("unchanged_count").notNull().default(0),
  appliedCount: integer("applied_count").notNull().default(0),
  alertCount: integer("alert_count").notNull().default(0),
  previewSnapshotJson: text("preview_snapshot_json").notNull().default("{}"),
  impactSnapshotJson: text("impact_snapshot_json").notNull().default("{}"),
  uploadedByUserId: uuid("uploaded_by_user_id"),
  uploadedByName: text("uploaded_by_name"),
  approvedByUserId: uuid("approved_by_user_id"),
  approvedByName: text("approved_by_name"),
  approvedAt: timestamp("approved_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supplierPriceHistory = pgTable("supplier_price_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id"),
  inventoryId: uuid("inventory_id"),
  itemName: text("item_name").notNull(),
  supplierName: text("supplier_name").notNull(),
  packSize: decimal("pack_size", { precision: 10, scale: 4 }).notNull().default("1"),
  packUnit: varchar("pack_unit", { length: 20 }).notNull(),
  normalizedUnit: varchar("normalized_unit", { length: 20 }).notNull(),
  oldPackPrice: decimal("old_pack_price", { precision: 12, scale: 4 }),
  newPackPrice: decimal("new_pack_price", { precision: 12, scale: 4 }),
  oldUnitPrice: decimal("old_unit_price", { precision: 12, scale: 4 }).notNull(),
  newUnitPrice: decimal("new_unit_price", { precision: 12, scale: 4 }).notNull(),
  changeAmount: decimal("change_amount", { precision: 12, scale: 4 }).notNull(),
  changePercentage: decimal("change_percentage", { precision: 8, scale: 2 }).notNull(),
  effectiveDate: timestamp("effective_date").notNull(),
  source: varchar("source", { length: 30 }).notNull().default("manual"),
  importBatchId: uuid("import_batch_id"),
  notes: text("notes"),
  changedByUserId: uuid("changed_by_user_id"),
  changedByName: text("changed_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supplierItemAliases = pgTable("supplier_item_aliases", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  supplierName: text("supplier_name").notNull(),
  supplierSku: text("supplier_sku"),
  supplierItemName: text("supplier_item_name").notNull(),
  ingredientId: uuid("ingredient_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supplierAlertRules = pgTable("supplier_alert_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  priceIncreasePctThreshold: decimal("price_increase_pct_threshold", {
    precision: 8,
    scale: 2,
  })
    .notNull()
    .default("5"),
  criticalIncreasePctThreshold: decimal("critical_increase_pct_threshold", {
    precision: 8,
    scale: 2,
  })
    .notNull()
    .default("12"),
  minMarginPctThreshold: decimal("min_margin_pct_threshold", { precision: 8, scale: 2 })
    .notNull()
    .default("60"),
  marginDropPctThreshold: decimal("margin_drop_pct_threshold", { precision: 8, scale: 2 })
    .notNull()
    .default("2"),
  alertOnDecrease: boolean("alert_on_decrease").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supplierPriceAlerts = pgTable("supplier_price_alerts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id"),
  ingredientName: text("ingredient_name").notNull(),
  supplierName: text("supplier_name").notNull(),
  priceHistoryId: uuid("price_history_id"),
  importBatchId: uuid("import_batch_id"),
  alertType: varchar("alert_type", { length: 40 }).notNull(),
  severity: varchar("severity", { length: 20 }).notNull().default("warning"),
  title: text("title").notNull(),
  detail: text("detail").notNull(),
  oldValue: decimal("old_value", { precision: 12, scale: 4 }).notNull().default("0"),
  newValue: decimal("new_value", { precision: 12, scale: 4 }).notNull().default("0"),
  deltaPct: decimal("delta_pct", { precision: 8, scale: 2 }).notNull().default("0"),
  affectedDraftQuoteIdsJson: text("affected_draft_quote_ids_json").notNull().default("[]"),
  affectedConfirmedEventIdsJson: text("affected_confirmed_event_ids_json")
    .notNull()
    .default("[]"),
  status: varchar("status", { length: 20 }).notNull().default("open"),
  acknowledgedByName: text("acknowledged_by_name"),
  acknowledgedAt: timestamp("acknowledged_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const aiSupplierExtractions = pgTable("ai_supplier_extractions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  supplierName: text("supplier_name").notNull(),
  filename: text("filename").notNull(),
  fileType: varchar("file_type", { length: 20 }).notNull(),
  fileSize: integer("file_size").notNull().default(0),
  contentHash: text("content_hash").notNull(),
  status: varchar("status", { length: 30 }).notNull().default("pending_review"),
  rowCount: integer("row_count").notNull().default(0),
  highConfidenceCount: integer("high_confidence_count").notNull().default(0),
  lowConfidenceCount: integer("low_confidence_count").notNull().default(0),
  reviewRequiredCount: integer("review_required_count").notNull().default(0),
  routedBatchId: uuid("routed_batch_id"),
  rawExtractedJson: text("raw_extracted_json").notNull().default("[]"),
  reviewedRowsJson: text("reviewed_rows_json"),
  impactSnapshotJson: text("impact_snapshot_json").notNull().default("{}"),
  failureReason: text("failure_reason"),
  extractedByUserId: uuid("extracted_by_user_id"),
  extractedByName: text("extracted_by_name"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const eventProposals = pgTable("event_proposals", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  quoteId: uuid("quote_id").references(() => eventQuotes.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  version: integer("version").notNull().default(1),
  status: varchar("status", { length: 20 }).notNull().default("draft"),
  coverNarrative: text("cover_narrative").notNull(),
  menuDescriptionsJson: text("menu_descriptions_json").notNull().default("[]"),
  serviceOverview: text("service_overview"),
  dietaryStatement: text("dietary_statement").notNull().default(""),
  verifiedDietaryNotesJson: text("verified_dietary_notes_json").notNull().default("[]"),
  unverifiedAllergenClaimsJson: text("unverified_allergen_claims_json")
    .notNull()
    .default("[]"),
  allAllergensReviewed: boolean("all_allergens_reviewed").notNull().default(false),
  lockedQuoteTotal: decimal("locked_quote_total", { precision: 12, scale: 2 }).notNull(),
  lockedSubtotal: decimal("locked_subtotal", { precision: 12, scale: 2 }).notNull(),
  lockedGst: decimal("locked_gst", { precision: 12, scale: 2 }).notNull(),
  lockedPricePerGuest: decimal("locked_price_per_guest", { precision: 12, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  reviewedByUserId: uuid("reviewed_by_user_id"),
  reviewedByName: text("reviewed_by_name"),
  reviewedAt: timestamp("reviewed_at"),
  publishedAt: timestamp("published_at"),
  finalAcceptedText: text("final_accepted_text"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const locations = pgTable("locations", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  code: varchar("code", { length: 30 }).notNull(),
  name: text("name").notNull(),
  timezone: varchar("timezone", { length: 80 }).notNull().default("Pacific/Auckland"),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  defaultGstRate: decimal("default_gst_rate", { precision: 6, scale: 4 }).notNull().default("0.1500"),
  address: text("address"),
  isActive: boolean("is_active").notNull().default(true),
  brandingJson: text("branding_json").notNull().default("{}"),
  settingsJson: text("settings_json").notNull().default("{}"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const locationUsers = pgTable("location_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id")
    .references(() => locations.id, { onDelete: "cascade" })
    .notNull(),
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  role: varchar("role", { length: 30 }).notNull().default("staff"),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const inventoryTransfers = pgTable("inventory_transfers", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  fromLocationId: uuid("from_location_id").references(() => locations.id, { onDelete: "set null" }),
  toLocationId: uuid("to_location_id").references(() => locations.id, { onDelete: "set null" }),
  status: varchar("status", { length: 30 }).notNull().default("requested"),
  requestedByUserId: uuid("requested_by_user_id"),
  approvedByUserId: uuid("approved_by_user_id"),
  dispatchedByUserId: uuid("dispatched_by_user_id"),
  receivedByUserId: uuid("received_by_user_id"),
  dispatchedAt: timestamp("dispatched_at"),
  receivedAt: timestamp("received_at"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const inventoryTransferLines = pgTable("inventory_transfer_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  transferId: uuid("transfer_id")
    .references(() => inventoryTransfers.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id").references(() => ingredients.id, { onDelete: "set null" }),
  ingredientName: text("ingredient_name").notNull(),
  unit: varchar("unit", { length: 20 }).notNull(),
  requestedQty: decimal("requested_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  dispatchedQty: decimal("dispatched_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  receivedQty: decimal("received_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  discrepancyQty: decimal("discrepancy_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supplierPurchaseOrders = pgTable("supplier_purchase_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  supplierName: text("supplier_name").notNull(),
  poNumber: varchar("po_number", { length: 50 }).notNull(),
  status: varchar("status", { length: 30 }).notNull().default("draft"),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  subtotal: decimal("subtotal", { precision: 12, scale: 2 }).notNull().default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  total: decimal("total", { precision: 12, scale: 2 }).notNull().default("0"),
  requiredBy: timestamp("required_by"),
  sentAt: timestamp("sent_at"),
  createdByUserId: uuid("created_by_user_id"),
  approvedByUserId: uuid("approved_by_user_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  orgPoUnique: uniqueIndex("supplier_purchase_orders_org_po_unique").on(
    table.organizationId,
    table.poNumber
  ),
}));

export const supplierPurchaseOrderLines = pgTable("supplier_purchase_order_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  purchaseOrderId: uuid("purchase_order_id")
    .references(() => supplierPurchaseOrders.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id").references(() => ingredients.id, { onDelete: "set null" }),
  sku: text("sku"),
  itemName: text("item_name").notNull(),
  packSize: decimal("pack_size", { precision: 10, scale: 4 }).notNull().default("1"),
  packUnit: varchar("pack_unit", { length: 20 }).notNull().default("unit"),
  orderedQty: decimal("ordered_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  receivedQty: decimal("received_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  unitCost: decimal("unit_cost", { precision: 12, scale: 4 }).notNull().default("0"),
  lineTotal: decimal("line_total", { precision: 12, scale: 2 }).notNull().default("0"),
  status: varchar("status", { length: 30 }).notNull().default("draft"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supplierInvoices = pgTable("supplier_invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  supplierName: text("supplier_name").notNull(),
  invoiceNumber: varchar("invoice_number", { length: 60 }).notNull(),
  sourceHash: text("source_hash"),
  status: varchar("status", { length: 30 }).notNull().default("scanned"),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  taxRate: decimal("tax_rate", { precision: 6, scale: 4 }).notNull().default("0.1500"),
  subtotal: decimal("subtotal", { precision: 12, scale: 2 }).notNull().default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  total: decimal("total", { precision: 12, scale: 2 }).notNull().default("0"),
  invoiceDate: timestamp("invoice_date"),
  matchedPurchaseOrderId: uuid("matched_purchase_order_id").references(() => supplierPurchaseOrders.id, {
    onDelete: "set null",
  }),
  rawExtractedJson: text("raw_extracted_json").notNull().default("{}"),
  reconciliationJson: text("reconciliation_json").notNull().default("{}"),
  createdByUserId: uuid("created_by_user_id"),
  postedAt: timestamp("posted_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  orgSupplierInvoiceUnique: uniqueIndex("supplier_invoices_org_supplier_invoice_unique").on(
    table.organizationId,
    table.supplierName,
    table.invoiceNumber
  ),
  orgSourceHashUnique: uniqueIndex("supplier_invoices_org_source_hash_unique").on(
    table.organizationId,
    table.sourceHash
  ),
}));

export const supplierInvoiceLines = pgTable("supplier_invoice_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id")
    .references(() => supplierInvoices.id, { onDelete: "cascade" })
    .notNull(),
  purchaseOrderLineId: uuid("purchase_order_line_id").references(() => supplierPurchaseOrderLines.id, {
    onDelete: "set null",
  }),
  sku: text("sku"),
  itemName: text("item_name").notNull(),
  qty: decimal("qty", { precision: 12, scale: 4 }).notNull().default("0"),
  unit: varchar("unit", { length: 20 }).notNull().default("unit"),
  unitCost: decimal("unit_cost", { precision: 12, scale: 4 }).notNull().default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  lineTotal: decimal("line_total", { precision: 12, scale: 2 }).notNull().default("0"),
  matchStatus: varchar("match_status", { length: 30 }).notNull().default("unmatched"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supplierOrderDrafts = pgTable("supplier_order_drafts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  supplierName: text("supplier_name").notNull(),
  draftNumber: varchar("draft_number", { length: 50 }).notNull(),
  status: varchar("status", { length: 30 }).notNull().default("draft"),
  expectedDelivery: timestamp("expected_delivery"),
  currency: varchar("currency", { length: 10 }).notNull().default("NZD"),
  subtotal: decimal("subtotal", { precision: 12, scale: 2 }).notNull().default("0"),
  gstAmount: decimal("gst_amount", { precision: 12, scale: 2 }).notNull().default("0"),
  total: decimal("total", { precision: 12, scale: 2 }).notNull().default("0"),
  approvedByUserId: uuid("approved_by_user_id"),
  approvedAt: timestamp("approved_at"),
  createdByUserId: uuid("created_by_user_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const supplierOrderDraftLines = pgTable("supplier_order_draft_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  draftId: uuid("draft_id")
    .references(() => supplierOrderDrafts.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id").references(() => ingredients.id, { onDelete: "set null" }),
  sku: text("sku"),
  itemName: text("item_name").notNull(),
  packSize: decimal("pack_size", { precision: 10, scale: 4 }).notNull().default("1"),
  packUnit: varchar("pack_unit", { length: 20 }).notNull().default("unit"),
  orderedQty: decimal("ordered_qty", { precision: 12, scale: 4 }).notNull().default("0"),
  unitCost: decimal("unit_cost", { precision: 12, scale: 4 }).notNull().default("0"),
  lineTotal: decimal("line_total", { precision: 12, scale: 2 }).notNull().default("0"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const supplierPoDispatchAttempts = pgTable("supplier_po_dispatch_attempts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  purchaseOrderId: uuid("purchase_order_id")
    .references(() => supplierPurchaseOrders.id, { onDelete: "cascade" })
    .notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  outcome: varchar("outcome", { length: 30 }).notNull().default("unknown"),
  attemptedAt: timestamp("attempted_at").notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at"),
  externalDispatchRef: text("external_dispatch_ref"),
  transport: varchar("transport", { length: 30 }).notNull().default("email"),
  attemptedByUserId: uuid("attempted_by_user_id"),
  detailsJson: text("details_json").notNull().default("{}"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  poDispatchIdempotencyUnique: uniqueIndex("supplier_po_dispatch_attempts_po_idempotency_unique").on(
    table.purchaseOrderId,
    table.idempotencyKey
  ),
}));

export const supplierReceiptEvents = pgTable("supplier_receipt_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  invoiceId: uuid("invoice_id")
    .references(() => supplierInvoices.id, { onDelete: "cascade" })
    .notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  status: varchar("status", { length: 30 }).notNull().default("posted"),
  postedAt: timestamp("posted_at").notNull().defaultNow(),
  postedByUserId: uuid("posted_by_user_id"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  receiptIdempotencyUnique: uniqueIndex("supplier_receipt_events_invoice_idempotency_unique").on(
    table.invoiceId,
    table.idempotencyKey
  ),
}));

export const supplierInvoicePriceApprovals = pgTable("supplier_invoice_price_approvals", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  invoiceLineId: uuid("invoice_line_id")
    .references(() => supplierInvoiceLines.id, { onDelete: "cascade" })
    .notNull(),
  ingredientId: uuid("ingredient_id").references(() => ingredients.id, { onDelete: "set null" }),
  oldUnitCost: decimal("old_unit_cost", { precision: 12, scale: 4 }).notNull().default("0"),
  newUnitCost: decimal("new_unit_cost", { precision: 12, scale: 4 }).notNull().default("0"),
  reason: text("reason"),
  approvedByUserId: uuid("approved_by_user_id"),
  approvedByName: text("approved_by_name"),
  approvedAt: timestamp("approved_at").notNull().defaultNow(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const accountingSyncJobs = pgTable("accounting_sync_jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  provider: varchar("provider", { length: 40 }).notNull().default("xero"),
  entityType: varchar("entity_type", { length: 40 }).notNull(),
  entityId: uuid("entity_id"),
  status: varchar("status", { length: 30 }).notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  externalId: text("external_id"),
  payloadJson: text("payload_json").notNull().default("{}"),
  resultJson: text("result_json").notNull().default("{}"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const posConnections = pgTable("pos_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  provider: varchar("provider", { length: 40 }).notNull(),
  externalLocationId: text("external_location_id"),
  status: varchar("status", { length: 30 }).notNull().default("active"),
  credentialsRef: text("credentials_ref"),
  settingsJson: text("settings_json").notNull().default("{}"),
  lastSyncedAt: timestamp("last_synced_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const posSalesEvents = pgTable("pos_sales_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  connectionId: uuid("connection_id").references(() => posConnections.id, { onDelete: "set null" }),
  externalTicketId: text("external_ticket_id"),
  externalEventId: text("external_event_id"),
  soldAt: timestamp("sold_at").notNull().defaultNow(),
  status: varchar("status", { length: 30 }).notNull().default("processed"),
  rawEventJson: text("raw_event_json").notNull().default("{}"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const posDepletionMappings = pgTable("pos_depletion_mappings", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  menuItemKey: text("menu_item_key").notNull(),
  menuItemName: text("menu_item_name").notNull(),
  recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
  modifierKey: text("modifier_key"),
  yieldRatio: decimal("yield_ratio", { precision: 8, scale: 4 }).notNull().default("1"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const posDepletionLogs = pgTable("pos_depletion_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  salesEventId: uuid("sales_event_id").references(() => posSalesEvents.id, { onDelete: "set null" }),
  ingredientId: uuid("ingredient_id").references(() => ingredients.id, { onDelete: "set null" }),
  ingredientName: text("ingredient_name").notNull(),
  quantityChange: decimal("quantity_change", { precision: 12, scale: 4 }).notNull().default("0"),
  unit: varchar("unit", { length: 20 }).notNull().default("unit"),
  status: varchar("status", { length: 30 }).notNull().default("processed"),
  reason: text("reason"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const corporatePortalAccounts = pgTable("corporate_portal_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  clientName: text("client_name").notNull(),
  clientEmail: text("client_email").notNull(),
  companyName: text("company_name"),
  status: varchar("status", { length: 30 }).notNull().default("active"),
  defaultLocationId: uuid("default_location_id").references(() => locations.id, { onDelete: "set null" }),
  preferencesJson: text("preferences_json").notNull().default("{}"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const corporateOrders = pgTable("corporate_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  portalAccountId: uuid("portal_account_id")
    .references(() => corporatePortalAccounts.id, { onDelete: "set null" })
    .notNull(),
  orderNumber: varchar("order_number", { length: 50 }).notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  eventDate: timestamp("event_date"),
  cutoffAt: timestamp("cutoff_at"),
  status: varchar("status", { length: 30 }).notNull().default("submitted"),
  notes: text("notes"),
  requestedByName: text("requested_by_name"),
  requestedByEmail: text("requested_by_email"),
  acknowledgedAt: timestamp("acknowledged_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const corporateOrderLines = pgTable("corporate_order_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .references(() => corporateOrders.id, { onDelete: "cascade" })
    .notNull(),
  itemName: text("item_name").notNull(),
  recipeId: uuid("recipe_id").references(() => recipes.id, { onDelete: "set null" }),
  quantity: decimal("quantity", { precision: 12, scale: 4 }).notNull().default("0"),
  unit: varchar("unit", { length: 20 }).notNull().default("unit"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const dispatchManifests = pgTable("dispatch_manifests", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
  orderId: uuid("order_id").references(() => corporateOrders.id, { onDelete: "set null" }),
  driverRunId: uuid("driver_run_id").references(() => eventDriverRuns.id, { onDelete: "set null" }),
  status: varchar("status", { length: 30 }).notNull().default("scheduled"),
  scheduledAt: timestamp("scheduled_at"),
  dispatchedAt: timestamp("dispatched_at"),
  deliveredAt: timestamp("delivered_at"),
  trackingRef: text("tracking_ref"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const enterpriseExtensions = pgTable("enterprise_extensions", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  extensionKey: varchar("extension_key", { length: 80 }).notNull(),
  displayName: text("display_name").notNull(),
  status: varchar("status", { length: 30 }).notNull().default("pilot"),
  configJson: text("config_json").notNull().default("{}"),
  successMetric: text("success_metric"),
  ownerName: text("owner_name"),
  lastEvaluatedAt: timestamp("last_evaluated_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const enterpriseFeatureFlags = pgTable("enterprise_feature_flags", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  flagKey: varchar("flag_key", { length: 120 }).notNull(),
  status: varchar("status", { length: 30 }).notNull().default("disabled"),
  rolloutPct: integer("rollout_pct").notNull().default(0),
  targetLocationsJson: text("target_locations_json").notNull().default("[]"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const enterpriseExtensionMetrics = pgTable("enterprise_extension_metrics", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  extensionId: uuid("extension_id")
    .references(() => enterpriseExtensions.id, { onDelete: "cascade" })
    .notNull(),
  metricKey: varchar("metric_key", { length: 120 }).notNull(),
  metricValue: decimal("metric_value", { precision: 14, scale: 4 }).notNull().default("0"),
  measuredAt: timestamp("measured_at").notNull().defaultNow(),
  detailsJson: text("details_json").notNull().default("{}"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/** Saved EP/AP yield engineering batches — independent of inventory and recipe costing. */
export const yieldBatches = pgTable("yield_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: uuid("organization_id")
    .references(() => organizations.id, { onDelete: "cascade" })
    .notNull(),
  ingredientName: text("ingredient_name").notNull(),
  preparationLabel: text("preparation_label"),
  batchDate: timestamp("batch_date").notNull().defaultNow(),
  /** measured | estimated */
  yieldSource: varchar("yield_source", { length: 20 }).notNull(),
  purchasedWeightG: decimal("purchased_weight_g", { precision: 14, scale: 4 }).notNull(),
  usableWeightG: decimal("usable_weight_g", { precision: 14, scale: 4 }).notNull(),
  yieldPercent: decimal("yield_percent", { precision: 8, scale: 4 }).notNull(),
  lossPercent: decimal("loss_percent", { precision: 8, scale: 4 }).notNull(),
  purchaseCost: decimal("purchase_cost", { precision: 12, scale: 4 }).notNull(),
  currency: varchar("currency", { length: 8 }).notNull().default("NZD"),
  costPerUsableKg: decimal("cost_per_usable_kg", { precision: 12, scale: 6 }),
  portionSizeGrams: decimal("portion_size_grams", { precision: 10, scale: 2 }),
  portionCost: decimal("portion_cost", { precision: 12, scale: 6 }),
  inputJson: text("input_json").notNull().default("{}"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Zod schemas for validation
export const insertOrganizationSchema = createInsertSchema(organizations);
export const selectOrganizationSchema = createSelectSchema(organizations);
export const insertUserSchema = createInsertSchema(users);
export const selectUserSchema = createSelectSchema(users);

export const insertRecipeSchema = createInsertSchema(recipes);
export const selectRecipeSchema = createSelectSchema(recipes);
export const updateRecipeSchema = insertRecipeSchema.partial();

export const insertIngredientSchema = createInsertSchema(ingredients);
export const selectIngredientSchema = createSelectSchema(ingredients);
export const updateIngredientSchema = insertIngredientSchema.partial();

export const insertRecipeIngredientSchema =
  createInsertSchema(recipeIngredients);
export const selectRecipeIngredientSchema =
  createSelectSchema(recipeIngredients);

export const insertRecipeSubRecipeSchema = createInsertSchema(recipeSubRecipes);
export const selectRecipeSubRecipeSchema = createSelectSchema(recipeSubRecipes);

export const insertRecipeImageSchema = createInsertSchema(recipeImages);
export const selectRecipeImageSchema = createSelectSchema(recipeImages);
export const updateRecipeImageSchema = insertRecipeImageSchema.partial();

export const insertEventSchema = createInsertSchema(events);
export const selectEventSchema = createSelectSchema(events);
export const updateEventSchema = insertEventSchema.partial();

export const insertEventRecipeSchema = createInsertSchema(eventRecipes);
export const selectEventRecipeSchema = createSelectSchema(eventRecipes);
export const insertEventCostItemSchema = createInsertSchema(eventCostItems);
export const selectEventCostItemSchema = createSelectSchema(eventCostItems);
export const insertEventQuoteSchema = createInsertSchema(eventQuotes);
export const selectEventQuoteSchema = createSelectSchema(eventQuotes);

export const insertMenuSchema = createInsertSchema(menus);
export const selectMenuSchema = createSelectSchema(menus);
export const updateMenuSchema = insertMenuSchema.partial();

export const insertMenuRecipeSchema = createInsertSchema(menuRecipes);
export const selectMenuRecipeSchema = createSelectSchema(menuRecipes);
export const insertEventPaymentSchema = createInsertSchema(eventPayments);
export const selectEventPaymentSchema = createSelectSchema(eventPayments);
export const insertEventReminderSchema = createInsertSchema(eventReminders);
export const selectEventReminderSchema = createSelectSchema(eventReminders);
export const insertXeroInvoiceExportSchema = createInsertSchema(xeroInvoiceExports);
export const selectXeroInvoiceExportSchema = createSelectSchema(xeroInvoiceExports);
export const insertXeroConnectionSchema = createInsertSchema(xeroConnections);
export const selectXeroConnectionSchema = createSelectSchema(xeroConnections);
export const insertXeroOauthStateSchema = createInsertSchema(xeroOauthStates);
export const selectXeroOauthStateSchema = createSelectSchema(xeroOauthStates);
export const insertXeroLocationMappingSchema = createInsertSchema(xeroLocationMappings);
export const selectXeroLocationMappingSchema = createSelectSchema(xeroLocationMappings);
export const insertXeroInvoiceSyncSchema = createInsertSchema(xeroInvoiceSyncs);
export const selectXeroInvoiceSyncSchema = createSelectSchema(xeroInvoiceSyncs);
export const insertXeroSyncAttemptSchema = createInsertSchema(xeroSyncAttempts);
export const selectXeroSyncAttemptSchema = createSelectSchema(xeroSyncAttempts);
export const insertXeroCreditNoteSchema = createInsertSchema(xeroCreditNotes);
export const selectXeroCreditNoteSchema = createSelectSchema(xeroCreditNotes);
export const insertEventDriverRunSchema = createInsertSchema(eventDriverRuns);
export const selectEventDriverRunSchema = createSelectSchema(eventDriverRuns);
export const insertEventDriverRunStopSchema = createInsertSchema(eventDriverRunStops);
export const selectEventDriverRunStopSchema = createSelectSchema(eventDriverRunStops);
export const insertSupplierCsvMappingSchema = createInsertSchema(supplierCsvMappings);
export const selectSupplierCsvMappingSchema = createSelectSchema(supplierCsvMappings);
export const insertSupplierImportBatchSchema = createInsertSchema(supplierImportBatches);
export const selectSupplierImportBatchSchema = createSelectSchema(supplierImportBatches);
export const insertSupplierPriceHistorySchema = createInsertSchema(supplierPriceHistory);
export const selectSupplierPriceHistorySchema = createSelectSchema(supplierPriceHistory);
export const insertSupplierItemAliasSchema = createInsertSchema(supplierItemAliases);
export const selectSupplierItemAliasSchema = createSelectSchema(supplierItemAliases);
export const insertSupplierAlertRuleSchema = createInsertSchema(supplierAlertRules);
export const selectSupplierAlertRuleSchema = createSelectSchema(supplierAlertRules);
export const insertSupplierPriceAlertSchema = createInsertSchema(supplierPriceAlerts);
export const selectSupplierPriceAlertSchema = createSelectSchema(supplierPriceAlerts);
export const insertAiSupplierExtractionSchema = createInsertSchema(aiSupplierExtractions);
export const selectAiSupplierExtractionSchema = createSelectSchema(aiSupplierExtractions);
export const insertEventProposalSchema = createInsertSchema(eventProposals);
export const selectEventProposalSchema = createSelectSchema(eventProposals);
export const insertLocationSchema = createInsertSchema(locations);
export const selectLocationSchema = createSelectSchema(locations);
export const insertLocationUserSchema = createInsertSchema(locationUsers);
export const selectLocationUserSchema = createSelectSchema(locationUsers);
export const insertInventoryTransferSchema = createInsertSchema(inventoryTransfers);
export const selectInventoryTransferSchema = createSelectSchema(inventoryTransfers);
export const insertInventoryTransferLineSchema = createInsertSchema(inventoryTransferLines);
export const selectInventoryTransferLineSchema = createSelectSchema(inventoryTransferLines);
export const insertSupplierPurchaseOrderSchema = createInsertSchema(supplierPurchaseOrders);
export const selectSupplierPurchaseOrderSchema = createSelectSchema(supplierPurchaseOrders);
export const insertSupplierPurchaseOrderLineSchema = createInsertSchema(supplierPurchaseOrderLines);
export const selectSupplierPurchaseOrderLineSchema = createSelectSchema(supplierPurchaseOrderLines);
export const insertSupplierInvoiceSchema = createInsertSchema(supplierInvoices);
export const selectSupplierInvoiceSchema = createSelectSchema(supplierInvoices);
export const insertSupplierInvoiceLineSchema = createInsertSchema(supplierInvoiceLines);
export const selectSupplierInvoiceLineSchema = createSelectSchema(supplierInvoiceLines);
export const insertSupplierOrderDraftSchema = createInsertSchema(supplierOrderDrafts);
export const selectSupplierOrderDraftSchema = createSelectSchema(supplierOrderDrafts);
export const insertSupplierOrderDraftLineSchema = createInsertSchema(supplierOrderDraftLines);
export const selectSupplierOrderDraftLineSchema = createSelectSchema(supplierOrderDraftLines);
export const insertSupplierPoDispatchAttemptSchema = createInsertSchema(supplierPoDispatchAttempts);
export const selectSupplierPoDispatchAttemptSchema = createSelectSchema(supplierPoDispatchAttempts);
export const insertSupplierReceiptEventSchema = createInsertSchema(supplierReceiptEvents);
export const selectSupplierReceiptEventSchema = createSelectSchema(supplierReceiptEvents);
export const insertSupplierInvoicePriceApprovalSchema = createInsertSchema(supplierInvoicePriceApprovals);
export const selectSupplierInvoicePriceApprovalSchema = createSelectSchema(supplierInvoicePriceApprovals);
export const insertAccountingSyncJobSchema = createInsertSchema(accountingSyncJobs);
export const selectAccountingSyncJobSchema = createSelectSchema(accountingSyncJobs);
export const insertPosConnectionSchema = createInsertSchema(posConnections);
export const selectPosConnectionSchema = createSelectSchema(posConnections);
export const insertPosSalesEventSchema = createInsertSchema(posSalesEvents);
export const selectPosSalesEventSchema = createSelectSchema(posSalesEvents);
export const insertPosDepletionMappingSchema = createInsertSchema(posDepletionMappings);
export const selectPosDepletionMappingSchema = createSelectSchema(posDepletionMappings);
export const insertPosDepletionLogSchema = createInsertSchema(posDepletionLogs);
export const selectPosDepletionLogSchema = createSelectSchema(posDepletionLogs);
export const insertCorporatePortalAccountSchema = createInsertSchema(corporatePortalAccounts);
export const selectCorporatePortalAccountSchema = createSelectSchema(corporatePortalAccounts);
export const insertCorporateOrderSchema = createInsertSchema(corporateOrders);
export const selectCorporateOrderSchema = createSelectSchema(corporateOrders);
export const insertCorporateOrderLineSchema = createInsertSchema(corporateOrderLines);
export const selectCorporateOrderLineSchema = createSelectSchema(corporateOrderLines);
export const insertDispatchManifestSchema = createInsertSchema(dispatchManifests);
export const selectDispatchManifestSchema = createSelectSchema(dispatchManifests);
export const insertEnterpriseExtensionSchema = createInsertSchema(enterpriseExtensions);
export const selectEnterpriseExtensionSchema = createSelectSchema(enterpriseExtensions);
export const insertEnterpriseFeatureFlagSchema = createInsertSchema(enterpriseFeatureFlags);
export const selectEnterpriseFeatureFlagSchema = createSelectSchema(enterpriseFeatureFlags);
export const insertEnterpriseExtensionMetricSchema = createInsertSchema(enterpriseExtensionMetrics);
export const selectEnterpriseExtensionMetricSchema = createSelectSchema(enterpriseExtensionMetrics);

export const insertYieldBatchSchema = createInsertSchema(yieldBatches);
export const selectYieldBatchSchema = createSelectSchema(yieldBatches);
export const updateYieldBatchSchema = insertYieldBatchSchema.partial();

export const insertInventorySchema = createInsertSchema(inventory);
export const selectInventorySchema = createSelectSchema(inventory);
export const updateInventorySchema = insertInventorySchema.partial();

export const insertEventSnapshotSchema = createInsertSchema(eventSnapshots);
export const selectEventSnapshotSchema = createSelectSchema(eventSnapshots);

export const insertInventoryTransactionSchema =
  createInsertSchema(inventoryTransactions);
export const selectInventoryTransactionSchema =
  createSelectSchema(inventoryTransactions);

// TypeScript types
export type Organization = z.infer<typeof selectOrganizationSchema>;
export type InsertOrganization = z.infer<typeof insertOrganizationSchema>;
export type User = z.infer<typeof selectUserSchema>;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type Recipe = z.infer<typeof selectRecipeSchema>;
export type InsertRecipe = z.infer<typeof insertRecipeSchema>;
export type UpdateRecipe = z.infer<typeof updateRecipeSchema>;

export type Ingredient = z.infer<typeof selectIngredientSchema>;
export type InsertIngredient = z.infer<typeof insertIngredientSchema>;
export type UpdateIngredient = z.infer<typeof updateIngredientSchema>;

export type RecipeIngredient = z.infer<typeof selectRecipeIngredientSchema>;
export type InsertRecipeIngredient = z.infer<
  typeof insertRecipeIngredientSchema
>;

export type RecipeSubRecipe = z.infer<typeof selectRecipeSubRecipeSchema>;
export type InsertRecipeSubRecipe = z.infer<typeof insertRecipeSubRecipeSchema>;
export type RecipeImage = z.infer<typeof selectRecipeImageSchema>;
export type InsertRecipeImage = z.infer<typeof insertRecipeImageSchema>;

export type Event = z.infer<typeof selectEventSchema>;
export type InsertEvent = z.infer<typeof insertEventSchema>;
export type UpdateEvent = z.infer<typeof updateEventSchema>;

export type EventRecipe = z.infer<typeof selectEventRecipeSchema>;
export type InsertEventRecipe = z.infer<typeof insertEventRecipeSchema>;
export type EventCostItem = z.infer<typeof selectEventCostItemSchema>;
export type InsertEventCostItem = z.infer<typeof insertEventCostItemSchema>;
export type EventQuote = z.infer<typeof selectEventQuoteSchema>;
export type InsertEventQuote = z.infer<typeof insertEventQuoteSchema>;

export type Menu = z.infer<typeof selectMenuSchema>;
export type InsertMenu = z.infer<typeof insertMenuSchema>;
export type UpdateMenu = z.infer<typeof updateMenuSchema>;

export type MenuRecipe = z.infer<typeof selectMenuRecipeSchema>;
export type InsertMenuRecipe = z.infer<typeof insertMenuRecipeSchema>;
export type EventPayment = z.infer<typeof selectEventPaymentSchema>;
export type InsertEventPayment = z.infer<typeof insertEventPaymentSchema>;
export type EventReminder = z.infer<typeof selectEventReminderSchema>;
export type InsertEventReminder = z.infer<typeof insertEventReminderSchema>;
export type XeroInvoiceExport = z.infer<typeof selectXeroInvoiceExportSchema>;
export type InsertXeroInvoiceExport = z.infer<typeof insertXeroInvoiceExportSchema>;
export type XeroConnection = z.infer<typeof selectXeroConnectionSchema>;
export type InsertXeroConnection = z.infer<typeof insertXeroConnectionSchema>;
export type XeroOauthState = z.infer<typeof selectXeroOauthStateSchema>;
export type InsertXeroOauthState = z.infer<typeof insertXeroOauthStateSchema>;
export type XeroLocationMapping = z.infer<typeof selectXeroLocationMappingSchema>;
export type InsertXeroLocationMapping = z.infer<typeof insertXeroLocationMappingSchema>;
export type XeroInvoiceSync = z.infer<typeof selectXeroInvoiceSyncSchema>;
export type InsertXeroInvoiceSync = z.infer<typeof insertXeroInvoiceSyncSchema>;
export type XeroSyncAttempt = z.infer<typeof selectXeroSyncAttemptSchema>;
export type InsertXeroSyncAttempt = z.infer<typeof insertXeroSyncAttemptSchema>;
export type XeroCreditNote = z.infer<typeof selectXeroCreditNoteSchema>;
export type InsertXeroCreditNote = z.infer<typeof insertXeroCreditNoteSchema>;
export type EventDriverRun = z.infer<typeof selectEventDriverRunSchema>;
export type InsertEventDriverRun = z.infer<typeof insertEventDriverRunSchema>;
export type EventDriverRunStop = z.infer<typeof selectEventDriverRunStopSchema>;
export type InsertEventDriverRunStop = z.infer<typeof insertEventDriverRunStopSchema>;
export type SupplierCsvMapping = z.infer<typeof selectSupplierCsvMappingSchema>;
export type InsertSupplierCsvMapping = z.infer<typeof insertSupplierCsvMappingSchema>;
export type SupplierImportBatch = z.infer<typeof selectSupplierImportBatchSchema>;
export type InsertSupplierImportBatch = z.infer<typeof insertSupplierImportBatchSchema>;
export type SupplierPriceHistory = z.infer<typeof selectSupplierPriceHistorySchema>;
export type InsertSupplierPriceHistory = z.infer<typeof insertSupplierPriceHistorySchema>;
export type SupplierItemAlias = z.infer<typeof selectSupplierItemAliasSchema>;
export type InsertSupplierItemAlias = z.infer<typeof insertSupplierItemAliasSchema>;
export type SupplierAlertRule = z.infer<typeof selectSupplierAlertRuleSchema>;
export type InsertSupplierAlertRule = z.infer<typeof insertSupplierAlertRuleSchema>;
export type SupplierPriceAlert = z.infer<typeof selectSupplierPriceAlertSchema>;
export type InsertSupplierPriceAlert = z.infer<typeof insertSupplierPriceAlertSchema>;
export type AiSupplierExtraction = z.infer<typeof selectAiSupplierExtractionSchema>;
export type InsertAiSupplierExtraction = z.infer<typeof insertAiSupplierExtractionSchema>;
export type EventProposal = z.infer<typeof selectEventProposalSchema>;
export type InsertEventProposal = z.infer<typeof insertEventProposalSchema>;
export type Location = z.infer<typeof selectLocationSchema>;
export type InsertLocation = z.infer<typeof insertLocationSchema>;
export type LocationUser = z.infer<typeof selectLocationUserSchema>;
export type InsertLocationUser = z.infer<typeof insertLocationUserSchema>;
export type InventoryTransfer = z.infer<typeof selectInventoryTransferSchema>;
export type InsertInventoryTransfer = z.infer<typeof insertInventoryTransferSchema>;
export type InventoryTransferLine = z.infer<typeof selectInventoryTransferLineSchema>;
export type InsertInventoryTransferLine = z.infer<typeof insertInventoryTransferLineSchema>;
export type SupplierPurchaseOrder = z.infer<typeof selectSupplierPurchaseOrderSchema>;
export type InsertSupplierPurchaseOrder = z.infer<typeof insertSupplierPurchaseOrderSchema>;
export type SupplierPurchaseOrderLine = z.infer<typeof selectSupplierPurchaseOrderLineSchema>;
export type InsertSupplierPurchaseOrderLine = z.infer<typeof insertSupplierPurchaseOrderLineSchema>;
export type SupplierInvoice = z.infer<typeof selectSupplierInvoiceSchema>;
export type InsertSupplierInvoice = z.infer<typeof insertSupplierInvoiceSchema>;
export type SupplierInvoiceLine = z.infer<typeof selectSupplierInvoiceLineSchema>;
export type InsertSupplierInvoiceLine = z.infer<typeof insertSupplierInvoiceLineSchema>;
export type SupplierOrderDraft = z.infer<typeof selectSupplierOrderDraftSchema>;
export type InsertSupplierOrderDraft = z.infer<typeof insertSupplierOrderDraftSchema>;
export type SupplierOrderDraftLine = z.infer<typeof selectSupplierOrderDraftLineSchema>;
export type InsertSupplierOrderDraftLine = z.infer<typeof insertSupplierOrderDraftLineSchema>;
export type SupplierPoDispatchAttempt = z.infer<typeof selectSupplierPoDispatchAttemptSchema>;
export type InsertSupplierPoDispatchAttempt = z.infer<typeof insertSupplierPoDispatchAttemptSchema>;
export type SupplierReceiptEvent = z.infer<typeof selectSupplierReceiptEventSchema>;
export type InsertSupplierReceiptEvent = z.infer<typeof insertSupplierReceiptEventSchema>;
export type SupplierInvoicePriceApproval = z.infer<typeof selectSupplierInvoicePriceApprovalSchema>;
export type InsertSupplierInvoicePriceApproval = z.infer<typeof insertSupplierInvoicePriceApprovalSchema>;
export type AccountingSyncJob = z.infer<typeof selectAccountingSyncJobSchema>;
export type InsertAccountingSyncJob = z.infer<typeof insertAccountingSyncJobSchema>;
export type PosConnection = z.infer<typeof selectPosConnectionSchema>;
export type InsertPosConnection = z.infer<typeof insertPosConnectionSchema>;
export type PosSalesEvent = z.infer<typeof selectPosSalesEventSchema>;
export type InsertPosSalesEvent = z.infer<typeof insertPosSalesEventSchema>;
export type PosDepletionMapping = z.infer<typeof selectPosDepletionMappingSchema>;
export type InsertPosDepletionMapping = z.infer<typeof insertPosDepletionMappingSchema>;
export type PosDepletionLog = z.infer<typeof selectPosDepletionLogSchema>;
export type InsertPosDepletionLog = z.infer<typeof insertPosDepletionLogSchema>;
export type CorporatePortalAccount = z.infer<typeof selectCorporatePortalAccountSchema>;
export type InsertCorporatePortalAccount = z.infer<typeof insertCorporatePortalAccountSchema>;
export type CorporateOrder = z.infer<typeof selectCorporateOrderSchema>;
export type InsertCorporateOrder = z.infer<typeof insertCorporateOrderSchema>;
export type CorporateOrderLine = z.infer<typeof selectCorporateOrderLineSchema>;
export type InsertCorporateOrderLine = z.infer<typeof insertCorporateOrderLineSchema>;
export type DispatchManifest = z.infer<typeof selectDispatchManifestSchema>;
export type InsertDispatchManifest = z.infer<typeof insertDispatchManifestSchema>;
export type EnterpriseExtension = z.infer<typeof selectEnterpriseExtensionSchema>;
export type InsertEnterpriseExtension = z.infer<typeof insertEnterpriseExtensionSchema>;
export type EnterpriseFeatureFlag = z.infer<typeof selectEnterpriseFeatureFlagSchema>;
export type InsertEnterpriseFeatureFlag = z.infer<typeof insertEnterpriseFeatureFlagSchema>;
export type EnterpriseExtensionMetric = z.infer<typeof selectEnterpriseExtensionMetricSchema>;
export type InsertEnterpriseExtensionMetric = z.infer<typeof insertEnterpriseExtensionMetricSchema>;
export type YieldBatch = z.infer<typeof selectYieldBatchSchema>;
export type InsertYieldBatch = z.infer<typeof insertYieldBatchSchema>;

export type Inventory = z.infer<typeof selectInventorySchema>;
export type InsertInventory = z.infer<typeof insertInventorySchema>;
export type EventSnapshot = z.infer<typeof selectEventSnapshotSchema>;
export type InsertEventSnapshot = z.infer<typeof insertEventSnapshotSchema>;
export type InventoryTransaction = z.infer<typeof selectInventoryTransactionSchema>;
export type InsertInventoryTransaction = z.infer<typeof insertInventoryTransactionSchema>;

// Extended types for API responses with relationships
export type RecipeWithIngredients = Recipe & {
  ingredients: (RecipeIngredient & { ingredient: Ingredient })[];
  subRecipes: (RecipeSubRecipe & { subRecipe: Recipe })[];
};

export type EventWithRecipes = Event & {
  recipes: (EventRecipe & { recipe: Recipe })[];
};

export type MenuWithRecipes = Menu & {
  recipes: (MenuRecipe & { recipe: Recipe })[];
};
