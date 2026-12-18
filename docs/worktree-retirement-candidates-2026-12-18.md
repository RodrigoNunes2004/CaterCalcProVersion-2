# Redundant worktrees — retirement candidates

Evidence gathered 2026-12-18 against authoritative tip `4f720c1` on `integration/catercalcpro-consolidation` in `D:\saasProjects\cater-calc\caterCalcProVersion-2`.

**Do not delete recovery branches or `_consolidation-backups`.** Worktree removal only after product-owner confirmation.

## Safe to retire (redundant with consolidation)

| Worktree path | HEAD | Branch | Dirty files | Relation to `4f720c1` | Evidence |
|---------------|------|--------|-------------|------------------------|----------|
| `D:\saasProjects\cater-calc\caterCalcPro-devtools-free-record` | `de794be` | detached | 1 | ancestor of tip | Devtools-removal line already in consolidation; tip docs-only |
| `D:\saasProjects\cater-calc\caterCalcProVersion-2-ci-recovery` | `9078678` | `fix/ci-typescript-recovery` | 0 | ancestor of tip | Superseded by `fix/ci-typescript-recovery-2` @ `3f07353` (merged) |
| `D:\saasProjects\cater-calc\caterCalcProVersion-2-costing-verify` | `1b734b9` | `verify-costing-clean` | 5 | ancestor of tip | Costing verify branch; suite/docs present on primary |
| `D:\saasProjects\cater-calc\caterCalcProVersion-2-phase-a2` | `129f3ea` | `phase-a2-verify` | 6 | ancestor of tip | Phase-A2 verify; lockfile/CI already on primary |
| `D:\saasProjects\ccp-ui-clean` | `43146c4` | detached | 0 | diverged duplicate | Same message as CI UI fix; not on tip path — duplicate sandbox |
| `C:\Users\Rodrigo\AppData\Local\ccp-ui-baseline` | `3afb0f8` | detached | 0 | ancestor (`main` tip of that line) | AppData copy of pre-consolidation main; not needed for daily work |

## Retire after PO confirms UI/demo parity

| Worktree path | HEAD | Branch | Dirty | Notes |
|---------------|------|--------|-------|-------|
| `D:\saasProjects\ccp-ci-ts` | `3f07353` | `fix/ci-typescript-recovery-2` | 18 | Fast-forwarded into consolidation; keep until dirty WIP reviewed or discarded |
| `D:\saasProjects\ccp-ui-from-main` | `eeefc42` | `release/ui-from-main` | 1 | Cherry-picked into tip (`ef00e43`); historical approved-UI reference |
| `D:\saasProjects\ccp-ui-baseline` | `e2f01ca` | `fix/plan-gate-route-scope` | 1 | Superseded by `3f1a2af` cherry-pick on tip; historical only |

## Keep (recovery / authoritative)

| Worktree path | HEAD | Branch | Reason |
|---------------|------|--------|--------|
| `D:\saasProjects\cater-calc\caterCalcProVersion-2` | `4f720c1` | `integration/catercalcpro-consolidation` | **Authoritative development baseline** |
| `D:\saasProjects\cater-calc\caterCalcPro-nav-redesign` | `0ac9a6b` | `recovery/nav-redesign-pre-consolidation` | Recovery snapshot checkout — preserve until PO archives branch elsewhere |

## Suggested retirement commands (local only; do not run until approved)

```text
git worktree remove <path> --force   # only after PO approval
# Never delete recovery/* branches or _consolidation-backups
```
