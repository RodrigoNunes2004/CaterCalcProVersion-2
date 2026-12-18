import { Router } from "express";
import { storage } from "../storage.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";

const router = Router();
router.use(authMiddleware, requireBillingAccess);

// Types for prep list generation
interface PrepListRequest {
  eventId: string;
  menuIds: string[];
  guestCount: number;
  /** Portions per person (default 1). Total portions = guests × this. */
  portionsPerPerson?: number;
  /** Per-recipe override: portions per person for specific recipes */
  recipePortions?: { [recipeId: string]: number };
  userOverrides?: {
    [ingredientId: string]: {
      quantity: number;
      unit: string;
    };
  };
}

interface ScaledIngredient {
  ingredientId: string;
  name: string;
  category: string;
  originalQuantity: number;
  originalUnit: string;
  scaledQuantity: number;
  scaledUnit: string;
  prepTasks: string[];
  notes?: string;
}

interface PrepTask {
  id?: string;
  task: string;
  ingredient: string;
  quantity: number;
  unit: string;
  category: string;
  isManual?: boolean;
}

interface InventoryItem {
  id?: string;
  ingredientId: string;
  name: string;
  currentStock: number;
  unit: string;
  minimumStock: number;
}

interface PurchaseItem {
  id?: string;
  ingredientId: string;
  name: string;
  neededQuantity: number;
  unit: string;
  currentStock: number;
  shortfall: number;
}

type ListStatus = "in_preparation" | "done" | "archived";

const INGREDIENT_NAME_STOP_WORDS = new Set([
  "fresh",
  "organic",
  "free",
  "range",
  "extra",
  "virgin",
  "whole",
  "full",
  "cream",
  "skim",
  "low",
  "fat",
  "unsalted",
  "salted",
  "raw",
  "large",
  "small",
  "medium",
]);

// Unit conversion utilities
const UNIT_CONVERSIONS = {
  // Weight conversions (to grams)
  g: 1,
  kg: 1000,
  oz: 28.35,
  lb: 453.59,
  pound: 453.59,
  pounds: 453.59,

  // Volume conversions (to ml)
  ml: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
  cup: 250,
  cups: 250,
  tbsp: 15,
  tsp: 5,
  tablespoon: 15,
  teaspoon: 5,
  tablespoons: 15,
  teaspoons: 5,
  "fl oz": 29.57,
  pint: 473.18,
  quart: 946.35,
  gallon: 3785.41,

  // Count conversions
  pcs: 1,
  pieces: 1,
  each: 1,
  whole: 1,
  item: 1,
  items: 1,
};

function convertToBaseUnit(
  quantity: number,
  unit: string
): { quantity: number; baseUnit: string } {
  const normalizedUnit = unit.toLowerCase().trim();
  const conversion = UNIT_CONVERSIONS[normalizedUnit];

  if (conversion) {
    // Determine if it's weight or volume
    if (["g", "kg", "oz", "lb", "pound", "pounds"].includes(normalizedUnit)) {
      return { quantity: quantity * conversion, baseUnit: "g" };
    } else if (
      [
        "ml",
        "l",
        "liter",
        "liters",
        "cup",
        "cups",
        "tbsp",
        "tsp",
        "tablespoon",
        "teaspoon",
        "tablespoons",
        "teaspoons",
        "fl oz",
        "pint",
        "quart",
        "gallon",
      ].includes(normalizedUnit)
    ) {
      return { quantity: quantity * conversion, baseUnit: "ml" };
    } else {
      return { quantity: quantity, baseUnit: "pcs" };
    }
  }

  return { quantity, baseUnit: unit };
}

function convertFromBaseUnit(
  quantity: number,
  baseUnit: string,
  targetUnit: string
): number {
  const normalizedTarget = targetUnit.toLowerCase().trim();
  const conversion = UNIT_CONVERSIONS[normalizedTarget];

  if (!conversion) return quantity;

  // Convert from base unit to target unit
  if (
    baseUnit === "g" &&
    ["g", "kg", "oz", "lb", "pound", "pounds"].includes(normalizedTarget)
  ) {
    return quantity / conversion;
  } else if (
    baseUnit === "ml" &&
    [
      "ml",
      "l",
      "liter",
      "liters",
      "cup",
      "cups",
      "tbsp",
      "tsp",
      "tablespoon",
      "teaspoon",
      "tablespoons",
      "teaspoons",
      "fl oz",
      "pint",
      "quart",
      "gallon",
    ].includes(normalizedTarget)
  ) {
    return quantity / conversion;
  } else if (
    baseUnit === "pcs" &&
    ["pcs", "pieces", "each", "whole", "item", "items"].includes(
      normalizedTarget
    )
  ) {
    return quantity;
  }

  return quantity;
}

function normalizeIngredientToken(token: string): string {
  if (token.endsWith("ies") && token.length > 3) return `${token.slice(0, -3)}y`;
  if (token.endsWith("es") && token.length > 3) return token.slice(0, -2);
  if (token.endsWith("s") && token.length > 3) return token.slice(0, -1);
  return token;
}

function ingredientNameTokens(name: string): string[] {
  return String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .map((token) => normalizeIngredientToken(token.trim()))
    .filter((token) => token.length > 0 && !INGREDIENT_NAME_STOP_WORDS.has(token));
}

function isLikelyIngredientNameMatch(ingredientName: string, inventoryName: string): boolean {
  const a = ingredientNameTokens(ingredientName);
  const b = ingredientNameTokens(inventoryName);
  if (a.length === 0 || b.length === 0) return false;
  const aJoined = a.join(" ");
  const bJoined = b.join(" ");
  if (aJoined === bJoined) return true;

  const aSet = new Set(a);
  const bSet = new Set(b);
  let overlap = 0;
  for (const token of aSet) {
    if (bSet.has(token)) overlap += 1;
  }

  const smallerSize = Math.min(aSet.size, bSet.size);
  return overlap >= 1 && overlap >= smallerSize;
}

function findInventoryMatchByName(ingredientName: string, inventoryItems: InventoryItem[]): InventoryItem | undefined {
  const exact = inventoryItems.find(
    (item) => item.name.toLowerCase().trim() === ingredientName.toLowerCase().trim()
  );
  if (exact) return exact;

  const candidates = inventoryItems.filter((item) =>
    isLikelyIngredientNameMatch(ingredientName, item.name)
  );
  if (candidates.length === 0) return undefined;

  // Prefer closest token-length candidate to reduce accidental broad matches.
  const ingredientLen = ingredientNameTokens(ingredientName).length;
  candidates.sort((left, right) => {
    const lDiff = Math.abs(ingredientNameTokens(left.name).length - ingredientLen);
    const rDiff = Math.abs(ingredientNameTokens(right.name).length - ingredientLen);
    return lDiff - rDiff;
  });
  return candidates[0];
}

function buildManualTaskLabel(task: string, quantity: number, unit: string, ingredient: string): string {
  const cleanTask = String(task || "").trim();
  const cleanIngredient = String(ingredient || "").trim();
  const cleanUnit = String(unit || "").trim();
  const qty = Number(quantity);
  const hasIngredientInTask = cleanTask.toLowerCase().includes(cleanIngredient.toLowerCase());
  if (!cleanTask) return `${qty} ${cleanUnit} ${cleanIngredient}`.trim();
  if (hasIngredientInTask) return cleanTask;
  return `${cleanTask} ${qty} ${cleanUnit} ${cleanIngredient}`.replace(/\s+/g, " ").trim();
}

function normalizeMoneyLike(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

// Map ingredients to chef prep actions (chop, peel, dice, etc.)
function getPrepAction(ingredientName: string): string {
  const name = ingredientName.toLowerCase().trim();
  if (name.includes("onion")) return "Chop";
  if (name.includes("potato") || name.includes("potatoes")) return "Peel";
  if (name.includes("garlic")) return "Mince";
  if (name.includes("carrot")) return "Peel and dice";
  if (name.includes("tomato") || name.includes("tomatoes")) return "Dice";
  if (name.includes("celery")) return "Chop";
  if (name.includes("mushroom")) return "Slice";
  if (name.includes("pepper") && !name.includes("black") && !name.includes("white")) return "Dice";
  if (name.includes("zucchini") || name.includes("courgette")) return "Slice";
  if (name.includes("lemon") || name.includes("lime")) return "Juice";
  if (name.includes("cheese")) return "Grate";
  if (name.includes("egg")) return "Crack";
  if (name.includes("chicken") || name.includes("beef") || name.includes("pork") || name.includes("meat")) return "Portion";
  if (name.includes("lettuce") || name.includes("greens") || name.includes("salad")) return "Wash and chop";
  if (name.includes("herb") || name.includes("basil") || name.includes("parsley") || name.includes("cilantro")) return "Chop";
  if (name.includes("bread") && !name.includes("crumbs")) return "Slice";
  return "Prepare";
}

// Generate prep list
router.post("/prep-lists", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const {
      eventId,
      menuIds,
      guestCount,
      portionsPerPerson = 1,
      recipePortions = {},
      userOverrides = {},
    }: PrepListRequest = req.body;

    if (!eventId || !menuIds || !guestCount) {
      return res.status(400).json({
        error: "Event ID, menu IDs, and guest count are required",
      });
    }

    const event = await storage.getEvent(eventId, orgId);
    if (!event) {
      return res.status(404).json({ error: "Event not found" });
    }

    // getMenu is typed as Promise<any>; annotate to avoid never[] empty-array inference.
    const menusList: any[] = [];
    for (const menuId of menuIds) {
      try {
        const menu = await storage.getMenu(menuId, orgId);
        if (menu) {
          menusList.push(menu);
        }
      } catch (error) {
        console.error(`Error fetching menu ${menuId}:`, error);
      }
    }

    if (menusList.length === 0) {
      return res.status(404).json({ error: "No valid menus found" });
    }

    // Collect all recipes from all menus, DEDUPLICATED by recipe ID (same recipe in 2 menus = count once)
    const recipeById = new Map<string, any>();
    for (const menu of menusList) {
      if (menu.recipes && menu.recipes.length > 0) {
        for (const mr of menu.recipes) {
          const recipe = mr?.recipe;
          if (recipe?.id && !recipeById.has(recipe.id)) {
            recipeById.set(recipe.id, mr);
          }
        }
      }
    }
    const allRecipes = Array.from(recipeById.values());

    if (allRecipes.length === 0) {
      return res
        .status(404)
        .json({ error: "No recipes found in selected menus" });
    }

    const { assertRecipeEligibleForOperations } = await import("../lib/aiRecipeOperational.js");
    for (const menuRecipe of allRecipes) {
      const recipe = menuRecipe.recipe;
      if (!recipe?.id) continue;
      await assertRecipeEligibleForOperations({
        recipeId: String(recipe.id),
        organizationId: orgId,
      });
    }

    // Process ingredients and scale them (for purchase list and mise en place)
    const scaledIngredients: ScaledIngredient[] = [];
    const ingredientMap = new Map<string, ScaledIngredient>();

    for (const menuRecipe of allRecipes) {
      const recipe = menuRecipe.recipe;
      if (!recipe) continue;
      const servings = Number(recipe.servings) || 1;
      const portionsForRecipe = recipePortions[recipe.id] ?? portionsPerPerson;
      const totalPortions = guestCount * portionsForRecipe;
      const scaleFactor = totalPortions / servings;

      if (recipe.ingredients && recipe.ingredients.length > 0) {
        for (const recipeIngredient of recipe.ingredients) {
          const ingredient = recipeIngredient.ingredient;
          const originalQuantity = parseFloat(recipeIngredient.quantity);
          const originalUnit = recipeIngredient.unit;

          let finalQuantity = originalQuantity * scaleFactor;
          let finalUnit = originalUnit;

          if (userOverrides[ingredient.id]) {
            finalQuantity = userOverrides[ingredient.id].quantity;
            finalUnit = userOverrides[ingredient.id].unit;
          }

          const key = ingredient.id;
          if (ingredientMap.has(key)) {
            const existing = ingredientMap.get(key)!;
            const { quantity: existingBase, baseUnit: existingBaseUnit } =
              convertToBaseUnit(existing.scaledQuantity, existing.scaledUnit);
            const { quantity: newBase, baseUnit: newBaseUnit } =
              convertToBaseUnit(finalQuantity, finalUnit);

            let totalBaseQuantity = existingBase;
            if (existingBaseUnit === newBaseUnit) {
              totalBaseQuantity += newBase;
            } else {
              totalBaseQuantity += convertFromBaseUnit(
                newBase,
                newBaseUnit,
                existingBaseUnit
              );
            }

            const displayQuantity = convertFromBaseUnit(
              totalBaseQuantity,
              existingBaseUnit,
              existing.scaledUnit
            );

            existing.scaledQuantity = displayQuantity;
          } else {
            ingredientMap.set(key, {
              ingredientId: ingredient.id,
              name: ingredient.name,
              category: ingredient.category || "other",
              originalQuantity,
              originalUnit,
              scaledQuantity: finalQuantity,
              scaledUnit: finalUnit,
              prepTasks: [],
              notes: recipeIngredient.notes,
            });
          }
        }
      }
    }

    scaledIngredients.push(...Array.from(ingredientMap.values()));

    // Build CHEF PREP TASKS: actionable items (Chop X onions, Peel X potatoes, Prepare X portions of Cheese Bread)
    const countUnits = ["each", "pcs", "pieces", "whole", "egg", "eggs", "item", "items"];
    const formatQty = (q: number, u: string) => {
      const un = u.toLowerCase().trim();
      if (countUnits.some((c) => un.includes(c))) return Math.round(q) || 1;
      return Math.round(q * 100) / 100;
    };

    const prepTasks: PrepTask[] = [];

    // 1. Recipe-level: how many portions to produce (e.g. "Prepare 54 cheese bread portions")
    for (const menuRecipe of allRecipes) {
      const recipe = menuRecipe.recipe;
      if (!recipe) continue;
      const servings = Number(recipe.servings) || 1;
      const portionsForRecipe = recipePortions[recipe.id] ?? portionsPerPerson;
      const totalPortions = guestCount * portionsForRecipe;
      if (totalPortions > 0) {
        const recipeName = recipe.name || "Recipe";
        prepTasks.push({
          task: `Prepare ${Math.round(totalPortions)} portions of ${recipeName}`,
          ingredient: recipeName,
          quantity: totalPortions,
          unit: "portions",
          category: "Dishes",
        });
      }
    }

    // 2. Ingredient prep: Chop X onions, Peel X potatoes, etc.
    for (const ing of scaledIngredients) {
      const qty = formatQty(ing.scaledQuantity, ing.scaledUnit);
      const action = getPrepAction(ing.name);
      const taskText = action === "Prepare"
        ? `Prepare ${qty} ${ing.scaledUnit} ${ing.name}`
        : `${action} ${qty} ${ing.scaledUnit} ${ing.name}`;
      prepTasks.push({
        task: taskText,
        ingredient: ing.name,
        quantity: ing.scaledQuantity,
        unit: ing.scaledUnit,
        category: ing.category,
      });
    }

    // Fetch real inventory from database
    const dbInventory = await storage.getInventory(orgId);
    const inventoryItems: InventoryItem[] = dbInventory.map((row) => ({
      ingredientId: "",
      name: row.name,
      currentStock: row.currentStock,
      unit: row.unit,
      minimumStock: row.minimumStock,
    }));

    const purchaseItems: PurchaseItem[] = [];
    for (const ingredient of scaledIngredients) {
      const inventoryItem = findInventoryMatchByName(ingredient.name, inventoryItems);

      if (!inventoryItem) {
        // Item not in inventory - needs to be purchased
        purchaseItems.push({
          ingredientId: ingredient.ingredientId,
          name: ingredient.name,
          neededQuantity: ingredient.scaledQuantity,
          unit: ingredient.scaledUnit,
          currentStock: 0,
          shortfall: ingredient.scaledQuantity,
        });
      } else {
        // Check if we have enough stock
        const { quantity: neededBase, baseUnit: neededBaseUnit } =
          convertToBaseUnit(ingredient.scaledQuantity, ingredient.scaledUnit);
        const { quantity: stockBase, baseUnit: stockBaseUnit } =
          convertToBaseUnit(inventoryItem.currentStock, inventoryItem.unit);

        let availableStock = stockBase;
        if (neededBaseUnit !== stockBaseUnit) {
          availableStock = convertFromBaseUnit(
            stockBase,
            stockBaseUnit,
            neededBaseUnit
          );
        }

        if (availableStock < neededBase) {
          const shortfall = neededBase - availableStock;
          const shortfallDisplay = convertFromBaseUnit(
            shortfall,
            neededBaseUnit,
            ingredient.scaledUnit
          );

          purchaseItems.push({
            ingredientId: ingredient.ingredientId,
            name: ingredient.name,
            neededQuantity: ingredient.scaledQuantity,
            unit: ingredient.scaledUnit,
            currentStock: inventoryItem.currentStock,
            shortfall: shortfallDisplay,
          });
        }
      }
    }

    const created = await storage.createPrepListRecord({
      organizationId: orgId,
      eventId,
      eventName: event.name,
      guestCount,
      portionsPerPerson,
      prepTasks: prepTasks.map((task) => ({
        task: task.task,
        ingredient: task.ingredient,
        quantity: Math.round(task.quantity * 100) / 100,
        unit: task.unit,
        category: task.category,
      })),
      purchaseItems: purchaseItems.map((item) => ({
        ingredient: item.name,
        ingredientId: item.ingredientId,
        needed: Math.round(item.neededQuantity * 100) / 100,
        unit: item.unit,
        currentStock: Math.round(item.currentStock * 100) / 100,
        shortfall: Math.round(item.shortfall * 100) / 100,
        category: "other",
      })),
    });

    if (!created) {
      return res.status(500).json({ error: "Failed to persist prep list" });
    }

    const response = {
      ...created,
      menus: menusList.map((menu) => ({
        id: menu.id,
        name: menu.name,
        category: menu.category,
      })),
    };

    console.log("Generated prep list:", response.id);
    res.json(response);
  } catch (error) {
    console.error("Error generating prep list:", error);
    res.status(500).json({ error: "Failed to generate prep list" });
  }
});

router.get("/prep-lists", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const limit = Number(req.query.limit ?? 50);
    const offset = Number(req.query.offset ?? 0);
    const lists = await storage.getPrepLists(orgId, { limit, offset });
    res.json({ lists, total: lists.length });
  } catch (error) {
    console.error("Error fetching prep lists:", error);
    res.status(500).json({ error: "Failed to fetch prep lists" });
  }
});

// Get prep list by ID (for future use)
router.get("/prep-lists/:id", async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const orgId = req.auth!.organizationId;
    const prepList = await storage.getPrepListRecord(id, orgId);
    if (!prepList) return res.status(404).json({ error: "Prep list not found" });
    res.json(prepList);
  } catch (error) {
    console.error("Error fetching prep list:", error);
    res.status(500).json({ error: "Failed to fetch prep list" });
  }
});

router.delete("/prep-lists/:id", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const deleted = await storage.deletePrepList(id, orgId);
    if (!deleted) return res.status(404).json({ error: "Prep list not found" });
    res.status(204).send();
  } catch (error) {
    console.error("Error deleting prep list:", error);
    res.status(500).json({ error: "Failed to delete prep list" });
  }
});

function canConvertBetween(baseA: string, baseB: string): boolean {
  return baseA === baseB;
}

async function applyInventoryUsageForPrepList(prepList: any, orgId: string) {
  if (!prepList?.prepTasks?.length) return;
  const inventoryRows = await storage.getInventoryItems(orgId);
  const inventoryItems: InventoryItem[] = (inventoryRows || []).map((row: any) => ({
    id: String(row.id || ""),
    ingredientId: String(row.ingredient_id || row.ingredientId || ""),
    name: String(row.name || ""),
    currentStock: parseFloat(String(row.current_stock ?? row.currentStock ?? 0)) || 0,
    unit: String(row.unit || ""),
    minimumStock: parseFloat(String(row.minimum_stock ?? row.minimumStock ?? 0)) || 0,
  }));

  for (const task of prepList.prepTasks as PrepTask[]) {
    if (!task?.ingredient || !task?.unit || task.quantity <= 0) continue;
    // Dish-level tasks are informational and should not deduct stock.
    if (task.unit.toLowerCase().trim() === "portions") continue;

    const inv = findInventoryMatchByName(task.ingredient, inventoryItems);
    if (!inv) continue;
    const currentStock = parseFloat(String(inv.currentStock ?? 0)) || 0;
    const inventoryUnit = String(inv.unit || "");
    const { quantity: neededBase, baseUnit: neededBaseUnit } = convertToBaseUnit(task.quantity, task.unit);
    const { quantity: stockBase, baseUnit: stockBaseUnit } = convertToBaseUnit(currentStock, inventoryUnit);
    if (!canConvertBetween(neededBaseUnit, stockBaseUnit)) continue;

    const updatedBase = Math.max(0, stockBase - neededBase);
    const updatedStock = convertFromBaseUnit(updatedBase, stockBaseUnit, inventoryUnit);
    await storage.updateInventoryItem(String((inv as any).id), orgId, { currentStock: updatedStock } as any);
  }
}

router.patch("/prep-lists/:id/status", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const { kind, status } = req.body as { kind: "prep" | "purchase"; status: ListStatus };

    if (!["prep", "purchase"].includes(kind)) {
      return res.status(400).json({ error: "kind must be 'prep' or 'purchase'" });
    }
    if (!["in_preparation", "done", "archived"].includes(status)) {
      return res.status(400).json({ error: "Invalid status" });
    }

    const existing = await storage.getPrepListRecord(id, orgId);
    if (!existing) return res.status(404).json({ error: "Prep list not found" });

    if (kind === "prep" && status === "done" && !existing.prepInventoryApplied) {
      await applyInventoryUsageForPrepList(existing, orgId);
      await storage.markPrepInventoryApplied(id, orgId);
    }

    const updated = await storage.updatePrepListStatus({ id, organizationId: orgId, kind, status });
    res.json(updated);
  } catch (error) {
    console.error("Error updating prep list status:", error);
    res.status(500).json({ error: "Failed to update prep list status" });
  }
});

router.post("/prep-lists/:id/manual-tasks", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const { task, ingredient, quantity, unit, category } = req.body as {
      task: string;
      ingredient: string;
      quantity: number;
      unit: string;
      category?: string;
    };
    if (!task?.trim() || !ingredient?.trim() || !unit?.trim()) {
      return res.status(400).json({ error: "task, ingredient and unit are required" });
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: "quantity must be a positive number" });
    }
    const updated = await storage.addManualPrepTask({
      prepListId: id,
      organizationId: orgId,
      task: buildManualTaskLabel(task.trim(), qty, unit.trim(), ingredient.trim()),
      ingredient: ingredient.trim(),
      quantity: qty,
      unit: unit.trim(),
      category: category?.trim() || "other",
    });
    if (!updated) return res.status(404).json({ error: "Prep list not found" });
    res.status(201).json(updated);
  } catch (error) {
    console.error("Error adding manual prep task:", error);
    res.status(500).json({ error: "Failed to add manual prep task" });
  }
});

router.patch("/prep-lists/:id/manual-tasks/:taskId", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id, taskId } = req.params;
    const { task, ingredient, quantity, unit, category } = req.body as {
      task: string;
      ingredient: string;
      quantity: number;
      unit: string;
      category?: string;
    };
    if (!task?.trim() || !ingredient?.trim() || !unit?.trim()) {
      return res.status(400).json({ error: "task, ingredient and unit are required" });
    }
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return res.status(400).json({ error: "quantity must be a positive number" });
    }
    const updated = await storage.updateManualPrepTask({
      prepListId: id,
      taskId,
      organizationId: orgId,
      task: buildManualTaskLabel(task.trim(), qty, unit.trim(), ingredient.trim()),
      ingredient: ingredient.trim(),
      quantity: qty,
      unit: unit.trim(),
      category: category?.trim() || "other",
    });
    if (!updated) return res.status(404).json({ error: "Prep list or task not found" });
    res.json(updated);
  } catch (error) {
    console.error("Error updating manual prep task:", error);
    res.status(500).json({ error: "Failed to update manual prep task" });
  }
});

router.delete("/prep-lists/:id/manual-tasks/:taskId", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id, taskId } = req.params;
    const updated = await storage.deleteManualPrepTask({
      prepListId: id,
      taskId,
      organizationId: orgId,
    });
    if (!updated) return res.status(404).json({ error: "Prep list or task not found" });
    res.json(updated);
  } catch (error) {
    console.error("Error deleting manual prep task:", error);
    res.status(500).json({ error: "Failed to delete manual prep task" });
  }
});

router.post("/prep-lists/:id/purchase-items", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id } = req.params;
    const { ingredient, needed, unit, currentStock, shortfall, category } = req.body as {
      ingredient: string;
      needed: number;
      unit: string;
      currentStock: number;
      shortfall: number;
      category?: string;
    };
    if (!ingredient?.trim() || !unit?.trim()) {
      return res.status(400).json({ error: "ingredient and unit are required" });
    }
    const neededValue = normalizeMoneyLike(needed);
    const currentStockValue = normalizeMoneyLike(currentStock);
    const shortfallValue = normalizeMoneyLike(shortfall);
    if (neededValue <= 0 && shortfallValue <= 0) {
      return res.status(400).json({ error: "needed or shortfall must be greater than 0" });
    }
    const updated = await storage.addManualPurchaseItem({
      prepListId: id,
      organizationId: orgId,
      ingredient: ingredient.trim(),
      needed: neededValue,
      unit: unit.trim(),
      currentStock: currentStockValue,
      shortfall: shortfallValue > 0 ? shortfallValue : Math.max(0, neededValue - currentStockValue),
      category: category?.trim() || "other",
    });
    if (!updated) return res.status(404).json({ error: "Prep list not found" });
    res.status(201).json(updated);
  } catch (error) {
    console.error("Error adding purchase item:", error);
    res.status(500).json({ error: "Failed to add purchase item" });
  }
});

router.patch("/prep-lists/:id/purchase-items/:itemId", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id, itemId } = req.params;
    const { ingredient, needed, unit, currentStock, shortfall, category } = req.body as {
      ingredient: string;
      needed: number;
      unit: string;
      currentStock: number;
      shortfall: number;
      category?: string;
    };
    if (!ingredient?.trim() || !unit?.trim()) {
      return res.status(400).json({ error: "ingredient and unit are required" });
    }
    const neededValue = normalizeMoneyLike(needed);
    const currentStockValue = normalizeMoneyLike(currentStock);
    const shortfallValue = normalizeMoneyLike(shortfall);
    const updated = await storage.updatePurchaseItem({
      prepListId: id,
      itemId,
      organizationId: orgId,
      ingredient: ingredient.trim(),
      needed: neededValue,
      unit: unit.trim(),
      currentStock: currentStockValue,
      shortfall: shortfallValue,
      category: category?.trim() || "other",
    });
    if (!updated) return res.status(404).json({ error: "Prep list or item not found" });
    res.json(updated);
  } catch (error) {
    console.error("Error updating purchase item:", error);
    res.status(500).json({ error: "Failed to update purchase item" });
  }
});

router.delete("/prep-lists/:id/purchase-items/:itemId", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { id, itemId } = req.params;
    const updated = await storage.deletePurchaseItem({
      prepListId: id,
      itemId,
      organizationId: orgId,
    });
    if (!updated) return res.status(404).json({ error: "Prep list or item not found" });
    res.json(updated);
  } catch (error) {
    console.error("Error deleting purchase item:", error);
    res.status(500).json({ error: "Failed to delete purchase item" });
  }
});

export default router;
