import { Router } from "express";
import { storage } from "../storage.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";

const router = Router();
router.use(authMiddleware, requireBillingAccess);

function normalizeStockLocation(value: unknown): string {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  return text || "Storage";
}

function normalizeText(value: unknown, fallback = ""): string {
  const text = String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
  return text || fallback;
}

function parsePositiveInt(value: unknown, fallback: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.floor(n), max);
}

function parseOptionalDate(value: unknown): Date | null {
  if (!value) return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseFiniteNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

// GET /api/inventory - List all inventory items for the org
router.get("/inventory", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const search = String(req.query?.q || "").trim();
    const location = String(req.query?.location || "").trim();
    const category = String(req.query?.category || "").trim();
    const mode = String(req.query?.mode || "").trim().toLowerCase();
    const usePagedMode = mode === "page" || Boolean(search || location || category || req.query?.limit || req.query?.offset);

    if (usePagedMode) {
      const limit = parsePositiveInt(req.query?.limit, 100, 500);
      const offset = parsePositiveInt(req.query?.offset, 0, Number.MAX_SAFE_INTEGER);
      const { items, total } = await storage.getInventoryItemsPage(orgId, {
        search,
        location: location && location !== "all" ? location : "",
        category: category && category !== "all" ? category : "",
        limit,
        offset,
      });
      return res.json({
        items,
        total,
        limit,
        offset,
        hasMore: offset + items.length < total,
      });
    }

    const items = await storage.getInventoryItems(orgId);
    return res.json(items);
  } catch (error) {
    console.error("Error fetching inventory:", error);
    return res.status(500).json({ error: "Failed to fetch inventory" });
  }
});

// GET /api/inventory/locations - Distinct stock locations + counts
router.get("/inventory/locations", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const locations = await storage.getInventoryLocationsSummary(orgId);
    return res.json(locations);
  } catch (error) {
    console.error("Error fetching inventory locations:", error);
    return res.status(500).json({ error: "Failed to fetch inventory locations" });
  }
});

// POST /api/inventory - Create inventory item
router.post("/inventory", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const {
      name,
      category,
      type,
      location,
      currentStock,
      unit,
      pricePerUnit,
      gstInclusive,
      minimumStock,
      supplier,
      expiryDate,
      notes,
    } = req.body;
    if (!name || unit === undefined) {
      return res.status(400).json({ error: "Name and unit are required" });
    }
    const stock = Number(currentStock);
    const minStock = Number(minimumStock);
    const price = Number(pricePerUnit);
    const parsedExpiryDate = parseOptionalDate(expiryDate);
    const item = await storage.createInventoryItem({
      organizationId: orgId,
      name: normalizeText(name),
      category: normalizeText(category, "General"),
      type: normalizeText(type),
      location: normalizeStockLocation(location),
      currentStock: Number.isFinite(stock) ? stock : 0,
      unit: normalizeText(unit, "kg"),
      pricePerUnit: Number.isFinite(price) ? price : 0,
      gstInclusive: !!gstInclusive,
      minimumStock: Number.isFinite(minStock) ? minStock : 0,
      supplier: normalizeText(supplier),
      expiryDate: parsedExpiryDate,
      notes: normalizeText(notes),
    });
    res.status(201).json(item);
  } catch (error: any) {
    console.error("Error creating inventory item:", error);
    const msg = error?.message || String(error);
    const hint = msg.includes("inventory") && msg.includes("does not exist")
      ? " Run 'pnpm db:push' to create the inventory table."
      : "";
    res.status(500).json({ error: `Failed to create inventory item.${hint}`, details: msg });
  }
});

// PUT /api/inventory/:id - Update inventory item
router.put("/inventory/:id", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const {
      name,
      category,
      type,
      location,
      currentStock,
      unit,
      pricePerUnit,
      gstInclusive,
      minimumStock,
      supplier,
      expiryDate,
      notes,
    } = req.body;
    const updates: Record<string, unknown> = {};
    if (name !== undefined) updates.name = normalizeText(name);
    if (category !== undefined) updates.category = normalizeText(category, "General");
    if (type !== undefined) updates.type = normalizeText(type);
    if (location !== undefined) updates.location = normalizeStockLocation(location);
    if (currentStock !== undefined) updates.currentStock = parseFiniteNumber(currentStock, 0);
    if (unit !== undefined) updates.unit = normalizeText(unit, "kg");
    if (pricePerUnit !== undefined) updates.pricePerUnit = parseFiniteNumber(pricePerUnit, 0);
    if (gstInclusive !== undefined) updates.gstInclusive = !!gstInclusive;
    if (minimumStock !== undefined) updates.minimumStock = parseFiniteNumber(minimumStock, 0);
    if (supplier !== undefined) updates.supplier = normalizeText(supplier);
    if (expiryDate !== undefined) {
      updates.expiryDate = parseOptionalDate(expiryDate);
    }
    if (notes !== undefined) updates.notes = normalizeText(notes);
    const item = await storage.updateInventoryItem(id, orgId, updates);
    if (!item) return res.status(404).json({ error: "Inventory item not found" });
    res.json(item);
  } catch (error) {
    console.error("Error updating inventory:", error);
    res.status(500).json({ error: "Failed to update inventory item" });
  }
});

// DELETE /api/inventory/:id - Delete inventory item
router.delete("/inventory/:id", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const deleted = await storage.deleteInventoryItem(id, orgId);
    if (!deleted) return res.status(404).json({ error: "Inventory item not found" });
    res.status(204).send();
  } catch (error) {
    console.error("Error deleting inventory:", error);
    res.status(500).json({ error: "Failed to delete inventory item" });
  }
});

// POST /api/inventory/bulk - Create or update multiple items (for sync from Inventory page)
router.post("/inventory/bulk", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Items array is required" });
    }
    const created: Array<Awaited<ReturnType<typeof storage.createInventoryItem>>> = [];
    const updated: Array<NonNullable<Awaited<ReturnType<typeof storage.updateInventoryItem>>>> = [];
    for (const it of items) {
      const name = normalizeText(it.productName || it.name);
      const location = normalizeStockLocation(it.location);
      const unit = normalizeText(it.unit, "kg");
      const currentStock = Number(it.currentStock) || 0;
      const minimumStock = Number(it.minimumStock) || 0;
      if (!name) continue;
      const existing = await storage.findInventoryItemByNaturalKey(orgId, name, location, unit);
      if (existing) {
        const updatedItem = await storage.updateInventoryItem(existing.id, orgId, {
          category: normalizeText(it.category, "General"),
          type: normalizeText(it.type),
          location,
          currentStock,
          unit,
          pricePerUnit: Number(it.pricePerUnit) || 0,
          gstInclusive: !!it.gstInclusive,
          minimumStock,
          supplier: normalizeText(it.supplier),
          expiryDate: parseOptionalDate(it.expiryDate),
          notes: normalizeText(it.notes),
        } as any);
        if (updatedItem) updated.push(updatedItem);
      } else {
        const item = await storage.createInventoryItem({
          organizationId: orgId,
          name,
          category: normalizeText(it.category, "General"),
          type: normalizeText(it.type),
          location,
          currentStock,
          unit,
          pricePerUnit: Number(it.pricePerUnit) || 0,
          gstInclusive: !!it.gstInclusive,
          minimumStock,
          supplier: normalizeText(it.supplier),
          expiryDate: parseOptionalDate(it.expiryDate),
          notes: normalizeText(it.notes),
        });
        created.push(item);
      }
    }
    res.status(201).json({ created: created.length, updated: updated.length, items: [...created, ...updated] });
  } catch (error) {
    console.error("Error bulk creating inventory:", error);
    res.status(500).json({ error: "Failed to bulk create inventory" });
  }
});

export default router;
