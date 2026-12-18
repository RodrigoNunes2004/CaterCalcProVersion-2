import { isRealDatabaseUrl } from "./databaseUrl.js";

/**
 * Local-only plan fixtures. Must stay dark in any production-like runtime:
 * - NODE_ENV=production
 * - Vercel production / preview production aliases
 * - Real DATABASE_URL (Neon / Postgres) — never mutate live billing rows via fixtures
 */
export function isDevPlanFixtureRuntimeAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.ALLOW_DEV_FIXTURES !== "true") return false;

  const nodeEnv = String(env.NODE_ENV || "").toLowerCase();
  if (nodeEnv === "production") return false;

  const vercelEnv = String(env.VERCEL_ENV || "").toLowerCase();
  if (vercelEnv === "production") return false;

  // Prefer explicit production markers over "development" typos on hosted deploys.
  if (env.VERCEL === "1" && vercelEnv === "production") return false;

  if (isRealDatabaseUrl(env.DATABASE_URL)) return false;

  return true;
}

export function assertIsolatedPgliteDataDir(
  dataDir: string | undefined | null,
  options: { allowDefaultDevDb?: boolean } = {}
): { ok: true; resolved: string } | { ok: false; error: string } {
  const trimmed = String(dataDir || "").trim();
  const resolved = trimmed || "./dev.db";
  const normalized = resolved.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

  if (!options.allowDefaultDevDb) {
    if (!trimmed) {
      return {
        ok: false,
        error:
          "PGLITE_DATA_DIR is required for automated verification. Refusing to use the default ./dev.db.",
      };
    }
    if (
      normalized === "dev.db" ||
      normalized === "./dev.db" ||
      normalized === ".\\dev.db" ||
      normalized.endsWith("/dev.db")
    ) {
      return {
        ok: false,
        error:
          "Refusing verification against the default development database (./dev.db). Set PGLITE_DATA_DIR to an isolated path such as ./.pglite-verify-e2e.",
      };
    }
  }

  return { ok: true, resolved };
}
