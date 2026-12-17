import { describe, expect, it } from "vitest";
import {
  formatLastChecked,
  formatReleaseDateTime,
  formatRetailerTime,
  retailerActionLabel,
  sourceTypeLabel,
} from "./release-format";

const release = { releaseDate: "2026-12-19T15:00:00Z", releaseTimezone: "America/New_York" };

describe("release wording", () => {
  it("shows the launch in its own timezone, without a technical zone name", () => {
    expect(formatReleaseDateTime(release)).toBe("Sat, Dec 19, 2026, 10:00 AM EST");
    expect(formatReleaseDateTime({ ...release, releaseDate: null })).toBe("Launch time TBC");
    expect(formatRetailerTime({ launchAt: null }, release)).toBe("Launch time TBC");
    expect(formatRetailerTime({ launchAt: release.releaseDate }, release)).toBe("10:00 AM EST");
  });

  it("dates the last check in US Eastern time", () => {
    expect(formatLastChecked("2026-12-18T02:00:00Z")).toBe("Last checked Dec 17, 2026");
    expect(formatLastChecked(null)).toBe("Not checked yet");
  });

  it("offers to shop only when buying is possible", () => {
    expect(retailerActionLabel("online", "confirmed", false)).toBe("Shop");
    expect(retailerActionLabel("online", "sold_out", false)).toBe("View launch details");
    expect(retailerActionLabel("online", "confirmed", true)).toBe("View launch details");
    expect(retailerActionLabel("draw", "confirmed", false)).toBe("Enter raffle");
    expect(retailerActionLabel("unknown", "confirmed", false)).toBe("View launch details");
  });

  it("names source types in plain words", () => {
    expect(sourceTypeLabel("brand")).toBe("Official brand site");
    expect(sourceTypeLabel("ai_assist")).toBe("AI research");
    expect(sourceTypeLabel("something_new")).toBe("Other source");
  });
});
