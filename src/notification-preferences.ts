import type { NotificationPreferences } from "./supabase-client";

export type Preferences = Omit<NotificationPreferences, "user_id" | "updated_at">;

/** Matches the database defaults for a new account. */
export const defaultPreferences: Preferences = {
  email_enabled: false,
  digest_enabled: false,
  restock_enabled: false,
  reminder_hours: [24, 1],
  timezone: "America/New_York",
};

export const reminderChoices = [
  { hours: 24, label: "24 hours before" },
  { hours: 1, label: "1 hour before" },
];

const usTimezones = [
  { zone: "America/New_York", label: "Eastern" },
  { zone: "America/Chicago", label: "Central" },
  { zone: "America/Denver", label: "Mountain" },
  { zone: "America/Phoenix", label: "Arizona" },
  { zone: "America/Los_Angeles", label: "Pacific" },
  { zone: "America/Anchorage", label: "Alaska" },
  { zone: "Pacific/Honolulu", label: "Hawaii" },
];

/** Keeps a saved timezone that is not in the US list, so opening the page never changes it. */
export function timezoneChoices(current: string) {
  return usTimezones.some(({ zone }) => zone === current)
    ? usTimezones
    : [...usTimezones, { zone: current, label: current.replace(/_/g, " ") }];
}

/** "24 hours and 1 hour before", from the person's own times. Null when none are chosen. */
export function describeReminderTimes(hours: number[]) {
  const labels = [...new Set(hours)]
    .filter((hour) => reminderChoices.some((choice) => choice.hours === hour))
    .toSorted((a, b) => b - a)
    .map((hour) => (hour === 1 ? "1 hour" : `${hour} hours`));
  return labels.length ? `${labels.join(" and ")} before` : null;
}

/** Where people who answered "No thanks" are remembered, on this device. */
export const emailQuestionDeclinedKey = (userId: string) =>
  `sneaker-signal:email-question-declined:${userId}`;

export function toggleReminder(hours: number[], choice: number, on: boolean) {
  const others = hours.filter((hour) => hour !== choice);
  return (on ? [...others, choice] : others).toSorted((a, b) => b - a);
}
