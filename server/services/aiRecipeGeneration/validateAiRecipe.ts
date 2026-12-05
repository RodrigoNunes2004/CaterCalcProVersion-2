import { convertToBaseUnit, isSupportedUnit, normalizeUnit } from "../../lib/measurementUnits.js";
import type { AiRecipeModelOutput } from "./aiRecipeSchema.js";

const PLACEHOLDER_PATTERNS = [
  /placeholder/i,
  /prepare ingredients/i,
  /cook in stages/i,
  /plate and serve/i,
  /cook until done(?!\s+(to|at|until))/i,
  /season to taste(?!\s+with)/i,
];

const BULK_INGREDIENT_HINTS =
  /garlic|onion|shallot|herb|salt|pepper|spice|mustard|stock|oil|flour|sugar|butter|cream|milk|water/i;

export type AiRecipeValidationIssue = {
  code: string;
  message: string;
  path?: string;
};

export function validateAiRecipeCulinaryOutput(
  recipe: AiRecipeModelOutput
): AiRecipeValidationIssue[] {
  const issues: AiRecipeValidationIssue[] = [];

  const instructionText = recipe.instructionStages
    .flatMap((s) => s.steps)
    .join("\n");
  if (instructionText.length < 400) {
    issues.push({
      code: "INSTRUCTIONS_TOO_SHORT",
      message: "Preparation instructions are not detailed enough for kitchen operations.",
    });
  }

  for (const pattern of PLACEHOLDER_PATTERNS) {
    if (pattern.test(instructionText)) {
      issues.push({
        code: "PLACEHOLDER_INSTRUCTION",
        message: "Instructions contain generic placeholder wording.",
      });
      break;
    }
  }

  const quantities = recipe.ingredients.map((i) => i.quantity);
  const uniqueQty = new Set(quantities.map((q) => q.toFixed(4)));
  if (recipe.ingredients.length >= 3 && uniqueQty.size === 1) {
    issues.push({
      code: "SUSPICIOUS_UNIFORM_QUANTITIES",
      message: "Ingredient quantities appear artificially uniform.",
    });
  }

  for (const ing of recipe.ingredients) {
    if (!isSupportedUnit(ing.unit)) {
      issues.push({
        code: "UNSUPPORTED_UNIT",
        message: `Unsupported unit "${ing.unit}" for ${ing.name}.`,
        path: ing.name,
      });
    }
    const perServing = ing.quantity / recipe.servings;
    const { quantity: baseQty, baseUnit } = convertToBaseUnit(ing.quantity, ing.unit);

    if (baseUnit === "g" && BULK_INGREDIENT_HINTS.test(ing.name)) {
      const perServingG = baseQty / recipe.servings;
      if (/garlic|salt|pepper|herb|mustard/i.test(ing.name) && perServingG > 250) {
        issues.push({
          code: "QUANTITY_IMPLAUSIBLE",
          message: `${ing.name} quantity is unrealistic for ${recipe.servings} servings.`,
          path: ing.name,
        });
      } else if (/onion|stock|oil|cream|milk|water/i.test(ing.name) && perServingG > 2000) {
        issues.push({
          code: "QUANTITY_IMPLAUSIBLE",
          message: `${ing.name} quantity is unrealistic for ${recipe.servings} servings.`,
          path: ing.name,
        });
      }
    }

    if (baseUnit === "ml") {
      const perServingMl = baseQty / recipe.servings;
      if (perServingMl > 4000) {
        issues.push({
          code: "QUANTITY_IMPLAUSIBLE",
          message: `${ing.name} liquid quantity is unrealistic per serving.`,
          path: ing.name,
        });
      }
    }

    if (perServing <= 0) {
      issues.push({
        code: "NON_POSITIVE_PER_SERVING",
        message: `${ing.name} must have a positive per-serving quantity.`,
        path: ing.name,
      });
    }

    const norm = normalizeUnit(ing.unit);
    if (norm === "kg" && ing.quantity >= 25 && recipe.servings <= 100) {
      issues.push({
        code: "QUANTITY_IMPLAUSIBLE",
        message: `${ing.name} bulk kg quantity is unrealistic for this yield.`,
        path: ing.name,
      });
    }
  }

  const timeSum = recipe.activePrepMinutes + recipe.cookMinutes;
  if (recipe.totalElapsedMinutes < timeSum) {
    issues.push({
      code: "TIME_INCONSISTENT",
      message: "Total elapsed time is shorter than active prep plus cooking time.",
    });
  }

  return issues;
}

export function formatInstructionsFromStages(
  stages: AiRecipeModelOutput["instructionStages"]
): string {
  const lines: string[] = [];
  let stepNumber = 1;
  for (const stage of stages) {
    lines.push(`\n## ${stage.title}\n`);
    for (const step of stage.steps) {
      lines.push(`${stepNumber}. ${step.trim()}`);
      stepNumber += 1;
    }
  }
  if (lines.length > 0) {
    return lines.join("\n").trim();
  }
  return "";
}