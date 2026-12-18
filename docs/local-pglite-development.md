# Local PGLite development

## Default behaviour

When `DATABASE_URL` is unset or a placeholder (`postgresql://user:password@host:5432/db`), the app uses PGLite.

- Default data directory: `./dev.db`
- Override with `PGLITE_DATA_DIR` (e.g. `./.pglite-verify-e2e`)

When `DATABASE_URL` is a real Postgres/Neon URL, Neon serverless is used and `PGLITE_DATA_DIR` is ignored. If that real URL fails to initialise, the server **does not** fall back to PGLite.

## Isolation rules

- Only one process may open a given PGLite directory.
- Automated yield verification must not use `./dev.db`.
- HTTP verify: `VERIFY_ISOLATED=1` (and preferably `PGLITE_DATA_DIR=./.pglite-verify-e2e` on the server).
- Direct DB verify (`server/scripts/verify-yield-local.ts`): requires non-default `PGLITE_DATA_DIR` and a placeholder `DATABASE_URL`.

## Dev plan fixtures

`ALLOW_DEV_FIXTURES=true` enables `POST /api/dev/fixtures/plan` for the authenticated caller’s organisation only.

Blocked when:

- `NODE_ENV=production`
- `VERCEL_ENV=production`
- Real `DATABASE_URL`

Fixtures do not call Stripe APIs.

## Protecting `./dev.db`

Do not delete or reset `./dev.db` for verification. Use `PGLITE_DATA_DIR` instead.

## Neon development (alternative to PGLite)

A dedicated Neon **development** branch is available for Postgres verification:

- Env file: `.env.neon-development.local` (gitignored)
- Endpoint: `ep-dark-mouse-a7ko8gt8` (pooled + direct URLs)
- Audit: `docs/neon-development-database-audit.md`

`drizzle.config.ts` and `server/env.ts` load the default `.env` / `DATABASE_URL` only. For Neon-dev work, export `DATABASE_URL` from `.env.neon-development.local` explicitly (use **unpooled** for `drizzle-kit migrate`). Never point migrate/push at production.

As of the 2026-12-07 audit, the development database had **no application tables** yet — baseline migrations are still pending approval.
