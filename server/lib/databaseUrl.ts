/** True when DATABASE_URL points at a real Postgres/Neon host (not local placeholder). */
export function isRealDatabaseUrl(url?: string): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (
    trimmed.includes("user:password@host") ||
    trimmed.includes("@host:5432") ||
    trimmed.includes("host:5432") ||
    trimmed.startsWith("postgresql://user:password")
  ) {
    return false;
  }
  return true;
}
