# Phase C — Professional culinary instructions & chef review

**Date:** 2026-12-07  
**Branch:** `fix/p0-recipe-costing-pr`  
**Status:** Implemented (not committed)

---

## Improvements

### Provider schema & prompt

- Stages support optional `estimatedDurationMinutes`, `equipment`, `temperatureC`, `batchNotes`, `qualityChecks`, `foodSafetyCheckpoints`.
- Output adds `allergenCertainty` (confirmed vs possible/unverified), `foodSafetyNotes`, `aiAssumptions`.
- System prompt requires commercial stages (mise → storage/holding as applicable), equipment consistency with `availableEquipment`, and forbids automatic food-safety / allergen-free claims.

### Mock provider

Deterministic mock now emits multi-stage operational instructions (mise, prep, cooking, sauce, buffet holding, cooling/storage) suitable for CI.

### Persistence

- Flattened markdown still stored in `recipes.instructions`.
- Structured stages stored in `ai_prompt.instructionStages` (+ modelMetadata).
- Culinary review state: `ai_prompt.culinaryReview` (`pending` | `completed`, safety verification timestamp).

### Studio review UI (`AIStudioPage.tsx`)

- Displays prep/cook times, equipment, staged instructions, temperatures, AI safety notes, allergens, assumptions.
- Editable instructions with **Save**.
- **Regenerate instructions** (independent of ingredients/costing).
- Shows proposed ingredient changes from regen without applying them.
- Culinary review checkbox + mark complete (requires safety verification).

### Regeneration guarantees

`regenerateRecipeInstructions`:

- Updates instructions / times / stages only.
- Preserves `ingredientResolution` lines, recipe ingredient rows, pricing and costing.
- Detects model ingredient diffs → `proposedIngredientChanges` for chef review.
- Resets culinary review to pending; resets approval to draft.

### Approval workflow

Server-side `approveAiRecipeDraft` now requires:

1. No unresolved draft / needs_review / missing_price / incompatible_units lines  
2. All lines priced (or explicit zero)  
3. Culinary review completed + safety verified  
4. Existing instruction length + `verifyRecipeCostingIntegrity`  

Workflow statuses: `ai_draft` → `ingredient_review_required` → `culinary_review_required` → `costing_incomplete` → `ready_for_approval` → `approved`.

Material instruction edits reset culinary review and approval to draft.

### Phase D compatibility (not implemented)

`ai_prompt.phaseDReady` now records `multimodalImplemented: true` and `recipeExtractionImplemented: true` after Phase D.3/D.4 (mock-verified). Paid vision calls still require separate approval.

### Files

- `server/services/aiRecipeGeneration/aiRecipeSchema.ts`
- `server/services/aiRecipeGeneration/culinarySystemPrompt.ts`
- `server/services/aiRecipeGeneration/validateAiRecipe.ts`
- `server/services/aiRecipeGeneration/mockAiRecipeProvider.ts`
- `server/services/aiRecipeGeneration/regenerateInstructions.ts`
- `server/services/aiRecipeGeneration/generateAiRecipeService.ts`
- `server/routes/ai.ts`
- `src/pages/AIStudioPage.tsx`
