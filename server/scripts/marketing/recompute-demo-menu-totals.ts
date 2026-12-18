/**
 * Recomputes stored menu totals for Harbour & Flame demo org (no reseed).
 */
import "../../env.js";
import { db } from "../../storage.js";
import { organizations, menus } from "../../../shared/schema.js";
import { eq, sql } from "drizzle-orm";
import { storage } from "../../storage.js";
import { computeMenuAggregateTotals } from "../../services/menuCosting.js";

const OWNER_EMAIL = "owner@harbourflame.example";

async function main() {
  const [byName] = await db
    .select()
    .from(organizations)
    .where(sql`LOWER(${organizations.name}) = LOWER(${"Harbour & Flame Catering"})`)
    .limit(1);

  const organizationId = byName?.id;
  if (!organizationId) {
    throw new Error(`Demo org not found for ${OWNER_EMAIL}`);
  }

  const orgMenus = await db.select().from(menus).where(eq(menus.organizationId, organizationId));
  const report: Array<{ menu: string; totalCost: number; recipes: number }> = [];

  for (const menu of orgMenus) {
    const full = await storage.getMenu(menu.id, organizationId);
    const recipeIds = (full?.recipes || [])
      .map((r: { recipeId?: string }) => String(r.recipeId || ""))
      .filter(Boolean);
    const totals = await computeMenuAggregateTotals(recipeIds, organizationId);
    await storage.updateMenu(menu.id, organizationId, {
      totalCost: totals.totalCost.toFixed(2),
      avgPrepTime: totals.avgPrepTime,
      totalRecipes: recipeIds.length,
    });
    report.push({
      menu: menu.name,
      totalCost: totals.totalCost,
      recipes: recipeIds.length,
    });
  }

  console.log(JSON.stringify({ organizationId, updated: report.length, menus: report }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});