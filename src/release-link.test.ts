import { describe, expect, it } from "vitest";
import { releaseIdFromSearch, releasePath } from "./release-link";

describe("release links", () => {
  it("round-trips a release id through the address", () => {
    const path = releasePath("demo 1&x=2");
    expect(releaseIdFromSearch(path.slice(path.indexOf("?")))).toBe("demo 1&x=2");
  });

  it("ignores a missing or empty id", () => {
    expect(releaseIdFromSearch("")).toBeNull();
    expect(releaseIdFromSearch("?release=")).toBeNull();
    expect(releaseIdFromSearch("?other=1")).toBeNull();
  });
});
