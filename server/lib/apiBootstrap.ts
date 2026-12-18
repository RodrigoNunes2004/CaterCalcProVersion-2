/**
 * API paths that must answer without awaiting Neon `initStorage()`.
 * Session probe (`/auth/me`) is JWT/cookie only — blocking it behind DDL/cold DB
 * left the public `/` route on an indefinite orange spinner on Vercel.
 */
export function isStorageIndependentApiPath(reqPath: string): boolean {
  const path = reqPath.startsWith("/") ? reqPath : `/${reqPath}`;
  return path === "/auth/me" || path === "/health" || path.startsWith("/health/");
}
