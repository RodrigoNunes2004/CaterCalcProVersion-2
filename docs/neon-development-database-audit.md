# Neon development database audit

**Audit date:** 2026-12-07  
**Mode:** Read-only (no migrations, no writes, no resets)  
**Env file:** `.env.neon-development.local` (gitignored)  
**Authorised endpoint:** `ep-dark-mouse-a7ko8gt8`  
**Branch (operator-confirmed):** `development`  
**Rejected endpoints:** any host not containing `ep-dark-mouse-a7ko8gt8` (including production `ep-silent-fire-a7htukqc`)

Passwords and full connection strings are omitted from this document.

---

## 1. Environment safety

| Check | Result |
|-------|--------|
| `.env.neon-development.local` gitignored | Yes (`.gitignore` rules `.env.neon-development.local` and `.env.*.local`) |
| File not tracked by Git | Confirmed (`git check-ignore`) |
| Pooled `DATABASE_URL` host | `ep-dark-mouse-a7ko8gt8-pooler…` — OK |
| Direct `DATABASE_URL_UNPOOLED` host | `ep-dark-mouse-a7ko8gt8…` (no `-pooler`) — OK |
| Connectivity | Both URLs connect; `neondb` / `neondb_owner` / PostgreSQL 17.12 |
| `ALLOW_DEV_FIXTURES` | `false` |
| `AI_RECIPE_PROVIDER=mock` | Supported (`generateAiRecipeService` / `mockAiRecipeProvider`; CI also forces mock) |

### What Drizzle / the app actually load

| Consumer | Loads | Variable used |
|----------|-------|----------------|
| `server/env.ts` (app server) | Project `.env` only | `DATABASE_URL` |
| `drizzle.config.ts` | `dotenv/config` → default `.env` | `DATABASE_URL` only (not `DATABASE_URL_UNPOOLED`) |
| This audit script | **Only** `.env.neon-development.local` | Prefers unpooled for catalog SQL |

**Implication:** Running `pnpm run dev` or `drizzle-kit` without an explicit override uses the default `.env`, which currently points at a **different** Neon endpoint (production branch), not `ep-dark-mouse-a7ko8gt8`. Neon development work must set `DATABASE_URL` from `.env.neon-development.local` explicitly (prefer **unpooled** for `drizzle-kit migrate`).

Production `.env` values were **not** modified.

---

## 2. Database schema audit

Catalog introspection used the **direct** development connection only.

| Finding | Detail |
|---------|--------|
| Schemas | `public` only (no `drizzle` schema) |
| Base tables | **0** |
| Columns / PKs / FKs / indexes | None |
| `__drizzle_migrations` | **Absent** (neither `public` nor `drizzle`) |
| `yield_batches` | **Absent** |

### Comparison to repo artefacts

| Source | Expectation vs development DB |
|--------|-------------------------------|
| `shared/schema.ts` | Dozens of app tables (orgs, users, recipes, events, inventory, enterprise, `yield_batches`, …) — **none present** |
| `drizzle/0000`–`0003` | Baseline + follow-on migrations — **not applied** |
| `drizzle/0004_yield_batches.sql` | Yield table — **not applied** |
| `drizzle/meta/_journal.json` | Entries `0000`…`0004` recorded in repo — **no matching DB history** |
| `ensureYieldBatchesTable` | PGLite/local bootstrap helper only; skipped when `DATABASE_URL` is real — **N/A on Neon** |

### Migration history conclusion

Migrations **0000 through 0003 have not been applied** to this development database. The branch is an empty Postgres catalog (aside from default system catalogs). There is no schema drift against an older applied baseline — the baseline is simply **missing**.

**Prerequisite before `0004`:** apply baseline migrations `0000`–`0003` (or an equivalent approved full schema bootstrap) so `organizations` exists for the `yield_batches.organization_id` FK.

---

## 3. Data isolation

Aggregate counts for application tables: **all N/A** (tables do not exist).

| Category | Assessment |
|----------|------------|
| Customer / tenant rows | None (no `organizations` / `users` / recipes / events) |
| Billing / Stripe id columns | N/A (no tables) |
| Xero connection rows | N/A |
| Yield history rows | N/A |

**Conclusion:** This development database does **not** currently contain customer or production-derived application data. No branch reset from production was performed (and none is recommended unless explicitly approved later).

---

## 4. Yield migration readiness

### `drizzle/0004_yield_batches.sql`

| Aspect | Assessment |
|--------|------------|
| Journal order | `0004` follows `0003` in `_journal.json` — correct |
| Org FK | `organization_id` → `organizations(id)` `ON DELETE cascade` — requires `organizations` |
| Indexes | PK only; optional `(organization_id, batch_date)` can wait |
| Numerics | Matches `shared/schema.ts` / `ensureYieldBatchesTable` |
| Timestamps | `batch_date`, `created_at`, `updated_at` default `now()` |
| PostgreSQL 17 | Compatible (`gen_random_uuid()`, `numeric`, `varchar`) |
| Conflicts | None — table absent |
| DDL vs ensure helper | Consistent with `ensureYieldBatchesTable` |

**Not executable yet** as a sole next step: empty DB lacks `organizations`.

### Proposed commands (DO NOT RUN until approved)

Use the **direct** development URL only. Verify the host contains `ep-dark-mouse-a7ko8gt8` and does **not** contain `pooler` or `silent-fire` before migrating.

PowerShell (example pattern — paste unpooled URL from `.env.neon-development.local` into the session env, do not commit it):

```powershell
# 1) Load development unpooled URL into this shell only
#    $env:DATABASE_URL = "<DATABASE_URL_UNPOOLED from .env.neon-development.local>"

# 2) Safety gate
$u = [Uri]$env:DATABASE_URL
if ($u.Host -notmatch 'ep-dark-mouse-a7ko8gt8') { throw 'Refusing unexpected host' }
if ($u.Host -match 'pooler|silent-fire') { throw 'Refusing pooler or production endpoint' }

# 3) Apply journaled migrations 0000..0004 (empty DB → full baseline + yield)
pnpm exec drizzle-kit migrate
```

Alternative (schema push — also requires explicit approval; different from migrate history):

```powershell
# Same host safety gate as above, then:
pnpm exec drizzle-kit push
```

Prefer **`drizzle-kit migrate`** so `__drizzle_migrations` matches the repo journal.

---

## 5. Integration safety

Environment variable presence alone does **not** isolate side effects. Findings for subsequent **development** testing against this Neon branch:

| Risk | How it can still fire | Mitigation for Neon-dev sessions |
|------|----------------------|-----------------------------------|
| Live Stripe charges | Default `.env` includes Stripe keys; checkout/webhook routes call Stripe when configured | Do not load production/live keys; use Stripe **test** keys only or omit `STRIPE_SECRET_KEY` for non-billing tests |
| Xero production | Default `.env` includes Xero client credentials; sync routes call Xero when configured | Omit Xero env vars unless using a dedicated Xero sandbox |
| Customer email / SMS | No first-party mail/SMS provider wired as strongly as Stripe/Xero in core yield paths; event payment reminders exist | Keep reminder/payment flows untested against real recipients; no production DB |
| Paid AI | `GEMINI_API_KEY` in default `.env`; several services call Gemini when key present | Set `AI_RECIPE_PROVIDER=mock` (already in neon-dev file) and avoid loading Gemini key for yield work |
| Scheduled / cron jobs | No separate Neon-dev cron discovered in-repo for yield | Do not point hosted cron/Vercel jobs at this branch without review |
| Production DB mutations | App/drizzle default to `.env` `DATABASE_URL` (non–dark-mouse endpoint) | Always override `DATABASE_URL` to development unpooled/pooled as intended; never run migrate against production |

**Yield-specific fixtures:** keep `ALLOW_DEV_FIXTURES=false` on Neon development until a deliberate local-only fixture policy is approved (`isDevPlanFixtureRuntimeAllowed` already blocks real `DATABASE_URL`).

---

## 6. Remaining blockers (Neon path)

1. **Baseline schema missing** — apply `0000`–`0003` (or approved equivalent) before/with `0004`.
2. **Explicit env override required** — default app/drizzle tooling do not read `.env.neon-development.local`.
3. **Await explicit approval** before any migrate/push.
4. Post-migrate: re-run read-only audit; then Yield HTTP smoke against Neon-dev (separate approval).

---

## Evidence artefacts

- Connectivity verified earlier in-session (pooled + direct).
- Read-only catalog script: `scripts/audit-neon-dev-readonly.mjs` (loads only neon-development env; rejects wrong hosts).
- Raw machine summary (no secrets): `docs/_neon-dev-audit-raw.json` (gitignored).
