import { describe, expect, it } from "vitest";
import {
  hasVerifiableWebhookBody,
  isStripeWebhookPath,
  resolveAllowedCheckoutPrice,
  resolveCheckoutReturnUrl,
} from "./checkoutGuard.ts";

const prices = {
  starter: "price_starter",
  pro: "price_pro",
  ai: "price_ai",
  enterprise: "price_enterprise",
};

describe("checkout price allowlist", () => {
  const contains = (blob: string, priceId: string) => blob.split(",").includes(priceId);
  const firstPrice = (blob: string) => blob.split(",")[0] || "";

  it("maps a known price to its configured tier", () => {
    expect(
      resolveAllowedCheckoutPrice({
        requestedPriceId: "price_pro",
        requestedTier: "enterprise",
        prices,
        contains,
        firstPrice,
      })
    ).toEqual({ priceId: "price_pro", planTier: "pro" });
  });

  it("rejects an unknown price id", () => {
    expect(
      resolveAllowedCheckoutPrice({
        requestedPriceId: "price_attacker",
        requestedTier: "enterprise",
        prices,
        contains,
        firstPrice,
      })
    ).toEqual({ error: "unknown_price" });
  });
});

describe("checkout return URLs", () => {
  it("rejects a foreign origin in production", () => {
    expect(
      resolveCheckoutReturnUrl("https://evil.example/steal", "/billing", {
        NODE_ENV: "production",
        APP_URL: "https://app.example.com",
      })
    ).toBeNull();
  });

  it("allows the configured app origin and Stripe session placeholder", () => {
    expect(
      resolveCheckoutReturnUrl(
        "https://app.example.com/billing?billing=success&session_id={CHECKOUT_SESSION_ID}",
        "/billing",
        { NODE_ENV: "production", APP_URL: "https://app.example.com" }
      )
    ).toBe(
      "https://app.example.com/billing?billing=success&session_id={CHECKOUT_SESSION_ID}"
    );
  });

  it("allows localhost only outside production", () => {
    expect(
      resolveCheckoutReturnUrl("http://localhost:3000/billing", "/billing", {
        NODE_ENV: "development",
      })
    ).toBe("http://localhost:3000/billing");
    expect(
      resolveCheckoutReturnUrl("http://localhost:3000/billing", "/billing", {
        NODE_ENV: "production",
        APP_URL: "https://app.example.com",
      })
    ).toBeNull();
  });
});

describe("stripe webhook gate", () => {
  it("recognizes the webhook path", () => {
    expect(isStripeWebhookPath("/api/billing/webhook?foo=1")).toBe(true);
    expect(isStripeWebhookPath("/api/billing/status")).toBe(false);
  });

  it("requires a secret, signature, and raw body", () => {
    expect(
      hasVerifiableWebhookBody({
        secret: "",
        signature: "sig",
        rawBody: Buffer.from("{}"),
      })
    ).toBe(false);
    expect(
      hasVerifiableWebhookBody({
        secret: "whsec_test",
        signature: "sig",
        rawBody: { type: "checkout.session.completed" },
      })
    ).toBe(false);
    expect(
      hasVerifiableWebhookBody({
        secret: "whsec_test",
        signature: "sig",
        rawBody: Buffer.from("{}"),
      })
    ).toBe(true);
  });
});
