import { createHash } from "node:crypto";

export function normalizeExtensionKey(value: string): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120);
}

export function clampRolloutPct(value: number): number {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

export function sanitizeTargetLocations(requested: string[], allowedLocationIds: Set<string>): string[] {
  const unique = Array.from(new Set((requested || []).map((id) => String(id || "").trim()).filter(Boolean)));
  return unique.filter((id) => allowedLocationIds.has(id));
}

function stablePercent(seed: string): number {
  const hex = createHash("sha1").update(seed).digest("hex").slice(0, 8);
  const num = parseInt(hex, 16);
  return num % 100;
}

export function isFeatureFlagEffective(params: {
  status: string;
  rolloutPct: number;
  targetLocations: string[];
  locationId?: string | null;
  organizationId: string;
  flagKey: string;
}): boolean {
  if (String(params.status || "").toLowerCase() !== "enabled") return false;
  const rolloutPct = clampRolloutPct(params.rolloutPct);
  if (rolloutPct <= 0) return false;
  if (rolloutPct >= 100) {
    if (!params.targetLocations?.length) return true;
    return !!params.locationId && params.targetLocations.includes(params.locationId);
  }
  if (params.targetLocations?.length && (!params.locationId || !params.targetLocations.includes(params.locationId))) {
    return false;
  }
  const bucket = stablePercent(`${params.organizationId}:${params.flagKey}:${params.locationId || "org"}`);
  return bucket < rolloutPct;
}
