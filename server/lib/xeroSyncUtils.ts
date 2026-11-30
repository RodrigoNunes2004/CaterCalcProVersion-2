import { createHash } from "node:crypto";

export function createStableExternalReference(params: {
  organizationId: string;
  eventId: string;
  quoteId?: string | null;
  invoiceNumber: string;
}): string {
  const base = `CCP-${params.organizationId.slice(0, 8)}-${params.eventId.slice(0, 8)}-${String(
    params.quoteId || params.invoiceNumber
  ).slice(0, 20)}`;
  return base.slice(0, 100);
}

export function payloadHash(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function idempotencyKeyForSync(externalReference: string, hash: string): string {
  return `ccp-${createHash("sha256").update(`${externalReference}:${hash}`).digest("hex").slice(0, 60)}`;
}
