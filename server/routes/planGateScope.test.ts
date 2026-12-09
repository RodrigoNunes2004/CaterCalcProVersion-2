import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "fs";
import path from "path";

const routesDir = path.resolve("server/routes");

function routerUseCalls(source: string): string[] {
  const calls: string[] = [];
  let index = source.indexOf("router.use(");
  while (index !== -1) {
    const start = index + "router.use(".length;
    let depth = 1;
    let end = start;
    while (end < source.length && depth > 0) {
      const ch = source[end];
      if (ch === "(") depth += 1;
      if (ch === ")") depth -= 1;
      end += 1;
    }
    calls.push(source.slice(start, end - 1));
    index = source.indexOf("router.use(", end);
  }
  return calls;
}

describe("plan gates on /api routers", () => {
  const files = readdirSync(routesDir).filter(
    (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
  );

  it("scope every requirePlan router.use to a path", () => {
    const pathless: string[] = [];
    for (const file of files) {
      const source = readFileSync(path.join(routesDir, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      for (const args of routerUseCalls(source)) {
        if (!args.includes("requirePlan(")) continue;
        const first = args.trimStart()[0];
        if (first !== '"' && first !== "'" && first !== "`" && first !== "[") {
          pathless.push(`${file}: router.use(${args.trim().slice(0, 80)})`);
        }
      }
    }
    expect(pathless).toEqual([]);
  });

  it("keeps Starter routes free of plan gates", () => {
    for (const file of ["recipes.ts", "events.ts", "menus.ts", "prepLists.ts", "inventory.ts"]) {
      const source = readFileSync(path.join(routesDir, file), "utf8");
      expect(source, file).not.toMatch(/requirePlan\(/);
    }
  });
});
