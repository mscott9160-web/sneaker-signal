import { describe, expect, it } from "vitest";
import {
  filterFor,
  describeLaunch,
  formToFields,
  isoToLocalInput,
  localInputToIso,
  releaseToForm,
  sortSources,
  sourceBadge,
  type EditorRelease,
  type EditorSource,
} from "./editor-model";

const release: EditorRelease = {
  id: "r1",
  release_at: "2026-12-05T15:00:30Z",
  release_timezone: "America/New_York",
  retail_price: 150,
  launch_type: "online",
  status: "confirmed",
  editorial_status: "published",
  products: {
    name: "Air Max 1",
    colorway: "Red",
    style_code: null,
    image_url: null,
    brands: { name: "Nike", slug: "nike" },
  },
  retailer_launches: [],
  release_sources: [],
};

describe("launch time conversion", () => {
  it.each([
    ["2026-12-05T10:00", "America/New_York", "2026-12-05T15:00:00.000Z"],
    ["2026-07-05T10:00", "America/New_York", "2026-07-05T14:00:00.000Z"],
    ["2026-07-05T10:00", "America/Phoenix", "2026-07-05T17:00:00.000Z"],
    ["2026-03-08T10:00", "America/New_York", "2026-03-08T14:00:00.000Z"],
    ["2026-11-01T10:00", "America/New_York", "2026-11-01T15:00:00.000Z"],
  ])("converts %s in %s and back", (local, zone, iso) => {
    expect(localInputToIso(local, zone)).toBe(iso);
    expect(isoToLocalInput(iso, zone)).toBe(local);
  });

  it("treats empty or malformed input as no launch time", () => {
    expect(localInputToIso("", "America/New_York")).toBeNull();
    expect(localInputToIso("Dec 5", "America/New_York")).toBeNull();
    expect(isoToLocalInput(null, "America/New_York")).toBe("");
  });
});

describe("release form payload", () => {
  it("sends every field for a new release, with empty values as null", () => {
    const form = {
      ...releaseToForm(null),
      brand_slug: "nike",
      product_name: "  Air Max 1 ",
      launch_local: "2026-12-05T10:00",
    };
    expect(formToFields(form, null)).toEqual({
      brand_slug: "nike",
      product_name: "Air Max 1",
      colorway: null,
      style_code: null,
      image_url: null,
      release_at: "2026-12-05T15:00:00.000Z",
      release_timezone: "America/New_York",
      retail_price: null,
      launch_time_known: "true",
      launch_type: "online",
      status: "tentative",
    });
  });

  it("sends the launch day again when the time becomes unannounced", () => {
    const original = releaseToForm(release);
    expect(
      formToFields(
        { ...original, launch_time_known: "false", launch_local: "2026-12-05T00:00" },
        original,
      ),
    ).toEqual({ launch_time_known: "false", release_at: "2026-12-05T05:00:00.000Z" });
    expect(releaseToForm({ ...release, launch_time_known: false }).launch_time_known).toBe("false");
    expect(describeLaunch("2026-12-05T05:00:00Z", "America/New_York", false)).toBe(
      "Dec 5, 2026, time not announced",
    );
  });

  it("sends only what changed on a correction and never rewrites an untouched launch time", () => {
    const original = releaseToForm(release);
    expect(formToFields(original, original)).toEqual({});
    expect(formToFields({ ...original, retail_price: "160", colorway: "" }, original)).toEqual({
      retail_price: "160",
      colorway: null,
    });
  });

  it("recalculates the launch time when only the timezone changes", () => {
    const original = releaseToForm(release);
    expect(
      formToFields({ ...original, release_timezone: "America/Los_Angeles" }, original),
    ).toEqual({
      release_timezone: "America/Los_Angeles",
      release_at: "2026-12-05T18:00:00.000Z",
    });
  });
});

describe("sources", () => {
  const source = (id: string, tier: number, status: string): EditorSource => ({
    source_id: id,
    field_coverage: [],
    verification_status: status,
    editor_notes: null,
    sources: { publisher: id, url: "https://example.com", reliability_tier: tier },
  });

  it("never labels a tier 5 source as verified", () => {
    expect(sourceBadge(source("ai", 5, "verified"))).toBe("discovery only");
    expect(sourceBadge(source("ai", 5, "pending"))).toBe("pending");
    expect(sourceBadge(source("brand", 1, "verified"))).toBe("verified");
  });

  it("keeps official sources first in a stable order", () => {
    const sources = [
      source("c", 5, "pending"),
      source("b", 1, "pending"),
      source("a", 1, "pending"),
    ];
    expect(sortSources(sources).map(({ source_id }) => source_id)).toEqual(["a", "b", "c"]);
  });
});

describe("editor filters", () => {
  it("treats every state that is not public or archived as a draft", () => {
    expect(filterFor("needs_review")).toBe("drafts");
    expect(filterFor("approved")).toBe("drafts");
    expect(filterFor("published")).toBe("published");
    expect(filterFor("archived")).toBe("archived");
  });
});
