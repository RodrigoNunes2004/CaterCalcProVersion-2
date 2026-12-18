# Authoritative development baseline

**Status:** Accepted for local development (product-owner review pending for remote push/deploy).

| Field | Value |
|-------|--------|
| Repository path | `D:\saasProjects\cater-calc\caterCalcProVersion-2` |
| Branch | `integration/catercalcpro-consolidation` |
| Baseline commit | tip of `integration/catercalcpro-consolidation` (verify: `git rev-parse HEAD`; last documented tip `39089de`) |
| Isolated acceptance DB | `./.pglite-acceptance` via placeholder `DATABASE_URL` + `PGLITE_DATA_DIR` |
| Local app URL | http://localhost:3010 |

## Recovery snapshots (do not delete)

| Snapshot | Location |
|----------|----------|
| Primary WIP branch | `recovery/primary-wip-pre-consolidation` @ `2c03e08` |
| Nav-redesign WIP branch | `recovery/nav-redesign-pre-consolidation` @ `0ac9a6b` |
| Local config/secrets backup | `D:\saasProjects\cater-calc\_consolidation-backups\20261218-125532\` |

## Acceptance bootstrap (committed on this branch)

1. `server/storage.ts` — apply active drizzle journal SQL on PGLite before `ensure*`; create `locations` before Xero FK tables; single-flight `initStorage`
2. `server/routes/enterpriseV2.ts` — try/catch on `GET /enterprise/locations`

## Deferred migration `0005`

Not in the active journal. SQL retained at `drizzle/deferred/0005_ai_recipe_draft_ingredients.sql`. Current AI draft lines live in `recipes.ai_prompt` (`ingredientResolution`); deployment must **not** apply deferred SQL via `drizzle-kit migrate`. See [deferred-migration-0005.md](./deferred-migration-0005.md).

## Worktree retirement (second pass)

Skipped dirty worktrees were archived to `recovery/*-pre-retirement` branches and `_consolidation-backups\worktree-wip-20261218-170306\`, then retired together with approved UI baseline worktrees after hash + Playwright visual/contract verification. See [directory-inventory-2026-12-18.md](./directory-inventory-2026-12-18.md).

See also: [consolidation-report-2026-12-18.md](./consolidation-report-2026-12-18.md), [worktree-retirement-candidates-2026-12-18.md](./worktree-retirement-candidates-2026-12-18.md).
