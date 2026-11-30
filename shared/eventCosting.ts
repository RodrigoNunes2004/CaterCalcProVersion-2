export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function resolveEffectiveQuoteStatus(input: {
  status?: string | null;
  validUntil?: Date | string | null;
  acceptedAt?: Date | string | null;
}): string {
  const status = String(input.status || "issued").toLowerCase();
  if (status === "accepted") return "accepted";
  if (status === "superseded") return "superseded";
  if (status === "cancelled") return "cancelled";
  if (status === "draft") return "draft";

  if (input.acceptedAt) return "accepted";
  if (input.validUntil) {
    const validUntil = new Date(input.validUntil);
    if (!Number.isNaN(validUntil.getTime()) && validUntil.getTime() < Date.now()) {
      return "expired";
    }
  }
  return "issued";
}
