const BASE = process.env.CAPTURE_BASE_URL || "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const cookie = (res.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  return cookie;
}

async function get(path, cookie) {
  const res = await fetch(`${BASE}${path}`, { headers: { cookie } });
  return res.json();
}

async function main() {
  const cookie = await login();
  const menus = await get("/api/menus?limit=20", cookie);
  const premium = menus.menus.find((m) => m.name.includes("Premium Corporate Gala"));
  if (!premium) throw new Error("Premium menu not found");
  const detail = await get(`/api/menus/${premium.id}`, cookie);
  const events = await get("/api/events?limit=20", cookie);
  const summer = events.events.find((e) => e.name.includes("Summer Corporate Gala 2027"));

  console.log(
    JSON.stringify(
      {
        menuName: detail.name,
        menuBatchCost: detail.totalCost,
        recipeYields: detail.recipes.map((r) => ({
          name: r.name,
          servings: r.servings,
          batchCost: r.batchCost,
          costPerServing: r.costPerServing,
        })),
        pricingInsight: detail.pricingInsight,
        summerEvent: summer
          ? { id: summer.id, guests: summer.guestCount, menuId: summer.menuId }
          : null,
        backwardCompat: {
          hasMenuRecipes: Array.isArray(detail.menuRecipes) && detail.menuRecipes.length > 0,
          firstLinkHasNestedRecipe: Boolean(detail.menuRecipes?.[0]?.recipe?.ingredients?.length),
        },
      },
      null,
      2
    )
  );
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});