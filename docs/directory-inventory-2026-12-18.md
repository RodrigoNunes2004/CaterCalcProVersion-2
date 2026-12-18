# CaterCalc directory inventory (post worktree retirement)

**Date:** 2026-12-18  
**Authoritative app:** `D:\saasProjects\cater-calc\caterCalcProVersion-2`  
**Branch:** `integration/catercalcpro-consolidation`  
**Tip:** verify with `git rev-parse HEAD` (integrations landed after `c575dc4`)

## Active git worktrees (expected)

| Path | Branch / HEAD | Purpose |
|------|---------------|---------|
| `D:\saasProjects\cater-calc\caterCalcProVersion-2` | `integration/catercalcpro-consolidation` | **Authoritative development baseline** |
| `D:\saasProjects\cater-calc\caterCalcPro-nav-redesign` | `recovery/nav-redesign-pre-consolidation` @ `0ac9a6b` | Recovery checkout — preserve |

## Recovery branches (in primary repo — do not delete)

| Branch | SHA (at retirement) | Contents |
|--------|---------------------|----------|
| `recovery/primary-wip-pre-consolidation` | `2c03e08` | Pre-consolidation primary WIP |
| `recovery/nav-redesign-pre-consolidation` | `0ac9a6b` | Nav-redesign WIP |
| `recovery/costing-verify-wip-pre-retirement` | `bf99d82` | costing-verify dirty WIP + promote script |
| `recovery/phase-a2-wip-pre-retirement` | `8f8698a` | phase-a2 schema/docs/enterprise WIP |
| `recovery/devtools-marketing-scripts-wip` | `c465aba` | Differing marketing helpers from devtools WT |

## Local backups (not in git)

| Path | Purpose |
|------|---------|
| `D:\saasProjects\cater-calc\_consolidation-backups\20261218-125532\` | Consolidation-time config/secrets + report artifacts |
| `D:\saasProjects\cater-calc\_consolidation-backups\worktree-wip-20261218-170306\` | Skipped-worktree WIP diffs, `.env` copy, marketing script copies |

## Preserved non-worktree assets

| Path | Purpose |
|------|---------|
| `D:\saasProjects\cater-calc\CaterCalcPro-Demo-Local\` | Demo accounts, acceptance harness, QA checklists |
| `caterCalcProVersion-2\public\videos\` | Approved marketing videos V5/V5/V8 |
| `caterCalcProVersion-2\marketing\`, `assets\` | Marketing / brand assets in primary |
| Other folders under `D:\saasProjects\cater-calc\` (screenshots, video-production, etc.) | Legacy/supporting material — not git worktrees of primary |

## Retired worktrees (this pass)

| Path | Disposition |
|------|-------------|
| `…\caterCalcPro-devtools-free-record` | Retired after marketing archive + `.env` backup |
| `…\caterCalcProVersion-2-costing-verify` | Retired after `recovery/costing-verify-wip-pre-retirement` |
| `…\caterCalcProVersion-2-phase-a2` | Retired after `recovery/phase-a2-wip-pre-retirement` |
| `D:\saasProjects\ccp-ui-from-main` | Retired after UI compare (AppShell/Navigator identical; Landing = approved V5/V8 video bump) |
| `D:\saasProjects\ccp-ci-ts` | Retired after UI compare (AppShell/Navigator identical) |
| `D:\saasProjects\ccp-ui-baseline` | Retired — superseded plan-gate baseline |

## Integrated into tip (not only archived)

- `server/scripts/promote-harbourflame-enterprise.ts` (from costing-verify)
- `RecipeDetailView` AI field cast cleanup (from phase-a2; types already on `$inferSelect`)

**Not integrated (intentionally):** costing-verify AppShell/Navigator edits (regress vs approved UI); phase-a2 schema/enterprise experiments (superseded by tip).
