# TypeScript CI Recovery Report

**Branch base:** `origin/fix/p0-recipe-costing-pr` @ `9078678`  
**Worktree:** `D:\saasProjects\ccp-ci-ts` (`fix/ci-typescript-recovery-2`)  
**PR:** #5  
**Date:** 2026-12-07  
**Status:** Approved for commit/push to `origin/fix/p0-recipe-costing-pr` (PR #5).

Approved commit message:

`fix(types): resolve TypeScript errors and restore CI verification`

### Test-count reconciliation (150/26 vs 124/21)

| Source | Test files | Notes |
|--------|------------|-------|
| Committed tip `9078678` | **21** | Exact inventory of `*.test.ts` on that commit |
| Recovery worktree (this fix) | **21** (+1 schema contract test after approval) | No baseline tests removed/skipped/disabled |
| Primary dirty tree (untracked WIP) | +6 files | `enterpriseExtensions`, `portalDispatch`, `posDepletion`, `yieldEngineering`, `numericDisplay`, `unitConverter` |

The earlier “150 tests / 26 files” figure included **uncommitted local WIP tests**, not the PR tip. CI and this recovery run the committed suite only.

---

## 1. Actual remote CI error baseline

| Source | Result |
|--------|--------|
| GitHub Actions run | [47743143501](https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/actions/runs/47743143501) |
| Head SHA | `907867850bf5b6a0c21fb4c33a6fc6327fb9a94a` |
| Failing step | `pnpm run check` (`tsc`) — unit tests never ran |
| Error count | **62** |

### Errors by file (remote CI)

| Count | File |
|------:|------|
| 14 | `server/services/aiProposalService.ts` |
| 9 | `server/services/eventRepeatAndRunService.ts` |
| 8 | `server/services/eventPaymentService.ts` |
| 8 | `server/routes/enterprise.ts` |
| 8 | `server/services/xeroDirectSyncService.ts` |
| 6 | `server/services/xeroExportService.ts` |
| 5 | `src/components/RecipeDetailView.tsx` |
| 1 | `server/routes/eventPayments.ts` |
| 1 | `server/services/aiSupplierPriceListService.ts` |
| 1 | `server/routes/team.ts` |
| 1 | `server/routes/events.ts` |

Dominant symptom: domain types inferred as `{ id?: unknown[]; ... }` and Drizzle `.set()` / `.values()` accepting only required no-default columns.

---

## 2. Local dirty-tree baseline

The primary working tree at `D:\saasProjects\cater-calc\caterCalcProVersion-2` remains **dirty** with unrelated Yield / Enterprise / marketing WIP and was **not modified** by this recovery.

Dirty-tree TypeScript count was previously reported as ~62 pre-existing errors plus WIP-driven variance. This recovery reproduced CI against the **committed** feature tip only (worktree), so dirty-tree error totals were not used as the fix target.

---

## 3. Worktree reproduction (committed tip)

| Check | Result |
|-------|--------|
| Node | v22.x (matches CI `node-version: "22"`) |
| pnpm | `10.17.1` (`packageManager`) |
| Install | Junction to existing `node_modules` after frozen lockfile install stalled on external drive (same resolved versions: `drizzle-orm@0.39.3`, `drizzle-zod@0.7.1`, `zod@3.25.76`) |
| `tsc` baseline | **62 errors** — identical file/code set to remote CI |
| After fixes | **0 errors** |

---

## 4. Confirmed root causes

### A. `strictNullChecks` off → broken Drizzle `$inferInsert` (shared)

With `"strict": false` and no `strictNullChecks`, Drizzle’s `$inferInsert` collapsed to **required columns only** (e.g. users insert keys = `email | passwordHash | organizationId`). That made legitimate `.set({ role })`, `.set({ status })`, `.set({ updatedAt })`, `.set({ currentStock })` fail TS2353 even though select columns existed.

**Correction:** enable `"strictNullChecks": true` in `tsconfig.json` (strengthens typing; does not disable strict mode).

### B. `z.infer<typeof createSelectSchema/createInsertSchema>` → `unknown[]` (shared)

Exported domain types used `z.infer` of drizzle-zod schemas. With `drizzle-zod@0.7.1` + `zod@3.25`, inferred field types degraded to `unknown[]`, cascading into proposal/payment/Xero/RecipeDetailView assignability failures.

**Correction:** keep Zod schemas for **runtime** validation; export domain types from Drizzle:

- `typeof table.$inferSelect`
- `typeof table.$inferInsert`
- `Partial<typeof table.$inferInsert>` for update aliases

### C. Enterprise inventory schema drift (feature-local)

`server/routes/enterprise.ts` referenced non-existent inventory columns (`ingredientId`, `parLevel`, `unitCost`) against the real schema (`name`, `minimumStock`, `pricePerUnit`).

**Correction:** align queries/updates/inserts to the committed inventory columns; match stock rows by name; treat `minimumStock` as par level.

### D. Follow-on nullability / literal issues revealed by `strictNullChecks`

After A–C cleared the original 62, additional real errors appeared (empty-array `never[]`, duplicate object keys, `null` vs `undefined`). These were fixed with targeted narrowing — no `@ts-ignore`, no test removal, no CI weakening.

---

## 5. Error inventory (original 62 — grouped)

| Area | Codes | Root cause | Feature | Severity | Fix |
|------|-------|------------|---------|----------|-----|
| Domain type exports | TS2322 / TS2345 / TS2352 / TS2367 | B (`unknown[]`) | Shared schemas → AI proposals, payments, Xero, recipe UI | High | `$inferSelect` / `$inferInsert` |
| Drizzle `.set` / `.values` | TS2353 / TS2769 | A (incomplete `$inferInsert`) | Team roles, payments, Xero, events | High | `strictNullChecks` |
| Enterprise inventory | TS2339 / TS2353 | C (schema drift) | Enterprise invoice/PO/POS | High | Align to inventory columns |
| `insertEventRecipeSchema.parse` | TS2339 on `{}` | B (broken zod infer) | Events | Medium | Fixed via InsertEventRecipe = `$inferInsert` path / restored insert types |

Unfinished Yield (`0004`) / marketing WIP: **not** in this branch; no dependency for these fixes.

---

## 6. Files corrected

| File | Change |
|------|--------|
| `tsconfig.json` | `strictNullChecks: true` |
| `shared/schema.ts` | Domain types → `$inferSelect` / `$inferInsert` / `Partial<$inferInsert>` |
| `server/routes/enterprise.ts` | Inventory column alignment |
| `server/routes/enterpriseV2.ts` | Duplicate `journalId` response key order |
| `server/routes/inventory.ts` | Typed bulk `created` array (avoid `never[]`) |
| `server/routes/prepLists.ts` | Typed `menusList` / map (avoid `never[]`) |
| `server/services/aiRecipeGeneration/mockAiRecipeProvider.ts` | Defaults object (TS2783 duplicate keys) |
| `server/services/menuCosting.ts` | `MenuEventCandidate` nullability; `statusRank` accepts `null` |
| `server/services/supplierPricingService.ts` | Null-safe price/date for ingredient create |

Runtime Zod schemas (`createInsertSchema` / `createSelectSchema`) retained unchanged.

---

## 7. Changes to shared types

All previously `z.infer<typeof select*|insert*|update*>` domain aliases now use Drizzle inference. Examples:

```ts
export type Recipe = typeof recipes.$inferSelect;
export type InsertRecipe = typeof recipes.$inferInsert;
export type UpdateRecipe = Partial<typeof recipes.$inferInsert>;
```

This restores accurate `string` / `Date` / `boolean` / nullable fields used across API and UI.

---

## 8. Regression tests

No new test files were required: corrections were type-system / schema-alignment focused and did not change costing, AI approval, multimodal gates, or Stripe behaviour.

Existing suite exercised after fixes (committed tip):

- **124 tests**, **21 files**, all passing  
- Includes multimodal generation, recipe image validation/gates, recipe costing, Query Devtools gate, menu costing, AI recipe generation

(Note: earlier “150 / 26” figures included local WIP tests not present on `9078678`.)

---

## 9. Before / after TypeScript counts

| Stage | Errors |
|-------|-------:|
| Remote CI / worktree baseline @ `9078678` | 62 |
| After shared type + `strictNullChecks` + enterprise align | 32 (new strictNullChecks-visible issues) |
| After follow-on nullability / literal fixes | **0** |

---

## 10. Test / build / Devtools results

| Command | Result |
|---------|--------|
| `pnpm run check` (`tsc`) | **Pass (0 errors)** |
| `pnpm test` | **Pass — 124 tests / 21 files** |
| `pnpm run build` | **Pass** (client Vite + express esbuild) |
| `node scripts/verify-prod-bundle-no-devtools.mjs` | **Pass** (`ok: true`) |

CI workflow (`.github/workflows/ci.yml`) unchanged: still `pnpm install --frozen-lockfile` → `pnpm run check` → `pnpm test` with no `continue-on-error`.

---

## 11. Migration ordering assessment

Journal (`drizzle/meta/_journal.json`) on this branch:

| idx | tag |
|----:|-----|
| 0 | `0000_needy_human_robot` |
| 1 | `0001_workable_eternals` |
| 2 | `0002_add_event_menu_id` |
| 3 | `0003_flippant_siren` |
| 4 | `0005_ai_recipe_draft_ingredients` |
| 5 | `0006_recipe_images` |

- **0004_yield_batches** is absent (Yield remains outside PR #5).  
- Journal indices are contiguous (0–5); SQL tags jump 0003 → 0005 by filename. That is intentional for parallel Yield work.  
- Merging Yield later should insert `0004` at journal idx between 0003 and 0005 **or** rebase Yield to a new number after 0006 — do **not** renumber already-applied 0005/0006 without a plan.  
- No Neon migrations were executed in this recovery. Historical SQL files were not modified.

---

## 12. Browser verification

Automated gates above were run in the isolated worktree. Interactive PGLite browser smoke (landing → login → dashboard → recipe library → AI Studio → enterprise nav) was **not** completed in this pass because:

- Worktree has no local `.env` wired for a safe PGLite session in this environment.
- Primary dirty tree must remain untouched.
- Vercel preview already built the pre-fix tip; post-commit preview should re-validate UI.

**Recommended after commit approval:** start the app with isolated PGLite + mocks; confirm no React Query Devtools floating button in production build (already covered by bundle script).

---

## 13. Remaining risks

1. **`strictNullChecks`** may surface more issues on other branches when they merge — this tip is clean.  
2. **drizzle-zod `z.infer`** remains unreliable for domain typing; runtime schemas are fine — prefer `$infer*` for TS exports going forward.  
3. **Enterprise inventory** behaviour now matches the real schema (name-based stock). Callers that assumed `ingredientId` FKs need the same mental model.  
4. **Migration gap at 0004** needs a deliberate merge strategy with the Yield branch.  
5. Browser smoke still recommended before production deploy.

---

## 14. Proposed selective commit list

Single commit on top of `9078678` (do **not** include dirty-tree Yield/marketing files):

```
fix(types): resolve TypeScript errors and restore CI verification
```

**Include:**

- `tsconfig.json`
- `shared/schema.ts`
- `server/routes/enterprise.ts`
- `server/routes/enterpriseV2.ts`
- `server/routes/inventory.ts`
- `server/routes/prepLists.ts`
- `server/services/aiRecipeGeneration/mockAiRecipeProvider.ts`
- `server/services/menuCosting.ts`
- `server/services/supplierPricingService.ts`
- `docs/typescript-ci-recovery-report.md`

**Exclude:** all primary-tree WIP, env secrets, `tsc-*.txt` scratch logs, Yield migration 0004.

**Do not:** merge PR #5, push without approval, run Neon migrations, enable hosted multimodal, or deploy.

---

## 15. Completion gate

| Gate | Status |
|------|--------|
| Zero TS errors on committed feature tip | Done |
| Tests pass | Done (124) |
| Production build pass | Done |
| Devtools prod scan pass | Done |
| Report written | Done |
| Commit / push | **Waiting for approval** |
