export const releaseStatuses = [
  "tentative",
  "confirmed",
  "postponed",
  "cancelled",
  "restock",
  "sold_out",
] as const;

export const launchTypes = ["online", "in_store", "raffle", "draw", "restock", "unknown"] as const;

// The database derives the tier from the type; these labels only explain it.
export const sourceTypes = [
  { value: "brand", label: "Official brand (tier 1)" },
  { value: "retailer", label: "Authorized retailer (tier 2)" },
  { value: "licensed_feed", label: "Licensed feed (tier 3)" },
  { value: "editorial", label: "Editorial report (tier 4)" },
  { value: "community", label: "Community tip (tier 5)" },
  { value: "ai_assist", label: "AI-assisted (tier 5)" },
] as const;

export const coverageFields = [
  { value: "release_at", label: "Launch date" },
  { value: "retail_price", label: "Price" },
  { value: "launch_type", label: "Launch type" },
  { value: "status", label: "Status" },
  { value: "product", label: "Product details" },
] as const;

export const editorTimezones = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
];

export type EditorialStatus =
  "imported" | "needs_review" | "approved" | "scheduled" | "published" | "rejected" | "archived";

export type EditorSource = {
  source_id: string;
  field_coverage: string[];
  verification_status: string;
  editor_notes: string | null;
  sources: { publisher: string; url: string; reliability_tier: number } | null;
};

export type EditorRelease = {
  id: string;
  release_at: string | null;
  launch_time_known?: boolean;
  release_timezone: string;
  retail_price: number | null;
  launch_type: string;
  status: string;
  editorial_status: EditorialStatus;
  products: {
    name: string;
    colorway: string | null;
    style_code: string | null;
    image_url: string | null;
    brands: { name: string; slug: string } | null;
  } | null;
  retailer_launches: { retailer_id: string; launch_url: string }[];
  release_sources: EditorSource[];
};

export type ReleaseForm = {
  brand_slug: string;
  product_name: string;
  colorway: string;
  style_code: string;
  image_url: string;
  launch_local: string;
  /** "true" or "false", kept as text like every other form value. */
  launch_time_known: string;
  release_timezone: string;
  retail_price: string;
  launch_type: string;
  status: string;
};

export type EditorFilter = "drafts" | "published" | "archived";

export function filterFor(status: EditorialStatus): EditorFilter {
  return status === "published" || status === "archived" ? status : "drafts";
}

/** Official sources first, in an order that does not change between reloads. */
export function sortSources(sources: EditorSource[]) {
  return sources.toSorted(
    (a, b) =>
      (a.sources?.reliability_tier ?? 9) - (b.sources?.reliability_tier ?? 9) ||
      a.source_id.localeCompare(b.source_id),
  );
}

/** A checked tier 5 source never counts toward publishing, so it must not read as verified. */
export function sourceBadge(source: EditorSource) {
  return source.verification_status === "verified" && (source.sources?.reliability_tier ?? 5) >= 5
    ? "discovery only"
    : source.verification_status;
}

export function humanize(value: string) {
  return value.replace(/_/g, " ");
}

function timezoneOffsetMs(utcMs: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(utcMs))
      .map((part) => [part.type, Number(part.value)]),
  );
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** "2026-12-05T10:00" in `timeZone` to a UTC ISO string. Null for empty or malformed input. */
export function localInputToIso(local: string, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match.map(Number);
  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  // The second pass corrects the offset when the first guess crosses a daylight-saving change.
  const guess = wallClock - timezoneOffsetMs(wallClock, timeZone);
  return new Date(wallClock - timezoneOffsetMs(guess, timeZone)).toISOString();
}

/** UTC timestamp to the wall-clock value a datetime-local input expects. */
export function isoToLocalInput(iso: string | null, timeZone: string) {
  const utc = iso ? new Date(iso).getTime() : Number.NaN;
  if (!Number.isFinite(utc)) return "";
  return new Date(utc + timezoneOffsetMs(utc, timeZone)).toISOString().slice(0, 16);
}

export function releaseToForm(release: EditorRelease | null): ReleaseForm {
  const timezone = release?.release_timezone ?? "America/New_York";
  return {
    brand_slug: release?.products?.brands?.slug ?? "",
    product_name: release?.products?.name ?? "",
    colorway: release?.products?.colorway ?? "",
    style_code: release?.products?.style_code ?? "",
    image_url: release?.products?.image_url ?? "",
    launch_local: isoToLocalInput(release?.release_at ?? null, timezone),
    launch_time_known: release?.launch_time_known === false ? "false" : "true",
    release_timezone: timezone,
    retail_price: release?.retail_price == null ? "" : String(release.retail_price),
    launch_type: release?.launch_type ?? "online",
    status: release?.status ?? "tentative",
  };
}

/**
 * Builds the editor_save_release payload. With an original form, only changed fields are sent so
 * the database leaves everything else alone. A cleared field is sent as null.
 */
export function formToFields(form: ReleaseForm, original: ReleaseForm | null) {
  const fields: Record<string, string | null> = {};
  for (const key of Object.keys(form) as (keyof ReleaseForm)[]) {
    if (key === "launch_local") continue;
    const value = form[key].trim();
    if (!original || value !== original[key].trim()) fields[key] = value || null;
  }
  if (
    !original ||
    form.launch_local !== original.launch_local ||
    form.release_timezone !== original.release_timezone ||
    form.launch_time_known !== original.launch_time_known
  )
    fields.release_at = localInputToIso(form.launch_local, form.release_timezone);
  return fields;
}

export function describeLaunch(releaseAt: string | null, timeZone: string, timeKnown = true) {
  if (!releaseAt) return "Launch date to be confirmed";
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(timeKnown ? { hour: "numeric", minute: "2-digit", timeZoneName: "short" } : {}),
  }).format(new Date(releaseAt));
  return timeKnown ? date : `${date}, time not announced`;
}
