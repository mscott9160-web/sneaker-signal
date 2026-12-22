import { describe, expect, it } from "vitest";
import { readUnsubscribeToken } from "./unsubscribe";

describe("unsubscribe link", () => {
  it("reads a well-formed token", () => {
    expect(readUnsubscribeToken("?token=6b268f63-a779-4d73-8b83-cc573b30beb9")).toBe(
      "6b268f63-a779-4d73-8b83-cc573b30beb9",
    );
  });

  it("treats a missing or damaged token as a broken link", () => {
    expect(readUnsubscribeToken("")).toBeNull();
    expect(readUnsubscribeToken("?token=6b268f63-a779")).toBeNull();
    expect(readUnsubscribeToken("?token=<script>")).toBeNull();
  });
});
