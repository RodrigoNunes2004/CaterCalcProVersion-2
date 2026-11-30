import { describe, expect, it } from "vitest";
import {
  createStableExternalReference,
  idempotencyKeyForSync,
  payloadHash,
} from "./xeroSyncUtils.js";

describe("xeroSyncUtils", () => {
  it("builds stable external reference from invoice identity", () => {
    const a = createStableExternalReference({
      organizationId: "11111111-2222-3333-4444-555555555555",
      eventId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      quoteId: "quote-123",
      invoiceNumber: "INV-001",
    });
    const b = createStableExternalReference({
      organizationId: "11111111-2222-3333-4444-555555555555",
      eventId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      quoteId: "quote-123",
      invoiceNumber: "INV-001",
    });
    expect(a).toBe(b);
    expect(a.startsWith("CCP-11111111-aaaaaaaa-quote-123")).toBe(true);
  });

  it("changes idempotency key when payload hash changes", () => {
    const reference = "CCP-ORG-EVENT-INV-001";
    const hashA = payloadHash({ total: 100, lines: [{ desc: "A", qty: 1 }] });
    const hashB = payloadHash({ total: 110, lines: [{ desc: "A", qty: 1 }] });
    const keyA = idempotencyKeyForSync(reference, hashA);
    const keyB = idempotencyKeyForSync(reference, hashB);
    expect(keyA).not.toBe(keyB);
    expect(keyA.length).toBeLessThanOrEqual(128);
    expect(keyB.length).toBeLessThanOrEqual(128);
  });
});
