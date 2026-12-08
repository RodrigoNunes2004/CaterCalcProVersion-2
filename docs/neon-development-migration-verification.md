# Neon development migration verification

**Date:** 2026-12-07  
**Worktree:** `D:\saasProjects\ccp-ci-ts`  
**Baseline before changes:** `78b761c`  
**Authorised Neon endpoint:** `ep-dark-mouse-a7ko8gt8` / database `neondb`  
**Production:** not contacted  

**Status:** Corrections implemented, local rehearsed, Neon-dev migrated and verified. **Not committed** — awaiting approval.  
Proposed message: `fix(db): reconcile migration chain and verify Neon development schema`

---

## 1. Historical migration integrity (0003)

| Environment | Evidence | Applied old `0003`? |
|-------------|----------|---------------------|
| Neon development | Preflight: 0 public tables, no `drizzle.__drizzle_migrations` | **No** |
| Production | Not connected (out of scope) | **Unknown** |
| Local PGLite / ensure helpers | Not Drizzle journal history | N/A |

**Column comparison (0002 vs prior 0003):**

| | 0002 | Old 0003 one-liner |
|--|------|-------------------|
| Type | `uuid` | `uuid` |
| Nullability | nullable (`YES`) | nullable |
| Default | none | none |
| FK | inline `REFERENCES menus ON DELETE SET NULL` | separate `events_menu_id_menus_id_fk` ON DELETE set null |

Definitions are **compatible**. Amending `0003` is safe for **never-applied** environments (Neon-dev).  

**Production caution:** changing `0003` changes the migration file hash. Before any future production migrate, compare `drizzle.__drizzle_migrations` hash for tag `0003_flippant_siren`. If an **old** hash is already recorded, do **not** replace the applied file — use a separate repair migration instead.

---

## 2. Exact 0003 correction

`drizzle/0003_flippant_siren.sql` now:

1. If `events.menu_id` exists → assert `uuid` + nullable + no default; else `RAISE EXCEPTION` on incompatible definition.  
2. If missing → `ADD COLUMN "menu_id" uuid`.  
3. Add `events_menu_id_menus_id_fk` inside `DO $$ … EXCEPTION WHEN duplicate_object`.

---

## 3. Final 0005 deferral strategy

| Action | Detail |
|--------|--------|
| Moved | `drizzle/0005_ai_recipe_draft_ingredients.sql` → `drizzle/deferred/0005_ai_recipe_draft_ingredients.sql` |
| Journal | Removed tag `0005_ai_recipe_draft_ingredients`; `0006_recipe_images` is now idx 4 |
| README | `drizzle/deferred/README.md` — future work must generate a **new** chronological migration |
| Schema | `ingredientId.notNull()` **unchanged** |
| Neon | Confirmed **no** `draft_name` / match columns after migrate |

---

## 4. Active migration journal

```
idx 0  0000_needy_human_robot
idx 1  0001_workable_eternals
idx 2  0002_add_event_menu_id
idx 3  0003_flippant_siren          (amended)
idx 4  0006_recipe_images
```

Yield remains outside PR (future `0007`). Deferred 0005 retained off-chain.

---

## 5. Local PostgreSQL 17 rehearsal

Two fresh disposable DBs (`ccp_mig_rehearse_a`, `_b`):

| Check | Result |
|-------|--------|
| Active chain apply | Pass |
| `events.menu_id` count / type | 1 / `uuid:YES` |
| `events_menu_id_menus_id_fk` | Present |
| `recipe_images` | Present |
| `yield_batches` | Absent |
| `draft_name` | Absent |
| Public tables | 11 |
| Re-apply `0006` | Pass (idempotent) |
| DBs dropped after | Yes |

`drizzle-kit migrate` against local TCP still unsuitable (Neon serverless driver); Neon-dev migrate used Kit successfully.

---

## 6. Neon development preflight

| Gate | Result |
|------|--------|
| Loaded `.env.neon-development.local` only (explicit) | Pass |
| Pooled host `…-pooler…ep-dark-mouse-a7ko8gt8…` / `neondb` | Pass |
| Unpooled host `ep-dark-mouse-a7ko8gt8…` (no pooler) / `neondb` | Pass |
| Effective migrate `DATABASE_URL` = unpooled | Pass |
| Reject `silent-fire` / wrong host | Pass |
| `AI_RECIPE_PROVIDER=mock` | Pass |
| `ALLOW_DEV_FIXTURES=false` | Pass |
| Public tables before migrate | **0** |
| Existing drizzle migrations table | **0** |

Credentials not logged.

---

## 7. Sanitised migration execution

```
drizzle-kit migrate
Using '@neondatabase/serverless' driver …
[✓] migrations applied successfully!
MIGRATE_EXIT=0
```

Second run:

```
[✓] migrations applied successfully!
SECOND_MIGRATE_EXIT=0
```

(No pending migrations; no duplicate schema objects.)

History (hash prefixes only):

| id | hash12 | created_at (journal when) |
|----|--------|---------------------------|
| 1 | 30ed6b39d837 | 1758967182423 |
| 2 | b2261dda28ac | 1759362161905 |
| 3 | d9df5528f3b5 | 1759400000000 |
| 4 | ea402cd2af61 | 1772361918434 (amended 0003) |
| 5 | 8ed7ae2bb161 | 1775680000000 (0006) |

---

## 8. Post-migration table inventory (Neon-dev)

```
event_recipes, events, ingredients, menu_recipes, menus,
organizations, recipe_images, recipe_ingredients, recipe_sub_recipes,
recipes, users
```

- **Present:** `recipe_images` + org/recipe FKs + org/recipe/draft/expires indexes  
- **Absent:** `yield_batches`; draft ingredient columns  
- **`events.menu_id`:** single column, `uuid` nullable  

---

## 9. Application integration (synthetic, Neon-dev)

Server `:4191` with pooled Neon-dev URL, mock AI, fixtures off, Stripe/Xero/Gemini/Blob env cleared.

| Check | Result |
|-------|--------|
| `/api/health` | 200 |
| Register synthetic org/user | 201 |
| `GET /api/auth/me` | 200 + user |
| Manual recipe create | 201 |
| `POST /api/dev/fixtures/plan` | **404** (fixtures dark) |
| AI generate | Blocked for **trial** plan without fixtures — **limitation reported** (no billing bypass) |
| initStorage ensure helpers | Warnings (race / missing enterprise parent tables) — migrate subset vs ensure backlog remains a blocker |

Org isolation / full AI Studio / culinary review on Neon-dev: **not fully exercised** without a safe plan upgrade path (fixtures disabled by design).

---

## 10. Automated verification exit codes

| Command | Exit |
|---------|------|
| `pnpm run check` | **0** |
| `pnpm exec vitest run server/lib/migrationChain.test.ts` | **0** (5 tests) |
| `pnpm test` | **0** (**138** tests / 25 files) |
| `pnpm run build` | **0** |
| `node scripts/verify-prod-bundle-no-devtools.mjs` | **0** |

Test count: 133 baseline → **138** (+5 migration chain regressions). CI workflow unchanged.

---

## 11. Remaining blockers

1. Commit/push of reconciliation (awaiting approval)  
2. Production Neon read-only hash audit before any prod migrate (0003 hash change)  
3. Ensure-helper vs formal migration backlog (inventory/enterprise tables)  
4. Neon-dev AI smoke needs non-fixture plan path or approved test subscription  
5. Yield `0007` still WIP outside PR  
6. Blob / hosted multimodal / PR merge / production deploy — not authorised  

---

## 12. Proposed selective commit list

```
fix(db): reconcile migration chain and verify Neon development schema
```

Include:

- `drizzle/0003_flippant_siren.sql`
- `drizzle/meta/_journal.json`
- `drizzle/deferred/0005_ai_recipe_draft_ingredients.sql` (+ README)
- delete tracked `drizzle/0005_ai_recipe_draft_ingredients.sql` (moved)
- `drizzle/0006_recipe_images.sql` (unchanged content; still active)
- `server/lib/migrationChain.test.ts`
- docs: reconciliation, execution plan, audit, verification, roadmap/yield notes

Exclude: primary WIP, `.env*`, secrets, local DBs, `test-bootstrap-final.txt`, AI generate JSON artefacts.
