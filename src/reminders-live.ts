/**
 * Set VITE_REMINDERS_LIVE to "true" only once reminder emails really send and the privacy page
 * says so. Until then the site never offers them after a save.
 */
export const remindersLive = import.meta.env.VITE_REMINDERS_LIVE === "true";
