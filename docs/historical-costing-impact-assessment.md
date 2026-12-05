# Historical costing impact assessment (read-only)

No production data or invoices were modified in Phase A.

## Calculation model

| Domain | Stored vs dynamic |
|--------|-------------------|
| **Recipes** | Ingredient lines stored; costs **computed on demand** via `calculateRecipeCosts`. |
| **Menus** | Aggregates computed when listing/enriching (`menuCosting`, `computeMenuAggregateTotals`). |
| **Events** | Food cost computed dynamically (`calculateEventCosts`); not frozen on save unless snapshotted. |
| **Event snapshots** | **Immutable** `event_snapshots` rows (totalCost, profit, guestCount) — **not auto-updated** by this fix. |
| **Quotes / Xero** | Issued exports are point-in-time; verify per `event_quotes` / export tables before remediation. |
| **Analytics** | Mix of live event calculation and snapshot history — dashboard numbers may differ pre/post fix for same live event; historical snapshot series unchanged. |

## What will auto-correct after deploy

- Any screen calling `/api/recipes/:id/calculate`, pricing engine, menu totals, or live event profitability.
- AI Studio totals for new calculations.
- Approved AI recipes that were **only** wrong due to unit math (totals drop to realistic values).

## What may still show old numbers

- **Event snapshots** created while the bug was active.
- **Accepted client quotes** or PDFs generated from inflated food costs.
- **Enterprise PO/invoice lines** (unit costs on documents are independent of recipe engine).
- Any external report that copied `$1,296`-style butter totals at approval time.

## Approved AI recipes requiring remediation (process)

Phase A does **not** change `ai_approval_status` in the database.

Recipes that are **`approved`** but were approved under **partial** costing or wrong unit math may still show `aiCostingStatus: partial` or `complete` with stale status:

1. Run a read-only report (post-deploy): AI recipes where `verifyRecipeCostingIntegrity` fails.
2. Chef re-prices / links ingredients (Phase B) then re-run costing.
3. Re-approve only after integrity passes (or reset draft status manually if policy requires).

Operational use is blocked at **menu attach** time when live integrity fails, even if status says approved.

## Remediation plan (no auto-write)

1. Export list of AI recipes `is_ai_generated = true` with last calculated `costingComplete = false`.
2. Compare live `knownSubtotal` vs any saved event snapshot for same menu/event.
3. For issued quotes with material food cost error, issue revised quote under business process — **do not** bulk-update snapshot tables.
4. Optional one-off script (future): recompute and **append** new snapshot rows with note `recost_2025_phase_a` — out of scope for Phase A.

## Inventory

Recipe costing and AI generation do not insert inventory rows; no inventory historical impact from this change.

## Phase A.1 note

Live screens that call `calculateRecipeCosts` or list enrichment will show corrected numbers immediately after deploy. **Event snapshots** and exported quotes are unchanged. Recipes that were **approved** under partial costing remain approved in DB but are **blocked at menu/event/prep** when live integrity fails until prices are fixed (no automatic status demotion).