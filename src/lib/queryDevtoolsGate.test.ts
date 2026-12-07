import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

describe("QueryDevtoolsGate production exclusion", () => {
  it("gates Devtools behind import.meta.env.DEV", () => {
    const source = readFileSync(
      path.resolve("src/components/QueryDevtoolsGate.tsx"),
      "utf8"
    );
    expect(source).toMatch(/import\.meta\.env\.DEV/);
    expect(source).not.toMatch(/from ["']@tanstack\/react-query-devtools["']/);
    expect(source).toMatch(/QueryDevtoolsGate\.dev/);
  });

  it("keeps production stub free of Devtools imports", () => {
    const stub = readFileSync(
      path.resolve("src/components/QueryDevtoolsGate.stub.tsx"),
      "utf8"
    );
    expect(stub).not.toMatch(/react-query-devtools/);
    expect(stub).toMatch(/return null/);
  });

  it("App imports the gated module via the @ alias", () => {
    const app = readFileSync(path.resolve("src/App.tsx"), "utf8");
    expect(app).toMatch(/from ["']@\/components\/QueryDevtoolsGate["']/);
    expect(app).not.toMatch(/from ["']\.\/components\/QueryDevtoolsGate["']/);
  });
});
