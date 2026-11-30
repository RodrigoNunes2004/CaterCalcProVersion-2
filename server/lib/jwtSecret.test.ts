import { describe, expect, it } from "vitest";
import { resolveJwtSecret } from "./jwtSecret.ts";

describe("resolveJwtSecret", () => {
  it("uses the configured secret", () => {
    expect(resolveJwtSecret({ JWT_SECRET: "  real-secret  ", NODE_ENV: "production" })).toBe(
      "real-secret"
    );
  });

  it("refuses to start production without a secret", () => {
    expect(() => resolveJwtSecret({ NODE_ENV: "production" })).toThrow(
      /JWT_SECRET is required in production/
    );
  });

  it("allows a development fallback", () => {
    expect(resolveJwtSecret({ NODE_ENV: "development" }).length).toBeGreaterThan(0);
  });
});
