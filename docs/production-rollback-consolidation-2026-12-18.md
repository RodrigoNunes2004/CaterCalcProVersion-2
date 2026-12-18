# Production rollback — consolidation release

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
- `yield_batches` already present; `recipe_images` absent; deferred `0005` columns **absent** (do not apply).
- Do **not** run full `drizzle-kit migrate` from `0000` against production without baselining. Apply only missing `0006_recipe_images` SQL (idempotent `CREATE TABLE IF NOT EXISTS`) when AI images are required, or stamp journal after DBA review.
