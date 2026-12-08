import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

describe("LandingOrHome public bootstrap", () => {
  const source = readFileSync(
    path.resolve("src/components/LandingOrHome.tsx"),
    "utf8"
  );
  const app = readFileSync(path.resolve("src/App.tsx"), "utf8");
  const auth = readFileSync(path.resolve("src/contexts/AuthContext.tsx"), "utf8");

  it("does not block anonymous visitors on auth isLoading alone", () => {
    expect(source).toMatch(/hasClientToken/);
    expect(source).toMatch(/isLoading && hasClientToken/);
    expect(source).not.toMatch(/if \(isLoading\) \{\s*return/);
  });

  it("wires App `/` through LandingOrHome", () => {
    expect(app).toMatch(/from ["']\.\/components\/LandingOrHome["']/);
    expect(app).toMatch(/<LandingOrHome/);
    expect(app).not.toMatch(/function LandingOrHome/);
  });

  it("bounds /api/auth/me bootstrap with an abort timeout", () => {
    expect(auth).toMatch(/AUTH_ME_TIMEOUT_MS/);
    expect(auth).toMatch(/AbortController/);
    expect(auth).toMatch(/controller\.abort/);
  });

  it("does not clear token on transient auth/me failure", () => {
    expect(auth).toMatch(/Transient network\/timeout\/abort/);
    expect(auth).toMatch(/credentials:\s*["']include["']/);
  });
});
