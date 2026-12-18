import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "fs";
import path from "path";

describe("React Query Devtools permanent removal", () => {
  const pkg = JSON.parse(readFileSync(path.resolve("package.json"), "utf8"));
  const app = readFileSync(path.resolve("src/App.tsx"), "utf8");
  const vite = readFileSync(path.resolve("vite.config.ts"), "utf8");

  it("does not declare react-query-devtools dependencies", () => {
    const all = {
      ...(pkg.dependencies || {}),
      ...(pkg.devDependencies || {}),
    };
    expect(Object.keys(all).some((k) => /query-devtools/i.test(k))).toBe(false);
    expect(all["@tanstack/react-query"]).toBeTruthy();
  });

  it("does not mount or import QueryDevtoolsGate / ReactQueryDevtools", () => {
    expect(app).not.toMatch(/QueryDevtoolsGate|ReactQueryDevtools|react-query-devtools/);
    expect(vite).not.toMatch(/QueryDevtoolsGate|react-query-devtools/);
    expect(existsSync(path.resolve("src/components/QueryDevtoolsGate.tsx"))).toBe(false);
    expect(existsSync(path.resolve("src/components/QueryDevtoolsGate.dev.tsx"))).toBe(false);
    expect(existsSync(path.resolve("src/components/QueryDevtoolsGate.stub.tsx"))).toBe(false);
  });

  it("keeps QueryClientProvider wiring", () => {
    expect(app).toMatch(/QueryClientProvider/);
    expect(app).toMatch(/@tanstack\/react-query/);
  });
});
