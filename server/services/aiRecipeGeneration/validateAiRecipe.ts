import { convertToBaseUnit, isSupportedUnit, normalizeUnit } from "../../lib/measurementUnits.js";
import type { AiRecipeGenerateRequest, AiRecipeModelOutput } from "./aiRecipeSchema.js";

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

const RECOMMENDED_STAGE_HINTS =
  /mise en place|ingredient preparation|batch|cook|sauce|assembly|portion|plat|buffet|holding|cool|reheat|storage/i;

export type AiRecipeValidationIssue = {
  code: string;
  message: string;
  path?: string;
};

export function validateAiRecipeCulinaryOutput(
  recipe: AiRecipeModelOutput,
  options?: { request?: AiRecipeGenerateRequest | Record<string, unknown> }
): AiRecipeValidationIssue[] {
  const issues: AiRecipeValidationIssue[] = [];

  const instructionText = recipe.instructionStages
    .flatMap((s) => [...s.steps, ...(s.foodSafetyCheckpoints || []), ...(s.qualityChecks || [])])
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

  if (recipe.instructionStages.length < 3) {
    issues.push({
      code: "INSUFFICIENT_STAGES",
      message: "Commercial recipes require at least three operational instruction stages.",
    });
  }

  const stageTitles = recipe.instructionStages.map((s) => s.title).join(" ");
  if (!RECOMMENDED_STAGE_HINTS.test(stageTitles)) {
    issues.push({
      code: "STAGE_COVERAGE_WEAK",
      message: "Instruction stages should cover mise en place, cooking/service, and holding or finishing.",
    });
  }

  const availableEquipment = Array.isArray(options?.request?.availableEquipment)
    ? (options!.request!.availableEquipment as string[]).map((e) => e.toLowerCase().trim()).filter(Boolean)
    : [];
  if (availableEquipment.length > 0) {
    const allowed = new Set(availableEquipment);
    const unexplained: string[] = [];
    for (const item of recipe.requiredEquipment) {
      const lower = item.toLowerCase();
      const ok = [...allowed].some((a) => lower.includes(a) || a.includes(lower));
      if (!ok) unexplained.push(item);
    }
    const assumptions = (recipe.aiAssumptions || []).join(" ").toLowerCase();
    for (const item of unexplained) {
      if (!assumptions.includes(item.toLowerCase().slice(0, 12))) {
        issues.push({
          code: "EQUIPMENT_CONFLICT",
          message: `Required equipment "${item}" is not in availableEquipment and is not explained in aiAssumptions.`,
          path: item,
        });
      }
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

  const claimsCompliance = /food[- ]safe|compliant|allergen[- ]free|guaranteed safe/i.test(
    `${recipe.allergenInformation} ${(recipe.foodSafetyNotes || []).join(" ")}`
  );
  if (claimsCompliance) {
    issues.push({
      code: "UNSUPPORTED_SAFETY_CLAIM",
      message: "Do not claim automatic food-safety compliance or allergen-free status.",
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
    if (stage.estimatedDurationMinutes != null) {
      lines.push(`Estimated duration: ${stage.estimatedDurationMinutes} minutes`);
    }
    if (stage.temperatureC != null) {
      lines.push(`Temperature checkpoint: ${stage.temperatureC}°C`);
    }
    if (stage.equipment?.length) {
      lines.push(`Equipment: ${stage.equipment.join(", ")}`);
    }
    if (stage.batchNotes) {
      lines.push(`Batch notes: ${stage.batchNotes}`);
    }
    for (const step of stage.steps) {
      lines.push(`${stepNumber}. ${step.trim()}`);
      stepNumber += 1;
    }
    if (stage.qualityChecks?.length) {
      lines.push("Quality checks:");
      for (const check of stage.qualityChecks) {
        lines.push(`- ${check}`);
      }
    }
    if (stage.foodSafetyCheckpoints?.length) {
      lines.push("Food safety checkpoints (AI recommendations — chef verification required):");
      for (const check of stage.foodSafetyCheckpoints) {
        lines.push(`- ${check}`);
      }
    }
  }
  if (lines.length > 0) {
    return lines.join("\n").trim();
  }
  return "";
}
