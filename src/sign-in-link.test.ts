import { describe, expect, it } from "vitest";
import { readSignInLinkError } from "./sign-in-link";

const site = "https://example.com";

describe("failed sign-in links", () => {
  it("explains an expired or used link and cleans the address", () => {
    const problem = readSignInLinkError(
      `${site}/settings/notifications#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired&sb=`,
    );
    expect(problem?.message).toMatch(/expired or was already used/);
    expect(problem?.path).toBe("/settings/notifications");
  });

  it("reads errors from the query and keeps the shared release", () => {
    const problem = readSignInLinkError(`${site}/?release=abc&error=server_error`);
    expect(problem?.message).toMatch(/did not work/);
    expect(problem?.path).toBe("/?release=abc");
  });

  it("leaves ordinary and successful addresses alone", () => {
    for (const path of ["/", "/?release=abc", "/#releases", "/#access_token=a&refresh_token=b"])
      expect(readSignInLinkError(site + path)).toBeNull();
  });
});
