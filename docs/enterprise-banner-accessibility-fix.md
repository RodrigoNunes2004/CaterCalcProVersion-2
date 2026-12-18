# Enterprise Banner Accessibility Fix

**Status:** Implemented and verified (awaiting commit approval)  
**Proposed commit:** `fix(ui): improve Enterprise banner contrast and theme accessibility`  
**Worktree:** `D:\saasProjects\cater-calc\caterCalcPro-nav-redesign`  
**Also mirrored banner markup on primary** `caterCalcProVersion-2` `EnterprisePage.tsx` (banner block only)

## Confirmed root cause

The Enterprise Operations Hub hero used:

```text
bg-gradient-to-r from-orange-950/40 via-stone-900/60 to-background
```

with body copy styled as `text-muted-foreground`.

Against the mid-gradient stone region (approx. `#44403C`), muted zinc (`#71717A`) yields **~2.13:1**, below WCAG 2.2 AA **4.5:1** for normal text. Opacity on the gradient stops made the mid band darker while leaving muted grey unchanged, so the paragraph failed contrast especially in dark contexts and on the heavy grey mid-stop.

**Affected component:** `src/pages/EnterprisePage.tsx` hero block (`data-testid="enterprise-hub-banner"`).

Global navigation (`AppShell` / `Navigator`) was **not** modified for this fix.

## Previous vs corrected colours

| Role | Previous (approx.) | Light (new) | Dark (new) |
|------|--------------------|-------------|------------|
| Background | `orange-950/40` → `stone-900/60` → page bg | `#FFF4EC` → `#FFFFFF` | `#30231D` → `#18181B` |
| Heading | `text-foreground` | `#18181B` | `#FAFAFA` |
| Paragraph | `text-muted-foreground` | `#475569` | `#CBD5E1` |
| Badge bg / text | `orange-600/20` / `orange-400` | `#FCE3D4` / `#9A3412` | `#492C20` / `#FDBA91` |
| Border | `orange-600/30` | `#F1CDBB` | `#65402E` |
| Primary button | `orange-600` | `#C2410C` (hover `#9A3412`) | same |
| Brand accent | Ember Orange | `#F56A3F` (icon / focus ring) | `#F56A3F` |

Shared constants + contrast helpers: `src/lib/enterpriseBannerTheme.ts`.

## Measured contrast ratios (WCAG)

| Pair | Ratio | AA normal (4.5:1) |
|------|-------|-------------------|
| **Previous** muted `#71717A` on stone mid `#44403C` | **2.13:1** | Fail |
| Light paragraph `#475569` on `#FFF4EC` | 7.00:1 | Pass |
| Light paragraph on `#FFFFFF` | 7.58:1 | Pass |
| Light heading `#18181B` on `#FFF4EC` | 16.37:1 | Pass |
| Dark paragraph `#CBD5E1` on `#30231D` | 10.22:1 | Pass |
| Dark paragraph on `#18181B` | 11.93:1 | Pass |
| Dark heading `#FAFAFA` on `#30231D` | 14.54:1 | Pass |
| Badge light `#9A3412` on `#FCE3D4` | 5.94:1 | Pass |
| Badge dark `#FDBA91` on `#492C20` | 7.58:1 | Pass |
| Primary white on `#C2410C` | 5.18:1 | Pass |

Ratios measured against both gradient endpoints (lowest-contrast regions for body text). No reduced opacity on essential descriptive text.

## Behaviour preserved

- Enterprise Operations Hub badge  
- “Automated Kitchen Operating System” heading  
- Existing descriptive paragraph  
- Staff & Roles (RBAC) → `/team`  
- Enterprise Plan Details → `/billing`  
- Feature tabs, subscription/role gates, Enterprise business logic unchanged  

## Screenshots

| File | Description |
|------|-------------|
| `e2e/screenshots/enterprise-banner/before-dark-approx.png` | Approximate prior dark grey gradient + muted copy |
| `e2e/screenshots/enterprise-banner/light.png` | After — light theme |
| `e2e/screenshots/enterprise-banner/dark.png` | After — dark theme |
| `e2e/screenshots/enterprise-banner/light-mobile-390.png` | After — light @ 390px |
| `e2e/screenshots/enterprise-banner/dark-mobile-390.png` | After — dark @ 390px |
| `e2e/screenshots/enterprise-banner/light-desktop.png` | After — light @ 1280px |

Responsive Playwright coverage: 1920, 1440, 1280, 1024, 834, 768, 390, 320 — no horizontal overflow; heading, paragraph, and primary action visible.

## Verification results

| Check | Result |
|-------|--------|
| `pnpm run check` | Pass |
| `pnpm test` (146 tests, includes `enterpriseBannerTheme.test.ts`) | Pass |
| `pnpm run build` | Pass |
| `pnpm run verify:no-devtools` | Pass (`ok: true`) |
| Production bundle Devtools needle scan | Pass (no hits) |
| Navigation regression suite (`navigation-layout.spec.ts`) | Pass (16 tests) |
| Enterprise banner a11y suite (`enterprise-banner-a11y.spec.ts`) | Pass (10 tests) |
| Combined Playwright | **26 passed** |

## Navigation regression

Global header contract unchanged by this change. Suite confirmed full-width header, Exec Chef / theme / logout placement, tablet/mobile collapse, tools dropdown, logout harness, no unexpected Devtools orb.

## Read-only audit — other banners / prominent surfaces

Findings only (no redesign without approval):

| Area | Finding | Severity |
|------|---------|----------|
| **Enterprise hero (fixed)** | Muted on dark stone gradient | P0 — fixed |
| **TeamPage** Enterprise customization card | Soft `from-orange-600/10` + `text-muted-foreground` on light/transparent — likely OK on light; watch dark | Low / watch |
| **BillingPage** plan cards | Purple/indigo gradient cards (`from-purple-50/30`) — brand inconsistency vs Ember Orange; contrast of nested muted text should be spot-checked in dark | Medium (brand + a11y spot-check) |
| **HomePage / Dashboard** | Standard `text-muted-foreground` on `bg-background` / cards — generally OK if tokens meet AA; purple CTA gradient is brand drift | Low |
| **LandingPage** | Dark marketing overlays intentional; purple Pro CTA gradients | Out of product shell; separate brand pass |
| **Analytics / Inventory / Cost Calculator** | No equivalent heavy stone hero gradient found; mostly token-based muted on surface | No P0 twin of Enterprise banner |
| **RegisterPage** | Forced `dark` + `from-stone-900` auth shell — ensure form labels meet AA | Medium (auth UX) |

**Do not** expand this fix into those pages without explicit approval.

## Permanent UI quality expectation (product owner)

Future UI work should treat the following as mandatory, not optional after CI:

- Light + dark theme verification  
- Text contrast (WCAG 2.2 AA) against real rendered backgrounds / gradient lows  
- Desktop, tablet, and mobile responsive checks  
- Global navigation regression  
- Before/after screenshots  
- No developer overlays  
- No clipped interactive controls  
- Existing functionality preserved  

Passing TypeScript + unit tests alone is insufficient for UI release readiness.

## Selective commit proposal

```text
fix(ui): improve Enterprise banner contrast and theme accessibility
```

Suggested paths (nav worktree):

- `src/pages/EnterprisePage.tsx` (banner block only)  
- `src/lib/enterpriseBannerTheme.ts`  
- `src/lib/enterpriseBannerTheme.test.ts`  
- `e2e/enterprise-banner-a11y.spec.ts`  
- `e2e/fixtures/enterprise-banner-a11y.html`  
- `e2e/fixtures/enterprise-banner-before.html`  
- `e2e/screenshots/enterprise-banner/*`  
- `playwright.config.ts` (`testMatch` includes banner suite)  
- `docs/enterprise-banner-accessibility-fix.md`  

Primary tree may include the same `EnterprisePage.tsx` banner hunk only if committing there; leave unrelated dirty files unstaged.

**Not included:** marketing videos, navigation layout changes, auth/billing logic, migrations, PR #5 merge, production deploy.

## Stop

Implementation, verification, and this report are complete. **No commit or push** until approved.
