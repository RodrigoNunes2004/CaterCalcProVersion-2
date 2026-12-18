type PosMappingLike = {
  id: string;
  locationId: string | null;
  modifierKey: string | null;
};

export function pickBestPosMapping<T extends PosMappingLike>(
  mappings: T[],
  locationId: string,
  modifierKey: string | null
): T | null {
  return (
    mappings.find((m) => m.locationId === locationId && (m.modifierKey || null) === modifierKey) ||
    mappings.find((m) => m.locationId === locationId && !m.modifierKey) ||
    mappings.find((m) => !m.locationId && (m.modifierKey || null) === modifierKey) ||
    mappings.find((m) => !m.locationId && !m.modifierKey) ||
    null
  );
}

export function computeRequiredIngredientQty(
  baseRecipeQty: number,
  soldQty: number,
  yieldRatio: number
): number {
  const base = Math.max(0, Number(baseRecipeQty) || 0);
  const sold = Math.max(0, Number(soldQty) || 0);
  const ratio = Math.max(0.0001, Number(yieldRatio) || 1);
  return base * sold * ratio;
}

export function isReplayByExternalEventId(existingEventId: string | null | undefined): boolean {
  return Boolean(existingEventId);
}
