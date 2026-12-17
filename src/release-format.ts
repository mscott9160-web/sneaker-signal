import { formatLaunchTime, type Release, type RetailerLaunch } from "./release-data";

export function formatReleaseDateTime(release: Pick<Release, "releaseDate" | "releaseTimezone">) {
  if (!release.releaseDate) return "Launch time TBC";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: release.releaseTimezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(release.releaseDate));
}

export function formatRetailerTime(
  retailer: Pick<RetailerLaunch, "launchAt">,
  release: Pick<Release, "releaseTimezone">,
) {
  return formatLaunchTime(retailer.launchAt, release.releaseTimezone) ?? "Launch time TBC";
}

/** Says when an editor last checked a release. It does not claim that the launch is certain. */
export function formatLastChecked(timestamp: string | null) {
  if (!timestamp) return "Not checked yet";
  const date = new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "America/New_York",
  });
  return `Last checked ${date.format(new Date(timestamp))}`;
}

export function retailerActionLabel(launchType: string, availabilityStatus: string, past: boolean) {
  if (past) return "View launch details";
  if (["raffle", "draw"].includes(launchType)) return "Enter raffle";
  if (
    ["online", "in_store", "restock"].includes(launchType) &&
    !["sold_out", "cancelled"].includes(availabilityStatus)
  )
    return "Shop";
  return "View launch details";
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
