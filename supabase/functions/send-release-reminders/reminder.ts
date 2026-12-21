export type ReminderCandidate = {
  releaseAt: string;
  timezone: string;
  reminderHours: number;
  /** False when only the launch day is known; releaseAt is then midnight in releaseTimezone. */
  timeKnown?: boolean;
  releaseTimezone?: string;
};

export function reminderScheduledFor(candidate: ReminderCandidate) {
  const releaseAt = new Date(candidate.releaseAt);
  if (
    !Number.isFinite(releaseAt.getTime()) ||
    !Number.isInteger(candidate.reminderHours) ||
    candidate.reminderHours <= 0 ||
    // A reminder "1 hour before" an unknown time would arrive at a made-up hour, so skip it.
    (candidate.timeKnown === false && candidate.reminderHours < 24)
  )
    return null;
  return new Date(releaseAt.getTime() - candidate.reminderHours * 60 * 60 * 1000);
}

export function isReminderDue(candidate: ReminderCandidate, now: Date, windowMinutes = 60) {
  const scheduledFor = reminderScheduledFor(candidate);
  if (!scheduledFor || !Number.isFinite(now.getTime()) || windowMinutes <= 0) return false;
  const elapsed = now.getTime() - scheduledFor.getTime();
  return elapsed >= 0 && elapsed < windowMinutes * 60 * 1000;
}

export function formatReminderDate(candidate: ReminderCandidate) {
  const releaseAt = new Date(candidate.releaseAt);
  if (!Number.isFinite(releaseAt.getTime())) return null;
  try {
    // The day belongs to the release's own timezone: in another one, midnight is the day before.
    if (candidate.timeKnown === false)
      return `on ${new Intl.DateTimeFormat("en-US", {
        dateStyle: "full",
        timeZone: candidate.releaseTimezone || "UTC",
      }).format(releaseAt)} (time not announced yet)`;
    const timeZone = candidate.timezone || "UTC";
    const day = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone }).format(releaseAt);
    // The zone name, such as PST, tells people in other places which time is meant.
    const time = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
      timeZone,
    }).format(releaseAt);
    return `on ${day} at ${time}`;
  } catch {
    return null;
  }
}
