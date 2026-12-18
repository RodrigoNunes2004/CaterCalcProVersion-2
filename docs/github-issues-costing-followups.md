# GitHub issues backlog (costing & finance follow-ups)

Created during Phase A.1 QA — open these in GitHub (titles below match suggested issue titles).

| Priority | Title | Summary |
|----------|-------|---------|
| P0 | Prep list purchase exports use fictional pricing | `PrepListGenerator` assigns mock `$2.50/unit` to purchase exports. Use inventory/supplier prices with unit conversion, remove fake totals, or label as incomplete. |
| P0 | Historical snapshots and exports after costing fix | Event snapshots, accepted quotes, and Xero CSV are point-in-time; do not auto-rewrite. Document remediation for material errors. |
| P0 | Full browser costing QA checklist | Execute manual checklist in `recipe-costing-regression-results.md` before production. |
| P1 | HomePage recipe cost shows misleading zero | Replace placeholder `totalCost = 0` with unavailable/incomplete state or server costing. |