# Landing page bootstrap and preview QA

**Branch / worktree:** `D:\saasProjects\ccp-ci-ts` @ `c13f857` + uncommitted bootstrap fix  
**PR:** #5 (`fix/p0-recipe-costing-pr`)  
**Baseline CI:** GitHub Actions run `47752903875` — success (127 tests at push; local suite now **132** with bootstrap regressions)  
**Preview (pre-fix):** https://cater-calc-pro-version-2-git-fix-p0-rec-2d121a-rodrigonunes2004.vercel.app  
**Date:** 2026-12-07  

**Status:** Application defect confirmed and corrected in the isolated worktree. **Not committed / not pushed** — awaiting explicit approval.

---

## 1. Reproduction evidence

### Vercel preview (unauthenticated, current deployed `c13f857`)

| Check | Result |
| --- | --- |
| Direct `/` | Orange auth-bootstrap spinner on blank white page |
| Spinner duration | Resolved after **~16.2 s** to marketing landing (`h1`: “The Secret Ingredient…”) |
| Cold vs warm | Delay consistent with Neon/`initStorage` cold path behind `/api/auth/me` |
| `/login` | Loads without waiting on full storage bootstrap |
| Automated browser | Same spinner behaviour (not automation-only) |
| React Query Devtools launcher | Absent on preview (production bundle) |

Screenshots:

- `docs/landing-qa-screenshots/00-vercel-preview-before-spinner.png` — stuck spinner
- `docs/landing-qa-screenshots/00b-vercel-preview-resolved-after-16s.png` — landing after ~16s

### Local production-build / fixed worktree (`pnpm run dev` on `:4177`, PGLite)

| Check | Result |
| --- | --- |
| Direct `/` (no token) | Landing renders immediately; `hasSpinner=false` |
| `/login` | Login form OK |
| Hard refresh `/` | Landing remains immediate |
| Protected `/recipes` while logged out | Redirect to `/` (no auth bypass) |
| Desktop / mobile 390 / tablet 1024×768 | Layouts render |

Screenshots:

- `01-local-landing-after-fix-desktop.png`
- `02-billing-starter-after-login.png`
- `03-dashboard-enterprise-home.png`
- `04-ai-studio-cream-mustard-result.png`
- `05-recipes-library.png`
- `06-dashboard-mobile-390.png`
- `07-enterprise-tablet-landscape.png`

### Network / console (preview `/`)

- Public `/` waits on client auth bootstrap → `GET /api/auth/me`.
- On Vercel, `getApiRouter()` historically **awaited `initStorage()`** before serving auth routes, so cold Neon DDL delayed `/auth/me`.
- No separate JS exception was required to reproduce the spinner; the UI simply remained in `isLoading`.
- After warm completion, `/auth/me` returns and landing paints (~16s cold).

### Comparison

- Issue is **not** “Vercel Deployment Protection only”: login/public assets load; the gate is application bootstrap.
- Issue is **not** introduced solely by TypeScript recovery: spinner gate predates recovery (`LandingOrHome` waited on `isLoading` for all visitors; API storage await affected `/auth/me`).
- Local fixed tree shows immediate public landing; deployed preview still exhibits the delay until this fix is shipped.

---

## 2. Confirmed root cause

Two cooperating defects:

### A. Frontend — public `/` blocked on auth loading

**File:** `src/components/LandingOrHome.tsx` (extracted from `src/App.tsx`)  
**Function:** `LandingOrHome`

Previously (inline in `App.tsx`), `/` rendered the orange spinner whenever `useAuth().isLoading` was true — including anonymous visitors with **no** client token. That forces every public hit to wait for `/api/auth/me` to finish.

### B. Backend (Vercel) — `/api/auth/me` waited on storage init

**Files:** `api/index.ts`, `server/lib/apiBootstrap.ts`  
**Functions:** `getApiRouter`, `getLightweightAuthRouter`, `isStorageIndependentApiPath`

`getApiRouter()` always `await initStorage()` before mounting routes. JWT/cookie `/auth/me` does not need DB/DDL, but cold Neon ensure/DDL delayed the response that cleared `isLoading`.

### Resolution conditions (before fix)

Spinner clears only when `AuthContext.refreshUser` finishes (`isLoading → false`), which required `/api/auth/me` to return — often after storage init on preview.

### Not root causes (ruled out)

- Missing marketing videos / lazy asset failure as the spinner source
- React Query Devtools in production (excluded; scan passes)
- Subscription guards on public `/` (subscription only after auth)
- Deployment Protection blocking the HTML shell

---

## 3. Correction (smallest change)

| Change | Purpose |
| --- | --- |
| `LandingOrHome` shows spinner only when `isLoading && getAuthToken()` | Anonymous users see landing immediately |
| `AUTH_ME_TIMEOUT_MS = 8000` + `AbortController` in `AuthContext.refreshUser` | Bound session restore; avoid indefinite spin if `/auth/me` hangs |
| Lightweight router mounts **only** `/auth/me` (`handleAuthMe`) + `/health*` without `initStorage()` | Preview session probe no longer waits on Neon cold DDL; login/register stay behind storage |
| Transient `/auth/me` abort/timeout does not clear client token | Avoids logging out a still-valid session on cold-start blips |
| Regression tests + vitest include for `src/components/**/*.test.ts` | Lock public bootstrap behaviour |

**Preserved:** landing design, branding, pricing, demo CTA, marketing videos, login/register, dark mode, protected-route auth/RBAC/plan gates.

**Not weakened:** `ProtectedRoute` still requires `user`; APIs still enforce auth/plan server-side.

---

## 4. Public route verification (post-fix, local)

| Route | Unauthenticated | Notes |
| --- | --- | --- |
| `/` | Landing immediate | No spinner without token |
| `/landing` | Landing | Unchanged |
| `/login` | Form OK | |
| `/register` | Available | |
| `/recipes`, `/ai-studio`, `/enterprise` | Redirect `/` | No bypass |

Failed/slow session: without a token, landing does not wait. With a stale token, spinner is allowed only while restoring; abort at 8s clears loading.

---

## 5. Protected route / auth regression

| Check | Result |
| --- | --- |
| Unauthenticated `/api/recipes` | **401** |
| Starter → `/ai-studio` | Redirect `billing?requiredPlan=ai` |
| Starter → `POST /api/ai/generate-recipe` | **403** |
| Enterprise fixture → home / AI Studio / Enterprise | Accessible |
| Org isolation | Fixture rejects foreign `organizationId` (existing guard) |
| Logout (clear token + navigate `/`) | Public landing restored |
| Hosted multimodal without durable Blob | Image mode without valid stored image fails closed (404); text_only mock works; no paid Gemini used |

Synthetic account: `dev@example.com` / `dev123` on local PGLite with `ALLOW_DEV_FIXTURES=true` (not enabled on Vercel).

---

## 6. Authenticated browser QA (local PGLite `:4177`)

### Dashboard

- Login OK → starter redirected to billing (`requiredPlan=pro`).
- After `POST /api/dev/fixtures/plan` `{ planTier: "enterprise" }`, home dashboard renders (Enterprise badge, nav, events, AI Studio CTA).
- Session persisted via `catercalc_token`.
- Logout restored public landing.

### Recipe library

- Manual recipe create API: `Manual Costing Chicken Pie` (201).
- Scale `POST /recipes/:id/calculate` `{ targetServings: 25 }` → `costingComplete=true`, `knownSubtotal=64.38`, `costPerServing=2.58`.
- UI `/recipes` lists AI Cream Mustard Chicken drafts + library chrome (`New Recipe`, search).

### AI Recipe Studio (mock provider)

- Text-only **Cream Mustard Chicken** generation (API 201 + UI “Generate professional draft”).
- Ingredient matching UI with draft_unmatched lines; incomplete costing banner (“Known ingredient subtotal : $0.00”, unpriced lines counted separately — not treated as zero).
- Culinary instructions present (mise en place → service/holding) with food-safety checkpoints.
- Instruction edit + regenerate controls visible; approval disabled until ingredient + culinary review (safeguards intact).
- Image attachment controls visible; hosted multimodal remains disabled without durable storage / valid image refs.

### Enterprise

- `/enterprise` loads Automated Kitchen Operating System hub.
- Tabs: AI Invoice Scanner, Auto Purchase Orders, Live POS Depletion, Accounting Direct Sync.
- Inventory API returned `[]` on fresh PGLite (no regression in mapping code path; UI inventory nav present). No TypeScript inventory mapping regression from this fix.

### Responsive

- Desktop: landing + app shell OK.
- Mobile portrait 390×844: home/quick nav OK.
- Tablet landscape 1024×768: enterprise header/nav OK.
- Physical camera verification: **not claimed** (browser emulation only).

---

## 7. Error handling / resilience notes

| Scenario | Behaviour after fix |
| --- | --- |
| No token + slow `/auth/me` | Landing still renders; auth finishes in background |
| Token + hung `/auth/me` | Spinner at most ~8s then clears unauthenticated |
| Unavailable backend for public `/` | Landing not gated on storage; auth probe fails soft |
| Protected routes | Still show spinner while `isLoading`, then redirect if no user |
| Infinite retries | Not introduced |

---

## 8. Automated tests / build

| Command | Result |
| --- | --- |
| `pnpm run check` | 0 TypeScript errors |
| `pnpm test` | **133** passed (24 files) — was 127 at CI push; +6 bootstrap regressions (incl. transient-timeout token retention) |
| `pnpm run build` | Pass |
| `node scripts/verify-prod-bundle-no-devtools.mjs` | Pass (`ok: true`) |
| Focused re-run `apiBootstrap` + `LandingOrHome` | 5/5 pass |
| CI workflow (`.github/workflows`) | Unchanged |

New tests:

- `server/lib/apiBootstrap.test.ts`
- `src/components/LandingOrHome.test.ts`

---

## 9. Remaining blockers

1. **This fix is uncommitted** — preview still shows ~16s spinner until merge/deploy.
2. **Do not run Neon migrations** in this task; production data untouched.
3. **Yield migration sequencing:** PR tree has `0000`–`0003`, then `0005_ai_recipe_draft_ingredients`, `0006_recipe_images`. Primary WIP holds `drizzle/0004_yield_batches.sql`. Merging Yield later must insert/reconcile `0004` between `0003` and `0005` **or** renumber Yield after `0006` with an explicit plan — do not renumber applied `0005`/`0006` casually.
4. **Hosted multimodal / Vercel Blob** — still out of scope; keep disabled.
5. **Phase D.5 / E** — not started.
6. Primary dirty tree `D:\saasProjects\cater-calc\caterCalcProVersion-2` preserved (Yield/Enterprise/marketing WIP untouched).

---

## 10. Proposed selective commit list

Proposed message:

```text
fix(app): prevent public landing page bootstrap from blocking rendering
```

Include only:

| Path | Action |
| --- | --- |
| `src/components/LandingOrHome.tsx` | add |
| `src/components/LandingOrHome.test.ts` | add |
| `src/App.tsx` | modify (use `LandingOrHome`) |
| `src/contexts/AuthContext.tsx` | modify (8s abort) |
| `server/lib/apiBootstrap.ts` | add |
| `server/lib/apiBootstrap.test.ts` | add |
| `api/index.ts` | modify (lightweight auth/health path) |
| `vitest.config.ts` | modify (include component tests) |
| `docs/landing-page-bootstrap-and-preview-qa.md` | add |
| `docs/landing-qa-screenshots/*` | add (evidence) |

**Exclude:** primary-tree WIP, `.env`, secrets, Yield `0004`, Blob/multimodal enablement, unrelated Enterprise/inventory/marketing edits.

---

## 11. Approval gate

Ready for review. **Do not commit, push, merge, or deploy** until explicitly approved.
