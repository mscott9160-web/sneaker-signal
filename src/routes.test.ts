import { describe, expect, it } from "vitest";
import { isEditorPath } from "./routes";

describe("isEditorPath", () => {
  it("matches only the release desk", () => {
    expect(isEditorPath("/editor")).toBe(true);
    expect(isEditorPath("/editor/")).toBe(true);
    expect(isEditorPath("/")).toBe(false);
    expect(isEditorPath("/editorial")).toBe(false);
  });
});
