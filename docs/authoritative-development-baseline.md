# Authoritative development baseline

**Status:** Production release accepted (2026-12-18). Future development starts from released `main`.

| Field | Value |
|-------|--------|
| Repository path | `D:\saasProjects\cater-calc\caterCalcProVersion-2` |
| Branch | **`main`** |
| Accepted production app commit | `d3ad3d454b98348b867ec5840d2c8fa2aa6f0e64` (`d3ad3d4`) |
| Current `main` tip (incl. closure docs) | `8d79b98d5e4b8b5267ba8a99e236ff94e9048d4e` (`8d79b98`) — documentation only; no schema or Stripe changes |
| Production URL | https://cater-calc-pro-version-2.vercel.app |
| Production deploy ID (app accept) | `dpl_6sN9QFt5TZugcM21XPXUXZ9mT6Nm` |
| Merged release PRs | [#7](https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/pull/7), [#8](https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/pull/8) |
| Isolated acceptance DB (local) | `./.pglite-acceptance` via placeholder `DATABASE_URL` + `PGLITE_DATA_DIR` |
| Local app URL | http://localhost:3010 |

## How to start work

```bash
cd D:\saasProjects\cater-calc\caterCalcProVersion-2
git fetch origin
git checkout main
git pull origin main
git rev-parse HEAD   # expect 8d79b98… (or newer main); app accept SHA remains d3ad3d4
```

Create feature branches from this `main` tip. Do not continue feature work from `integration/catercalcpro-consolidation` unless recovering pre-release history.

## Recovery snapshots (do not delete)

| Snapshot | Location |
|----------|----------|
| Integration release branch | `integration/catercalcpro-consolidation` @ `a988f17` |
| Primary WIP branch | `recovery/primary-wip-pre-consolidation` @ `2c03e08` |
| Nav-redesign WIP branch | `recovery/nav-redesign-pre-consolidation` @ `0ac9a6b` |
| Other recovery branches | `recovery/*-pre-retirement`, `recovery/devtools-marketing-scripts-wip` |
| Local config/secrets backup | `D:\saasProjects\cater-calc\_consolidation-backups\20261218-125532\` |
| Worktree WIP archive | `D:\saasProjects\cater-calc\_consolidation-backups\worktree-wip-20261218-170306\` |

## Deferred migration `0005`

Not in the active journal. SQL retained at `drizzle/deferred/0005_ai_recipe_draft_ingredients.sql`. Current AI draft lines live in `recipes.ai_prompt` (`ingredientResolution`); deployment must **not** apply deferred SQL via `drizzle-kit migrate`. See [deferred-migration-0005.md](./deferred-migration-0005.md).

## Release closure & backlog

- [production-release-closure-2026-12-18.md](./production-release-closure-2026-12-18.md)
- [production-rollback-consolidation-2026-12-18.md](./production-rollback-consolidation-2026-12-18.md)
- [production-smoke-cleanup-inventory-2026-12-18.md](./production-smoke-cleanup-inventory-2026-12-18.md)
- [backlog-post-consolidation-release.md](./backlog-post-consolidation-release.md)

## Historical consolidation notes

Pre-release consolidation work remains documented in [consolidation-report-2026-12-18.md](./consolidation-report-2026-12-18.md) and [directory-inventory-2026-12-18.md](./directory-inventory-2026-12-18.md). Those docs describe the integration branch era; **this file is the current authority**.
