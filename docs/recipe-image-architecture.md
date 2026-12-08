# Recipe image architecture — storage, metadata, photography

**Status:** Phase D.1/D.2 storage + Phase D.3/D.4 analysis hooks implemented (2026-12-07) — local/mock storage; Vercel Blob not enabled; live vision unpaid/unverified  
**Constraint:** Do not store large base64 in PostgreSQL. Do not select a new paid storage provider without approval.

---

## Current state

| Area | Finding |
|------|---------|
| Schema | `recipes.recipeImageUrl`, `recipeImageSource`, `recipeImagePrompt`, `recipeImageGeneratedAt` exist; **not wired** in AI Studio |
| Upload | No org-scoped recipe/reference image upload API found |
| Processing | No EXIF strip / thumbnail / MIME verification pipeline for recipe media |
| Blob | No Vercel Blob (or equivalent) recipe-media usage verified in app code |
| Distinction | Temporary AI visual references vs permanent recipe photos **not modelled** |

---

## Proposed separation of concerns

### 1. Temporary AI visual references

- Bound to generation session / draft, not automatically to saved recipe.
- Purpose: inspiration / extract / recognise / plating modes.
- Retention: short-lived (e.g. session + N days) then orphan cleanup.
- **Must not** auto-promote to permanent recipe photography.

### 2. Permanent recipe photographs

- Bound to `recipeId` + `organizationId`.
- Optional for all recipes (manual and AI).
- Categories: cover, mise en place, preparation, cooking, portioning, plating, buffet, finished dish.
- Sources: upload, camera, paste, (future) AI concept — labelled distinctly.
- Explicit **Save as recipe photo** when promoting from a visual reference.

---

## Suggested metadata fields

Align with existing org-ownership patterns (`organizationId`, `createdBy`, timestamps):

| Field | Notes |
|-------|--------|
| `id` | UUID |
| `organizationId` | Tenant isolation |
| `recipeId` | Nullable until associated |
| `draftId` / `generationSessionId` | For temporary refs |
| `storageKey` | Object-storage key (not public URL alone) |
| `mimeType`, `sizeBytes`, `width`, `height` | After processing |
| `source` | `upload` \| `camera` \| `clipboard` \| `ai_concept` |
| `purpose` | `visual_reference` \| `recipe_photo` |
| `category` | Cover / mise / prep / … |
| `caption`, `altText` | Optional |
| `isPrimary`, `sortOrder` | Cover + gallery order |
| `createdBy`, `createdAt`, `updatedAt` | Audit |

**Do not execute migrations in this audit stage.** Prepare Drizzle migration drafts only after approval.

---

## Processing pipeline (proposed)

1. Authenticated upload (prefer direct-to-storage with signed URL if body limits require it; else server-mediated with Vercel limit awareness).
2. Server validation: MIME + magic bytes, size ≤ 10 MB, dimension/decode caps.
3. Orientation correction; strip EXIF/GPS; compress; generate thumbnail.
4. Write object storage under org-scoped key; write Postgres metadata.
5. Serve via authenticated / signed retrieval only (no cross-org access).

### Suggested limits (evaluation)

- Max **5** images per generation request  
- Max **10 MB** per original  
- JPEG, PNG, WebP  
- Resize large images for AI processing resolution  
- HEIC/HEIF: Gemini 4 Hydrogen docs list HEIC/HEIF as supported for **model input**; still prefer server-side convert-to-JPEG/WebP for storage/thumbnails if browser decode is unreliable — document iPhone guidance either way  


### Quotas & cleanup

- Rate limits and org storage quotas  
- Orphan cleanup (failed uploads, expired draft refs)  
- Deletion cascade: recipe delete → photos; draft abandon → refs  

---

## Storage options

| Option | Notes |
|--------|--------|
| **Existing object storage** (if any in infra) | Prefer reuse; audit first |
| **Vercel Blob** | Common on Vercel; evaluate cost, ACL, body limits — **approval required** before new paid provider |
| PostgreSQL BYTEA / base64 | **Rejected** for originals |

Cost considerations: originals + thumbnails × orgs × retention; draft refs should expire to control spend.

---

## UI touchpoints (proposed)

- `RecipeForm`, `RecipeDetailView`, `RecipeCard`, `RecipeManager`
- AI Studio draft review + Visual References
- Kitchen tablet recipe views  

Photography must remain optional; upload/delete **must not** change costing, inventory qty, or approval status.

---

## Security checklist

- [ ] Org ownership on every row and key prefix  
- [ ] AuthZ on upload and GET  
- [ ] Cross-org access tests fail closed  
- [ ] No secrets in AI payloads  
- [ ] Untrusted image content (OCR injection)  

See also: [mobile-camera-integration-plan.md](./mobile-camera-integration-plan.md)  
