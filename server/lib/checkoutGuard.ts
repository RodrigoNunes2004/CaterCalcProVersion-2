export type CheckoutPlanTier = "starter" | "pro" | "ai" | "enterprise";

const WEBHOOK_PATH = "/api/billing/webhook";

export function isStripeWebhookPath(url: string | undefined): boolean {
  const path = String(url || "").split("?")[0].replace(/\/+$/, "") || "/";
  return path === WEBHOOK_PATH;
}

export function captureStripeWebhookBody(req: object, buf: Buffer) {
  const target = req as { originalUrl?: string; url?: string; rawBody?: Buffer };
  const candidate = target.originalUrl || target.url;
  if (!isStripeWebhookPath(candidate)) return;
  target.rawBody = Buffer.from(buf);
}

export function hasVerifiableWebhookBody(input: {
  secret: string | undefined;
  signature: string | string[] | undefined;
  rawBody: unknown;
}): boolean {
  return Boolean(
    String(input.secret || "").trim() &&
      typeof input.signature === "string" &&
      input.signature.length > 0 &&
      Buffer.isBuffer(input.rawBody) &&
      input.rawBody.length > 0
  );
}

export function resolveAllowedCheckoutPrice(input: {
  requestedPriceId: string;
  requestedTier: CheckoutPlanTier;
  prices: Record<CheckoutPlanTier, string>;
  contains: (envBlob: string, priceId: string) => boolean;
  firstPrice: (envBlob: string) => string;
}): { priceId: string; planTier: CheckoutPlanTier } | { error: "unknown_price" } {
  const requestedPriceId = input.requestedPriceId.trim();
  if (requestedPriceId) {
    const tiers: CheckoutPlanTier[] = ["enterprise", "ai", "pro", "starter"];
    for (const tier of tiers) {
      if (input.contains(input.prices[tier], requestedPriceId)) {
        return { priceId: requestedPriceId, planTier: tier };
      }
    }
    return { error: "unknown_price" };
  }
  return {
    priceId: input.firstPrice(input.prices[input.requestedTier]),
    planTier: input.requestedTier,
  };
}

function pushOrigin(origins: Set<string>, value: string | undefined) {
  const raw = String(value || "").trim();
  if (!raw) return;
  try {
    origins.add(new URL(raw).origin);
  } catch {
    /* ignore invalid configuration */
  }
}

export function allowedReturnOrigins(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const origins = new Set<string>();
  pushOrigin(origins, env.APP_URL);
  pushOrigin(origins, env.PUBLIC_APP_URL);
  for (const part of String(env.APP_ALLOWED_ORIGINS || "").split(",")) {
    pushOrigin(origins, part);
  }
  if (env.VERCEL_URL) origins.add(`https://${env.VERCEL_URL}`);
  if (env.VERCEL_PROJECT_PRODUCTION_URL) {
    origins.add(`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }
  if (env.VERCEL_BRANCH_URL) origins.add(`https://${env.VERCEL_BRANCH_URL}`);
  return origins;
}

function isLocalDevUrl(url: URL): boolean {
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1") &&
    !url.username &&
    !url.password
  );
}

/**
 * Accept a Stripe success/cancel URL only when its origin is this app.
 * In development, localhost and 127.0.0.1 are allowed on any port.
 */
export function resolveCheckoutReturnUrl(
  candidate: unknown,
  fallbackPath: string,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  const origins = allowedReturnOrigins(env);
  const fallbackOrigin = origins.values().next().value as string | undefined;

  if (candidate == null || String(candidate).trim() === "") {
    if (env.NODE_ENV !== "production") {
      const port = String(env.PORT || env.VITE_DEV_PORT || "3000");
      return `http://localhost:${port}${fallbackPath}`;
    }
    return fallbackOrigin ? `${fallbackOrigin}${fallbackPath}` : null;
  }

  let url: URL;
  try {
    url = new URL(String(candidate));
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (env.NODE_ENV !== "production" && isLocalDevUrl(url)) return url.toString();
  if (!origins.has(url.origin)) return null;
  return url.toString();
}
