import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
import path from "path";

const dir = path.resolve("./.pglite-verify-d34");
if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });

const db = new PGlite(dir);
await db.waitReady;

const sqlPath = path.resolve("./drizzle/0000_needy_human_robot.sql");
const sql = fs.readFileSync(sqlPath, "utf8");
for (const stmt of sql.split("--> statement-breakpoint")) {
  const s = stmt.trim();
  if (!s) continue;
  try {
    await db.exec(s);
  } catch (e) {
    console.error("stmt fail:", e.message);
  }
}

const tables = await db.query(
  "select tablename from pg_tables where schemaname='public' order by 1"
);
console.log(
  "tables:",
  tables.rows.map((r) => r.tablename).join(",")
);
await db.close();
