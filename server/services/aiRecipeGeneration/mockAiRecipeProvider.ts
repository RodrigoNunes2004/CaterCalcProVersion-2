import type { AiRecipeGenerateRequest } from "./aiRecipeSchema.js";
import type { AiRecipeModelOutput } from "./aiRecipeSchema.js";

/** Deterministic provider for CI and local development without GEMINI_API_KEY. */
export function generateMockAiRecipe(request: AiRecipeGenerateRequest): AiRecipeModelOutput {
  const servings = request.guestCount || 30;
  const name =
    request.recipeName?.trim() ||
    `${request.cuisineType} ${request.serviceStyle} ${request.recipeCategory}`;

  return {
    recipeName: name.includes("Special") ? "Rosemary & Dijon Roasted Chicken" : name,
    description: `Illustrative ${request.cuisineType} ${request.recipeCategory} for ${request.serviceStyle} service. ${request.recipeDescription || ""}`.trim(),
    cuisine: request.cuisineType,
    recipeCategory: request.recipeCategory,
    serviceStyle: request.serviceStyle,
    servings,
    finishedYieldDescription: `${servings} plated buffet portions with sauce and onions.`,
    portionSizeDescription: "Approximately 200 g cooked protein per guest.",
    activePrepMinutes: 25,
    passivePrepMinutes: 30,
    cookMinutes: 45,
    totalElapsedMinutes: 100,
    requiredEquipment: request.availableEquipment?.length
      ? request.availableEquipment
      : ["Commercial convection oven", "Stovetop", "Gastronorm trays", "Probe thermometer"],
    dietaryConsiderations: request.dietaryRequirements,
    allergenInformation: "Contains mustard. Verify chicken stock supplier allergen declaration.",
    ingredients: [
      { name: "Boneless chicken thighs", quantity: Math.round(servings * 0.2 * 10) / 10, unit: "kg", preparationNotes: "Trim excess fat; target 200 g raw portions." },
      { name: "Garlic", quantity: servings * 4, unit: "g", preparationNotes: "Finely minced." },
      { name: "Chicken stock", quantity: Math.round(servings * 0.04 * 10) / 10, unit: "L" },
      { name: "Dijon mustard", quantity: Math.round(servings * 8.3), unit: "g" },
      { name: "Red onion", quantity: Math.round(servings * 0.05 * 10) / 10, unit: "kg", preparationNotes: "Cut into wedges." },
      { name: "Olive oil", quantity: servings * 6.7, unit: "ml" },
      { name: "Fresh rosemary", quantity: servings * 1.3, unit: "g", preparationNotes: "Finely chopped." },
      { name: "Lemon juice", quantity: servings * 5, unit: "ml" },
      { name: "Sea salt", quantity: servings * 1.5, unit: "g" },
      { name: "Black pepper", quantity: servings * 0.5, unit: "g" },
    ],
    instructionStages: [
      {
        title: "Stage 1 — Mise en place",
        steps: [
          "Trim boneless chicken thighs and portion to approximately 200 g raw weight per guest.",
          "Peel and finely mince garlic; cut red onions into wedges and chop rosemary.",
          "Combine Dijon mustard, olive oil, garlic, rosemary, lemon juice, sea salt and black pepper in a large bowl.",
          "Coat chicken evenly with marinade, cover and refrigerate at or below 5°C for at least 30 minutes.",
        ],
      },
      {
        title: "Stage 2 — Cooking",
        steps: [
          "Preheat a convection oven to 180°C with fan.",
          "Distribute onions and marinated chicken across gastronorm trays without overcrowding.",
          "Roast for 35–45 minutes, rotating trays once; verify thickest pieces reach 75°C internal temperature.",
          "Transfer cooked chicken to clean holding trays and retain all cooking juices for sauce.",
        ],
      },
      {
        title: "Stage 3 — Sauce and finishing",
        steps: [
          "Combine cooking juices with measured chicken stock in a saucepan and bring to a boil.",
          "Reduce until the sauce lightly coats the back of a spoon; taste and adjust seasoning.",
          "Spoon sauce over chicken before service or hold separately above 60°C.",
        ],
      },
      {
        title: "Stage 4 — Buffet service",
        steps: [
          "Arrange chicken and roasted onions in preheated buffet inserts.",
          "Maintain hot holding at 60°C or above and replenish in smaller batches to preserve quality.",
        ],
      },
    ],
    additionalIngredientsSuggested: [],
  };
}