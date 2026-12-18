const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`login failed ${res.status}`);
  const cookie = (res.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  return cookie;
}

async function getJson(path, cookie) {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} ${res.status} ${text}`);
  return JSON.parse(text);
}

async function main() {
  const cookie = await login();
  const [recipes, menus, events, inventory] = await Promise.all([
    getJson("/api/recipes?limit=200", cookie),
    getJson("/api/menus?limit=50", cookie),
    getJson("/api/events?limit=50", cookie),
    getJson("/api/inventory?limit=200", cookie),
  ]);

  const premium = (menus.menus || []).find((m) =>
    String(m.name).toLowerCase().includes("premium corporate gala")
  );

  let menuDetail = null;
  if (premium?.id) {
    menuDetail = await getJson(`/api/menus/${premium.id}`, cookie);
  }

  const report = {
    organization: "Harbour & Flame Catering",
    counts: {
      recipes: recipes.total ?? recipes.recipes?.length,
      menus: menus.total ?? menus.menus?.length,
      events: events.total ?? events.events?.length,
      inventory: inventory.total ?? inventory.items?.length ?? inventory.products?.length,
    },
    premiumMenu: premium
      ? {
          id: premium.id,
          totalCost: premium.totalCost,
          avgPrepTime: premium.avgPrepTime,
          recipes: premium.totalRecipes,
        }
      : null,
    premiumMenuDetail: menuDetail
      ? {
          totalCost: menuDetail.totalCost,
          recipeCount: menuDetail.recipes?.length,
          firstRecipe: menuDetail.recipes?.[0],
          pricingInsight: menuDetail.pricingInsight,
        }
      : null,
    validation: {
      menuTotalCostPositive:
        menuDetail && Number(menuDetail.totalCost) > 0,
      menuRecipeHasServings:
        menuDetail?.recipes?.every((r) => Number.isFinite(Number(r.servings)) && Number(r.servings) > 0),
      menuRecipeNoNaNCostPerServing:
        menuDetail?.recipes?.every((r) =>
          r.costPerServing === null ? true : Number.isFinite(Number(r.costPerServing))
        ),
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});