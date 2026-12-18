import { describe, expect, it } from "vitest";
import {
  formatMinutesTotal,
  formatMoneyNz,
  formatPercent,
  formatServings,
  parseFiniteNumber,
} from "./numericDisplay";

describe("numericDisplay", () => {
  it("returns null for invalid numbers", () => {
    expect(parseFiniteNumber("not-a-number", null)).toBeNull();
    expect(parseFiniteNumber(Number.NaN, null)).toBeNull();
    expect(parseFiniteNumber(undefined, 0)).toBe(0);
  });

  it("formats servings without NaN", () => {
    expect(formatServings(undefined)).toBe("—");
    expect(formatServings(12)).toBe("12");
  });

  it("formats combined prep minutes safely", () => {
    expect(formatMinutesTotal(undefined, undefined)).toBe("—");
    expect(formatMinutesTotal(20, 18)).toBe("38m");
    expect(formatMinutesTotal("bad", 10)).toBe("10m");
  });

  it("formats money and percent", () => {
    expect(formatMoneyNz(1234.5)).toMatch(/\$1,234\.50/);
    expect(formatPercent(28.456)).toBe("28.5%");
  });
});