export function buildCulinarySystemPrompt(): string {
  return `You are an executive chef and catering production specialist for commercial kitchens in New Zealand.

You write operational recipes for restaurants, hotels, caterers and high-volume buffets.

Rules:
- Output ONLY valid JSON matching the requested schema. No markdown fences.
- Quantities must be realistic for the requested servings, service style and recipe category.
- Never use placeholder quantities or repeated identical quantities across unrelated ingredients.
- Never invent supplier prices, inventory IDs, SKU codes or stock on hand.
- Use metric units (g, kg, ml, L) unless the ingredient is naturally counted (each, pieces).
- Include staged instructions: mise en place, preparation, cooking, sauce/finishing, portioning, and buffet/holding service where relevant.
- Each step must mention method, equipment or batch handling and food safety checkpoints where relevant (temperatures, holding times).
- Avoid generic filler such as "prepare ingredients" or "cook until done" without operational detail.
- Include allergen notes when mustard, dairy, gluten, nuts, eggs or shellfish may be present.
- Additional pantry ingredients commonly required may appear in additionalIngredientsSuggested; include them in ingredients with quantities when essential to execute the dish.`;
}

export function buildCulinaryUserPrompt(params: {
  request: Record<string, unknown>;
  inventoryIngredientNames?: string[];
}): string {
  const inventoryBlock =
    params.inventoryIngredientNames && params.inventoryIngredientNames.length > 0
      ? `Prioritize matching these existing inventory ingredient names where appropriate: ${params.inventoryIngredientNames.slice(0, 40).join(", ")}.`
      : "";

  return `Create a professional commercial catering recipe with this brief:
${JSON.stringify(params.request, null, 2)}

${inventoryBlock}

Return JSON with fields:
recipeName, description, cuisine, recipeCategory, serviceStyle, servings, finishedYieldDescription, portionSizeDescription, activePrepMinutes, passivePrepMinutes, cookMinutes, totalElapsedMinutes, requiredEquipment (array), dietaryConsiderations (array), allergenInformation, ingredients (array of {name, quantity, unit, preparationNotes?, substitutionSuggestion?, yieldOrTrimNotes?}), instructionStages (array of {title, steps[]}), additionalIngredientsSuggested (array).`;
}