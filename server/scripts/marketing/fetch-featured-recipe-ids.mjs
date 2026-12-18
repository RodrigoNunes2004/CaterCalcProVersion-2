const BASE = "http://localhost:3001";
const EMAIL = "owner@harbourflame.example";
const PASSWORD = "HarbourFlame!2027";

const FEATURED = [
  "Angus Ribeye with Red Wine Jus",
  "Seared Scallops with Cauliflower Puree",
  "Crispy Skin Salmon",
  "Slow-Braised Lamb Shoulder",
  "Wild Mushroom Risotto",
  "Roasted Pumpkin and Quinoa Bowl",
  "Dark Chocolate Fondant",
  "Vanilla Bean Panna Cotta",
];

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`Login failed: ${res.status} ${await res.text()}`);
  const setCookie = res.headers.getSetCookie?.() || [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
}

async function main() {
  const cookie = await login();
  const res = await fetch(`${BASE}/api/recipes?limit=200`, {
    headers: { cookie },
  });
  if (!res.ok) throw new Error(`Recipes failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  const recipes = data.recipes || data;
  const out = [];
  for (const name of FEATURED) {
    const match = recipes.find((r) => r.name === name);
    if (!match) {
      out.push({ recipeName: name, error: "not found" });
      continue;
    }
    const detail = await fetch(`${BASE}/api/recipes/${match.id}`, { headers: { cookie } });
    const full = detail.ok ? await detail.json() : match;
    const ingredients = (full.ingredients || full.recipeIngredients || []).map((ing) => ({
      name: ing.name || ing.ingredientName,
      quantity: ing.quantity,
      unit: ing.unit,
    }));
    out.push({
      recipeId: match.id,
      recipeName: match.name,
      category: match.category,
      servings: match.servings,
      description: match.description,
      ingredients,
    });
  }
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});