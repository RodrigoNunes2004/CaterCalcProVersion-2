import type { AiRecipeGenerateRequest, AiRecipeModelOutput } from "./aiRecipeSchema.js";

function baseStages(equipment: string[]) {
  return [
    {
      title: "Mise en place",
      estimatedDurationMinutes: 20,
      equipment: equipment.slice(0, 2),
      steps: [
        "Weigh boneless chicken thighs for the full batch and portion to approximately 200 g raw weight per guest.",
        "Peel and finely mince garlic; cut red onions into wedges and finely chop rosemary for the marinade.",
        "Measure Dijon mustard, olive oil, lemon juice, sea salt and black pepper into a labelled marinading container.",
      ],
      qualityChecks: ["Confirm portion weights are within ±10 g of target before marinating."],
      foodSafetyCheckpoints: ["Keep raw chicken at or below 5°C until cooking begins."],
    },
    {
      title: "Ingredient preparation",
      estimatedDurationMinutes: 15,
      steps: [
        "Combine Dijon mustard, olive oil, garlic, rosemary, lemon juice, sea salt and black pepper into a smooth marinade.",
        "Coat chicken evenly with marinade, cover, label with time, and refrigerate at or below 5°C for at least 30 minutes.",
      ],
      foodSafetyCheckpoints: ["Do not leave marinating chicken in the temperature danger zone."],
    },
    {
      title: "Cooking",
      estimatedDurationMinutes: 45,
      temperatureC: 180,
      equipment: equipment.filter((e) => /oven|tray|probe|stovetop/i.test(e)).slice(0, 3),
      batchNotes: "Split across trays so pieces are in a single layer for even cooking.",
      steps: [
        "Preheat a convection oven to 180°C with fan.",
        "Distribute onions and marinated chicken across gastronorm trays without overcrowding.",
        "Roast for 35–45 minutes, rotating trays once; verify thickest pieces reach 75°C internal temperature with a cleaned probe.",
        "Transfer cooked chicken to clean holding trays and retain cooking juices for sauce preparation.",
      ],
      qualityChecks: ["Juices should run clear; exterior lightly caramelised without drying."],
      foodSafetyCheckpoints: ["Record probe readings for the thickest pieces in each tray."],
    },
    {
      title: "Sauce preparation",
      estimatedDurationMinutes: 15,
      equipment: ["Stovetop"],
      steps: [
        "Combine reserved cooking juices with measured chicken stock in a saucepan and bring to a boil.",
        "Reduce until the sauce lightly coats the back of a spoon; taste and adjust seasoning for the full guest count.",
      ],
      qualityChecks: ["Sauce should nap the chicken without pooling excessively."],
    },
    {
      title: "Buffet service and hot holding",
      estimatedDurationMinutes: 20,
      temperatureC: 60,
      steps: [
        "Arrange chicken and roasted onions in preheated buffet inserts with sauce spooned or held separately as service requires.",
        "Maintain hot holding at 60°C or above and replenish in smaller batches to preserve quality and food safety.",
      ],
      foodSafetyCheckpoints: [
        "AI recommendation: verify hot-holding equipment maintains ≥60°C — chef must confirm on site.",
      ],
    },
    {
      title: "Cooling, reheating and storage",
      estimatedDurationMinutes: 10,
      steps: [
        "Cool unused portions from 60°C to 21°C within 2 hours and to 5°C within a further 4 hours where leftovers will be stored.",
        "Store labelled covered containers at ≤5°C; reheat to a verified 75°C core temperature before re-service.",
      ],
      foodSafetyCheckpoints: [
        "Do not reheat more than once; discard product that has been held incorrectly.",
      ],
    },
  ];
}

function baseIngredients(servings: number) {
  return [
    {
      name: "Boneless chicken thighs",
      quantity: Math.round(servings * 0.2 * 10) / 10,
      unit: "kg",
      preparationNotes: "Trim excess fat; target 200 g raw portions.",
      certainty: "confirmed" as const,
    },
    { name: "Garlic", quantity: servings * 4, unit: "g", preparationNotes: "Finely minced.", certainty: "confirmed" as const },
    { name: "Chicken stock", quantity: Math.round(servings * 0.04 * 10) / 10, unit: "L", certainty: "inferred" as const },
    { name: "Dijon mustard", quantity: Math.round(servings * 8.3), unit: "g", certainty: "confirmed" as const },
    {
      name: "Red onion",
      quantity: Math.round(servings * 0.05 * 10) / 10,
      unit: "kg",
      preparationNotes: "Cut into wedges.",
      certainty: "confirmed" as const,
    },
    { name: "Olive oil", quantity: servings * 6.7, unit: "ml", certainty: "inferred" as const },
    {
      name: "Fresh rosemary",
      quantity: servings * 1.3,
      unit: "g",
      preparationNotes: "Finely chopped.",
      certainty: "uncertain" as const,
    },
    { name: "Lemon juice", quantity: servings * 5, unit: "ml", certainty: "inferred" as const },
    { name: "Sea salt", quantity: servings * 1.5, unit: "g", certainty: "inferred" as const },
    { name: "Black pepper", quantity: servings * 0.5, unit: "g", certainty: "inferred" as const },
  ];
}

function textOnlyRecipe(request: AiRecipeGenerateRequest): AiRecipeModelOutput {
  const servings = request.guestCount || 30;
  const name =
    request.recipeName?.trim() ||
    `${request.cuisineType} ${request.serviceStyle} ${request.recipeCategory}`;

  const equipment =
    request.availableEquipment?.length > 0
      ? request.availableEquipment
      : ["Commercial convection oven", "Stovetop", "Gastronorm trays", "Probe thermometer"];

  return {
    recipeName: name.includes("Special") ? "Rosemary & Dijon Roasted Chicken" : name,
    description:
      `Illustrative ${request.cuisineType} ${request.recipeCategory} for ${request.serviceStyle} service with staged commercial production for ${servings} guests. ${request.recipeDescription || ""}`.trim(),
    cuisine: request.cuisineType,
    recipeCategory: request.recipeCategory,
    serviceStyle: request.serviceStyle,
    servings,
    finishedYieldDescription: `${servings} plated buffet portions with sauce and onions.`,
    portionSizeDescription: "Approximately 200 g cooked protein per guest.",
    activePrepMinutes: 35,
    passivePrepMinutes: 30,
    cookMinutes: 45,
    totalElapsedMinutes: 120,
    requiredEquipment: equipment,
    dietaryConsiderations: request.dietaryRequirements,
    allergenInformation:
      "Contains mustard. Dairy may be present if butter finishes are used. Verify stock supplier declarations.",
    allergenCertainty: {
      confirmed: ["mustard"],
      possibleOrUnverified: ["dairy (if finishing butter used)", "gluten (verify stock)"],
    },
    foodSafetyNotes: [
      "Cook chicken to a verified core temperature of 75°C.",
      "Hot-hold finished product at 60°C or above; do not claim compliance without chef verification.",
      "Cool leftovers from 60°C to 21°C within 2 hours and to 5°C within a further 4 hours where applicable.",
    ],
    aiAssumptions: [
      "Portion target assumes 200 g raw chicken thigh per guest before cook loss.",
      "Stock allergen profile is unverified until supplier documentation is checked.",
      ...(request.availableEquipment?.length
        ? []
        : ["Default commercial oven and gastronorm equipment assumed because availableEquipment was empty."]),
    ],
    ingredients: baseIngredients(servings),
    instructionStages: baseStages(equipment),
    additionalIngredientsSuggested: [],
    generationMode: "text_only",
    visualObservations: [],
    inferredIngredients: [],
    uncertainIngredients: [],
    unreadableSections: [],
    reviewWarnings: [],
    sourceImageIds: [],
    platingRecommendations: [],
    proposedAdditionalIngredients: [],
  };
}

/** Deterministic provider for CI and local development without GEMINI_API_KEY. */
export function generateMockAiRecipe(
  requestInput: AiRecipeGenerateRequest | Record<string, unknown>
): AiRecipeModelOutput {
  const defaults: AiRecipeGenerateRequest = {
    cuisineType: "Modern European",
    eventType: "buffet",
    serviceStyle: "buffet",
    recipeCategory: "main course",
    dietaryRequirements: [],
    ingredientsOnHand: [],
    ingredientsToExclude: [],
    guestCount: 30,
    availableEquipment: [],
    prioritizeInventoryIngredients: true,
    suggestSeasonalIngredients: false,
    includeFoodSafetyCheckpoints: true,
    generationMode: "text_only",
    imageReferences: [],
    extractionReviewOnly: false,
  };
  const request = {
    ...defaults,
    ...requestInput,
  } as AiRecipeGenerateRequest;
  const mode = request.generationMode || "text_only";
  const sourceImageIds = (request.imageReferences || []).map((r) => r.imageId);
  const base = textOnlyRecipe(request);

  if (mode === "text_only") {
    return { ...base, generationMode: "text_only", sourceImageIds };
  }

  if (mode === "dish_inspiration") {
    return {
      ...base,
      recipeName: request.recipeName?.trim() || "Cream Mustard Chicken (dish-inspired)",
      description:
        "Professional catering recipe inspired by the attached finished-dish photograph. This is not a reconstruction of an original proprietary recipe.",
      generationMode: "dish_inspiration",
      sourceImageIds,
      visualObservations: [
        {
          observation: "Golden roasted chicken pieces with a pale creamy mustard-style sauce.",
          category: "appearance",
          certainty: "observed",
        },
        {
          observation: "Visible herb garnish consistent with rosemary or thyme.",
          category: "ingredient",
          certainty: "uncertain",
        },
        {
          observation: "Sauce appears emulsified; likely pan reduction or cream finish.",
          category: "technique",
          certainty: "inferred",
        },
      ],
      inferredIngredients: ["cream or dairy finish", "mustard", "chicken stock"],
      uncertainIngredients: ["fresh rosemary vs thyme garnish"],
      aiAssumptions: [
        ...base.aiAssumptions,
        "Dish photograph inspires plating and flavour direction; quantities are catering estimates, not measured from the image.",
        "Do not treat this as an exact reconstruction of a source recipe.",
      ],
      reviewWarnings: [
        "Image-inspired recipes require chef confirmation of uncertain garnish and dairy finishes.",
      ],
      ingredients: base.ingredients.map((i) =>
        i.name.toLowerCase().includes("rosemary")
          ? { ...i, certainty: "uncertain" as const, preparationNotes: "Confirm herb from photograph before service." }
          : i
      ),
    };
  }

  if (mode === "available_ingredients") {
    return {
      ...base,
      recipeName: request.recipeName?.trim() || "Pantry-forward mustard chicken",
      generationMode: "available_ingredients",
      sourceImageIds,
      visualObservations: [
        {
          observation: "Chicken thighs visible in packaging or tray.",
          category: "ingredient",
          certainty: "observed",
        },
        {
          observation: "Mustard jar and garlic bulbs appear present.",
          category: "ingredient",
          certainty: "observed",
        },
        {
          observation: "Green leafy herb — identity uncertain from photo.",
          category: "ingredient",
          certainty: "uncertain",
        },
      ],
      inferredIngredients: ["olive oil (commonly stocked, not clearly visible)"],
      uncertainIngredients: ["fresh herb identity", "exact mustard variety"],
      aiAssumptions: [
        ...base.aiAssumptions,
        "Photograph does not establish available weight, stock quantity, freshness, expiry or food-safety status.",
        "Uncertain ingredient identifications require chef confirmation before inventory use.",
      ],
      reviewWarnings: [
        "Do not auto-create inventory rows from photograph identifications.",
        "Confirm uncertain ingredients before production.",
      ],
    };
  }

  if (mode === "plating_reference") {
    return {
      ...base,
      generationMode: "plating_reference",
      sourceImageIds,
      visualObservations: [
        {
          observation: "Protein placed offset on the plate with sauce pooled on one side.",
          category: "presentation",
          certainty: "observed",
        },
        {
          observation: "Micro-herb or chopped herb garnish on top.",
          category: "presentation",
          certainty: "observed",
        },
      ],
      platingRecommendations: [
        "Offset protein slightly left-of-centre; nap sauce from the opposite edge without flooding the plate.",
        "Finish with a light herb sprinkle immediately before service.",
        "For buffet: use shallow GN inserts with sauce held separately in a heated jug.",
        "Service equipment: preheated plates or GN trays; sauce ladle; herb garnish tongs.",
      ],
      proposedAdditionalIngredients: [
        {
          name: "Micro herbs or chopped parsley",
          reason: "Visible garnish in plating reference — requires chef approval before adding to recipe.",
        },
      ],
      aiAssumptions: [
        ...base.aiAssumptions,
        "Plating reference did not change recipe ingredients, quantities or costing automatically.",
      ],
      reviewWarnings: [
        "Proposed garnish ingredients are suggestions only until explicitly accepted.",
      ],
      // Ingredients unchanged from text brief path — plating does not mutate costing inputs.
      ingredients: base.ingredients,
    };
  }

  // recipe_extraction
  const originalServings =
    request.confirmedOriginalServings ||
    request.confirmedExtraction?.originalServings ||
    undefined;

  const extracted =
    request.confirmedExtraction ||
    ({
      recipeName: "Cream Mustard Chicken (extracted)",
      originalServings: originalServings,
      ingredients: [
        {
          name: "Chicken thighs",
          quantityText: "1.2 kg",
          quantity: 1.2,
          unit: "kg",
          certainty: "readable" as const,
        },
        {
          name: "Dijon mustard",
          quantityText: "3 tbsp",
          quantity: undefined,
          unit: undefined,
          notes: "Ambiguous household unit — confirm metric conversion.",
          certainty: "uncertain" as const,
        },
        {
          name: "Butter",
          quantityText: "180 g",
          quantity: 180,
          unit: "g",
          certainty: "readable" as const,
        },
        {
          name: "Cream",
          quantityText: "unreadable",
          certainty: "unreadable" as const,
        },
      ],
      instructionsText:
        "Brown chicken. Add mustard and stock. Finish with cream and butter. Serve hot.",
      temperatures: ["180°C oven optional"],
      times: ["35–45 minutes"],
      equipment: ["Heavy saute pan"],
      storageNotes: ["Refrigerate leftovers promptly"],
      unreadableSections: ["Cream quantity partially obscured in photograph"],
      missingFields: originalServings ? [] : ["originalServings"],
    } as AiRecipeModelOutput["extractedSourceContent"]);

  const reviewWarnings = [
    ...(extracted?.missingFields?.includes("originalServings")
      ? ["Original serving count missing — confirm before scaling."]
      : []),
    "Ambiguous tablespoon quantity for mustard requires chef conversion.",
    "Unreadable cream quantity must not be silently invented for costing.",
  ];

  const scaleServings = request.guestCount || originalServings || 4;
  const scale =
    originalServings && originalServings > 0 ? scaleServings / originalServings : 1;

  const extractedIngredients = (extracted?.ingredients || [])
    .filter((i) => i.certainty !== "unreadable" && i.quantity != null && i.unit)
    .map((i) => ({
      name: i.name,
      quantity: Math.round(Number(i.quantity) * scale * 1000) / 1000,
      unit: String(i.unit),
      preparationNotes: i.notes,
      certainty:
        i.certainty === "uncertain"
          ? ("uncertain" as const)
          : ("confirmed" as const),
    }));

  // Keep culinary completeness for draft creation when extraction is confirmed
  const ingredientsForDraft =
    extractedIngredients.length >= 2
      ? [
          ...extractedIngredients,
          // AI suggestions clearly marked — only when chef asked for completion via confirmed flow
          ...(request.confirmedExtraction
            ? []
            : base.ingredients.filter(
                (b) =>
                  !extractedIngredients.some(
                    (e) => e.name.toLowerCase() === b.name.toLowerCase()
                  )
              ).slice(0, 2).map((i) => ({
                ...i,
                preparationNotes: `${i.preparationNotes || ""} [AI suggestion — not in source extract]`.trim(),
                certainty: "inferred" as const,
              }))),
        ]
      : base.ingredients;

  return {
    ...base,
    recipeName: extracted?.recipeName || base.recipeName,
    servings: scaleServings,
    generationMode: "recipe_extraction",
    sourceImageIds,
    extractedSourceContent: extracted,
    visualObservations: [
      {
        observation: "Printed or handwritten recipe text detected in attached image(s).",
        category: "text",
        certainty: "observed",
      },
    ],
    unreadableSections: extracted?.unreadableSections || [],
    uncertainIngredients: (extracted?.ingredients || [])
      .filter((i) => i.certainty === "uncertain" || i.certainty === "unreadable")
      .map((i) => i.name),
    inferredIngredients: [],
    reviewWarnings,
    aiAssumptions: [
      "Extracted quantities preserve source values where readable; missing values are not invented as source facts.",
      ...(originalServings
        ? [`Scaled from confirmed original yield of ${originalServings} to ${scaleServings} servings.`]
        : ["Original yield not confirmed — quantities remain unscaled relative to an unknown source yield."]),
      "Any AI-completed missing lines are labelled as suggestions, not source extraction.",
    ],
    ingredients: ingredientsForDraft,
  };
}
