# Neon development database audit

**Audit date:** 2026-12-07 (re-verified read-only after landing bootstrap `78b761c`)  
**Mode:** Read-only (no migrations, no writes, no resets)  
**Env file:** `.env.neon-development.local` (gitignored; lives in primary tree)  
**Authorised endpoint:** `ep-dark-mouse-a7ko8gt8`  
**Branch (operator-confirmed):** `development`  
**Rejected endpoints:** any host not containing `ep-dark-mouse-a7ko8gt8` (including production `ep-silent-fire-a7htukqc`)

Passwords and full connection strings are omitted from this document.

**Supersedes stale journal claims:** the committed journal on `fix/p0-recipe-costing-pr` @ `78b761c` lists tags `0000`–`0003`, then **`0005`** and **`0006`** — **not** `0004_yield_batches`. See [database-migration-reconciliation.md](./database-migration-reconciliation.md).

---

## 1. Environment safety

| Check | Result |
|-------|--------|
| `.env.neon-development.local` gitignored | Yes |
| Pooled `DATABASE_URL` host | `ep-dark-mouse-a7ko8gt8-pooler…` — OK |
| Direct `DATABASE_URL_UNPOOLED` host | `ep-dark-mouse-a7ko8gt8…` (no `-pooler`) — OK |
| Connectivity (read-only) | Confirmed 2026-12-07; `neondb` / `neondb_owner` / PostgreSQL **17.12** |
| `ALLOW_DEV_FIXTURES` | `false` |
| `AI_RECIPE_PROVIDER` | `mock` |

### What Drizzle / the app actually load

| Consumer | Loads | Variable used |
|----------|-------|----------------|
| `drizzle.config.ts` | `dotenv/config` → default `.env` | `DATABASE_URL` only |
| App server | Project `.env` | `DATABASE_URL` |
| Neon-dev work | Must load `.env.neon-development.local` **explicitly** | Prefer unpooled as `DATABASE_URL` for migrate |

Default `.env` must not be assumed to be the development endpoint.

---

## 2. Database schema audit (re-verified)

| Finding | Detail |
|---------|--------|
| Schemas | `public` only (no `drizzle` schema) |
| Base tables (pre-migrate audit) | **0** |
| Base tables (post-migrate 2026-12-07) | **11** (core + `recipe_images`; no Yield; no deferred 0005 columns) — see verification doc |
| `__drizzle_migrations` (post-migrate) | **5** rows (0000–0003, 0006) |
| `yield_batches` | **Absent** (Strategy B — future 0007) |

### Comparison to repo artefacts (`78b761c`)

| Source | vs development DB |
|--------|-------------------|
| `drizzle/0000`–`0003` | **Not applied** |
| Journal idx 4–5 tags `0005` / `0006` | **Not applied** |
| Primary untracked `0004_yield_batches.sql` | **Not applied**; not on PR branch |
| `ensureYieldBatchesTable` | Exists only in primary WIP; N/A on this empty Neon catalog |

**Conclusion:** Migrations have **not** been applied. Empty catalog — no drift against an older baseline.

---

## 3. Data isolation

No application tables → no customer, billing, Xero, or yield rows.

---

## 4. Yield / AI / images readiness (updated)

| Migration | Neon-dev | Notes |
|-----------|----------|-------|
| Baseline 0000–0003 | Not applied | **`0003` must be patched** for duplicate `events.menu_id` vs `0002` before first migrate |
| Yield | Not applied | Prefer future **`0007`** (Strategy B); do not insert as journal `0004` ahead of committed `0005`/`0006` |
| `0005` draft ingredients | Not applied | **Defer** — Phase B uses `ai_prompt` JSON |
| `0006` recipe_images | Not applied | Apply with approved Neon-dev migrate set |

Proposed commands: see [neon-development-migration-execution-plan.md](./neon-development-migration-execution-plan.md) — **do not run** until approval.

---

## 5. Local rehearsal note

PostgreSQL 17 local rehearsal confirmed the `0002`/`0003` `menu_id` conflict and successful chain after an idempotent `0003` patch. `drizzle-kit migrate` against local TCP failed under the Neon serverless driver; Neon-dev should use Kit with the real Neon unpooled URL after gates.
