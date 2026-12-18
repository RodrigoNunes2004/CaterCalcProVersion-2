# Production release closure — 2026-12-18

**Status:** Accepted by product owner.  
**Authoritative repository:** `D:\saasProjects\cater-calc\caterCalcProVersion-2`  
**Accepted production app commit:** `d3ad3d454b98348b867ec5840d2c8fa2aa6f0e64`  
**Closure docs commit on `main`:** `8d79b98` (and any subsequent docs-only follow-ups)

## Production deployment

| Field | Value |
|-------|--------|
| App URL | https://cater-calc-pro-version-2.vercel.app |
| Vercel project | `cater-calc-pro-version-2` |
| Production deployment ID | `dpl_6sN9QFt5TZugcM21XPXUXZ9mT6Nm` |
| Deployment host | `cater-calc-pro-version-2-n8vaqkmey-rodrigonunes2004.vercel.app` |
| Git SHA | `d3ad3d4` (`d3ad3d454b98348b867ec5840d2c8fa2aa6f0e64`) |
| Neon project | `crimson-salad-93460418` |
| Neon production branch | `production` / `br-twilight-moon-a7h5el24` |

## Merged pull requests

| PR | Title | Merge commit |
|----|-------|--------------|
| [#7](https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/pull/7) | release: CaterCalcPro consolidation (integration baseline) | `8a32b32` |
| [#8](https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/pull/8) | fix(api): mount missing Vercel consolidation routers | `d3ad3d4` |

Related: PR [#5](https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/pull/5) (costing) merged in the same release window as #7.

## Entitlement verification (production)

Authorised throwaway `@localhost.test` accounts; plan tiers for Pro/AI/Enterprise elevated in Neon for verification only (dev fixtures remain disabled in production). Final post-#8 matrix:

| Plan | Billing tier | Analytics | AI supplier usage | Enterprise locations | Supplier alerts | Recipe create |
|------|--------------|-----------|-------------------|----------------------|-----------------|---------------|
| Starter | starter | 403 | 403 | 403 | 403 | 201 |
| Pro | pro | 200 | 403 | 403 | 200 | 201 |
| Culinary AI | ai | 200 | 200 | 403 | 200 | 201 |
| Enterprise | enterprise | 200 | 200 | 200 | 200 | 201 |

Anonymous smoke: `/api/health`, `/`, `/login`, marketing videos V5/V5/V8 → **200**.

Pre-#8 finding: Culinary AI / Enterprise APIs returned **404** because `api/index.ts` omitted consolidation routers; fixed by PR #8.

Stripe remained in **test** configuration throughout; live payments were not activated.

## Migration status

| Item | Status |
|------|--------|
| Active journal | `0000`–`0004`, `0006_recipe_images` (`0005` deferred — not in journal) |
| `drizzle.__drizzle_migrations` on production | **Absent** (schema historically via push/ensure) |
| `recipe_images` | Applied idempotently (`CREATE TABLE IF NOT EXISTS`) during release |
| Deferred `0005` | **Not applied** (decision preserved) |
| Full `drizzle-kit migrate` from `0000` | **Do not run** until production migration baseline backlog task completes |

See [deferred-migration-0005.md](./deferred-migration-0005.md), [database-migration-reconciliation.md](./database-migration-reconciliation.md).

## Rollback snapshot

| Field | Value |
|-------|--------|
| Snapshot ID | `snap-purple-pond-a7hzz3ph` |
| Name | `pre-consolidation-release-2026-12-18` |
| Created | 2026-12-18T06:39:39Z |
| Source branch | `br-twilight-moon-a7h5el24` |

Procedure: [production-rollback-consolidation-2026-12-18.md](./production-rollback-consolidation-2026-12-18.md).  
Prior app tip before consolidation merge: `3afb0f8`.

## Recovery assets preserved

| Asset | Location |
|-------|----------|
| Integration branch | `integration/catercalcpro-consolidation` @ `a988f17` |
| Recovery branches | `recovery/primary-wip-pre-consolidation`, `recovery/nav-redesign-pre-consolidation`, `recovery/*-pre-retirement`, etc. |
| Local backups | `D:\saasProjects\cater-calc\_consolidation-backups\20261218-125532\` |
| Worktree WIP archive | `D:\saasProjects\cater-calc\_consolidation-backups\worktree-wip-20261218-170306\` |
| Nav-redesign worktree | `D:\saasProjects\cater-calc\caterCalcPro-nav-redesign` → `recovery/nav-redesign-pre-consolidation` |

## Temporary smoke data

Inventory for subsequent cleanup (emails / org IDs only; no passwords in-repo):  
[production-smoke-cleanup-inventory-2026-12-18.md](./production-smoke-cleanup-inventory-2026-12-18.md).

Local credential artefacts (not committed): `D:\saasProjects\cater-calc\CaterCalcPro-Demo-Local\prod-smoke-*.json`, `preview-smoke-creds.json`.

## Backlog (separate tasks)

See [backlog-post-consolidation-release.md](./backlog-post-consolidation-release.md):

1. Production Drizzle migration baseline  
2. Enterprise Stripe price configuration  
3. Commercial (live) Stripe payment activation  

## Future development

Start from **`main` @ `d3ad3d4`** in `D:\saasProjects\cater-calc\caterCalcProVersion-2`.  
Canonical pointer: [authoritative-development-baseline.md](./authoritative-development-baseline.md).
