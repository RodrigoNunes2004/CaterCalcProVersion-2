# Backlog — post consolidation release (2026-12-18)

Tracked separately from the accepted production baseline `d3ad3d4`. Do **not** treat these as incomplete release blockers; they are follow-on work.

## 1. Production Drizzle migration baseline

**Problem:** Neon production has no `drizzle.__drizzle_migrations` table. Schema was applied historically via push/`ensure*` plus selective DDL (including idempotent `0006_recipe_images` during this release). Running `drizzle-kit migrate` from `0000` against production is unsafe until baselined.

**Scope (future task):**
- Inventory production schema vs journal `0000`–`0004` + `0006`
- Introduce / stamp `__drizzle_migrations` without replaying destructive history
- Keep deferred `0005` out of the apply path ([deferred-migration-0005.md](./deferred-migration-0005.md))
- Document operator procedure for subsequent migrations

**Out of scope for closure:** further production schema changes during release closure.

## 2. Enterprise Stripe price configuration

**Problem:** Vercel production has `STRIPE_PRICE_ID_STARTER`, `STRIPE_PRICE_ID_PRO`, and `STRIPE_PRICE_ID_AI`, but **no** `STRIPE_PRICE_ID_ENTERPRISE`.

**Scope (future task):**
- Create / confirm Enterprise price in the authorised Stripe account
- Add `STRIPE_PRICE_ID_ENTERPRISE` to Vercel Preview + Production
- Verify checkout mapping for Enterprise without enabling live mode

## 3. Commercial payment activation

**Problem:** Stripe remains in **test** configuration (`sk_test_` / `pk_test_`). Live charges are intentionally deferred pending a separate commercial activation approval.

**Scope (future task):**
- PO-approved switch to live Stripe keys and live price IDs
- Webhook endpoint + secret rotation for live mode
- End-to-end paid checkout verification per plan
- Confirm billing enforcement with live subscriptions

**Constraint:** Do not activate live Stripe payments as part of consolidation release closure.
