import { formatLaunchTime, type Release, type RetailerLaunch } from "./release-data";
import { isVerifiedRelease } from "./release-model";
import { calendarDaysUntil, isPastRelease, isPlannedDateDropped } from "./release-timing";

type Scheduled = Pick<Release, "releaseDate" | "releaseTimezone" | "status"> & {
  timeKnown?: boolean;
};

/** Says in words when a date is not firm, so the meaning never depends on color alone. */
function withCertainty(text: string, release: Scheduled, now: Date) {
  if (isPlannedDateDropped(release, now)) return `Was ${text}`;
  return release.status === "tentative" ? `Expected ${text}` : text;
}

export function formatReleaseDateTime(release: Scheduled, now = new Date()) {
  if (!release.releaseDate) return "Launch time TBC";
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: release.releaseTimezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    ...(release.timeKnown === false
      ? {}
      : { hour: "numeric", minute: "2-digit", timeZoneName: "short" }),
  }).format(new Date(release.releaseDate));
  return withCertainty(
    release.timeKnown === false ? `${text}, time not announced` : text,
    release,
    now,
  );
}

/** Adds the date when a retailer does not launch on the release's main day. */
export function formatRetailerTime(
  retailer: Pick<RetailerLaunch, "launchAt">,
  release: Scheduled,
  now = new Date(),
) {
  const { launchAt } = retailer;
  const time = formatLaunchTime(launchAt, release.releaseTimezone);
  if (!launchAt || !time) return "Launch time TBC";
  // The stored time is only a placeholder for the day, so never show it.
  if (release.timeKnown === false) return "Time not announced";
  // Judge this retailer by its own date: a postponed release can have a new one here.
  const launch = { ...release, releaseDate: launchAt };
  const sameDay =
    release.releaseDate !== null &&
    calendarDaysUntil(launchAt, release.releaseTimezone, new Date(release.releaseDate)) === 0;
  if (sameDay) return withCertainty(time, launch, now);
  const date = new Intl.DateTimeFormat("en-US", {
    timeZone: release.releaseTimezone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(launchAt));
  return withCertainty(`${date}, ${time}`, launch, now);
}

/** The day an editor last checked a release, in US Eastern time. */
export function formatCheckedDate(timestamp: string | null) {
  if (!timestamp) return "Not yet";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "America/New_York",
  }).format(new Date(timestamp));
}

/** Says when an editor last checked a release. It does not claim that the launch is certain. */
export function formatLastChecked(timestamp: string | null) {
  return timestamp ? `Last checked ${formatCheckedDate(timestamp)}` : "Not checked yet";
}

/** "Tentative" alone, beside a confirmed release, would look like a contradiction. */
export function availabilityLabel(status: string) {
  return status === "tentative" ? "Availability not confirmed" : status.replace(/_/g, " ");
}

/** "Shop" promises that the shoe can be bought now, so it needs a verified launch that started. */
export function retailerActionLabel(
  retailer: Pick<RetailerLaunch, "name" | "launchAt" | "launchType" | "availabilityStatus">,
  release: Scheduled,
  now = new Date(),
) {
  const view = `View at ${retailer.name}`;
  if (
    isPastRelease(release, now) ||
    !isVerifiedRelease(release.status) ||
    ["sold_out", "cancelled"].includes(retailer.availabilityStatus)
  )
    return view;
  if (["raffle", "draw"].includes(retailer.launchType)) return "Enter raffle";
  const launchAt = retailer.launchAt ?? release.releaseDate;
  // Without an announced time, midnight is a guess, so never claim the shoe is on sale yet.
  const launched = release.timeKnown !== false && launchAt !== null && new Date(launchAt) <= now;
  return launched && ["online", "in_store", "restock"].includes(retailer.launchType)
    ? "Shop"
    : view;
}

const sourceTypeLabels: Record<string, string> = {
  brand: "Official brand site",
  retailer: "Retailer",
  licensed_feed: "Data partner",
  editorial: "News site",
  community: "Community tip",
  ai_assist: "AI research",
};

export function sourceTypeLabel(sourceType: string) {
  return sourceTypeLabels[sourceType] ?? "Other source";
}
