import { describe, expect, it } from "vitest";
import { formatReminderDate, isReminderDue, reminderScheduledFor } from "./reminder";

describe("release reminder windows", () => {
  const candidate = {
    releaseAt: "2026-09-13T14:00:00Z",
    timezone: "America/Los_Angeles",
    reminderHours: 24,
  };

  it("subtracts the configured hours from the release instant", () => {
    expect(reminderScheduledFor(candidate)?.toISOString()).toBe("2026-09-12T14:00:00.000Z");
  });

  it("matches an hourly delivery window", () => {
    expect(isReminderDue(candidate, new Date("2026-09-12T14:30:00Z"))).toBe(true);
    expect(isReminderDue(candidate, new Date("2026-09-12T15:01:00Z"))).toBe(false);
  });

  it("formats the release in the preference timezone", () => {
    expect(formatReminderDate(candidate)).toBe("on Sunday, September 13, 2026 at 7:00 AM PDT");
  });

  it("skips reminders shorter than a day when only the launch day is known", () => {
    const day = { ...candidate, releaseAt: "2026-09-13T04:00:00Z", timeKnown: false };
    expect(reminderScheduledFor({ ...day, reminderHours: 1 })).toBeNull();
    expect(reminderScheduledFor(day)?.toISOString()).toBe("2026-09-12T04:00:00.000Z");
  });

  it("names the launch day in the release's own timezone when the time is unknown", () => {
    const day = {
      ...candidate,
      releaseAt: "2026-09-13T04:00:00Z",
      timeKnown: false,
      releaseTimezone: "America/New_York",
    };
    expect(formatReminderDate(day)).toBe("on Sunday, September 13, 2026 (time not announced yet)");
  });

  it("does not throw for an invalid timezone", () => {
    expect(formatReminderDate({ ...candidate, timezone: "Not/A_Timezone" })).toBeNull();
  });
});
