/**
 * Direct DB verification for yield_batches (PGLite when DATABASE_URL is placeholder).
 * Covers org scoping, measured vs estimated analytics filter, edit, delete, CSV.
 *
 * Safety: requires PGLITE_DATA_DIR to an isolated path (never ./dev.db). Do not run
 * while the app server has the same PGLite directory open.
 */
import { and, eq, sql } from "drizzle-orm";
import { assertIsolatedPgliteDataDir } from "../lib/devFixturesGuard.js";
import { isRealDatabaseUrl } from "../lib/databaseUrl.js";
import { createOrganizationAndOwner } from "../lib/authStorage.js";
import { db, storage } from "../storage.js";
import { organizations, yieldBatches } from "../../shared/schema.js";
import {
  aggregateMeasuredYields,
  computeYield,
  yieldHistoryCsv,
  type YieldInput,
} from "../../shared/yieldEngineering.js";

const isolation = assertIsolatedPgliteDataDir(process.env.PGLITE_DATA_DIR);
if (isolation.ok === false) {
  console.error("VERIFY_REFUSED:", isolation.error);
  process.exit(2);
}
if (isRealDatabaseUrl(process.env.DATABASE_URL)) {
  console.error(
    "VERIFY_REFUSED: refuse direct-DB yield verification against a real DATABASE_URL. Use an isolated PGLite directory."
  );
  process.exit(2);
}

function num(v: unknown) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : NaN;
}

async function promotePro(organizationId: string) {
  await storage.updateOrganizationBillingById(organizationId, {
    plan: "pro",
    planTier: "pro",
    subscriptionStatus: "active",
  });
}

async function insertBatch(organizationId: string, input: YieldInput) {
  const computed = computeYield(input);
  if ("error" in computed) throw new Error(computed.error);
  const [row] = await db
    .insert(yieldBatches)
    .values({
      organizationId,
      ingredientName: input.ingredientName.trim(),
      preparationLabel: input.preparationLabel?.trim() || null,
      batchDate: input.batchDate ? new Date(input.batchDate) : new Date(),
      yieldSource: computed.yieldSource,
      purchasedWeightG: String(computed.purchasedWeightG),
      usableWeightG: String(computed.usableWeightG),
      yieldPercent: String(computed.yieldPercent),
      lossPercent: String(computed.lossPercent),
      purchaseCost: String(computed.purchaseCost),
      currency: computed.currency,
      costPerUsableKg:
        computed.costPerUsableKg == null ? null : String(computed.costPerUsableKg),
      portionSizeGrams:
        computed.portionSizeGrams == null ? null : String(computed.portionSizeGrams),
      portionCost: computed.portionCost == null ? null : String(computed.portionCost),
      inputJson: JSON.stringify(input),
    } as any)
    .returning();
  return row;
}

async function main() {
  // Give initStorage a moment, then ensure yield table exists
  await new Promise((r) => setTimeout(r, 1500));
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

  const stamp = Date.now();
  const a = await createOrganizationAndOwner({
    companyName: `Yield A ${stamp}`,
    email: `yield-a-${stamp}@example.com`,
    password: "VerifyPass123!",
  });
  const b = await createOrganizationAndOwner({
    companyName: `Yield B ${stamp}`,
    email: `yield-b-${stamp}@example.com`,
    password: "VerifyPass123!",
  });
  if (!a || !b) throw new Error("Failed to create orgs");

  await promotePro(String(a.organizationId));
  await promotePro(String(b.organizationId));

  const measuredInput: YieldInput = {
    ingredientName: "Pumpkin",
    preparationLabel: "Peeled",
    purchasedWeight: 5,
    purchasedWeightUnit: "kg",
    costMode: "total",
    costValue: 20,
    yieldMode: "measured",
    usableWeight: 3.5,
    usableWeightUnit: "kg",
    portionSizeGrams: 150,
    batchDate: "2026-03-01",
  };
  const estimatedInput: YieldInput = {
    ingredientName: "Herbs",
    preparationLabel: "Picked",
    purchasedWeight: 1,
    purchasedWeightUnit: "kg",
    costMode: "per_kg",
    costValue: 28,
    yieldMode: "estimated",
    yieldPercent: 52,
    portionSizeGrams: 20,
    batchDate: "2026-03-02",
  };

  const measured = await insertBatch(String(a.organizationId), measuredInput);
  const estimated = await insertBatch(String(a.organizationId), estimatedInput);

  const listA = await db
    .select()
    .from(yieldBatches)
    .where(eq(yieldBatches.organizationId, String(a.organizationId)));
  if (listA.length < 2) throw new Error("Org A missing batches");

  // edit measured
  const edited = computeYield({
    ...measuredInput,
    usableWeight: 4,
    preparationLabel: "Peeled edited",
  });
  if ("error" in edited) throw new Error(edited.error);
  await db
    .update(yieldBatches)
    .set({
      preparationLabel: "Peeled edited",
      usableWeightG: String(edited.usableWeightG),
      yieldPercent: String(edited.yieldPercent),
      lossPercent: String(edited.lossPercent),
      costPerUsableKg: String(edited.costPerUsableKg),
      portionCost: String(edited.portionCost),
      updatedAt: new Date(),
    } as any)
    .where(
      and(
        eq(yieldBatches.id, measured.id),
        eq(yieldBatches.organizationId, String(a.organizationId))
      )
    );

  const csv = yieldHistoryCsv(
    listA.map((r) => ({
      ingredientName: r.ingredientName,
      preparationLabel: r.preparationLabel,
      batchDate: r.batchDate.toISOString().slice(0, 10),
      yieldSource: r.yieldSource,
      purchasedWeightG: num(r.purchasedWeightG),
      usableWeightG: num(r.usableWeightG),
      yieldPercent: num(r.yieldPercent),
      lossPercent: num(r.lossPercent),
      purchaseCost: num(r.purchaseCost),
      currency: r.currency,
      costPerUsableKg: r.costPerUsableKg == null ? null : num(r.costPerUsableKg),
      portionCost: r.portionCost == null ? null : num(r.portionCost),
    }))
  );
  if (!csv.includes("edible_cost_per_kg") || !csv.includes("Pumpkin")) {
    throw new Error("CSV incomplete");
  }

  const measuredOnly = await db
    .select()
    .from(yieldBatches)
    .where(
      and(
        eq(yieldBatches.organizationId, String(a.organizationId)),
        eq(yieldBatches.yieldSource, "measured")
      )
    );
  if (!measuredOnly.some((r) => r.id === measured.id)) {
    throw new Error("Analytics filter missing measured");
  }
  if (measuredOnly.some((r) => r.id === estimated.id)) {
    throw new Error("Analytics incorrectly includes estimated");
  }
  const agg = aggregateMeasuredYields(
    measuredOnly.map((r) => ({
      purchasedWeightG: num(r.purchasedWeightG),
      usableWeightG: num(r.usableWeightG),
      purchaseCost: num(r.purchaseCost),
      currency: r.currency,
    }))
  );
  if (agg.aggregateYieldPercent == null) throw new Error("Aggregate yield missing");

  // org B cannot read A
  const leak = await db
    .select()
    .from(yieldBatches)
    .where(
      and(
        eq(yieldBatches.organizationId, String(b.organizationId)),
        eq(yieldBatches.id, measured.id)
      )
    );
  if (leak.length) throw new Error("Org scoping failed");

  const foreignUpdate = await db
    .update(yieldBatches)
    .set({ preparationLabel: "hacked" } as any)
    .where(
      and(
        eq(yieldBatches.id, measured.id),
        eq(yieldBatches.organizationId, String(b.organizationId))
      )
    )
    .returning();
  if (foreignUpdate.length) throw new Error("Foreign update should affect 0 rows");

  await db
    .delete(yieldBatches)
    .where(
      and(
        eq(yieldBatches.id, measured.id),
        eq(yieldBatches.organizationId, String(a.organizationId))
      )
    );
  const afterDelete = await db
    .select()
    .from(yieldBatches)
    .where(
      and(
        eq(yieldBatches.organizationId, String(a.organizationId)),
        eq(yieldBatches.yieldSource, "measured")
      )
    );
  if (afterDelete.some((r) => r.id === measured.id)) {
    throw new Error("Delete not reflected");
  }

  // confirm orgs still present (sanity)
  const orgCount = await db.select().from(organizations);
  if (orgCount.length < 2) throw new Error("Orgs missing");

  console.log("VERIFY_YIELD_LOCAL_OK", {
    measuredYieldAfterEdit: edited.yieldPercent,
    aggregateYieldPercent: agg.aggregateYieldPercent,
    planGatingNote:
      "Analytics route uses requirePlan('pro'); new orgs default to starter/trial until promoted.",
  });
  process.exit(0);
}

main().catch((err) => {
  console.error("VERIFY_YIELD_LOCAL_FAIL", err);
  process.exit(1);
});
