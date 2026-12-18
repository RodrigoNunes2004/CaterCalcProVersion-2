import { describe, expect, it } from "vitest";
import { orderNumberFromIdempotencyKey, toSafePortalEmail, trackingRefFromIdempotencyKey } from "./portalDispatch.js";

describe("portal dispatch helpers", () => {
  it("builds stable order numbers and tracking refs from idempotency keys", () => {
    expect(orderNumberFromIdempotencyKey("abc-123")).toBe(orderNumberFromIdempotencyKey("abc-123"));
    expect(trackingRefFromIdempotencyKey("abc-123")).toBe(trackingRefFromIdempotencyKey("abc-123"));
    expect(orderNumberFromIdempotencyKey("abc-123")).not.toBe(orderNumberFromIdempotencyKey("abc-124"));
  });

  it("normalizes client email safely", () => {
    expect(toSafePortalEmail("  TEAM@Example.com ")).toBe("team@example.com");
  });
});
