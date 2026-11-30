const DEV_JWT_SECRET = "dev-secret-change-in-production";

/** Production must fail closed. Local development keeps a non-secret fallback. */
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = String(env.JWT_SECRET || "").trim();
  if (secret) return secret;
  if (env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET is required in production");
  }
  return DEV_JWT_SECRET;
}
