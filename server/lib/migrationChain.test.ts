import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "fs";
import path from "path";

const drizzleDir = path.resolve("drizzle");
const journalPath = path.join(drizzleDir, "meta", "_journal.json");

describe("active Drizzle migration chain", () => {
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
    entries: Array<{ idx: number; tag: string; when: number }>;
  };

  it("journals 0000–0004 then 0006 (0005 deferred; Yield active)", () => {
    const tags = journal.entries.map((e) => e.tag);
    expect(tags).toEqual([
      "0000_needy_human_robot",
      "0001_workable_eternals",
      "0002_add_event_menu_id",
      "0003_flippant_siren",
      "0004_yield_batches",
      "0006_recipe_images",
    ]);
    expect(tags.some((t) => t.includes("0005"))).toBe(false);
    expect(tags).toContain("0004_yield_batches");
  });

  it("keeps journal idx contiguous and timestamps non-decreasing", () => {
    journal.entries.forEach((e, i) => {
      expect(e.idx).toBe(i);
    });
    for (let i = 1; i < journal.entries.length; i++) {
      expect(journal.entries[i].when).toBeGreaterThanOrEqual(journal.entries[i - 1].when);
    }
  });

  it("has SQL files for every journal tag and no active 0005 SQL", () => {
    for (const e of journal.entries) {
      expect(existsSync(path.join(drizzleDir, `${e.tag}.sql`))).toBe(true);
    }
    expect(existsSync(path.join(drizzleDir, "0005_ai_recipe_draft_ingredients.sql"))).toBe(
      false
    );
    expect(
      existsSync(path.join(drizzleDir, "deferred", "0005_ai_recipe_draft_ingredients.sql"))
    ).toBe(true);
  });

  it("makes 0003 menu_id idempotent and type-safe vs 0002", () => {
    const m2 = readFileSync(path.join(drizzleDir, "0002_add_event_menu_id.sql"), "utf8");
    const m3 = readFileSync(path.join(drizzleDir, "0003_flippant_siren.sql"), "utf8");
    expect(m2).toMatch(/menu_id/);
    expect(m2).toMatch(/IF NOT EXISTS/i);
    expect(m3).toMatch(/incompatible definition/);
    expect(m3).toMatch(/ADD COLUMN "menu_id" uuid/);
    // Must not use the old non-idempotent one-liner as the sole menu_id step.
    expect(m3).toMatch(/DO \$\$ BEGIN[\s\S]*menu_id[\s\S]*END \$\$;/);
    expect(m3).toMatch(/duplicate_object/);
  });

  it("keeps recipe_images migration independent of Yield and deferred 0005", () => {
    const m6 = readFileSync(path.join(drizzleDir, "0006_recipe_images.sql"), "utf8");
    expect(m6).toMatch(/CREATE TABLE IF NOT EXISTS "recipe_images"/);
    expect(m6).toMatch(/organization_id/);
    expect(m6).toMatch(/expires_at/);
    expect(m6).not.toMatch(/yield_batches/);
    expect(m6).not.toMatch(/draft_name|match_status/);
    const activeSql = readdirSync(drizzleDir).filter((f) => f.endsWith(".sql"));
    expect(activeSql).toContain("0004_yield_batches.sql");
    expect(activeSql).toContain("0006_recipe_images.sql");
  });
});
