# Database migration reconciliation

**Date:** 2026-12-07  
**Baseline commit:** `78b761c` (`origin/fix/p0-recipe-costing-pr`)  
**Worktree:** `D:\saasProjects\ccp-ci-ts`  
**Primary dirty tree:** `D:\saasProjects\cater-calc\caterCalcProVersion-2` (Yield WIP preserved; **not modified**)  
**Mode:** Corrections implemented; local rehearsed; **Neon-dev migrated** 2026-12-07 — **no production DDL**, no commit/push yet.  
See [neon-development-migration-verification.md](./neon-development-migration-verification.md).

Companion: [neon-development-migration-execution-plan.md](./neon-development-migration-execution-plan.md)

---

## 1. Executive recommendation

| Topic | Recommendation |
|-------|----------------|
| Yield `0004` | **Strategy B** — keep committed `0005`/`0006` as-is; land Yield later as **`0007_yield_batches`** (do **not** insert between `0003` and `0005`) |
| AI draft `0005` | **Retain SQL file**; **defer Neon apply** until a Phase that needs first-class draft rows (Phase B uses `ai_prompt.ingredientResolution` today). If left in the journal, `drizzle-kit migrate` will apply it — prefer removing the journal entry in a follow-up commit, or apply only with a matching `shared/schema.ts` nullable `ingredientId` |
| Recipe images `0006` | **Retain and apply** on Neon-dev when migrations are approved — matches `recipeImages` schema; **no dependency on Yield** |
| Fresh migrate blocker | **`0003` re-adds `events.menu_id` already added by `0002`** — must patch `0003` to `ADD COLUMN IF NOT EXISTS` (or equivalent) before any empty-DB migrate |
| Neon-dev | Still **empty** (0 public tables; no `__drizzle_migrations`) — verified read-only 2026-12-07 on `ep-dark-mouse-a7ko8gt8` |

---

## 2. Complete migration inventory

### 2.1 Journal (`drizzle/meta/_journal.json`) — identical in PR worktree and primary tree

| idx | tag (journal) | when (ms) | SQL file present | Snapshot | Committed on PR |
|-----|---------------|-----------|------------------|----------|-----------------|
| 0 | `0000_needy_human_robot` | 1758967182423 | yes | `meta/0000_snapshot.json` | yes |
| 1 | `0001_workable_eternals` | 1759362161905 | yes | `meta/0001_snapshot.json` | yes |
| 2 | `0002_add_event_menu_id` | 1759400000000 | yes | **missing** | yes |
| 3 | `0003_flippant_siren` | 1772361918434 | yes | `meta/0003_snapshot.json` | yes |
| 4 | `0005_ai_recipe_draft_ingredients` | 1775600000000 | yes | **missing** | yes |
| 5 | `0006_recipe_images` | 1775680000000 | yes | **missing** | yes |

**There is no journal entry whose tag is `0004_yield_batches`.** Filename gap `0003` → `0005` is intentional relative to Yield WIP.

SHA-256 (12-char prefix) of SQL bodies:

| File | Hash prefix |
|------|-------------|
| `0000_needy_human_robot.sql` | `30ED6B39D837` |
| `0001_workable_eternals.sql` | `B2261DDA28AC` |
| `0002_add_event_menu_id.sql` | `D9DF5528F3B5` |
| `0003_flippant_siren.sql` | `D5FCB93B520C` |
| `0005_ai_recipe_draft_ingredients.sql` | `F624477C2E2B` |
| `0006_recipe_images.sql` | `8ED7AE2BB161` |
| primary untracked `0004_yield_batches.sql` | `E719F6DDAA95` |

### 2.2 Per-migration detail

#### `0000_needy_human_robot`

- **Creates:** `event_recipes`, `events`, `ingredients`, `recipe_ingredients`, `recipe_sub_recipes`, `recipes`
- **FKs:** event↔recipe; recipe_ingredients→recipes/ingredients; recipe_sub_recipes parent/child
- **Deps:** none
- **Applied Neon-dev / prod (known):** **no** (Neon-dev empty). Production application history: **unknown from this audit** — do not infer from filenames
- **In schema:** yes (core tables)

#### `0001_workable_eternals`

- **Creates:** `menus`, `menu_recipes` + FKs
- **Deps:** `recipes`
- **Applied Neon-dev:** no
- **PGLite:** also creatable via `ensureMenusTable` when not on real `DATABASE_URL`

#### `0002_add_event_menu_id`

- **Alters:** `events.menu_id` uuid → `menus(id)` ON DELETE SET NULL (idempotent `DO $$ … IF NOT EXISTS`)
- **Deps:** `events`, `menus`
- **Overlap:** duplicates intent with part of `0003` (see §5)

#### `0003_flippant_siren`

- **Creates:** `organizations`, `users`
- **Alters:** drops `ingredients_name_unique`; adds `organization_id` to events/ingredients/menus/recipes; **also `ADD COLUMN "menu_id"` on events** (non-idempotent)
- **FKs:** org FKs + `events_menu_id_menus_id_fk`
- **Deps:** baseline tables from 0000/0001
- **Fresh-chain bug:** fails after `0002` because `events.menu_id` already exists (§5)

#### `0004_yield_batches` (primary WIP only)

- **Status:** **untracked** on primary (`?? drizzle/0004_yield_batches.sql`); **absent** from PR commit tree and from journal
- **Creates:** `yield_batches` with FK → `organizations(id)` ON DELETE CASCADE
- **Deps:** `organizations` only — **does not depend on AI draft columns or `recipe_images`**
- **App usage:** Yield routes/schema/`ensureYieldBatchesTable` exist only in **primary dirty tree**, not in `78b761c`
- **Applied:** Neon-dev **absent**. Local PGLite historically via **`ensureYieldBatchesTable`** (DDL equivalent), **not** via Drizzle journal. Production Neon: **unknown / treat as not migrated** without catalog proof
- **Recommendation:** when merging Yield, commit as **`0007_yield_batches.sql`** + journal idx 6 (Strategy B)

#### `0005_ai_recipe_draft_ingredients`

- **Alters:** `recipe_ingredients.ingredient_id` DROP NOT NULL; adds `draft_name`, `match_status`, `price_status`, `line_key`; indexes on `(recipe_id, match_status)` and `line_key`
- **Deps:** `recipe_ingredients` (0000)
- **App usage today:** **not used**. Phase B/C/D persist drafts in `recipes.ai_prompt` → `ingredientResolution.lines`; permanent rows only when linked/created with real `ingredient_id`
- **Required for Phase B / D.3 / D.4?** **No**
- **Purpose:** prepared first-class draft-line model (future normalisation)
- **Risk if applied:** schema/code mismatch — `shared/schema.ts` still has `ingredientId.notNull()`; allows DB rows without ingredients the ORM does not model
- **Applied anywhere known:** no (Neon-dev empty; PGLite uses ensure path / JSON drafts)
- **Recommendation:** **retain file**; **defer apply** (prefer drop journal entry in approved reconciliation commit, or apply only with schema alignment)

#### `0006_recipe_images`

- **Creates:** `recipe_images` (metadata only; no binary bytes)
- **Columns:** org, recipe, draft_id, generation_session_id, storage keys, mime, size, dimensions, source, purpose, analysis_intent, category, caption, alt, filename, content_hash, primary/sort, analysis_status, created_by, timestamps, **expires_at**
- **FKs:** org → organizations CASCADE; recipe → recipes CASCADE (nullable recipe for drafts)
- **Indexes:** org, recipe, (org, draft_id), expires_at
- **Deps:** `organizations`, `recipes` — **not Yield**
- **Matches** `shared/schema.ts` `recipeImages` and Phase D.1 services (memory/local storage; Blob gated)
- **Supports future permanent photography (D.5)** via `purpose` / non-expiring rows without duplicating binary in Postgres
- **Recommendation:** **apply** with Neon-dev migration set when approved

### 2.3 PR branch vs primary dirty tree

| Artefact | PR `78b761c` | Primary WIP |
|----------|--------------|-------------|
| Journal 0000–0003, 0005, 0006 | yes | same content |
| `0004_yield_batches.sql` | no | untracked file |
| `yieldBatches` in schema / routes / ensure helper | no | yes (dirty) |
| Snapshots 0002/0005/0006 | missing both | missing both |

---

## 3. Migration dependency diagram

```mermaid
flowchart TD
  m0[0000 core recipes/events/ingredients]
  m1[0001 menus]
  m2[0002 events.menu_id idempotent]
  m3[0003 organizations/users + org FKs]
  m5[0005 draft ingredient columns - DEFER]
  m6[0006 recipe_images]
  m7[0007 yield_batches - Yield WIP Strategy B]
  m0 --> m1
  m1 --> m2
  m0 --> m3
  m1 --> m3
  m2 -.->|duplicate menu_id| m3
  m0 --> m5
  m3 --> m6
  m0 --> m6
  m3 --> m7
```

---

## 4. Application history and unknowns

| Environment | Evidence | Migrations applied? |
|-------------|----------|---------------------|
| Neon development `ep-dark-mouse-a7ko8gt8` | Read-only `psql` 2026-12-07: `public` table count **0**; no `drizzle` schema; no `yield_batches` / `recipe_images` / `organizations` | **None** |
| Production Neon | **Not connected** this task | **Unknown** — require separate read-only catalog audit before any prod migrate |
| Persistent local PostgreSQL | Rehearsal DBs created and **dropped** | N/A |
| PGLite `./dev.db` / verify dirs | Ensure-table helpers create subsets; **not** Drizzle `__drizzle_migrations` | Not equivalent to migrate history |
| `ensureYieldBatchesTable` | Primary WIP only; creates DDL matching `0004` SQL | **Not** journal proof |

**Do not treat ensure-table success as migrate history.**

---

## 5. Journal / timestamp assessment

- Drizzle Kit **migrate** orders by **journal `idx`**, using **`tag`** to locate `drizzle/<tag>.sql` (tags are `0005_…` / `0006_…`, not numeric continuity).
- Timestamps (`when`) increase monotonically in the journal; Yield was **never** inserted as idx 4.
- Older docs that say “journal includes `0004_yield_batches`” are **stale** relative to `78b761c` (journal now tags `0005`/`0006` at idx 4/5).
- Missing snapshots for 0002/0005/0006 mean `drizzle-kit generate` was not the sole author — SQL was hand-maintained then journaled.

### Fresh-chain failure (confirmed)

Local PostgreSQL 17 rehearsal applying SQL in journal order:

1. `0000`–`0002` OK  
2. `0003` **ERROR:** `column "menu_id" of relation "events" already exists`  
3. With local-only patch `ADD COLUMN IF NOT EXISTS "menu_id"` on `0003`, full chain `0000→0003→0005→0006` + Yield SQL as post-`0006` **succeeds**  
4. Re-applying `0005`/`0006`/Yield (`IF NOT EXISTS` / exception handlers) is idempotent  

**Required before Neon-dev migrate:** approved patch to `0003_flippant_siren.sql` for idempotent `menu_id` (and ideally defensive FK add).

`drizzle-kit migrate` against local PG failed under the Neon serverless driver websocket constraint; Neon-dev should use Kit migrate with a real Neon URL. Local proof used **psql** on PostgreSQL 17.

---

## 6. Strategy choice for Yield

| Strategy | Verdict |
|----------|---------|
| **A. Insert 0004 before 0005** | **Reject** for committed history — would rewrite journal ordering around already-published `0005`/`0006` tags; unnecessary because Yield has **no** dep on those |
| **B. Keep 0005/0006; Yield as next (`0007`)** | **Prefer** — safe, matches dependency audit, avoids renumbering committed artefacts |
| **C. Other** | Optional: leave Yield ensure-only on PGLite until after Neon baseline; still land SQL as `0007` when merging Yield |

---

## 7. Decision for `0005`

**Defer apply; retain file.**

Rationale: Phase B/D.3/D.4 do not read draft columns; applying introduces nullable `ingredient_id` without matching Drizzle schema; optional future model only.

If Neon-dev migrate is run with the **current** journal unchanged, `0005` **will** execute — call that out in the execution plan and require either journal edit or schema alignment in the same approved change set.

---

## 8. Recipe image migration assessment (`0006`)

- Aligns with `recipeImages` in `shared/schema.ts` and Phase D.1 metadata-only design  
- Org ownership + cascade; draft association via `draft_id`; expiration index for temp cleanup  
- No Yield dependency  
- Safe to include in Neon-dev baseline after `0003` (and after `0003` menu_id fix)  
- Phase D.5 / Blob **out of scope**

---

## 9. Local PostgreSQL rehearsal results

| Step | Result |
|------|--------|
| Engine | PostgreSQL 17.11 local (`127.0.0.1:5432`) |
| `drizzle-kit migrate` to local URL | **Failed** (Neon serverless driver vs local TCP) |
| Manual SQL chain (statement-breakpoint stripped) | `0003` fails on duplicate `menu_id` |
| Chain + `0003` IF NOT EXISTS patch | **Pass** — tables include core + `recipe_images` + draft columns + `yield_batches` |
| Idempotent re-apply 0005/0006/yield | **Pass** |
| Rehearsal DBs | Dropped after verification |

---

## 10. Exact proposed file changes (awaiting approval — not applied)

1. **`drizzle/0003_flippant_siren.sql`** — change `events.menu_id` add to `IF NOT EXISTS` (and guard FK if needed).  
2. **`drizzle/meta/_journal.json`** — remove idx entry for `0005_ai_recipe_draft_ingredients` **or** keep and update schema; renumber subsequent idx if removed.  
3. **Retain** `drizzle/0005_ai_recipe_draft_ingredients.sql` as prepared SQL.  
4. **Keep** `0006_recipe_images.sql` + journal entry.  
5. **When merging Yield:** add `drizzle/0007_yield_batches.sql` (content from primary `0004_yield_batches.sql`) + journal idx; do **not** keep filename `0004` once `0005`/`0006` are published.  
6. Optional: generate missing snapshots for hand-written migrations.  
7. Docs: this file + execution plan + audit/roadmap/yield prep updates in worktree.

**Do not** rewrite migrations already applied to persistent environments (none known on Neon-dev).

---

## 11. Schema vs migrate gap (release blocker)

Journaled migrations cover only a **subset** of tables the app may create via `server/storage.ts` ensure helpers (inventory, prep, enterprise, Xero, POS, etc.). On real `DATABASE_URL`, some ensures still run (e.g. inventory); menus ensure is skipped.

**Neon-dev after migrate-only is not a full production schema.** Track ensure→migration backlog as a separate production readiness workstream.

---

## 12. Remaining production release blockers

1. Approved `0003` idempotent patch  
2. Neon-dev migrate execution (separate approval)  
3. Yield as `0007` when Yield WIP merges  
4. Decision commit for `0005` journal deferral vs schema alignment  
5. Production Neon read-only audit before any prod migrate  
6. Ensure-helper vs formal migration backlog  
7. Vercel Blob / hosted multimodal still disabled  
8. PR #5 merge / production deploy not authorised here  

---

## 13. Verification gates (this worktree, no code changes)

Ran after audit (no migration file edits committed):

| Command | Expected / result |
|---------|-------------------|
| `pnpm run check` | 0 errors |
| `pnpm test` | ≥133 (see follow-up log) |
| `pnpm run build` | pass |
| Devtools scan | pass |

Primary dirty tree **untouched**.
