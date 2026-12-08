# Phase D.4 — Recipe screenshot / print / handwriting extraction

## Status

Implemented with **mocked deterministic extraction**. Live Gemini OCR/vision of real handwriting/screenshots is **not** verified without an authorised paid provider test.

## Flow

1. Chef selects **Extract an existing recipe** and uploads one or more consecutive page images (max 5).
2. `POST /api/ai/generate-recipe` with `generationMode: "recipe_extraction"` and `extractionReviewOnly: true`.
3. Studio shows editable **Extraction review**: name, original yield, ingredients, instructions, unreadable sections, warnings.
4. Chef confirms original servings and corrections.
5. `POST /api/ai/confirm-extraction` converts to a normal AI draft (Phase B/C costing + review gates).

## Preserved separately

`extractedSourceContent` stores readable source fields separately from AI culinary stages and inferred completions. Missing quantities, ambiguous units, unreadable handwriting, missing yield, and cross-page conflicts are flagged — not silently invented.

## Scaling rule

Do not scale until `confirmedOriginalServings` (or confirmed extraction original servings) is set.

## Uncertainty categories

Prefer `readable` / `uncertain` / `unreadable` and human-readable `reviewWarnings` over confidence percentages.

## Integration

Confirmed drafts reuse ingredient resolution, measurement-aware costing, culinary instructions, safety verification, and approval enforcement. No automatic inventory creation or quantity mutation.

## Files

- Extraction schema in `aiRecipeSchema.ts`
- Mock extraction in `mockAiRecipeProvider.ts`
- Review UI in `AIStudioPage.tsx`
- Confirm route `POST /api/ai/confirm-extraction`
