import {
  coverageFields,
  editorTimezones,
  isoToLocalInput,
  launchTypes,
  localInputToIso,
  releaseStatuses,
  type EditorRelease,
} from "./editor-model";

// Research files are written by an AI agent that reads untrusted web pages, so nothing in them is
// trusted: official links must be on the brand's own site, and images are never accepted.
export const officialHosts: Record<string, string> = {
  nike: "nike.com",
  adidas: "adidas.com",
  "new-balance": "newbalance.com",
  saucony: "saucony.com",
  asics: "asics.com",
  puma: "puma.com",
  reebok: "reebok.com",
  converse: "converse.com",
  vans: "vans.com",
  hoka: "hoka.com",
  on: "on.com",
  salomon: "salomon.com",
};

export type DraftSource = {
  type: "brand" | "editorial";
  publisher: string;
  url: string;
  coverage: string[];
};

export type ReleaseDraft = {
  brand: string;
  name: string;
  style_code: string;
  retailer_url: string | null;
  notes: string;
  sources: DraftSource[];
  /** The editor_save_release payload. */
  fields: Record<string, string | null>;
};

export type ParsedDrafts = { drafts: ReleaseDraft[]; problems: string[] };

const releaseKeys = [
  "brand",
  "name",
  "colorway",
  "style_code",
  "launch_local",
  "timezone",
  "price",
  "launch_type",
  "status",
  "retailer_url",
  "sources",
  "notes",
];

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

function httpsHost(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port
      ? url.hostname
      : null;
  } catch {
    return null;
  }
}

function isOfficial(url: string, brand: string) {
  const host = httpsHost(url);
  const official = Object.hasOwn(officialHosts, brand) ? officialHosts[brand] : null;
  return !!host && !!official && (host === official || host.endsWith(`.${official}`));
}

function parseSource(value: unknown, brand: string): DraftSource | string {
  if (!isObject(value)) return "a source is not an object";
  const { type, coverage } = value;
  const url = text(value.url);
  const publisher = text(value.publisher);
  if (type !== "brand" && type !== "editorial") return "a source must be brand or editorial";
  if (!publisher) return "a source has no publisher";
  if (!httpsHost(url)) return "a source link is not a safe https address";
  if (type === "brand" && !isOfficial(url, brand))
    return `a brand source is not on the official ${brand} site`;
  if (
    !Array.isArray(coverage) ||
    coverage.length === 0 ||
    !coverage.every((field) => coverageFields.some((known) => known.value === field))
  )
    return "a source does not list valid fields it supports";
  return { type, publisher, url, coverage };
}

function parseRelease(value: Json): ReleaseDraft | string {
  const unknown = Object.keys(value).filter((key) => !releaseKeys.includes(key));
  if (unknown.length) return `unknown fields: ${unknown.join(", ")}`;

  const brand = text(value.brand);
  const name = text(value.name);
  const styleCode = text(value.style_code);
  const timezone = text(value.timezone) || "America/New_York";
  const launchType = text(value.launch_type) || "unknown";
  const status = text(value.status) || "tentative";
  const retailerUrl = text(value.retailer_url) || null;
  const price = value.price ?? null;

  if (!Object.hasOwn(officialHosts, brand)) return "the brand is not supported";
  if (!name) return "the name is missing";
  if (!styleCode) return "the style code is missing";
  if (!(editorTimezones as readonly string[]).includes(timezone)) return "the timezone is invalid";
  if (!(launchTypes as readonly string[]).includes(launchType)) return "the launch type is invalid";
  if (!(releaseStatuses as readonly string[]).includes(status)) return "the status is invalid";
  if (price !== null && !(typeof price === "number" && Number.isFinite(price) && price > 0))
    return "the price must be a number above zero";
  if (retailerUrl && !isOfficial(retailerUrl, brand))
    return `the retailer link is not on the official ${brand} site`;

  // A date alone, such as 2027-01-09, means the brand has not announced the time.
  const given = text(value.launch_local);
  const timeKnown = !/^\d{4}-\d{2}-\d{2}$/.test(given);
  const local = timeKnown ? given : `${given}T00:00`;
  if (value.launch_local != null && !given) return "the launch time is invalid";
  const releaseAt = local ? localInputToIso(local, timezone) : null;
  // The round trip also catches dates that do not exist, such as February 30.
  if (local && isoToLocalInput(releaseAt, timezone) !== local) return "the launch time is invalid";

  if (!Array.isArray(value.sources) || value.sources.length === 0) return "there are no sources";
  const sources: DraftSource[] = [];
  for (const item of value.sources) {
    const source = parseSource(item, brand);
    if (typeof source === "string") return source;
    sources.push(source);
  }

  return {
    brand,
    name,
    style_code: styleCode,
    retailer_url: retailerUrl,
    notes: text(value.notes),
    sources,
    fields: {
      brand_slug: brand,
      product_name: name,
      colorway: text(value.colorway) || null,
      style_code: styleCode,
      release_at: releaseAt,
      launch_time_known: timeKnown ? "true" : "false",
      release_timezone: timezone,
      retail_price: price === null ? null : String(price),
      launch_type: launchType,
      status,
    },
  };
}

/** Reads a research file. Bad entries are reported and skipped; good ones are kept. */
export function parseDrafts(json: string, existing: EditorRelease[]): ParsedDrafts {
  let file: unknown;
  try {
    file = JSON.parse(json);
  } catch {
    return { drafts: [], problems: ["This is not a valid research file."] };
  }
  if (!isObject(file) || file.version !== 1 || !Array.isArray(file.releases))
    return { drafts: [], problems: ["This is not a version 1 research file."] };

  // Style codes identify a shoe, so they also stop the same file being imported twice.
  const seen = new Set(existing.map((item) => item.products?.style_code?.trim().toUpperCase()));
  const drafts: ReleaseDraft[] = [];
  const problems: string[] = [];
  file.releases.forEach((value: unknown, index) => {
    const label = (isObject(value) && text(value.name)) || `Release ${index + 1}`;
    const draft = isObject(value) ? parseRelease(value) : "it is not an object";
    if (typeof draft === "string") problems.push(`${label}: ${draft}.`);
    else if (seen.has(draft.style_code.toUpperCase()))
      problems.push(`${label}: ${draft.style_code} is already on the release desk.`);
    else {
      seen.add(draft.style_code.toUpperCase());
      drafts.push(draft);
    }
  });
  return { drafts, problems };
}
