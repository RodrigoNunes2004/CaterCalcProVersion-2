import { createHash } from "node:crypto";

export function orderNumberFromIdempotencyKey(idempotencyKey: string): string {
  const digest = createHash("sha1").update(String(idempotencyKey || "")).digest("hex").slice(0, 12).toUpperCase();
  return `CORP-${digest}`;
}

export function trackingRefFromIdempotencyKey(idempotencyKey: string): string {
  const digest = createHash("sha1").update(String(idempotencyKey || "")).digest("hex").slice(0, 14).toUpperCase();
  return `DSP-${digest}`;
}

export function toSafePortalEmail(value: string): string {
  return String(value || "").trim().toLowerCase();
}
