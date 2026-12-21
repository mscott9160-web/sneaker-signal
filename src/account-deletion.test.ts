import { describe, expect, it } from "vitest";
import { deletionOutcome, isConfirmed } from "./account-deletion";

describe("account deletion page", () => {
  it("accepts the confirmation word in any letter case", () => {
    expect(isConfirmed(" delete ")).toBe(true);
    expect(isConfirmed("Delete")).toBe(true);
    expect(isConfirmed("delete my account")).toBe(false);
    expect(isConfirmed("")).toBe(false);
  });

  it.each([
    [200, undefined, "deleted"],
    [403, "sign_in_again", "sign_in_again"],
    [401, "signed_out", "sign_in_again"],
    [403, "editor", "editor"],
    [503, "editor_check_failed", "refused"],
    [500, "failed", "refused"],
    [504, undefined, "unknown"],
    [null, undefined, "unknown"],
  ] as const)("reads status %s with reason %s as %s", (status, reason, outcome) => {
    expect(deletionOutcome(status, reason)).toBe(outcome);
  });
});
