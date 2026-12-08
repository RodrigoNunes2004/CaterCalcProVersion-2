# Yield & Waste Calculator — release preparation (migration addendum)

**Date:** 2026-12-07  
**Context:** Migration reconciliation against PR #5 @ `78b761c`  
**Primary dirty tree:** Yield feature WIP remains in `D:\saasProjects\caterCalcProVersion-2` — **not modified** by this reconciliation task.

This worktree copy updates the **migration sequencing** guidance. Full Yield E2E evidence remains documented in the primary tree’s longer prep notes where present.

---

## Migration status (reconciled)

| Item | Status |
|------|--------|
| SQL artefact | Primary untracked `drizzle/0004_yield_batches.sql` (hash prefix `E719F6DDAA95`) |
| Journal on PR `78b761c` | **No** `0004` tag — journal jumps `0003` → `0005` → `0006` |
| Neon development | `yield_batches` **absent**; DB empty |
| PGLite | Table historically via `ensureYieldBatchesTable` (DDL ≡ SQL) — **not** Drizzle migrate history |
| Dependency | FK → `organizations` only; **independent** of AI draft columns and `recipe_images` |

### Sequencing decision (Strategy B)

When Yield is merged:

1. **Do not** insert `0004` between committed `0003` and `0005`.  
2. Add **`drizzle/0007_yield_batches.sql`** (same body as current WIP `0004`) + journal entry after `0006`.  
3. Keep `ensureYieldBatchesTable` aligned for PGLite until Neon migrate includes `0007`.

Prerequisite for any Neon apply: baseline `0000`–`0003` with **idempotent `events.menu_id` on `0003`** (see [database-migration-reconciliation.md](./database-migration-reconciliation.md)).

### Neon apply

Follow [neon-development-migration-execution-plan.md](./neon-development-migration-execution-plan.md). **Not authorised** in the reconciliation task.

---

## Protections (unchanged intent)

- Do not delete `./dev.db` for verification  
- Use isolated `PGLITE_DATA_DIR` / verify flags  
- Do not run Yield verifies against production Neon  
