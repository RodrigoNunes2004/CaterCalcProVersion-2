import { Router } from "express";
import { storage } from "../storage.js";
import { authMiddleware, type AuthRequest } from "../middleware/auth.js";
import { requireBillingAccess } from "../middleware/billing.js";
import {
  computeMenuAggregateTotals,
  enrichMenuResponse,
} from "../services/menuCosting.js";
import { assertAiRecipeOperationalWithCosting } from "../lib/aiRecipeOperational.js";

const router = Router();
router.use(authMiddleware, requireBillingAccess);

async function assertMenuRecipesOperational(recipeIds: string[], organizationId: string) {
  for (const recipeId of recipeIds) {
    const recipe = await storage.getRecipe(recipeId, organizationId);
    if (!recipe) {
      throw new Error(`Recipe not found: ${recipeId}`);
    }
    await assertAiRecipeOperationalWithCosting({
      recipe: { ...recipe, id: recipeId },
      organizationId,
    });
  }
}

async function attachMenuListTotals(menus: any[], organizationId: string) {
  return Promise.all(
    menus.map(async (menu) => {
      const recipeIds = await storage.getMenuRecipeIds(String(menu.id), organizationId);
      const totals = await computeMenuAggregateTotals(recipeIds, organizationId);
      return {
        ...menu,
        totalCost: totals.totalCost,
        avgPrepTime: totals.avgPrepTime,
      };
    })
  );
}

// Get all menus with search functionality
router.get("/menus", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const search = req.query.search as string;
    const category = req.query.category as string;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;

    const result = await storage.getMenus({
      organizationId: orgId,
      search,
      category,
      page,
      limit,
    });

    const menus = await attachMenuListTotals(result.menus || [], orgId);
    res.json({ ...result, menus });
  } catch (error) {
    console.error("Error fetching menus:", error);
    res.status(500).json({ error: "Failed to fetch menus" });
  }
});

// Create new menu
router.post("/menus", async (req: AuthRequest, res) => {
  try {
    const orgId = req.auth!.organizationId;
    const { name, description, category, isActive, recipeIds } = req.body;

    if (!name || !category) {
      return res.status(400).json({ error: "Name and category are required" });
    }

    let totalCost = 0;
    let avgPrepTime = 0;

    if (recipeIds && recipeIds.length > 0) {
      try {
        const totals = await computeMenuAggregateTotals(recipeIds, orgId);
        totalCost = totals.totalCost;
        avgPrepTime = totals.avgPrepTime;
      } catch (error) {
        console.error("Error calculating menu totals:", error);
      }
    }

    const newMenu = await storage.createMenu({
      name,
      organizationId: orgId,
      description: description || "",
      category,
      isActive: isActive !== false,
      totalCost: totalCost.toString(),
      totalRecipes: recipeIds ? recipeIds.length : 0,
      avgPrepTime: avgPrepTime,
    } as any);

    // Add recipes to menu if provided
    if (recipeIds && recipeIds.length > 0) {
      await assertMenuRecipesOperational(recipeIds, orgId);
      for (let i = 0; i < recipeIds.length; i++) {
        await storage.addRecipeToMenu({
          menuId: newMenu.id,
          recipeId: recipeIds[i],
          order: i,
        });
      }
    }

    console.log("Created menu:", newMenu);
    res.status(201).json(newMenu);
  } catch (error) {
    console.error("Error creating menu:", error);
    res.status(500).json({ error: "Failed to create menu" });
  }
});

// Update menu
router.put("/menus/:id", async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const orgId = req.auth!.organizationId;
    const { name, description, category, isActive, recipeIds } = req.body;

    if (!name || !category) {
      return res.status(400).json({ error: "Name and category are required" });
    }

    const existingMenu = await storage.getMenu(id, orgId);
    if (!existingMenu) {
      return res.status(404).json({ error: "Menu not found" });
    }

    let totalCost = 0;
    let avgPrepTime = 0;

    if (recipeIds && recipeIds.length > 0) {
      try {
        const totals = await computeMenuAggregateTotals(recipeIds, orgId);
        totalCost = totals.totalCost;
        avgPrepTime = totals.avgPrepTime;
      } catch (error) {
        console.error("Error calculating menu totals:", error);
      }
    }

    const updatedMenu = await storage.updateMenu(id, orgId, {
      name,
      description: description || "",
      category,
      isActive: isActive !== false,
      totalCost: totalCost.toString(),
      totalRecipes: recipeIds ? recipeIds.length : 0,
      avgPrepTime: avgPrepTime,
    });

    if (!updatedMenu) {
      return res.status(404).json({ error: "Menu not found" });
    }

    // Update recipes in menu if provided
    if (recipeIds) {
      // Remove existing recipes
      for (const existingRecipe of existingMenu.recipes || []) {
        await storage.removeRecipeFromMenu(id, existingRecipe.recipeId);
      }

      await assertMenuRecipesOperational(recipeIds, orgId);
      // Add new recipes
      for (let i = 0; i < recipeIds.length; i++) {
        await storage.addRecipeToMenu({
          menuId: id,
          recipeId: recipeIds[i],
          order: i,
        });
      }
    }

    console.log("Updated menu:", updatedMenu);
    res.json(updatedMenu);
  } catch (error) {
    console.error("Error updating menu:", error);
    res.status(500).json({ error: "Failed to update menu" });
  }
});

// Delete menu
router.delete("/menus/:id", async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const orgId = req.auth!.organizationId;
    const success = await storage.deleteMenu(id, orgId);
    if (!success) {
      return res.status(404).json({ error: "Menu not found" });
    }

    console.log(`Successfully deleted menu ${id}`);
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting menu:", error);
    res.status(500).json({ error: "Failed to delete menu" });
  }
});

// Get menu details with recipes
router.get("/menus/:id", async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const orgId = req.auth!.organizationId;
    const menu = await storage.getMenu(id, orgId);
    if (!menu) {
      return res.status(404).json({ error: "Menu not found" });
    }

    const enriched = await enrichMenuResponse(menu as Record<string, unknown>, orgId);

    try {
      await storage.updateMenu(id, orgId, {
        totalCost: String(enriched.totalCost),
        avgPrepTime: enriched.avgPrepTime,
        totalRecipes: enriched.totalRecipes,
      });
    } catch (persistError) {
      console.warn("Menu totals persist skipped:", persistError);
    }

    res.json(enriched);
  } catch (error) {
    console.error("Error fetching menu details:", error);
    res.status(500).json({ error: "Failed to fetch menu details" });
  }
});

export default router;
