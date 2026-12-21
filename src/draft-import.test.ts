import { describe, expect, it } from "vitest";
import initialSchema from "../supabase/migrations/202608160001_initial_schema.sql?raw";
import addedBrands from "../supabase/migrations/202612170001_add_supported_brands.sql?raw";
import { officialHosts, parseDrafts } from "./draft-import";
import type { EditorRelease } from "./editor-model";

const url = "https://www.nike.com/launch/t/caitlin-1-sea-of-red";
const entry = {
  brand: "nike",
  name: "Caitlin 1",
  colorway: "Sea of Red",
  style_code: "IH7423-601",
  launch_local: "2026-12-21T10:00",
  timezone: "America/New_York",
  price: 140,
  launch_type: "unknown",
  status: "confirmed",
  retailer_url: url,
  sources: [{ type: "brand", publisher: "Nike", url, coverage: ["release_at", "retail_price"] }],
  notes: "Confirm the time.",
};
const parse = (releases: unknown[], existing: EditorRelease[] = []) =>
  parseDrafts(JSON.stringify({ version: 1, releases }), existing);

it("knows the official site of every brand in the migrations", () => {
  const brands = [initialSchema, addedBrands].flatMap((sql) => [
    ...sql.matchAll(/\('[^']+', '([a-z-]+)', '(https:[^']+)'\)/g),
  ]);
  expect(brands.map(([, slug]) => slug).sort()).toEqual(Object.keys(officialHosts).sort());
  for (const [, slug, url] of brands)
    expect(`.${new URL(url).hostname}`.endsWith(`.${officialHosts[slug]}`)).toBe(true);
});

describe("parseDrafts", () => {
  it("builds a draft payload with the launch time in UTC", () => {
    const { drafts, problems } = parse([entry]);
    expect(problems).toEqual([]);
    expect(drafts[0]).toMatchObject({ retailer_url: url, notes: "Confirm the time." });
    expect(drafts[0].fields).toEqual({
      brand_slug: "nike",
      product_name: "Caitlin 1",
      colorway: "Sea of Red",
      style_code: "IH7423-601",
      release_at: "2026-12-21T15:00:00.000Z",
      launch_time_known: "true",
      release_timezone: "America/New_York",
      retail_price: "140",
      launch_type: "unknown",
      status: "confirmed",
    });
  });

  it("reads a date without a time as a launch day whose time is not announced", () => {
    const { drafts, problems } = parse([{ ...entry, launch_local: "2026-12-21" }]);
    expect(problems).toEqual([]);
    expect(drafts[0].fields).toMatchObject({
      release_at: "2026-12-21T05:00:00.000Z",
      launch_time_known: "false",
    });
    expect(parse([{ ...entry, launch_local: "2027-02-30" }]).problems).toHaveLength(1);
  });

  it("keeps missing facts empty and defaults to tentative", () => {
    const { brand, name, style_code, sources } = entry;
    const { drafts } = parse([{ brand, name, style_code, sources }]);
    expect(drafts[0].fields).toMatchObject({
      release_at: null,
      retail_price: null,
      status: "tentative",
      launch_type: "unknown",
    });
  });

  it.each([
    ["an image", { image_url: "https://example.com/a.jpg" }],
    ["a publishing state", { editorial_status: "published" }],
    ["an unsupported brand", { brand: "constructor" }],
    ["a missing style code", { style_code: " " }],
    ["a text price", { price: "140" }],
    ["a zero price", { price: 0 }],
    ["a date that does not exist", { launch_local: "2027-02-30T10:00" }],
    ["an unknown timezone", { timezone: "Mars/Base" }],
    ["a lookalike retailer", { retailer_url: "https://nike.com.evil.example/x" }],
    ["a lookalike suffix", { retailer_url: "https://notnike.com/x" }],
    ["a link with credentials", { retailer_url: "https://nike.com@evil.example/x" }],
    ["a script link", { retailer_url: "javascript:alert(1)" }],
    ["no sources", { sources: [] }],
    ["an unofficial brand source", { sources: [{ ...entry.sources[0], url: "https://a.com/" }] }],
    ["an untrusted source type", { sources: [{ ...entry.sources[0], type: "retailer" }] }],
    ["unknown coverage", { sources: [{ ...entry.sources[0], coverage: ["vibes"] }] }],
  ])("rejects %s without dropping good entries", (_label, change) => {
    const { drafts, problems } = parse([
      { ...entry, ...change },
      { ...entry, style_code: "OK-1" },
    ]);
    expect(problems).toHaveLength(1);
    expect(drafts.map((draft) => draft.style_code)).toEqual(["OK-1"]);
  });

  it("skips shoes already on the desk or repeated in the file", () => {
    const existing = { products: { style_code: "ih7423-601" } } as EditorRelease;
    expect(parse([entry], [existing]).drafts).toEqual([]);
    const repeated = parse([entry, entry]);
    expect(repeated.drafts).toHaveLength(1);
    expect(repeated.problems[0]).toContain("already on the release desk");
  });

  it.each(["not json", "[]", '{"version":2,"releases":[]}'])("refuses the file %s", (json) => {
    const { drafts, problems } = parseDrafts(json, []);
    expect(drafts).toEqual([]);
    expect(problems).toHaveLength(1);
  });
});
