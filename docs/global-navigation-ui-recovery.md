# Global navigation UI recovery

**Status:** Implementation complete — awaiting product owner approval (not committed)  
**Date:** 2026-12-07  
**Worktree:** `D:\saasProjects\cater-calc\caterCalcPro-nav-redesign`  
**Branch:** `fix/p0-global-nav-redesign` (from `origin/fix/p0-recipe-costing-pr` @ `de794be`)  
**Proposed commit:** `fix(ui): establish full-width responsive navigation and prevent layout regressions`

## Confirmed root causes

| Symptom | Root cause |
|---------|------------|
| Header boxed with unused side space | `AppShell` wrapped the header in `mx-auto max-w-7xl` |
| Exec Chef clipped on the right | Account cluster lived in `min-w-0 shrink overflow-x-auto` with **hidden scrollbars**, plus `max-w-[85px] truncate` on the role label |
| Logout missing on many viewports | Logout existed only on `lg+` desktop strip or inside the mobile sheet — never as a stable always-visible account control on tablet compact chrome; on desktop it was often scrolled off-screen |
| Recurring regressions | No layout contract, no bounding-box regression suite, overflow “fixed” by scrolling instead of architecture |

## Floating black circular control

**Identity:** Not an in-application component on this branch.

Evidence:

- No `@vercel/toolbar`, Intercom, Crisp, Speed Insights, or similar widgets in `package.json`, `index.html`, or `src/`.
- Source search found no fixed circular FAB matching “black circle + white horizontal lines.”
- Playwright harness assertion `no unexpected floating black circular developer control from app` **passed** (excludes sticky header / phone bottom bar).
- React Query Devtools tropical-island launcher remains absent (`verify:no-devtools` + bundle guard).

**Most likely external sources when seen on preview:**

1. **Vercel preview / comments toolbar** (hosting overlay, not app code)
2. Browser extension

**Action taken:** No application CSS was added to conceal third-party/hosting chrome. Devtools dependency guard left intact. If the control appears only on Vercel preview URLs, disable it in the Vercel project toolbar settings rather than patching the product UI.

## Full-width navigation implementation

### Files changed

| File | Change |
|------|--------|
| `src/components/AppShell.tsx` | Full-width header; brand left; no `max-w-7xl` on header |
| `src/components/Navigator.tsx` | Three-section layout; always-visible logout on compact + desktop; progressive More menu; test ids |
| `src/lib/navigationConfig.ts` | Shared nav/tools config + collapse rules |
| `src/hooks/useNavCollapse.ts` | ResizeObserver on centre slot width |
| `src/lib/navigationConfig.test.ts` | Unit coverage for collapse rules |
| `e2e/navigation-layout.spec.ts` | Playwright bounding-box suite |
| `e2e/harness/*` | Isolated synthetic-auth Vite harness |
| `playwright.config.ts` | Harness webServer on port 4179 |
| `.github/workflows/ci.yml` | `pnpm run test:nav` after unit tests |
| `docs/global-navigation-layout-contract.md` | Binding layout contract |
| `package.json` | `test:nav` script + `@playwright/test` |

### Behaviour

- **LEFT:** Logo (full + tagline from `sm`; icon-only below)
- **CENTRE:** Primary links + Tools + More (content-width collapse)
- **RIGHT (`shrink-0`):** Staff, plan badge, role (no aggressive truncate), theme, **logout**
- **`< lg`:** Plan, theme, logout, hamburger sheet (full nav + Sign Out)
- **`< sm`:** Existing bottom quick bar preserved

## Before / after screenshots

Stored under `docs/nav-recovery-screenshots/`:

| Shot | Description |
|------|-------------|
| `before-v01-header-strip.png` | Remaster V4 footage — boxed header, clipped Exec Chef, no logout |
| `before-v02-header-strip.png` | Remaster V5 footage — same layout defects |
| `after-desktop-1920-header.png` / `desktop-1920.png` | Full-width header with role + logout inside viewport |
| `tablet-1024.png` / `tablet-768.png` / `mobile-390.png` | Responsive contract screenshots |

## Browser viewport matrix (automated)

Playwright suite covered: 1920, 1600, 1440, 1366, 1280, 1024, 834, 768, 430, 390, 375, 320; zoom 125%/150% at 1440; Tools dropdown; mobile sheet keyboard open; synthetic logout; floating circular control scan.

Manual light/dark and every plan×role combo remain recommended on the Vercel preview after merge approval; harness uses Owner + AI plan synthetic fixtures.

## Automated verification results

| Check | Result |
|-------|--------|
| `pnpm run check` | Pass (0 TS errors) |
| `pnpm test` | **142** passed (was 138; +4 navigationConfig) |
| `pnpm run build` | Pass |
| `pnpm run verify:no-devtools` | Pass |
| `node scripts/verify-prod-bundle-no-devtools.mjs` | Pass |
| `pnpm run test:nav` | **16/16** passed |

## Marketing video impact assessment

Inspected remastered masters (not modified):

- `CaterCalcPro-Introducing-Final-V4.mp4`
- `CaterCalcPro-Recipe-Costing-Review-V5.mp4`
- `CaterCalcPro-Kitchen-Tablets-V8.mp4`

Application plates in these cuts still show the **pre-fix** header: `max-w-7xl` gutters, clipped Exec Chef, missing logout. No tropical-island Devtools in those remasters. No floating black circular control observed in sampled frames.

**Recommendation:** After this navigation fix is approved and deployed to the recording environment, **replace contaminated application plates** in the three remasters before final marketing approval. Do **not** auto-remaster in this task.

## Remaining risks

- Hosting/extension toolbars may still appear on some preview browsers — treat as environment, not product bugs.
- Content-width collapse thresholds may need tuning if many new primary items are added (follow the layout contract).
- Kitchen tablet intentional layouts remain separate; only AppShell routes gain the new header.

## Proposed selective commit list

1. `fix(ui): establish full-width responsive navigation and prevent layout regressions`
   - AppShell, Navigator, navigationConfig, useNavCollapse, tests, Playwright harness, CI, docs

**Do not include:** primary dirty tree WIP, marketing video binaries, Neon migrations, unrelated Yield/Enterprise work.

## Stop point

No commit, push, merge, or production deploy performed. Primary dirty working tree untouched. Awaiting product owner approval.
