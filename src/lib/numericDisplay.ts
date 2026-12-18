/** Parse unknown API values without producing NaN in the UI. */
export function parseFiniteNumber(value: unknown, fallback: number | null = null): number | null {
  if (value === null || value === undefined || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function formatMoneyNz(value: unknown, options?: { missing?: string }): string {
  const missing = options?.missing ?? "—";
  const n = parseFiniteNumber(value, null);
  if (n === null) return missing;
  return new Intl.NumberFormat("en-NZ", {
    style: "currency",
    currency: "NZD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function formatPercent(value: unknown, digits = 1): string {
  const n = parseFiniteNumber(value, null);
  if (n === null) return "—";
  return `${n.toFixed(digits)}%`;
}

export function formatServings(value: unknown): string {
  const n = parseFiniteNumber(value, null);
  if (n === null) return "—";
  if (n === 0) return "0";
  return `${n}`;
}

export function formatMinutesTotal(prepTime: unknown, cookTime: unknown): string {
  const prep = parseFiniteNumber(prepTime, 0) ?? 0;
  const cook = parseFiniteNumber(cookTime, 0) ?? 0;
  const total = prep + cook;
  if (!Number.isFinite(total) || total <= 0) return "—";
  return `${Math.round(total)}m`;
}