import { afterEach, describe, expect, it } from "vitest";
import { decryptJsonToken, encryptJsonToken } from "./secureJsonTokenStore.js";

const ORIGINAL = process.env.XERO_TOKEN_ENCRYPTION_KEY;

describe("secureJsonTokenStore", () => {
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.XERO_TOKEN_ENCRYPTION_KEY;
    else process.env.XERO_TOKEN_ENCRYPTION_KEY = ORIGINAL;
  });

  it("encrypts and decrypts token payloads", () => {
    process.env.XERO_TOKEN_ENCRYPTION_KEY = "12345678901234567890123456789012";
    const tokenSet = { access_token: "abc", refresh_token: "def", expires_in: 1800 };
    const encrypted = encryptJsonToken(tokenSet);
    expect(encrypted).not.toContain("access_token");
    const decrypted = decryptJsonToken<typeof tokenSet>(encrypted);
    expect(decrypted).toEqual(tokenSet);
  });

  it("throws when encryption key is missing", () => {
    delete process.env.XERO_TOKEN_ENCRYPTION_KEY;
    expect(() => encryptJsonToken({ test: true })).toThrow(/XERO_TOKEN_ENCRYPTION_KEY/);
  });
});
