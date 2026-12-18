# Phase D.1 — Secure image storage

**Date:** 2026-12-07  
**Branch:** `fix/p0-recipe-costing-pr`  
**Status:** Implemented locally (not committed; Neon migrations not executed)

---

## Storage decision

| Option | Outcome |
|--------|---------|
| Existing recipe Blob/S3 | **Not present** in app code |
| Vercel Blob | **Not introduced** — paid provider requires separate approval |
| Local filesystem | **Used for development** (`.recipe-image-storage/`, gitignored) |
| In-memory adapter | **Used for tests** (`RECIPE_IMAGE_STORAGE=memory`) |

Abstraction: `ImageObjectStorage` (`putObject` / `getObject` / `deleteObject` / `exists`).

Retrieval is **authenticated** via `/api/recipe-images/:id/content` — no unrestricted public URLs.

## Data model

Table `recipe_images` in `shared/schema.ts`.

Prepared SQL: `drizzle/0006_recipe_images.sql` (**not applied to Neon**).

Metadata only in Postgres; bytes in object storage.

Distinguishes:

- `purpose`: `visual_reference` | `recipe_photo`
- `source`: `upload` | `camera` | `clipboard` | `ai_concept`
- `analysisIntent`: dish inspiration / extraction / ingredients / plating / unspecified
- `analysisStatus`: defaults to `not_analysed` (D.3 not implemented)

## Validation & processing

- Magic-byte detection for JPEG/PNG/WebP
- MIME vs signature check
- 10 MB max, dimension + decoded pixel caps
- HEIC rejected with conversion guidance
- JPEG APP/EXIF strip (GPS removal)
- Thumbnail key written (same bytes until sharp approved/added)
- Org quota + per-org upload rate limit
- Draft visual refs expire (`expiresAt`, cleanup endpoint)

## API

| Method | Path |
|--------|------|
| POST | `/api/recipe-images/upload` (raw binary body + headers) |
| GET | `/api/recipe-images/draft/:draftId` |
| GET | `/api/recipe-images/:id` |
| GET | `/api/recipe-images/:id/content` |
| GET | `/api/recipe-images/:id/thumbnail` |
| PATCH | `/api/recipe-images/:id` |
| DELETE | `/api/recipe-images/:id` |
| POST | `/api/recipe-images/cleanup-expired` |

Auth: `authMiddleware` + `requireBillingAccess`. **Not** AI-plan gated (photography is standard recipe capability).

Upload transport: raw binary (not multipart) to respect serverless body limits — client sends `ArrayBuffer` with `Content-Type: image/*` and `X-*` metadata headers. App limit 10 MB; Express raw limit 12 MB for clear 413/validation errors.

## Side-effect guarantees

Uploading/deleting images does **not** mutate inventory, prices, costing, or approval.

## Files

- `server/services/recipeImages/*`
- `server/routes/recipeImages.ts`
- `shared/schema.ts` (`recipeImages`)
- `drizzle/0006_recipe_images.sql`
- `server/routes/index.ts`
