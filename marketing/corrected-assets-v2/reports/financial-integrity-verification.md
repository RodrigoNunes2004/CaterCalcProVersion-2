# Financial integrity verification — menu costing & pricing insight

**Date:** 2026-12-04  
**Scope:** Post-acceptance review of menu enrichment, pricing insight, API compatibility, and performance.

## Checklist results

| # | Requirement | Result |
|---|-------------|--------|
| 1 | Menu batch cost vs cost/serving vs scaled event food cost distinguished | **Pass** — batch on menu card; per-recipe `batchCost`/`costPerServing`; insight uses `scaledEventFoodCost` |
| 2 | Event food cost scaled to guest count | **Pass** — `calculateEventCosts` with `plannedServings` per event recipes (120 guests demo) |
| 3 | Consistent GST on revenue vs food cost | **Pass** — revenue from `event_quotes.subtotal_excl_gst` / `price_per_guest_excl_gst`; food cost ex-GST from costing engine |
| 4 | Food cost % and gross margin math | **Pass** — `foodCostPercent = scaledFood / revenueExGst`; margin on revenue (see worked example) |
| 5 | Not represented as net profit | **Pass** — UI/API note explicitly states gross margin excludes labour/overheads |
| 6 | Summer Corporate Gala not hardcoded | **Pass** — removed name-based selection; deterministic `selectReferenceEventForMenu` |
| 7 | Multiple events / menu — deterministic selection | **Pass** — confirmed → latest `eventDate` → guest count → event `id` |
| 8 | Tenant isolation | **Pass** — all queries scoped by `organizationId` from auth; `getMenu`/`getLatestEventQuote` enforce org |
| 9 | N+1 / performance | **Improved** — list endpoint uses `getMenuRecipeIds` (not full `getMenu`); detail still O(recipes) costing calls (acceptable for typical menu size) |
| 10 | API consumer compatibility | **Pass** — `menuRecipes` join rows preserved; flat `recipes` for menu UI |
| 11 | Regression tests beyond display helpers | **Pass** — `server/services/menuCosting.test.ts` (selection, margin math, batch aggregation); 45 tests total |

## Corrections applied in this review

1. **Revenue basis** — pricing insight now uses **issued quote (ex GST)** when present; budget `targetPrice` only as fallback (`revenueBasis`).
2. **Removed** marketing string match for Summer Corporate Gala in event selection.
3. **Restored** `menuRecipes` on enriched menu detail for prep list / legacy consumers.
4. **Renamed** insight fields for clarity (`scaledEventFoodCost`, `revenueExGst`, etc.).

## Worked example — Premium Corporate Gala → Summer Corporate Gala 2027

| Metric | Value |
|--------|------:|
| **Menu batch cost** (default yields) | NZ$475.04 |
| **Guest count** | 120 |
| **Scaled event food cost** | NZ$4,554.68 |
| **Scaled food cost per guest** | NZ$37.96 |
| **Revenue ex GST** (issued quote) | NZ$10,200.00 |
| **Revenue per guest ex GST** | NZ$85.00 |
| **Food cost %** | 44.65% |
| **Gross margin ex GST** | NZ$5,645.32 |
| **Gross margin %** | 55.35% |

### Recipe batch yields (default servings)

| Recipe | Servings | Batch cost | Cost/serving |
|--------|--------:|-----------:|-------------:|
| Seared Scallops with Cauliflower Puree | 10 | $139.76 | $13.98 |
| Angus Ribeye with Red Wine Jus | 10 | $151.30 | $15.13 |
| Truffle Potato Puree | 20 | $23.78 | $1.19 |
| Seasonal Roasted Vegetables | 24 | $41.90 | $1.75 |
| Dark Chocolate Fondant | 20 | $118.30 | $5.92 |

**Reference event selection:** Summer Corporate Gala 2027 chosen because status **confirmed** (peer Autumn Corporate Awards Night is **planning**), not by event name.

Evidence: `financial-verification-premium-gala.mjs` output archived in this package.

## Regression tests

- `npm run check` — pass  
- `npm run test` — **45** passed  

## Marketing assets refreshed

- `04-menu-profitability-v2.mp4` and menu screenshot re-captured after insight UI/metrics correction.