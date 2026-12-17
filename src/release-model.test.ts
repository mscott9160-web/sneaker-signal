import { describe, expect, it } from "vitest";
import { catalogLoadFailure, isVerifiedRelease, matchesSearch } from "./release-model";

describe("release model", () => {
  it("returns a retryable unavailable state after an unexpected catalog load failure", () => {
    expect(catalogLoadFailure()).toEqual({
      releases: [],
      loading: false,
      loadError: "Releases are unavailable right now. Please try again.",
      dataSource: "demo",
    });
  });

  it("finds a release by brand, name, or nickname, in any order", () => {
    const release = { brand: "NIKE", name: "Women's Air Jordan 4", color: "Pink Thunder" };
    for (const search of ["", "  jordan  ", "Pink", "pink jordan", "womens", "Women’s nike"])
      expect(matchesSearch(release, search), search).toBe(true);
    for (const search of ["samba", "pink samba"])
      expect(matchesSearch(release, search), search).toBe(false);
  });

  it("recognizes only confirmed releases and restocks as verified", () => {
    expect(isVerifiedRelease("confirmed")).toBe(true);
    expect(isVerifiedRelease("restock")).toBe(true);
    expect(isVerifiedRelease("tentative")).toBe(false);
    expect(isVerifiedRelease("cancelled")).toBe(false);
  });
});
