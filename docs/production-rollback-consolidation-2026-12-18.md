# Production rollback — consolidation release

**Released tip:** `main` @ `d3ad3d4` · Vercel deploy `dpl_6sN9QFt5TZugcM21XPXUXZ9mT6Nm`  
**Closure record:** [production-release-closure-2026-12-18.md](./production-release-closure-2026-12-18.md)

**Pre-merge snapshot (Neon):** `snap-purple-pond-a7hzz3ph` (`pre-consolidation-release-2026-12-18`) on project `crimson-salad-93460418`, branch `production` (`br-twilight-moon-a7h5el24`).

## Restore database
1. Neon Console → CaterCalcPro → Snapshots → restore `pre-consolidation-release-2026-12-18` into a **new** branch (do not finalize until verified).
2. Or Neon MCP `restore_snapshot` with `finalize: false` first; only finalize after smoke checks (requires explicit PO approval).
3. Point `DATABASE_URL` temporarily at the restored branch for verification, then finalize or switch production endpoint.

## Application rollback
1. Revert the merged GitHub PR (or redeploy previous `main` commit `3afb0f8` from Vercel).
2. Confirm Vercel production deployment matches the prior commit.
3. Keep Stripe in **test** mode until commercial activation task.

## Migrations note
- Production has **no** `drizzle.__drizzle_migrations` table (schema historically via push/ensure).
- `yield_batches` already present; `recipe_images` **applied** (idempotent `CREATE TABLE IF NOT EXISTS` from `0006`) during consolidation release.
- Deferred `0005` columns remain **absent** (do not apply).
- Do **not** run full `drizzle-kit migrate` from `0000` against production without baselining.
