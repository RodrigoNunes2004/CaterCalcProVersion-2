import { Router } from "express";
import { and, desc, eq, gte, ilike, inArray, lte } from "drizzle-orm";
import { yieldBatches } from "../../shared/schema.js";
import {
  computeYield,
  yieldHistoryCsv,
  type YieldInput,
} from "../../shared/yieldEngineering.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import { db } from "../storage.js";

const router = Router();
router.use(authMiddleware, requireBillingAccess);

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : NaN;
}

function toRowPayload(organizationId: string, input: YieldInput, computed: ReturnType<typeof computeYield>) {
  if ("error" in computed) return null;
  return {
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
    updatedAt: new Date(),
  };
}

function serialize(row: typeof yieldBatches.$inferSelect) {
  return {
    ...row,
    purchasedWeightG: num(row.purchasedWeightG),
    usableWeightG: num(row.usableWeightG),
    yieldPercent: num(row.yieldPercent),
    lossPercent: num(row.lossPercent),
    purchaseCost: num(row.purchaseCost),
    costPerUsableKg: row.costPerUsableKg == null ? null : num(row.costPerUsableKg),
    portionSizeGrams: row.portionSizeGrams == null ? null : num(row.portionSizeGrams),
    portionCost: row.portionCost == null ? null : num(row.portionCost),
  };
}

router.get("/yield-batches", async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const ingredient = typeof req.query.ingredient === "string" ? req.query.ingredient : "";
    const preparation =
      typeof req.query.preparation === "string" ? req.query.preparation : "";
    const source = typeof req.query.source === "string" ? req.query.source : "";

    const conditions = [eq(yieldBatches.organizationId, organizationId)];
    if (ingredient) {
      conditions.push(ilike(yieldBatches.ingredientName, `%${ingredient}%`));
    }
    if (preparation) {
      conditions.push(ilike(yieldBatches.preparationLabel, `%${preparation}%`));
    }
    if (source === "measured" || source === "estimated") {
      conditions.push(eq(yieldBatches.yieldSource, source));
    }
    if (typeof req.query.startDate === "string" && req.query.startDate) {
      conditions.push(gte(yieldBatches.batchDate, new Date(req.query.startDate)));
    }
    if (typeof req.query.endDate === "string" && req.query.endDate) {
      conditions.push(lte(yieldBatches.batchDate, new Date(req.query.endDate)));
    }

    const rows = await db
      .select()
      .from(yieldBatches)
      .where(and(...conditions))
      .orderBy(desc(yieldBatches.batchDate), desc(yieldBatches.createdAt));

    return res.json({ batches: rows.map(serialize) });
  } catch (error) {
    console.error("Failed to list yield batches:", error);
    return res.status(500).json({ error: "Failed to list yield batches" });
  }
});

router.post("/yield-batches", async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const input = req.body as YieldInput;
    const computed = computeYield(input);
    if ("error" in computed) {
      return res.status(400).json(computed);
    }
    const payload = toRowPayload(organizationId, input, computed);
    if (!payload) return res.status(400).json({ error: "Invalid yield input" });

    const [row] = await db.insert(yieldBatches).values(payload).returning();
    return res.status(201).json({ batch: serialize(row) });
  } catch (error) {
    console.error("Failed to create yield batch:", error);
    return res.status(500).json({ error: "Failed to create yield batch" });
  }
});

router.put("/yield-batches/:id", async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const id = req.params.id;
    const input = req.body as YieldInput;
    const computed = computeYield(input);
    if ("error" in computed) {
      return res.status(400).json(computed);
    }
    const payload = toRowPayload(organizationId, input, computed);
    if (!payload) return res.status(400).json({ error: "Invalid yield input" });

    const [row] = await db
      .update(yieldBatches)
      .set(payload)
      .where(and(eq(yieldBatches.id, id), eq(yieldBatches.organizationId, organizationId)))
      .returning();

    if (!row) return res.status(404).json({ error: "Yield batch not found" });
    return res.json({ batch: serialize(row) });
  } catch (error) {
    console.error("Failed to update yield batch:", error);
    return res.status(500).json({ error: "Failed to update yield batch" });
  }
});

router.delete("/yield-batches/:id", async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const [row] = await db
      .delete(yieldBatches)
      .where(
        and(eq(yieldBatches.id, req.params.id), eq(yieldBatches.organizationId, organizationId))
      )
      .returning();
    if (!row) return res.status(404).json({ error: "Yield batch not found" });
    return res.json({ ok: true, id: row.id });
  } catch (error) {
    console.error("Failed to delete yield batch:", error);
    return res.status(500).json({ error: "Failed to delete yield batch" });
  }
});

router.post("/yield-batches/export.csv", async (req: AuthRequest, res) => {
  try {
    const organizationId = req.auth!.organizationId;
    const ids = Array.isArray(req.body?.ids) ? (req.body.ids as string[]) : [];
    if (!ids.length) {
      return res.status(400).json({ error: "Select at least one yield record to export." });
    }

    const rows = await db
      .select()
      .from(yieldBatches)
      .where(and(eq(yieldBatches.organizationId, organizationId), inArray(yieldBatches.id, ids)));

    const csv = yieldHistoryCsv(
      rows.map((r) => ({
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

    const filename = `yield-history-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    return res.send(`\uFEFF${csv}`);
  } catch (error) {
    console.error("Failed to export yield CSV:", error);
    return res.status(500).json({ error: "Failed to export yield CSV" });
  }
});

export default router;
