import { describe, expect, it } from "vitest";
import {
  describeReminderTimes as describeTimes,
  timezoneChoices,
  toggleReminder,
} from "./notification-preferences";

describe("notification preferences", () => {
  it("adds and removes a reminder without duplicates, longest notice first", () => {
    expect(toggleReminder([1], 24, true)).toEqual([24, 1]);
    expect(toggleReminder([24, 1], 24, true)).toEqual([24, 1]);
    expect(toggleReminder([24, 1], 24, false)).toEqual([1]);
    expect(toggleReminder([1], 1, false)).toEqual([]);
  });

  it("keeps a saved timezone that is outside the US list", () => {
    expect(timezoneChoices("America/Chicago")).toHaveLength(7);
    expect(timezoneChoices("America/Puerto_Rico").at(-1)).toEqual({
      zone: "America/Puerto_Rico",
      label: "America/Puerto Rico",
    });
  });
});

describe("reminder times in words", () => {
  it("uses the person's own times", () => {
    expect(describeTimes([24, 1])).toBe("24 hours and 1 hour before");
    expect(describeTimes([1])).toBe("1 hour before");
    expect(describeTimes([1, 24, 24])).toBe("24 hours and 1 hour before");
    expect(describeTimes([])).toBeNull();
  });
});
