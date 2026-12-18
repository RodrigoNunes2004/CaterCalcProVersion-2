# AI Recipe Generator — Implementation roadmap

## Completed (this delivery)

- [x] Remove stub placeholder generator
- [x] Zod schema + culinary validation + retry hint loop
- [x] Mock provider for CI; Gemini provider when key configured
- [x] Ingredient resolution with unpriced / ambiguous flags
- [x] Draft persistence (`ai_approval_status`, `ai_costing_status`)
- [x] Approve + regenerate-instructions endpoints
- [x] AI Recipe Studio UI upgrade
- [x] Recipe detail costing incomplete UX
- [x] Menu operational gate for unapproved AI drafts
- [x] Unit tests + docs

## Sequence — next PRs

1. **AI-10** — Integration tests with mocked storage; menu 400 on draft.
2. **AI-09** — Full review UI on recipe detail (approve, regen instructions, match editor).
3. **Purchasing epic** — Receive shopping list → stock (separate epic).
4. **AI-11+** — Budget-target generation feedback loop.
5. **Photography** — Upload/capture/AI image (see `docs/recipe-image-architecture.md`).

## GitHub issues (recommended)

Map 1:1 to epic AI-01…AI-17 from product brief.

## Acceptance criteria (P0)

- No persisted recipe contains `AI generated placeholder quantity`.
- No ingredient line uses uniform placeholder qty pattern passing validation.
- Instructions exceed minimum operational depth and staged structure.
- Unpriced ingredients → `ai_costing_status` ≠ complete; approval blocked.
- Unapproved AI recipes cannot be added to menus.