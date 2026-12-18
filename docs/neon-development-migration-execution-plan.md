# Neon development migration execution plan

**Status:** Executed against Neon **development** on 2026-12-07 after gates passed.  
Evidence: [neon-development-migration-verification.md](./neon-development-migration-verification.md).  
**Production remains forbidden.**  
**Authorised endpoint:** `ep-dark-mouse-a7ko8gt8`  
**Reject:** any host containing `silent-fire` (production) or unexpected endpoints  
**Env file:** `.env.neon-development.local` (gitignored; primary tree)  
**Baseline app commit:** `78b761c`  
**Related:** [database-migration-reconciliation.md](./database-migration-reconciliation.md)

Passwords and full connection strings are never logged or committed.

---

## 1. Precondition summary

| Check | Current (2026-12-07) |
|-------|----------------------|
| Pooled `DATABASE_URL` host | `ep-dark-mouse-a7ko8gt8-pooler…` / db `neondb` |
| Unpooled `DATABASE_URL_UNPOOLED` host | `ep-dark-mouse-a7ko8gt8…` (no pooler) / db `neondb` |
| PostgreSQL | 17.12 on Neon |
| `ALLOW_DEV_FIXTURES` | `false` |
| `AI_RECIPE_PROVIDER` | `mock` |
| Public tables | **0** |
| `__drizzle_migrations` / `drizzle` schema | **Absent** |
| Yield / recipe_images | **Absent** |

---

## 2. What Drizzle actually reads

| Tool | Loads by default | Variable |
|------|------------------|----------|
| `drizzle.config.ts` | `dotenv/config` → project **`.env`** only | **`DATABASE_URL` only** (ignores `DATABASE_URL_UNPOOLED`) |
| App server | `.env` via app env loader | `DATABASE_URL` |
| This plan | Explicit shell load of `.env.neon-development.local` | Set **`DATABASE_URL` = unpooled** for migrate |

**Critical:** `drizzle-kit` will **not** auto-load `.env.neon-development.local`.  
**Critical:** default repo `.env` may point at a **different** Neon endpoint — always override in-session after allowlist checks.

Prefer **unpooled / direct** URL for `drizzle-kit migrate` (DDL + migration journal writes).

---

## 3. Safety gates (must all pass)

```powershell
# From an isolated worktree checked out at the approved commit that includes
# the 0003 menu_id idempotency patch and the agreed 0005 journal decision.

# 1) Load ONLY neon-development local file (do not Print values)
$envFile = 'D:\saasProjects\cater-calc\caterCalcProVersion-2\.env.neon-development.local'
Get-Content $envFile | ForEach-Object {
  if ($_ -match '^\s*#' -or $_ -match '^\s*$') { return }
  if ($_ -match '^([^=]+)=(.*)$') {
    Set-Item -Path "Env:$($matches[1].Trim())" -Value $matches[2].Trim().Trim('"')
  }
}

# 2) Migrate must use UNPOOLED as DATABASE_URL
$env:DATABASE_URL = $env:DATABASE_URL_UNPOOLED

# 3) Allowlist / denylist
$host = ([regex]::Match($env:DATABASE_URL, '@([^/:]+)')).Groups[1].Value
if ($host -notmatch 'ep-dark-mouse-a7ko8gt8') { throw 'Refusing unexpected host' }
if ($host -match 'pooler') { throw 'Refusing pooled URL for migrate' }
if ($host -match 'silent-fire') { throw 'Refusing production endpoint' }

# 4) Identity preflight (read-only)
# Use psql or node; confirm current_database()=neondb, version ~17,
# and public base table count still expected (0 before first migrate).
```

Abort if any gate fails.

---

## 4. Migration inventory verification (before DDL)

Confirm worktree contains:

- `drizzle/0000_needy_human_robot.sql`
- `drizzle/0001_workable_eternals.sql`
- `drizzle/0002_add_event_menu_id.sql`
- `drizzle/0003_flippant_siren.sql` **with menu_id idempotency patch**
- Agreed treatment of `0005` (deferred journal removal **or** schema-aligned apply)
- `drizzle/0006_recipe_images.sql`
- `drizzle/meta/_journal.json` matching that decision
- **No** production connection string in shell history paste buffers committed to git

Yield `0007` is **out of scope** for the first Neon-dev baseline unless Yield merge is approved in the same change set.

---

## 5. Backup / recovery strategy

| Layer | Action |
|-------|--------|
| Neon | Development branch is empty — low data risk; still prefer Neon snapshot/branch restore if available in console before DDL |
| Rollback | Empty DB → `DROP SCHEMA public CASCADE; CREATE SCHEMA public;` only with re-approval (destructive) |
| App | Keep `AI_RECIPE_PROVIDER=mock`; `ALLOW_DEV_FIXTURES=false` |
| Code | Migration SQL + journal changes only via reviewed PR commit |

---

## 6. Execution command (do not run yet)

```powershell
# After gates in §3 and inventory in §4:

cd D:\saasProjects\ccp-ci-ts   # or approved worktree
pnpm exec drizzle-kit migrate
```

Exact Kit command for this repo: **`pnpm exec drizzle-kit migrate`**  
(`package.json` exposes `db:push` for PGLite/dev sync — **do not** use `push --force` against Neon-dev for this baseline).

---

## 7. Post-migration verification

Read-only checks:

1. `drizzle.__drizzle_migrations` (or Kit’s configured migrations table) has one row per applied journal tag  
2. Tables exist: `organizations`, `users`, `recipes`, `recipe_ingredients`, `menus`, `events`, `recipe_images`, …  
3. If `0005` applied: `recipe_ingredients.ingredient_id` nullable + draft columns  
4. If `0005` deferred: those columns **absent**  
5. `yield_batches` **absent** until `0007`  
6. FK/index presence for `recipe_images_*`  
7. Re-run `pnpm exec drizzle-kit migrate` → no duplicate objects / no-op  

---

## 8. Application smoke (Neon-dev)

After migrate approval:

1. Point a **throwaway** shell `DATABASE_URL` at **pooled** dev URL for app runtime (not migrate)  
2. Start server with mock AI; fixtures **off**  
3. Register/login synthetic user; create recipe; confirm org scoping  
4. Do **not** call live Stripe, Xero, paid Gemini, or enable Blob/multimodal  

---

## 9. Failure handling

| Failure | Response |
|---------|----------|
| Host allowlist fail | Stop; no DDL |
| `0003` menu_id error | Stop; apply approved idempotent patch; do not hand-edit Neon |
| Partial migrate | Capture `\dt` + migration table; restore empty branch or approved repair SQL |
| Wrong database | Immediate disconnect; incident note; no further commands |

---

## 10. Out of scope

- Production Neon  
- Yield `0007` (separate merge)  
- Vercel Blob / hosted multimodal  
- Paid Gemini  
- PR merge / production deploy  
