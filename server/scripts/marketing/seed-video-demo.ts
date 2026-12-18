import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { and, desc, eq, sql } from "drizzle-orm";
import "../../env.js";
import { db } from "../../storage.js";
import {
  corporatePortalAccounts,
  eventQuotes,
  eventRecipes,
  eventSnapshots,
  events,
  ingredients,
  inventory,
  locations,
  menuRecipes,
  menus,
  organizations,
  recipeIngredients,
  recipes,
  supplierInvoiceLines,
  supplierInvoices,
  supplierPurchaseOrderLines,
  supplierPurchaseOrders,
  users,
} from "../../../shared/schema.js";

type RecipeSeed = {
  name: string;
  category: "starter" | "main" | "side" | "dessert";
  description: string;
  servings: number;
  prep: number;
  cook: number;
  ingredients: Array<{ name: string; qty: number; unit: string }>;
};

const OWNER_EMAIL = "owner@harbourflame.example";
const STAFF_DEFAULT_PASSWORD = "HarbourFlame!2027";

const supplierNames = [
  "Bidfood New Zealand",
  "Service Foods Tauranga",
  "Gilmours Wholesale",
  "Moore Wilson's",
  "FreshPoint Produce NZ",
];

const ingredientSeed: Array<{
  name: string;
  unit: string;
  cost: number;
  category: string;
  supplier: string;
}> = [
  { name: "Scallops", unit: "kg", cost: 68, category: "Seafood", supplier: supplierNames[0] },
  { name: "Cauliflower", unit: "kg", cost: 4.2, category: "Produce", supplier: supplierNames[4] },
  { name: "Cream", unit: "L", cost: 5.8, category: "Dairy", supplier: supplierNames[2] },
  { name: "Smoked Salmon", unit: "kg", cost: 54, category: "Seafood", supplier: supplierNames[0] },
  { name: "Avocado", unit: "kg", cost: 8.4, category: "Produce", supplier: supplierNames[4] },
  { name: "Lemon", unit: "kg", cost: 4.8, category: "Produce", supplier: supplierNames[4] },
  { name: "Wild Mushrooms", unit: "kg", cost: 22, category: "Produce", supplier: supplierNames[4] },
  { name: "Arborio Rice", unit: "kg", cost: 7.5, category: "Dry", supplier: supplierNames[1] },
  { name: "Parmesan", unit: "kg", cost: 24, category: "Dairy", supplier: supplierNames[3] },
  { name: "Goat Cheese", unit: "kg", cost: 26, category: "Dairy", supplier: supplierNames[3] },
  { name: "Beetroot", unit: "kg", cost: 3.9, category: "Produce", supplier: supplierNames[4] },
  { name: "Pumpkin", unit: "kg", cost: 3.6, category: "Produce", supplier: supplierNames[4] },
  { name: "Coconut Milk", unit: "L", cost: 4.4, category: "Pantry", supplier: supplierNames[2] },
  { name: "Prawns", unit: "kg", cost: 32, category: "Seafood", supplier: supplierNames[0] },
  { name: "Mango", unit: "kg", cost: 7.8, category: "Produce", supplier: supplierNames[4] },
  { name: "Angus Ribeye", unit: "kg", cost: 41, category: "Meat", supplier: supplierNames[0] },
  { name: "Red Wine", unit: "L", cost: 16, category: "Pantry", supplier: supplierNames[3] },
  { name: "Lamb Shoulder", unit: "kg", cost: 19.5, category: "Meat", supplier: supplierNames[0] },
  { name: "Atlantic Salmon Fillet", unit: "kg", cost: 33, category: "Seafood", supplier: supplierNames[0] },
  { name: "NZ Snapper", unit: "kg", cost: 29, category: "Seafood", supplier: supplierNames[0] },
  { name: "Chicken Supreme", unit: "kg", cost: 17.5, category: "Meat", supplier: supplierNames[1] },
  { name: "Beef Short Rib", unit: "kg", cost: 21, category: "Meat", supplier: supplierNames[1] },
  { name: "Quinoa", unit: "kg", cost: 8.8, category: "Dry", supplier: supplierNames[2] },
  { name: "Potatoes", unit: "kg", cost: 2.8, category: "Produce", supplier: supplierNames[4] },
  { name: "Seasonal Vegetables", unit: "kg", cost: 5.2, category: "Produce", supplier: supplierNames[4] },
  { name: "Truffle Oil", unit: "L", cost: 39, category: "Pantry", supplier: supplierNames[3] },
  { name: "Green Beans", unit: "kg", cost: 6.7, category: "Produce", supplier: supplierNames[4] },
  { name: "Couscous", unit: "kg", cost: 5.4, category: "Dry", supplier: supplierNames[2] },
  { name: "Cream Cheese", unit: "kg", cost: 12, category: "Dairy", supplier: supplierNames[2] },
  { name: "Dark Chocolate", unit: "kg", cost: 18, category: "Dessert", supplier: supplierNames[3] },
  { name: "Vanilla Bean", unit: "kg", cost: 210, category: "Dessert", supplier: supplierNames[3] },
  { name: "Eggs", unit: "dozen", cost: 8.1, category: "Dairy", supplier: supplierNames[1] },
  { name: "Caster Sugar", unit: "kg", cost: 3.2, category: "Pantry", supplier: supplierNames[2] },
  { name: "Fresh Berries", unit: "kg", cost: 16, category: "Produce", supplier: supplierNames[4] },
  { name: "Lemon Curd", unit: "kg", cost: 11.8, category: "Dessert", supplier: supplierNames[3] },
  { name: "Raspberry Coulis", unit: "L", cost: 10.2, category: "Dessert", supplier: supplierNames[3] },
  { name: "Olive Oil", unit: "L", cost: 10.6, category: "Pantry", supplier: supplierNames[2] },
  { name: "Butter", unit: "kg", cost: 9.2, category: "Dairy", supplier: supplierNames[2] },
  { name: "Garlic", unit: "kg", cost: 7.4, category: "Produce", supplier: supplierNames[4] },
  { name: "Shallots", unit: "kg", cost: 6.8, category: "Produce", supplier: supplierNames[4] },
  { name: "Parsley", unit: "kg", cost: 15.2, category: "Produce", supplier: supplierNames[4] },
  { name: "Rosemary", unit: "kg", cost: 19, category: "Produce", supplier: supplierNames[4] },
  { name: "Thyme", unit: "kg", cost: 18.3, category: "Produce", supplier: supplierNames[4] },
  { name: "Vegetable Stock", unit: "L", cost: 3.3, category: "Pantry", supplier: supplierNames[2] },
  { name: "Chicken Stock", unit: "L", cost: 3.6, category: "Pantry", supplier: supplierNames[2] },
  { name: "Panko Crumbs", unit: "kg", cost: 6.1, category: "Dry", supplier: supplierNames[1] },
  { name: "Rice Flour", unit: "kg", cost: 4.4, category: "Dry", supplier: supplierNames[2] },
  { name: "Sea Salt", unit: "kg", cost: 2.4, category: "Pantry", supplier: supplierNames[2] },
  { name: "Black Pepper", unit: "kg", cost: 22, category: "Pantry", supplier: supplierNames[3] },
  { name: "Dijon Mustard", unit: "kg", cost: 8.7, category: "Pantry", supplier: supplierNames[3] },
  { name: "Balsamic Vinegar", unit: "L", cost: 9.6, category: "Pantry", supplier: supplierNames[3] },
  { name: "Mesclun Mix", unit: "kg", cost: 8.9, category: "Produce", supplier: supplierNames[4] },
  { name: "Cherry Tomatoes", unit: "kg", cost: 6.5, category: "Produce", supplier: supplierNames[4] },
  { name: "Red Onion", unit: "kg", cost: 3.5, category: "Produce", supplier: supplierNames[4] },
  { name: "Mint", unit: "kg", cost: 17.5, category: "Produce", supplier: supplierNames[4] },
  { name: "Coriander", unit: "kg", cost: 16.4, category: "Produce", supplier: supplierNames[4] },
  { name: "Greek Yogurt", unit: "kg", cost: 7.2, category: "Dairy", supplier: supplierNames[2] },
  { name: "Panko Herbs Mix", unit: "kg", cost: 9.1, category: "Dry", supplier: supplierNames[1] },
  { name: "NZ Honey", unit: "kg", cost: 14.5, category: "Pantry", supplier: supplierNames[3] },
  { name: "Kaffir Lime Leaves", unit: "kg", cost: 28, category: "Produce", supplier: supplierNames[4] },
];

const recipeNames: RecipeSeed[] = [
  { name: "Seared Scallops with Cauliflower Puree", category: "starter", description: "Pan-seared scallops with silky cauliflower puree and browned butter.", servings: 10, prep: 30, cook: 18, ingredients: [{ name: "Scallops", qty: 1.8, unit: "kg" }, { name: "Cauliflower", qty: 2.4, unit: "kg" }, { name: "Butter", qty: 0.35, unit: "kg" }, { name: "Cream", qty: 0.7, unit: "L" }] },
  { name: "Smoked Salmon and Avocado Tartare", category: "starter", description: "Smoked salmon tartare with avocado, lemon and herbs.", servings: 12, prep: 20, cook: 0, ingredients: [{ name: "Smoked Salmon", qty: 1.2, unit: "kg" }, { name: "Avocado", qty: 1.5, unit: "kg" }, { name: "Lemon", qty: 0.4, unit: "kg" }, { name: "Olive Oil", qty: 0.2, unit: "L" }] },
  { name: "Wild Mushroom Arancini", category: "starter", description: "Crisp arancini with wild mushroom filling and parmesan.", servings: 18, prep: 45, cook: 18, ingredients: [{ name: "Wild Mushrooms", qty: 1.5, unit: "kg" }, { name: "Arborio Rice", qty: 1.2, unit: "kg" }, { name: "Parmesan", qty: 0.35, unit: "kg" }, { name: "Panko Crumbs", qty: 0.45, unit: "kg" }] },
  { name: "Roasted Beetroot and Goat Cheese Salad", category: "starter", description: "Roasted beetroot with goat cheese and balsamic dressing.", servings: 16, prep: 25, cook: 35, ingredients: [{ name: "Beetroot", qty: 2.8, unit: "kg" }, { name: "Goat Cheese", qty: 0.8, unit: "kg" }, { name: "Mesclun Mix", qty: 1.2, unit: "kg" }, { name: "Balsamic Vinegar", qty: 0.25, unit: "L" }] },
  { name: "Pumpkin and Coconut Soup", category: "starter", description: "Velvety pumpkin and coconut soup finished with herbs.", servings: 20, prep: 20, cook: 40, ingredients: [{ name: "Pumpkin", qty: 4.5, unit: "kg" }, { name: "Coconut Milk", qty: 2.2, unit: "L" }, { name: "Vegetable Stock", qty: 2.5, unit: "L" }] },
  { name: "Prawn and Mango Salad", category: "starter", description: "Prawn and mango salad with coriander and citrus.", servings: 14, prep: 20, cook: 6, ingredients: [{ name: "Prawns", qty: 2.1, unit: "kg" }, { name: "Mango", qty: 1.8, unit: "kg" }, { name: "Coriander", qty: 0.2, unit: "kg" }, { name: "Lemon", qty: 0.35, unit: "kg" }] },
  { name: "Angus Ribeye with Red Wine Jus", category: "main", description: "Premium Angus ribeye with reduced red wine jus.", servings: 10, prep: 35, cook: 22, ingredients: [{ name: "Angus Ribeye", qty: 3.2, unit: "kg" }, { name: "Red Wine", qty: 0.9, unit: "L" }, { name: "Shallots", qty: 0.5, unit: "kg" }, { name: "Butter", qty: 0.25, unit: "kg" }] },
  { name: "Slow-Braised Lamb Shoulder", category: "main", description: "Slow-braised lamb shoulder with aromatic herbs.", servings: 12, prep: 30, cook: 240, ingredients: [{ name: "Lamb Shoulder", qty: 4.8, unit: "kg" }, { name: "Rosemary", qty: 0.12, unit: "kg" }, { name: "Garlic", qty: 0.4, unit: "kg" }, { name: "Red Wine", qty: 0.7, unit: "L" }] },
  { name: "Crispy Skin Salmon", category: "main", description: "Pan-roasted salmon with crisp skin and lemon butter.", servings: 14, prep: 20, cook: 18, ingredients: [{ name: "Atlantic Salmon Fillet", qty: 3.8, unit: "kg" }, { name: "Butter", qty: 0.3, unit: "kg" }, { name: "Lemon", qty: 0.4, unit: "kg" }] },
  { name: "Pan-Seared New Zealand Snapper", category: "main", description: "Pan-seared NZ snapper with herb emulsion.", servings: 14, prep: 25, cook: 14, ingredients: [{ name: "NZ Snapper", qty: 3.6, unit: "kg" }, { name: "Parsley", qty: 0.2, unit: "kg" }, { name: "Butter", qty: 0.25, unit: "kg" }] },
  { name: "Herb-Roasted Chicken Supreme", category: "main", description: "Roasted chicken supreme with thyme and garlic.", servings: 16, prep: 30, cook: 40, ingredients: [{ name: "Chicken Supreme", qty: 4.6, unit: "kg" }, { name: "Thyme", qty: 0.1, unit: "kg" }, { name: "Garlic", qty: 0.35, unit: "kg" }, { name: "Butter", qty: 0.28, unit: "kg" }] },
  { name: "Beef Short Rib with Potato Puree", category: "main", description: "Slow-cooked beef short rib with creamy potato puree.", servings: 14, prep: 40, cook: 220, ingredients: [{ name: "Beef Short Rib", qty: 4.2, unit: "kg" }, { name: "Potatoes", qty: 3.4, unit: "kg" }, { name: "Cream", qty: 0.9, unit: "L" }] },
  { name: "Wild Mushroom Risotto", category: "main", description: "Creamy risotto with wild mushrooms and parmesan.", servings: 18, prep: 30, cook: 28, ingredients: [{ name: "Wild Mushrooms", qty: 2.3, unit: "kg" }, { name: "Arborio Rice", qty: 1.9, unit: "kg" }, { name: "Parmesan", qty: 0.45, unit: "kg" }, { name: "Vegetable Stock", qty: 3.2, unit: "L" }] },
  { name: "Roasted Pumpkin and Quinoa Bowl", category: "main", description: "Roasted pumpkin and quinoa bowl with herbs and dressing.", servings: 20, prep: 22, cook: 35, ingredients: [{ name: "Pumpkin", qty: 4.2, unit: "kg" }, { name: "Quinoa", qty: 2.1, unit: "kg" }, { name: "Olive Oil", qty: 0.35, unit: "L" }] },
  { name: "Potato Fondant", category: "side", description: "Classic potato fondant with butter and thyme.", servings: 20, prep: 25, cook: 40, ingredients: [{ name: "Potatoes", qty: 5.4, unit: "kg" }, { name: "Butter", qty: 0.42, unit: "kg" }, { name: "Thyme", qty: 0.1, unit: "kg" }] },
  { name: "Seasonal Roasted Vegetables", category: "side", description: "Roasted seasonal vegetables with olive oil and herbs.", servings: 24, prep: 20, cook: 35, ingredients: [{ name: "Seasonal Vegetables", qty: 7.2, unit: "kg" }, { name: "Olive Oil", qty: 0.4, unit: "L" }, { name: "Sea Salt", qty: 0.09, unit: "kg" }] },
  { name: "Truffle Potato Puree", category: "side", description: "Silky potato puree finished with truffle oil.", servings: 20, prep: 20, cook: 30, ingredients: [{ name: "Potatoes", qty: 5.1, unit: "kg" }, { name: "Cream", qty: 1.1, unit: "L" }, { name: "Truffle Oil", qty: 0.08, unit: "L" }] },
  { name: "Garlic and Herb Green Beans", category: "side", description: "Green beans sauteed with garlic and herbs.", servings: 20, prep: 15, cook: 10, ingredients: [{ name: "Green Beans", qty: 4.4, unit: "kg" }, { name: "Garlic", qty: 0.28, unit: "kg" }, { name: "Parsley", qty: 0.14, unit: "kg" }] },
  { name: "Mediterranean Couscous Salad", category: "side", description: "Couscous salad with tomato, red onion and herbs.", servings: 22, prep: 20, cook: 10, ingredients: [{ name: "Couscous", qty: 2.8, unit: "kg" }, { name: "Cherry Tomatoes", qty: 2.1, unit: "kg" }, { name: "Red Onion", qty: 0.9, unit: "kg" }, { name: "Mint", qty: 0.15, unit: "kg" }] },
  { name: "Creamy Potato Gratin", category: "side", description: "Creamy potato gratin with parmesan crust.", servings: 18, prep: 25, cook: 55, ingredients: [{ name: "Potatoes", qty: 4.8, unit: "kg" }, { name: "Cream", qty: 1.4, unit: "L" }, { name: "Parmesan", qty: 0.35, unit: "kg" }] },
  { name: "Dark Chocolate Fondant", category: "dessert", description: "Rich dark chocolate fondant with soft center.", servings: 20, prep: 30, cook: 12, ingredients: [{ name: "Dark Chocolate", qty: 1.9, unit: "kg" }, { name: "Eggs", qty: 9, unit: "dozen" }, { name: "Caster Sugar", qty: 1.2, unit: "kg" }, { name: "Butter", qty: 0.8, unit: "kg" }] },
  { name: "Vanilla Bean Panna Cotta", category: "dessert", description: "Vanilla panna cotta with berry garnish.", servings: 20, prep: 20, cook: 12, ingredients: [{ name: "Cream", qty: 2.1, unit: "L" }, { name: "Vanilla Bean", qty: 0.03, unit: "kg" }, { name: "Caster Sugar", qty: 0.65, unit: "kg" }, { name: "Fresh Berries", qty: 1.2, unit: "kg" }] },
  { name: "Classic Pavlova with Seasonal Fruit", category: "dessert", description: "Classic pavlova topped with cream and seasonal fruit.", servings: 24, prep: 35, cook: 80, ingredients: [{ name: "Eggs", qty: 10, unit: "dozen" }, { name: "Caster Sugar", qty: 2.4, unit: "kg" }, { name: "Cream", qty: 1.4, unit: "L" }, { name: "Fresh Berries", qty: 2.0, unit: "kg" }] },
  { name: "Lemon Tart with Raspberry Coulis", category: "dessert", description: "Lemon tart finished with raspberry coulis.", servings: 20, prep: 45, cook: 38, ingredients: [{ name: "Lemon Curd", qty: 1.8, unit: "kg" }, { name: "Raspberry Coulis", qty: 0.9, unit: "L" }, { name: "Butter", qty: 0.75, unit: "kg" }, { name: "Caster Sugar", qty: 0.7, unit: "kg" }] },
];

const menuDefinitions = [
  { name: "Premium Corporate Gala Menu", category: "corporate", recipes: ["Seared Scallops with Cauliflower Puree", "Angus Ribeye with Red Wine Jus", "Truffle Potato Puree", "Seasonal Roasted Vegetables", "Dark Chocolate Fondant"] },
  { name: "Executive Business Lunch", category: "corporate", recipes: ["Smoked Salmon and Avocado Tartare", "Herb-Roasted Chicken Supreme", "Mediterranean Couscous Salad", "Lemon Tart with Raspberry Coulis"] },
  { name: "Wedding Celebration Menu", category: "wedding", recipes: ["Roasted Beetroot and Goat Cheese Salad", "Slow-Braised Lamb Shoulder", "Creamy Potato Gratin", "Classic Pavlova with Seasonal Fruit"] },
  { name: "Summer BBQ Buffet", category: "buffet", recipes: ["Prawn and Mango Salad", "Beef Short Rib with Potato Puree", "Garlic and Herb Green Beans", "Vanilla Bean Panna Cotta"] },
  { name: "Vegetarian and Plant-Based Menu", category: "custom", recipes: ["Pumpkin and Coconut Soup", "Wild Mushroom Risotto", "Roasted Pumpkin and Quinoa Bowl", "Seasonal Roasted Vegetables"] },
  { name: "Premium Degustation Menu", category: "canapes", recipes: ["Wild Mushroom Arancini", "Pan-Seared New Zealand Snapper", "Potato Fondant", "Lemon Tart with Raspberry Coulis"] },
];

async function ensureOrgAndOwner() {
  const [owner] = await db.select().from(users).where(eq(users.email, OWNER_EMAIL)).limit(1);
  if (!owner) {
    throw new Error(`Owner account not found for ${OWNER_EMAIL}. Register through UI first.`);
  }
  const [org] = await db.select().from(organizations).where(eq(organizations.id, owner.organizationId)).limit(1);
  if (!org) throw new Error("Organization not found");
  return { owner, org };
}

async function ensureMainLocation(organizationId: string) {
  const [loc] = await db
    .select()
    .from(locations)
    .where(and(eq(locations.organizationId, organizationId), eq(locations.code, "TAU-HQ")))
    .limit(1);
  if (loc) return loc;
  const [created] = await db
    .insert(locations)
    .values({
      organizationId,
      code: "TAU-HQ",
      name: "Harbour & Flame Main Kitchen",
      timezone: "Pacific/Auckland",
      currency: "NZD",
      defaultGstRate: "0.1500",
      isActive: true,
    } as any)
    .returning();
  return created;
}

async function ensureStaff(organizationId: string) {
  const staffNames = [
    "Ariana Te Rangi",
    "Mason Carter",
    "Kiri Thompson",
    "Luca Marino",
    "Sofia Bennett",
    "Noah Williams",
  ];
  const passwordHash = await hash(STAFF_DEFAULT_PASSWORD, 10);
  for (let i = 0; i < staffNames.length; i += 1) {
    const email = `staff${i + 1}@harbourflame.example`;
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) continue;
    await db.insert(users).values({
      email,
      passwordHash,
      name: staffNames[i],
      role: "staff",
      organizationId,
    } as any);
  }
}

async function ensureIngredientsAndInventory(organizationId: string) {
  const ingredientMap = new Map<string, string>();
  for (const seed of ingredientSeed) {
    const [found] = await db
      .select()
      .from(ingredients)
      .where(and(eq(ingredients.organizationId, organizationId), sql`LOWER(${ingredients.name}) = LOWER(${seed.name})`))
      .limit(1);
    const ingredientId =
      found?.id ||
      (
        await db
          .insert(ingredients)
          .values({
            organizationId,
            name: seed.name,
            defaultUnit: seed.unit,
            costPerUnit: seed.cost.toFixed(2),
            category: seed.category,
            supplier: seed.supplier,
          } as any)
          .returning()
      )[0].id;
    ingredientMap.set(seed.name, ingredientId);

    const [inv] = await db
      .select()
      .from(inventory)
      .where(and(eq(inventory.organizationId, organizationId), sql`LOWER(${inventory.name}) = LOWER(${seed.name})`))
      .limit(1);
    if (inv) continue;
    await db.insert(inventory).values({
      organizationId,
      name: seed.name,
      category: seed.category,
      type: "Food Product",
      location: ["Dry Store", "Cool Room", "Freezer", "Prep Pantry"][Math.floor(Math.random() * 4)],
      currentStock: (Math.random() * 40 + 8).toFixed(4),
      unit: seed.unit,
      pricePerUnit: seed.cost.toFixed(4),
      gstInclusive: false,
      minimumStock: (Math.random() * 8 + 4).toFixed(4),
      supplier: seed.supplier,
    } as any);
  }
  return ingredientMap;
}

async function ensureRecipes(organizationId: string, ingredientMap: Map<string, string>) {
  const recipeMap = new Map<string, string>();
  for (const item of recipeNames) {
    const [existing] = await db
      .select()
      .from(recipes)
      .where(and(eq(recipes.organizationId, organizationId), sql`LOWER(${recipes.name}) = LOWER(${item.name})`))
      .limit(1);
    const recipeId =
      existing?.id ||
      (
        await db
          .insert(recipes)
          .values({
            organizationId,
            name: item.name,
            description: item.description,
            servings: item.servings,
            instructions: `1) Mise en place.\n2) Cook ${item.name.toLowerCase()} to specification.\n3) Plate and garnish for premium service.`,
            category: item.category,
            prepTime: item.prep,
            cookTime: item.cook,
          } as any)
          .returning()
      )[0].id;
    recipeMap.set(item.name, recipeId);

    await db.delete(recipeIngredients).where(eq(recipeIngredients.recipeId, recipeId));
    for (const line of item.ingredients) {
      const ingredientId = ingredientMap.get(line.name);
      if (!ingredientId) continue;
      await db.insert(recipeIngredients).values({
        recipeId,
        ingredientId,
        quantity: line.qty.toFixed(4),
        unit: line.unit,
      } as any);
    }
  }
  return recipeMap;
}

async function ensureMenus(organizationId: string, recipeMap: Map<string, string>) {
  const menuMap = new Map<string, string>();
  for (const menuDef of menuDefinitions) {
    const [existing] = await db
      .select()
      .from(menus)
      .where(and(eq(menus.organizationId, organizationId), sql`LOWER(${menus.name}) = LOWER(${menuDef.name})`))
      .limit(1);
    const menuId =
      existing?.id ||
      (
        await db
          .insert(menus)
          .values({
            organizationId,
            name: menuDef.name,
            description: `${menuDef.name} - curated professional catering collection.`,
            category: menuDef.category,
            isActive: true,
            totalCost: "0",
            totalRecipes: menuDef.recipes.length,
            avgPrepTime: 0,
          } as any)
          .returning()
      )[0].id;
    menuMap.set(menuDef.name, menuId);

    await db.delete(menuRecipes).where(eq(menuRecipes.menuId, menuId));
    for (let i = 0; i < menuDef.recipes.length; i += 1) {
      const recipeId = recipeMap.get(menuDef.recipes[i]);
      if (!recipeId) continue;
      await db.insert(menuRecipes).values({
        menuId,
        recipeId,
        order: i,
      } as any);
    }
  }
  return menuMap;
}

async function ensureEventsAndQuotes(
  organizationId: string,
  ownerUserId: string,
  menuMap: Map<string, string>,
  recipeMap: Map<string, string>
) {
  const eventDefs = [
    { name: "Summer Corporate Gala 2027", type: "corporate", guests: 120, perGuest: 85, menu: "Premium Corporate Gala Menu", venue: "Trinity Wharf Ballroom, Tauranga", status: "confirmed", date: "2027-02-12T18:00:00.000Z" },
    { name: "Executive Board Lunch Q1", type: "corporate", guests: 42, perGuest: 72, menu: "Executive Business Lunch", venue: "Harbour Conference Centre", status: "confirmed", date: "2027-01-22T12:00:00.000Z" },
    { name: "Coastal Wedding Celebration", type: "wedding", guests: 160, perGuest: 118, menu: "Wedding Celebration Menu", venue: "Mount Maunganui Estate", status: "planning", date: "2027-03-06T16:00:00.000Z" },
    { name: "Summer Tech BBQ Social", type: "buffet", guests: 95, perGuest: 64, menu: "Summer BBQ Buffet", venue: "Papamoa Beach Club", status: "confirmed", date: "2027-01-30T15:00:00.000Z" },
    { name: "Plant-Based Wellness Retreat", type: "custom", guests: 70, perGuest: 69, menu: "Vegetarian and Plant-Based Menu", venue: "Kaimai Retreat", status: "planning", date: "2027-02-18T11:00:00.000Z" },
    { name: "Premium Degustation Evening", type: "canapes", guests: 48, perGuest: 132, menu: "Premium Degustation Menu", venue: "The Cargo Shed", status: "planning", date: "2027-02-25T19:00:00.000Z" },
    { name: "Autumn Corporate Awards Night", type: "corporate", guests: 110, perGuest: 92, menu: "Premium Corporate Gala Menu", venue: "Baypark Arena Lounge", status: "planning", date: "2027-04-08T18:30:00.000Z" },
    { name: "Executive Leadership Retreat Dinner", type: "corporate", guests: 56, perGuest: 98, menu: "Executive Business Lunch", venue: "Lake Rotorua Lodge", status: "confirmed", date: "2027-03-20T19:00:00.000Z" },
  ];

  for (let i = 0; i < eventDefs.length; i += 1) {
    const def = eventDefs[i];
    const menuId = menuMap.get(def.menu);
    const [existingEvent] = await db
      .select()
      .from(events)
      .where(and(eq(events.organizationId, organizationId), sql`LOWER(${events.name}) = LOWER(${def.name})`))
      .limit(1);
    const eventId =
      existingEvent?.id ||
      (
        await db
          .insert(events)
          .values({
            organizationId,
            name: def.name,
            description: `${def.name} catered by Harbour & Flame Catering.`,
            eventType: def.type,
            eventDate: new Date(def.date),
            guestCount: def.guests,
            venue: def.venue,
            menuId: menuId || null,
            budgetPercentage: "30.00",
            status: def.status,
          } as any)
          .returning()
      )[0].id;

    if (menuId) {
      await db.delete(eventRecipes).where(eq(eventRecipes.eventId, eventId));
      const menuRecipesRows = await db.select().from(menuRecipes).where(eq(menuRecipes.menuId, menuId));
      for (const row of menuRecipesRows) {
        await db.insert(eventRecipes).values({
          eventId,
          recipeId: row.recipeId,
          plannedServings: def.guests,
        } as any);
      }
    }

    const quoteNumber = `HF-${String(202700 + i + 1)}`;
    const subtotal = def.name === "Summer Corporate Gala 2027" ? 10200 : Math.round(def.guests * def.perGuest * 100) / 100;
    const gst = Math.round(subtotal * 0.15 * 100) / 100;
    const total = Math.round((subtotal + gst) * 100) / 100;
    const lineItems = [
      { label: `${def.menu} catering service`, quantity: def.guests, unit: "guest", unitPrice: def.perGuest, totalExclGst: subtotal },
    ];

    const [quote] = await db
      .select()
      .from(eventQuotes)
      .where(and(eq(eventQuotes.organizationId, organizationId), eq(eventQuotes.eventId, eventId)))
      .orderBy(desc(eventQuotes.version))
      .limit(1);
    if (!quote) {
      await db.insert(eventQuotes).values({
        organizationId,
        eventId,
        quoteNumber,
        version: 1,
        status: "issued",
        clientName: "Harbour & Flame Client",
        clientEmail: "bookings@harbourflame.example",
        brandName: "Harbour & Flame Catering",
        brandEmail: "owner@harbourflame.example",
        brandPhone: "+64 21 000 0000",
        brandAddress: "Tauranga, Bay of Plenty, New Zealand",
        eventNameSnapshot: def.name,
        eventDateSnapshot: new Date(def.date),
        venueSnapshot: def.venue,
        guestCountSnapshot: def.guests,
        clientLineItemsJson: JSON.stringify(lineItems),
        currency: "NZD",
        gstEnabled: true,
        gstRate: "0.1500",
        subtotalExclGst: subtotal.toFixed(2),
        gstAmount: gst.toFixed(2),
        totalInclGst: total.toFixed(2),
        pricePerGuestExclGst: def.perGuest.toFixed(2),
        pricePerGuestInclGst: (def.perGuest * 1.15).toFixed(2),
        internalCostSnapshotJson: JSON.stringify({
          targetFoodCostPct: 30,
          targetFoodCostAmount: Math.round(subtotal * 0.3 * 100) / 100,
          notes: "Marketing demo quote snapshot",
        }),
        issuedByUserId: ownerUserId,
      } as any);
    }

    const [snapshot] = await db
      .select()
      .from(eventSnapshots)
      .where(and(eq(eventSnapshots.organizationId, organizationId), eq(eventSnapshots.eventId, eventId)))
      .limit(1);
    if (!snapshot) {
      const estimatedCost = Math.round(subtotal * 0.31 * 100) / 100;
      await db.insert(eventSnapshots).values({
        organizationId,
        eventId,
        totalCost: estimatedCost.toFixed(2),
        targetPrice: total.toFixed(2),
        profit: (total - estimatedCost).toFixed(2),
        profitMargin: ((((total - estimatedCost) / total) * 100) || 0).toFixed(2),
        guestCount: def.guests,
      } as any);
    }
  }

  if (!recipeMap.has("Angus Ribeye with Red Wine Jus")) {
    throw new Error("Primary recipe missing from seed run");
  }
}

async function ensureCustomers(organizationId: string, locationId: string) {
  for (let i = 1; i <= 10; i += 1) {
    const clientEmail = `client${i}@example.org`;
    const [existing] = await db
      .select()
      .from(corporatePortalAccounts)
      .where(and(eq(corporatePortalAccounts.organizationId, organizationId), eq(corporatePortalAccounts.clientEmail, clientEmail)))
      .limit(1);
    if (existing) continue;
    await db.insert(corporatePortalAccounts).values({
      organizationId,
      clientName: `Client Contact ${i}`,
      clientEmail,
      companyName: `Harbour Partner ${i} Ltd`,
      status: "active",
      defaultLocationId: locationId,
      preferencesJson: JSON.stringify({ preferredCuisine: "premium" }),
    } as any);
  }
}

async function ensurePurchaseDocs(organizationId: string, locationId: string) {
  const ingredientRows = await db.select().from(ingredients).where(eq(ingredients.organizationId, organizationId)).limit(20);
  for (let i = 1; i <= 12; i += 1) {
    const poNum = `HF-PO-${String(1000 + i)}`;
    const supplierName = supplierNames[(i - 1) % supplierNames.length];
    const [existingPo] = await db
      .select()
      .from(supplierPurchaseOrders)
      .where(and(eq(supplierPurchaseOrders.organizationId, organizationId), eq(supplierPurchaseOrders.poNumber, poNum)))
      .limit(1);
    const po =
      existingPo ||
      (
        await db
          .insert(supplierPurchaseOrders)
          .values({
            organizationId,
            locationId,
            supplierName,
            poNumber: poNum,
            status: i <= 6 ? "received" : "approved",
            currency: "NZD",
            subtotal: (600 + i * 45).toFixed(2),
            gstAmount: ((600 + i * 45) * 0.15).toFixed(2),
            total: ((600 + i * 45) * 1.15).toFixed(2),
            requiredBy: new Date(Date.now() + i * 86400000),
          } as any)
          .returning()
      )[0];

    const lines = await db.select().from(supplierPurchaseOrderLines).where(eq(supplierPurchaseOrderLines.purchaseOrderId, po.id));
    if (lines.length === 0) {
      const ing = ingredientRows[i % ingredientRows.length];
      await db.insert(supplierPurchaseOrderLines).values({
        purchaseOrderId: po.id,
        ingredientId: ing?.id ?? null,
        sku: `SKU-${i}`,
        itemName: ing?.name ?? `Supplier Item ${i}`,
        packSize: "1",
        packUnit: ing?.defaultUnit ?? "kg",
        orderedQty: (10 + i).toFixed(4),
        receivedQty: i <= 6 ? (10 + i).toFixed(4) : "0.0000",
        unitCost: (Number(ing?.costPerUnit || 8) * 1.0).toFixed(4),
        lineTotal: ((10 + i) * Number(ing?.costPerUnit || 8)).toFixed(2),
        status: i <= 6 ? "received" : "pending",
      } as any);
    }
  }

  for (let i = 1; i <= 8; i += 1) {
    const invoiceNo = `HF-INV-${String(2000 + i)}`;
    const [existingInv] = await db
      .select()
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.organizationId, organizationId), eq(supplierInvoices.invoiceNumber, invoiceNo)))
      .limit(1);
    const invoice =
      existingInv ||
      (
        await db
          .insert(supplierInvoices)
          .values({
            organizationId,
            locationId,
            supplierName: supplierNames[(i - 1) % supplierNames.length],
            invoiceNumber: invoiceNo,
            sourceHash: `${organizationId}-${invoiceNo}`,
            status: "approved",
            currency: "NZD",
            taxRate: "0.1500",
            subtotal: (420 + i * 30).toFixed(2),
            gstAmount: ((420 + i * 30) * 0.15).toFixed(2),
            total: ((420 + i * 30) * 1.15).toFixed(2),
            invoiceDate: new Date(Date.now() - i * 86400000),
            reconciliationJson: JSON.stringify({ matched: true }),
            rawExtractedJson: JSON.stringify({ source: "marketing-seed" }),
          } as any)
          .returning()
      )[0];
    const existingLines = await db.select().from(supplierInvoiceLines).where(eq(supplierInvoiceLines.invoiceId, invoice.id));
    if (existingLines.length === 0) {
      const ing = ingredientRows[(i + 3) % ingredientRows.length];
      await db.insert(supplierInvoiceLines).values({
        invoiceId: invoice.id,
        purchaseOrderLineId: null,
        sku: `INVSKU-${i}`,
        itemName: ing?.name ?? `Invoice Item ${i}`,
        qty: (8 + i).toFixed(4),
        unit: ing?.defaultUnit ?? "kg",
        unitCost: Number(ing?.costPerUnit || 8).toFixed(4),
        gstAmount: ((8 + i) * Number(ing?.costPerUnit || 8) * 0.15).toFixed(2),
        lineTotal: ((8 + i) * Number(ing?.costPerUnit || 8) * 1.15).toFixed(2),
        matchStatus: "matched",
      } as any);
    }
  }
}

async function main() {
  const { owner, org } = await ensureOrgAndOwner();
  const organizationId = org.id;
  await db
    .update(organizations)
    .set({
      name: "Harbour & Flame Catering",
      plan: "enterprise",
      planTier: "enterprise",
      subscriptionStatus: "active",
      billingEmail: OWNER_EMAIL,
      stripeCustomerId: org.stripeCustomerId || `cus_demo_${randomUUID().slice(0, 8)}`,
      stripeSubscriptionId: org.stripeSubscriptionId || `sub_demo_${randomUUID().slice(0, 8)}`,
      stripePriceId: org.stripePriceId || "price_demo_enterprise_nzd",
      updatedAt: new Date(),
    } as any)
    .where(eq(organizations.id, organizationId));

  const location = await ensureMainLocation(organizationId);
  await ensureStaff(organizationId);
  const ingredientMap = await ensureIngredientsAndInventory(organizationId);
  const recipeMap = await ensureRecipes(organizationId, ingredientMap);
  const menuMap = await ensureMenus(organizationId, recipeMap);
  await ensureEventsAndQuotes(organizationId, owner.id, menuMap, recipeMap);
  await ensureCustomers(organizationId, location.id);
  await ensurePurchaseDocs(organizationId, location.id);

  console.log(
    JSON.stringify(
      {
        ok: true,
        organizationId,
        organizationName: "Harbour & Flame Catering",
        ownerEmail: OWNER_EMAIL,
        staffPassword: STAFF_DEFAULT_PASSWORD,
        counts: {
          recipes: recipeNames.length,
          ingredients: ingredientSeed.length,
          menus: menuDefinitions.length,
          events: 8,
          customers: 10,
          suppliers: supplierNames.length,
          purchaseOrders: 12,
          supplierInvoices: 8,
          eventQuotes: 8,
          staffMembers: 6,
        },
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
