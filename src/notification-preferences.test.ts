import { describe, expect, it } from "vitest";
import { timezoneChoices, toggleReminder } from "./notification-preferences";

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
