import { describe, expect, it } from "vitest";
import {
  availabilityLabel,
  formatCheckedDate,
  formatLastChecked,
  formatReleaseDateTime,
  formatRetailerTime,
  retailerActionLabel,
  sourceTypeLabel,
} from "./release-format";

const release = {
  releaseDate: "2026-12-19T15:00:00Z",
  releaseTimezone: "America/New_York",
  status: "confirmed",
};
const before = new Date("2026-12-18T12:00:00Z");
const after = new Date("2026-12-19T15:00:00Z");

describe("release wording", () => {
  it("shows the launch in its own timezone, without a technical zone name", () => {
    expect(formatReleaseDateTime(release)).toBe("Sat, Dec 19, 2026, 10:00 AM EST");
    expect(formatReleaseDateTime({ ...release, releaseDate: null })).toBe("Launch time TBC");
    expect(formatRetailerTime({ launchAt: null }, release)).toBe("Launch time TBC");
    expect(formatRetailerTime({ launchAt: release.releaseDate }, release)).toBe("10:00 AM EST");
  });

  it("never shows a time, or Shop, when only the launch day is known", () => {
    const day = { ...release, releaseDate: "2026-12-19T05:00:00Z", timeKnown: false };
    expect(formatReleaseDateTime(day)).toBe("Sat, Dec 19, 2026, time not announced");
    expect(formatReleaseDateTime({ ...day, status: "tentative" }, before)).toBe(
      "Expected Sat, Dec 19, 2026, time not announced",
    );
    expect(formatRetailerTime({ launchAt: day.releaseDate }, day)).toBe("Time not announced");
    const nike = {
      name: "Nike",
      launchAt: day.releaseDate,
      launchType: "online",
      availabilityStatus: "confirmed",
    };
    expect(retailerActionLabel(nike, day, after)).toBe("View at Nike");
    expect(retailerActionLabel(nike, { ...day, timeKnown: true }, after)).toBe("Shop");
  });

  it("dates the last check in US Eastern time", () => {
    expect(formatLastChecked("2026-12-18T02:00:00Z")).toBe("Last checked Dec 17, 2026");
    expect(formatLastChecked(null)).toBe("Not checked yet");
  });

  it("says in words when a date is expected or no longer planned", () => {
    const tentative = { ...release, status: "tentative" };
    const cancelled = { ...release, status: "cancelled" };
    const date = "Sat, Dec 19, 2026, 10:00 AM EST";
    expect(formatReleaseDateTime(tentative, before)).toBe(`Expected ${date}`);
    expect(formatReleaseDateTime({ ...tentative, releaseDate: null })).toBe("Launch time TBC");
    expect(formatReleaseDateTime(cancelled, before)).toBe(`Was ${date}`);
    expect(formatRetailerTime({ launchAt: release.releaseDate }, cancelled, before)).toBe(
      "Was 10:00 AM EST",
    );
    const postponed = { ...release, status: "postponed" };
    expect(formatReleaseDateTime(postponed, before)).toBe(date);
    expect(formatReleaseDateTime(postponed, new Date("2026-12-21T15:00:00Z"))).toBe(`Was ${date}`);
  });

  it("shows a retailer's date when it is not the release's main day", () => {
    const later = { launchAt: "2026-12-21T15:00:00Z" };
    const text = "Mon, Dec 21, 10:00 AM EST";
    expect(formatRetailerTime(later, release, before)).toBe(text);
    expect(formatRetailerTime(later, { ...release, releaseDate: null }, before)).toBe(text);
    // 04:30 UTC on the 20th is still the 19th in New York.
    expect(formatRetailerTime({ launchAt: "2026-12-20T04:30:00Z" }, release, before)).toBe(
      "11:30 PM EST",
    );
  });

  it("does not call a postponed release's new retailer date old", () => {
    const now = new Date("2026-12-21T12:00:00Z");
    const later = { launchAt: "2026-12-25T15:00:00Z" };
    const text = "Fri, Dec 25, 10:00 AM EST";
    expect(formatRetailerTime(later, { ...release, status: "postponed" }, now)).toBe(text);
    expect(formatRetailerTime(later, { ...release, status: "cancelled" }, now)).toBe(`Was ${text}`);
  });

  it("labels store availability and unchecked releases plainly", () => {
    expect(availabilityLabel("tentative")).toBe("Availability not confirmed");
    expect(availabilityLabel("sold_out")).toBe("sold out");
    expect(formatCheckedDate("2026-12-18T02:00:00Z")).toBe("Dec 17, 2026");
    expect(formatCheckedDate(null)).toBe("Not yet");
  });

  it("offers to shop only once buying is possible", () => {
    const nike = {
      name: "Nike",
      launchAt: release.releaseDate,
      launchType: "online",
      availabilityStatus: "confirmed",
    };
    const raffle = { ...nike, launchType: "draw" };
    const view = "View at Nike";
    expect(retailerActionLabel(nike, release, before)).toBe(view);
    expect(retailerActionLabel(nike, release, after)).toBe("Shop");
    expect(retailerActionLabel({ ...nike, launchAt: null }, release, after)).toBe("Shop");
    expect(retailerActionLabel(nike, release, new Date("2026-12-21T15:00:00Z"))).toBe(view);
    expect(retailerActionLabel({ ...nike, availabilityStatus: "sold_out" }, release, after)).toBe(
      view,
    );
    expect(retailerActionLabel({ ...nike, launchType: "unknown" }, release, after)).toBe(view);
    expect(retailerActionLabel(raffle, release, before)).toBe("Enter raffle");
    for (const status of ["tentative", "postponed", "cancelled", "sold out", "expired"]) {
      expect(retailerActionLabel(nike, { ...release, status }, after)).toBe(view);
      expect(retailerActionLabel(raffle, { ...release, status }, after)).toBe(view);
    }
  });

  it("names source types in plain words", () => {
    expect(sourceTypeLabel("brand")).toBe("Official brand site");
    expect(sourceTypeLabel("ai_assist")).toBe("AI research");
    expect(sourceTypeLabel("something_new")).toBe("Other source");
  });
});
