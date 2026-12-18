# React Query Devtools — permanent removal

**Date:** 2026-12-07  
**Branch:** `fix/p0-recipe-costing-pr` (worktree `D:\saasProjects\ccp-ci-ts`)  
**Related PR:** #5  
**Companion audit:** [`marketing-video-debug-icon-audit.md`](./marketing-video-debug-icon-audit.md)

## Summary

The TanStack Query Devtools floating launcher (tropical island icon) was still mountable in development via `QueryDevtoolsGate`. Production-only exclusion was insufficient for demos, preview builds that shipped the wrong gate, and marketing screen recordings.

Devtools is now **removed from every environment**: no dependency, no gate components, no Vite aliases, no lazy imports, no mount points.

`@tanstack/react-query` (QueryClient / Provider / hooks) is **retained**.

## Original debug tool source

| Item | Detail |
|------|--------|
| Package | `@tanstack/react-query-devtools` (pulled `@tanstack/query-devtools`) |
| Mount | `<QueryDevtoolsGate />` inside `App.tsx` under `QueryClientProvider` |
| Prior mitigation | Vite alias swapped gate → stub in `mode === "production"` only (`8906efe`) |
| Launcher | Floating circular tropical island control (typical class `tsqd-open-btn` / `.tsqd-*`) |

## Removed

| Area | Change |
|------|--------|
| Dependency | Removed `@tanstack/react-query-devtools` from `package.json` / `pnpm-lock.yaml` / `package-lock.json` |
| Components | Deleted `QueryDevtoolsGate.tsx`, `QueryDevtoolsGate.dev.tsx`, `QueryDevtoolsGate.stub.tsx` |
| Tests | Deleted `queryDevtoolsGate.test.ts`; added `noReactQueryDevtools.test.ts` |
| App | Removed gate import and JSX mount from `App.tsx` |
| Vite | Removed Devtools-specific aliases; plain `UserConfig` export |
| Server Vite bootstrap | `server/vite.ts` no longer resolves a mode-gated config function |

## Retained

- `@tanstack/react-query`
- `QueryClient` / `QueryClientProvider`
- All `useQuery` / `useMutation` / invalidation / auth queries

## Regression protection

| Check | Command |
|-------|---------|
| Source + dependency + optional dist scan | `pnpm run verify:no-devtools` → `scripts/verify-no-react-query-devtools.mjs` |
| Production bundle markers | `pnpm run verify:prod-bundle-no-devtools` → `scripts/verify-prod-bundle-no-devtools.mjs` |
| Unit tests | `src/lib/noReactQueryDevtools.test.ts` (3 tests) |
| CI | `.github/workflows/ci.yml` runs `pnpm run verify:no-devtools` after typecheck |

## Automated verification (worktree)

| Command | Exit |
|---------|------|
| `pnpm run check` | **0** |
| `pnpm test` | **0** (138 tests, 25 files) |
| `pnpm run build` | **0** |
| `node scripts/verify-prod-bundle-no-devtools.mjs` | **0** |
| `node scripts/verify-no-react-query-devtools.mjs` | **0** |

## Environment verification

| Environment | Result |
|-------------|--------|
| Vite preview (`http://127.0.0.1:4179/`) landing | No `.tsqd*` nodes; no Devtools scripts; no fixed bottom-right launcher |
| Preview `/login`, `/register` | Same — launcher absent |
| Mobile emulation (390×844) | Launcher absent |
| Production bundle (`dist/public`) | No Devtools needles |
| Development server | App no longer imports or mounts Devtools modules |

Screenshots: `docs/devtools-removal-screenshots/` and `docs/marketing-video-debug-audit-frames/`.

## Commit

| Message | Hash |
|---------|------|
| `fix(db): reconcile migration chain and verify Neon development schema` | `0c7b26d` |
| `fix(ui): permanently remove React Query Devtools from all environments` | `d1f74b0` |
| `docs: correct Devtools removal commit hash after amend` | `5d2359f` |

## GitHub Actions

| Check | Result |
|-------|--------|
| CI `verify` on `5d2359f` | **success** (~35s) — typecheck, `verify:no-devtools`, unit tests |
| Run URL | https://github.com/RodrigoNunes2004/CaterCalcProVersion-2/actions/runs/47763208790 |

## Vercel preview

| Item | Value |
|------|--------|
| Status | **Ready / pass** |
| Preview | https://cater-calc-pro-version-2-git-fix-p0-rec-2d121a-rodrigonunes2004.vercel.app |
| Inspector | https://vercel.com/rodrigonunes2004/cater-calc-pro-version-2/9tXwVz3ysS3eERwsyr7aHi3pwqvp |
| Landing Devtools DOM | `tsqd=0`, no Devtools resource loads |
| Landing timing (nav) | ~1.7s `domContentLoaded` / `loadEvent` |

## Explicit non-claims

- Production Neon migration history and historical `0003` hash remain **unverified**.
- Amended migrations are **not** represented as approved for production.
- No production migrations were executed in this work.
- Marketing masters were **not** overwritten; see video audit for correction plan (awaiting approval).

## Remaining release blockers (unchanged by this change)

- Production migration history / `0003` hash verification
- Vercel Blob provisioning (not started)
- Hosted multimodal AI enablement (not started)
- Marketing video remasters (plan only; await approval)
- Phase D.5 / E (out of scope)
