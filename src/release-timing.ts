import type { Release } from "./release-data";

export const releaseTabs = ["Upcoming", "This week", "Past", "Saved"] as const;
export type ReleaseTab = (typeof releaseTabs)[number];

export const tabHeadings: Record<ReleaseTab, string> = {
  Upcoming: "Upcoming releases",
  "This week": "Releases this week",
  Past: "Past releases",
  Saved: "Saved releases",
};

type Timed = Pick<Release, "releaseDate" | "releaseTimezone" | "status">;

/** Whole calendar days from now until a timestamp, counted in the given timezone. */
export function calendarDaysUntil(timestamp: string, timeZone: string, now = new Date()) {
  const dayNumber = (date: Date) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(date);
    const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
    return Date.UTC(value("year"), value("month") - 1, value("day")) / 86_400_000;
  };
  return dayNumber(new Date(timestamp)) - dayNumber(now);
}

/**
 * A release stays upcoming through its launch day, in its own timezone. A postponed release has not
 * launched, so an old date does not make it past.
 */
export function isPastRelease(release: Timed, now = new Date()) {
  if (release.status === "expired") return true;
  if (release.status === "postponed" || !release.releaseDate) return false;
  return calendarDaysUntil(release.releaseDate, release.releaseTimezone, now) < 0;
}

/** True when the stored date will not happen: the release was cancelled, or postponed past it. */
export function isPlannedDateDropped(release: Timed, now = new Date()) {
  if (release.status === "cancelled") return true;
  return (
    release.status === "postponed" &&
    release.releaseDate !== null &&
    calendarDaysUntil(release.releaseDate, release.releaseTimezone, now) < 0
  );
}

/** Undated releases sort last in the newest-first past list. */
const launchTime = (release: Timed) =>
  release.releaseDate ? new Date(release.releaseDate).getTime() : 0;

export function releasesForTab<T extends Timed & { id: string }>(
  releases: T[],
  tab: ReleaseTab,
  savedIds: string[],
  now = new Date(),
): T[] {
  if (tab === "Saved") return releases.filter((release) => savedIds.includes(release.id));
  if (tab === "Past")
    return releases
      .filter((release) => isPastRelease(release, now))
      .sort((a, b) => launchTime(b) - launchTime(a));
  const upcoming = releases.filter((release) => !isPastRelease(release, now));
  if (tab === "Upcoming") return upcoming;
  return upcoming.filter((release) => {
    if (!release.releaseDate) return false;
    const days = calendarDaysUntil(release.releaseDate, release.releaseTimezone, now);
    return days >= 0 && days < 7;
  });
}

export function releaseStatusLabel(release: Timed, now = new Date()) {
  const past = isPastRelease(release, now);
  // "Confirmed" alone would read as still to come once the date is behind us.
  if (past && ["", "confirmed", "tentative"].includes(release.status)) return "DATE PASSED";
  if (release.status) return release.status.replace(/_/g, " ").toUpperCase();
  if (!release.releaseDate) return "";
  const days = calendarDaysUntil(release.releaseDate, release.releaseTimezone, now);
  if (days === 0) return "Today";
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}

/** Explains an empty list without implying a search when the visitor did not search. */
export function emptyCatalogMessage(tab: ReleaseTab, search: string, releaseCount: number) {
  if (releaseCount === 0) return "No releases are published yet. Check back soon.";
  if (search.trim())
    return {
      Upcoming: "No upcoming releases match your search.",
      "This week": "No releases this week match your search.",
      Past: "No past releases match your search.",
      Saved: "No saved releases match your search.",
    }[tab];
  return {
    Upcoming: "No upcoming releases right now. Check back soon.",
    "This week": "No releases are scheduled this week.",
    Past: "No past releases yet.",
    Saved: "You have not saved any releases yet.",
  }[tab];
}
