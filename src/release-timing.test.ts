import { describe, expect, it } from "vitest";
import { buildDemoReleases } from "./release-data";
import {
  calendarDaysUntil,
  emptyCatalogMessage,
  isPastRelease,
  releasesForTab,
  releaseStatusLabel,
} from "./release-timing";

// 11:30 PM on December 15 in New York, already December 16 in UTC.
const now = new Date("2026-12-16T04:30:00Z");
const release = (id: string, releaseDate: string | null, status = "confirmed") => ({
  id,
  releaseDate,
  releaseTimezone: "America/New_York",
  status,
});

const older = release("older", "2026-11-01T15:00:00Z");
const yesterday = release("yesterday", "2026-12-14T15:00:00Z");
const today = release("today", "2026-12-15T15:00:00Z");
const sixDays = release("six-days", "2026-12-21T15:00:00Z");
const sevenDays = release("seven-days", "2026-12-22T15:00:00Z");
const undated = release("undated", null, "tentative");
const all = [older, yesterday, today, sixDays, sevenDays, undated];
const ids = (tab: Parameters<typeof releasesForTab>[1], saved: string[] = []) =>
  releasesForTab(all, tab, saved, now).map(({ id }) => id);

describe("release timing", () => {
  it("counts days on the release's own calendar, including across a clock change", () => {
    expect(calendarDaysUntil("2026-12-15T15:00:00Z", "America/New_York", now)).toBe(0);
    expect(calendarDaysUntil("2026-12-15T15:00:00Z", "UTC", now)).toBe(-1);
    expect(
      calendarDaysUntil("2026-11-02T05:30:00Z", "America/New_York", new Date("2026-11-01T04:30Z")),
    ).toBe(1);
  });

  it("keeps a release upcoming through launch day, then moves it to past", () => {
    expect(isPastRelease(today, now)).toBe(false);
    expect(isPastRelease(today, new Date("2026-12-16T05:00:00Z"))).toBe(true);
  });

  it("treats expired as past, and postponed or undated as not past", () => {
    expect(isPastRelease({ ...sevenDays, status: "expired" }, now)).toBe(true);
    expect(isPastRelease({ ...older, status: "postponed" }, now)).toBe(false);
    expect(isPastRelease(undated, now)).toBe(false);
  });

  it("puts every release in exactly one of upcoming and past", () => {
    expect(ids("Upcoming")).toEqual(["today", "six-days", "seven-days", "undated"]);
    expect(ids("Past")).toEqual(["yesterday", "older"]);
  });

  it("limits this week to today and the next six days", () => {
    expect(ids("This week")).toEqual(["today", "six-days"]);
  });

  it("keeps saved releases after their date passes", () => {
    expect(ids("Saved", ["older", "seven-days"])).toEqual(["older", "seven-days"]);
  });

  it("does not call a passed launch confirmed, but keeps other outcomes", () => {
    expect(releaseStatusLabel(yesterday, now)).toBe("DATE PASSED");
    expect(releaseStatusLabel({ ...yesterday, status: "sold out" }, now)).toBe("SOLD OUT");
    expect(releaseStatusLabel(today, now)).toBe("CONFIRMED");
    expect(releaseStatusLabel({ ...today, status: "" }, now)).toBe("Today");
    expect(releaseStatusLabel({ ...sixDays, status: "" }, now)).toBe("In 6 days");
  });

  it("never shows a demo release as past, whatever today's date is", () => {
    for (const date of ["2026-12-31T23:59:00Z", "2028-02-28T02:00:00Z"]) {
      const demo = buildDemoReleases(new Date(date));
      expect(releasesForTab(demo, "Upcoming", [], new Date(date))).toHaveLength(demo.length);
    }
    expect(buildDemoReleases(new Date("2026-12-30T12:00:00Z"))[0]).toEqual(
      expect.objectContaining({ day: "01", month: "JAN", provenance: "demo" }),
    );
  });

  it("explains why the list is empty", () => {
    expect(emptyCatalogMessage("Upcoming", "", 0)).toMatch(/published yet/);
    expect(emptyCatalogMessage("Upcoming", "", 3)).toMatch(/No upcoming releases right now/);
    expect(emptyCatalogMessage("Past", " ", 3)).toMatch(/No past releases yet/);
    expect(emptyCatalogMessage("Saved", "samba", 3)).toMatch(/saved releases match your search/);
  });
});
