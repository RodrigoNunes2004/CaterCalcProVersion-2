# Phase D.3 — Multimodal AI recipe generation

## Status

Implemented with **deterministic mock provider verification**. Live Gemini image understanding is **not** claimed verified (no paid provider calls in this phase).

## Authenticated browser blocker

`POST /api/dev/fixtures/plan` remains the authorised isolated fixture. It requires:

- `ALLOW_DEV_FIXTURES=true`
- Non-production `NODE_ENV`
- Non-production Vercel env
- Non-real `DATABASE_URL` (PGLite / isolated only)

Body accepts `planTier`: `starter` | `pro` | `ai` | `enterprise` for the **authenticated** organisation only. Does not call Stripe or mutate production billing.

## Provider contract (docs-verified, unpaid)

| Item | Value |
|------|--------|
| Default model | `GEMINI_RECIPE_MODEL` or `gemini-4-hydrogen` |
| Image transport | `inlineData: { mimeType, data: base64 }` (same pattern as supplier OCR) |
| Supported MIME | `image/jpeg`, `image/png`, `image/webp` |
| Structured output | Prompted JSON + Zod `aiRecipeModelOutputSchema` |
| Timeout | `AI_RECIPE_PROVIDER_TIMEOUT_MS` (default 90s) |

If a future configured model lacks multimodal support, stop and propose a compatible alternative before replacing the provider abstraction.

## Generation modes

- `text_only` — brief only; attached images are retained client-side but not analysed
- `dish_inspiration` — finished-dish photograph → inspired catering recipe
- `recipe_extraction` — screenshot / print / handwriting → extraction review then draft
- `available_ingredients` — pantry photograph → suggested recipes; no inventory mutation
- `plating_reference` — plating guidance; garnish proposals require explicit review

## Request architecture

Validated by `aiRecipeGenerateRequestSchema`:

- Text brief fields (existing)
- `imageReferences[{ imageId, caption? }]` — authorised UUIDs only
- `generationMode`, `imagePurpose`, `extractionReviewOnly`, `confirmedExtraction`, `confirmedOriginalServings`

Server resolves bytes via Phase D.1 storage with org ownership, expiry, MIME, count and payload limits. Remote URLs rejected.

## Security

- Cross-org image access denied
- Image contents treated as untrusted (prompt-injection resistant system prompt)
- No storage credentials or private URLs sent to clients beyond auth content routes
- Encoded image data not logged
- Multimodal Gemini failures **do not** silently fall back to fabricated mock recipes

## Costing / approval

All drafts still pass Phase B resolution, Phase A/A.1 costing, Phase C culinary + safety review, and server-side approval. Image attachment alone never approves a recipe or changes inventory.

Butter check: 180 g @ NZ$7.20/kg → NZ$1.296 before currency rounding.

## Estimated provider cost (official public pricing; verify before production)

Use current Google AI / Gemini published multimodal token and image pricing for the configured model. Exact cents-per-request vary by image resolution and output tokens — track usage via existing AI plan rate limits; do not change Stripe products in this phase.

## Files

- `server/services/aiRecipeGeneration/aiRecipeSchema.ts`
- `server/services/aiRecipeGeneration/resolveGenerationImages.ts`
- `server/services/aiRecipeGeneration/mockAiRecipeProvider.ts`
- `server/services/aiRecipeGeneration/geminiAiRecipeProvider.ts`
- `server/services/aiRecipeGeneration/generateAiRecipeService.ts`
- `server/services/aiRecipeGeneration/culinarySystemPrompt.ts`
- `server/routes/ai.ts`
- `src/pages/AIStudioPage.tsx`
