import { describe, expect, it } from "vitest";
import {
  assertIsolatedPgliteDataDir,
  isDevPlanFixtureRuntimeAllowed,
} from "./devFixturesGuard";

describe("isDevPlanFixtureRuntimeAllowed", () => {
  it("requires ALLOW_DEV_FIXTURES=true", () => {
    expect(
      isDevPlanFixtureRuntimeAllowed({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://user:password@host:5432/db",
      })
    ).toBe(false);
  });

  it("blocks production NODE_ENV even when ALLOW_DEV_FIXTURES=true", () => {
    expect(
      isDevPlanFixtureRuntimeAllowed({
        ALLOW_DEV_FIXTURES: "true",
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:password@host:5432/db",
      })
    ).toBe(false);
  });

  it("blocks Vercel production", () => {
    expect(
      isDevPlanFixtureRuntimeAllowed({
        ALLOW_DEV_FIXTURES: "true",
        NODE_ENV: "development",
        VERCEL: "1",
        VERCEL_ENV: "production",
        DATABASE_URL: "postgresql://user:password@host:5432/db",
      })
    ).toBe(false);
  });

  it("blocks real Neon / Postgres DATABASE_URL", () => {
    expect(
      isDevPlanFixtureRuntimeAllowed({
        ALLOW_DEV_FIXTURES: "true",
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://neondb_owner:secret@ep-x.neon.tech/neondb?sslmode=require",
      })
    ).toBe(false);
  });

  it("allows local placeholder DB + non-production", () => {
    expect(
      isDevPlanFixtureRuntimeAllowed({
        ALLOW_DEV_FIXTURES: "true",
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://user:password@host:5432/db",
      })
    ).toBe(true);
  });
});

describe("assertIsolatedPgliteDataDir", () => {
  it("rejects missing and default ./dev.db for verification", () => {
    expect(assertIsolatedPgliteDataDir(undefined).ok).toBe(false);
    expect(assertIsolatedPgliteDataDir("./dev.db").ok).toBe(false);
    expect(assertIsolatedPgliteDataDir("dev.db").ok).toBe(false);
  });

  it("accepts an isolated verify directory", () => {
    const result = assertIsolatedPgliteDataDir("./.pglite-verify-e2e");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.resolved).toBe("./.pglite-verify-e2e");
  });

  it("can allow default ./dev.db for normal local app startup", () => {
    const result = assertIsolatedPgliteDataDir(undefined, {
      allowDefaultDevDb: true,
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.resolved).toBe("./dev.db");
  });
});
