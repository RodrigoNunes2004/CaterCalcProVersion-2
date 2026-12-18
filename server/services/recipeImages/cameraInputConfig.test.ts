import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

describe("RecipeImageAttachments camera configuration", () => {
  const source = readFileSync(
    path.resolve("src/components/RecipeImageAttachments.tsx"),
    "utf8"
  );

  it("configures native camera capture with environment-facing capture", () => {
    expect(source).toContain('capture="environment"');
    expect(source).toContain('accept="image/*"');
    expect(source).toContain('type="file"');
    expect(source).not.toContain("getDisplayMedia");
    expect(source).not.toContain("getUserMedia");
  });

  it("scopes paste handling so ordinary text fields are not hijacked", () => {
    expect(source).toContain("focusInside");
    expect(source).toContain('window.addEventListener("paste"');
  });
});
