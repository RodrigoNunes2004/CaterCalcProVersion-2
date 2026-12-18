/**
 * Isolated PGLite check: deferred 0005 must NOT be applied by the active journal.
 * Usage (from repo root):
 *   node server/scripts/verify-deferred-0005-pglite.mjs
 */
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const dir = path.join(root, ".pglite-verify-deferred-0005");
if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });

const journal = JSON.parse(
  fs.readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8")
);
const tags = journal.entries.map((e) => e.tag);
if (tags.some((t) => t.includes("0005"))) {
  console.error("FAIL: active journal still lists a 0005 tag:", tags);
  process.exit(1);
}
const deferred = path.join(root, "drizzle/deferred/0005_ai_recipe_draft_ingredients.sql");
if (!fs.existsSync(deferred)) {
  console.error("FAIL: deferred SQL missing at", deferred);
  process.exit(1);
}

const client = new PGlite(dir);
await client.waitReady;

await client.exec(`
  CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
    "id" serial PRIMARY KEY,
    "hash" text NOT NULL UNIQUE,
    "created_at" bigint
  );
`);

for (const tag of tags) {
  const sqlPath = path.join(root, "drizzle", `${tag}.sql`);
  const sqlText = fs.readFileSync(sqlPath, "utf8");
  for (const stmt of sqlText.split("--> statement-breakpoint")) {
    const s = stmt.trim();
    if (!s) continue;
    try {
      await client.exec(s);
    } catch (err) {
      const msg = String(err?.message || err);
      if (/already exists/i.test(msg)) continue;
      if (/DROP CONSTRAINT/i.test(s) && /does not exist/i.test(msg)) continue;
      throw err;
    }
  }
  await client.query(
    `INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES ($1, $2) ON CONFLICT ("hash") DO NOTHING`,
    [tag, Date.now()]
  );
}

const applied = await client.query(`SELECT "hash" FROM "__drizzle_migrations" ORDER BY "id"`);
const hashes = applied.rows.map((r) => r.hash);
const cols = await client.query(`
  SELECT column_name, is_nullable
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = 'recipe_ingredients'
  ORDER BY ordinal_position
`);
const colNames = cols.rows.map((r) => r.column_name);
const ingredientId = cols.rows.find((r) => r.column_name === "ingredient_id");

const draftCols = ["draft_name", "match_status", "price_status", "line_key"];
const presentDraft = draftCols.filter((c) => colNames.includes(c));

let ok = true;
if (hashes.some((h) => String(h).includes("0005"))) {
  console.error("FAIL: 0005 recorded in __drizzle_migrations", hashes);
  ok = false;
}
if (!ingredientId || ingredientId.is_nullable === "YES") {
  console.error("FAIL: ingredient_id should be NOT NULL", ingredientId);
  ok = false;
}
if (presentDraft.length) {
  console.error("FAIL: deferred draft columns present:", presentDraft);
  ok = false;
}

console.log(
  JSON.stringify(
    {
      ok,
      journalTags: tags,
      appliedHashes: hashes,
      ingredientIdNullable: ingredientId?.is_nullable,
      deferredDraftColumnsPresent: presentDraft,
      deferredFilePresent: true,
    },
    null,
    2
  )
);

await client.close();
fs.rmSync(dir, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
