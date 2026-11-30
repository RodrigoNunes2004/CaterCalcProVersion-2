import { describe, expect, it } from "vitest";
import { notFoundInProduction } from "./devOnly.ts";

function run(nodeEnv: string | undefined) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = nodeEnv;
  const result: { status?: number; body?: unknown; next: boolean } = { next: false };
  const res = {
    status(code: number) {
      result.status = code;
      return this;
    },
    json(body: unknown) {
      result.body = body;
    },
  };
  notFoundInProduction({} as never, res as never, () => {
    result.next = true;
  });
  process.env.NODE_ENV = previous;
  return result;
}

describe("notFoundInProduction", () => {
  it("hides the route in production", () => {
    expect(run("production")).toEqual({
      status: 404,
      body: { error: "Not found" },
      next: false,
    });
  });

  it("continues outside production", () => {
    expect(run("development").next).toBe(true);
  });
});
