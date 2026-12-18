# Global navigation layout contract

**Status:** Binding for authenticated application chrome  
**Applies to:** `AppShell` + `Navigator`  
**Branch introduced:** `fix/p0-global-nav-redesign`

## Purpose

Prevent recurring header regressions (clipped account controls, missing logout, boxed max-width header, hidden overflow) after unrelated feature work.

## Architecture

The authenticated header is a **full-viewport-width** sticky bar with three stable sections:

| Section | Contents | Flex behaviour |
|---------|----------|----------------|
| **LEFT** (`data-testid="nav-brand"`) | Official CaterCalcPro logo; full mark + tagline from `sm` up; icon-only on very small screens | `shrink-0` |
| **CENTRE** (`data-testid="nav-primary"`) | Recipes, Menus, Events, Inventory, Prep Lists, Tools dropdown, optional More | `flex-1`, may progressive-collapse |
| **RIGHT** (`data-testid="nav-account"`) | Staff, plan badge, role control, theme toggle, **logout** | `shrink-0` — never clipped by centre nav |

Page bodies may continue to use `max-w-7xl` (or similar). **The header must not.**

## Forbidden patterns

Do not reintroduce on the authenticated header:

- `max-w-7xl` / `max-w-*` / `container` wrapping the header row
- `overflow-x-auto` with hidden scrollbars as the primary overflow strategy
- `max-w-[85px] truncate` (or similar) that clips the role control chrome
- Removing logout from any supported viewport without an equally accessible replacement
- Absolute positioning that places account controls outside the header box
- Floating developer utilities (React Query Devtools, preview toolbars wired into app code)

## Responsive behaviour

### Content-width collapse (desktop strip)

`useNavCollapse` measures the **centre slot** width and applies:

| Mode | Centre slot | Visible primary | Overflow |
|------|-------------|-----------------|----------|
| `full` | ≥ 780px | All five primary items | — |
| `collapseLow` | 640–779px | High + medium | Prep Lists → More |
| `collapseMedium` | 520–639px | High only | Inventory + Prep Lists → More |
| `sheet` | &lt; 520px (measurement) | N/A in practice | CSS `lg` sheet path |

### Viewport CSS modes

| Viewport | UI |
|----------|----|
| `lg+` (≥1024px) | Desktop three-section strip |
| `&lt; lg` | Compact top: plan, theme, **logout**, hamburger sheet with full nav |
| `&lt; sm` | Additional fixed bottom quick bar (Prep / Stock / Scan / Menu) |

Logout must remain reachable without horizontal scrolling at every supported width.

## Navigation groups

- **Primary:** Recipes, Menus, Events, Inventory, Prep Lists (`src/lib/navigationConfig.ts`)
- **Tools dropdown:** Enterprise, AI Studio, Analytics, Banquet Scaler, Unit Converter, Supplier Pricing, Driver Runs
- **Organization:** Staff (`/team`), Billing (plan badge + sheet link)

Route-level plan gates (`RequirePlan`) remain authoritative. Do not hide authorised nav items solely to “make room”; use More / sheet collapse instead.

## Role and subscription

- Role short labels come from `kitchenRoles.ts` (e.g. Exec Chef, Sous Chef).
- Role control must remain fully visible (no aggressive text truncation that clips the button).
- Plan badge remains a billing entry point for all signed-in users.

## Adding a new navigation item

1. Add the item to `PRIMARY_NAV_ITEMS` or `SECONDARY_TOOLS` in `navigationConfig.ts` with an explicit `priority`.
2. Prefer Tools / More over lengthening the always-visible primary strip.
3. Run `pnpm run test:nav` and the browser verification matrix below.
4. Update screenshots under `e2e/screenshots/` if layout intentionally changes.
5. Do not add items only inside a page-local header duplicate.

## Browser verification matrix

Required before merging header changes:

- Widths: 1920, 1820, 1600, 1440, 1366, 1280, 1024, 834, 768, 430, 390, 375, 320
- Zoom: 100%, 125%, 150%
- Themes: light and dark
- Tablet landscape / portrait; mobile portrait
- Long role labels via role preview
- Representative plans: Starter / Pro / AI (Enterprise badge where applicable)
- Roles: Owner (Exec Chef), Sous Chef, Prep Cook, Bar Staff, Receiving

Automated coverage: `pnpm run test:nav` (Playwright + isolated harness, no production credentials).

## Visual regression

Stable full-header screenshots (no timestamps / live KPI animations in frame):

- `e2e/screenshots/desktop-1920.png`
- `e2e/screenshots/tablet-1024.png`
- `e2e/screenshots/tablet-768.png`
- `e2e/screenshots/mobile-390.png`

Compare bounding boxes of interactive controls — do not rely on `visible` alone.

## CI

`pnpm run test:nav` runs in GitHub Actions after unit tests. Do not weaken Devtools or TypeScript gates to land navigation changes.
