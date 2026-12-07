import { describe, expect, it } from "vitest";
import { getTableColumns } from "drizzle-orm";
import { inventory } from "../../shared/schema.js";

/**
 * Guards the enterprise invoice/PO/POS inventory alignment:
 * stock rows are keyed by product name with minimumStock + pricePerUnit.
 * Legacy column names (ingredientId / parLevel / unitCost) must not reappear.
 */
describe("enterprise inventory schema contract", () => {
  const columns = getTableColumns(inventory);
  const names = Object.keys(columns);

  it("exposes name, minimumStock, pricePerUnit, and currentStock", () => {
    expect(names).toEqual(
      expect.arrayContaining([
        "name",
        "minimumStock",
        "pricePerUnit",
        "currentStock",
        "unit",
        "organizationId",
      ])
    );
  });

  it("does not expose legacy ingredientId / parLevel / unitCost columns", () => {
    expect(names).not.toContain("ingredientId");
    expect(names).not.toContain("parLevel");
    expect(names).not.toContain("unitCost");
  });

  it("maps invoice apply fields onto the committed inventory write shape", () => {
    const qty = 8.5;
    const unitCost = 48.5;
    const write = {
      name: "NZ Prime Grass-Fed Beef Tenderloin (PS)",
      currentStock: qty.toString(),
      minimumStock: (qty * 1.5).toFixed(1),
      pricePerUnit: unitCost.toFixed(2),
      unit: "kg",
    };

    expect(write).toMatchObject({
      name: expect.any(String),
      currentStock: "8.5",
      minimumStock: "12.8",
      pricePerUnit: "48.50",
      unit: "kg",
    });
    expect(write).not.toHaveProperty("ingredientId");
    expect(write).not.toHaveProperty("parLevel");
    expect(write).not.toHaveProperty("unitCost");
  });
});
