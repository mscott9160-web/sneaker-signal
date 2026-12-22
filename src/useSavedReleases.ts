import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import {
  defaultPreferences,
  describeReminderTimes,
  emailQuestionDeclinedKey,
} from "./notification-preferences";
import type { Release } from "./release-data";
import { remindersLive } from "./reminders-live";
import { createSavedList } from "./saved-list";
import {
  getNotificationPreferences,
  listSavedReleases,
  removeSavedRelease,
  saveRelease,
  supabase,
  upsertNotificationPreferences,
} from "./supabase-client";

/** A message about saving one release. It is shown beside that release. */
export type SaveNotice = {
  releaseId: string;
  text: string;
  needsSignIn: boolean;
  /** After a save, asks once whether to email reminders. Email is off until the person says yes. */
  emailQuestion?: { yes: () => void; no: () => void };
  /** Points to the settings page after a yes. */
  settingsLink?: boolean;
};

export function useSavedReleases(user: User | null, live: boolean) {
  const [saved, setSaved] = useState<string[]>([]);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [loadError, setLoadError] = useState(false);
  const list = useRef<ReturnType<typeof createSavedList> | null>(null);
  // Whether reminder emails are on. Null until known: the question is asked only when it is off.
  const emailOn = useRef<boolean | null>(null);
  const reminderHours = useRef<number[]>(defaultPreferences.reminder_hours);
  const askedThisVisit = useRef(false);
  const userId = user?.id;

  useEffect(() => {
    setNotice(null);
    setLoadError(false);
    setSaved([]);
    if (!userId || !live) return;
    let active = true;
    const current = createSavedList(
      (id, save) => (save ? saveRelease : removeSavedRelease)(userId, id),
      (ids) => active && setSaved(ids),
    );
    list.current = current;
    emailOn.current = null;
    void getNotificationPreferences().then(({ preferences, error }) => {
      if (!active || error) return;
      emailOn.current = Boolean(preferences?.email_enabled);
      reminderHours.current = preferences?.reminder_hours ?? defaultPreferences.reminder_hours;
    });
    void listSavedReleases(userId).then(({ savedReleases, error }) => {
      if (!active) return;
      if (error) setLoadError(true);
      else current.load(savedReleases.map((release) => release.release_id));
    });
    return () => {
      active = false;
      list.current = null;
    };
  }, [live, userId]);

  const toggle = async (release: Release) => {
    const { id } = release;
    const tell = (text: string, needsSignIn = false) =>
      setNotice({ releaseId: id, text, needsSignIn });
    if (release.provenance !== "live") return tell("This is a sample, so it cannot be saved.");
    if (!supabase) return tell("Saving is not available right now.");
    if (!user || !list.current) return tell("Sign in to save this release.", true);

    const current = list.current;
    setNotice(null);
    const failed = await current.toggle(id);
    if (list.current !== current) return;
    if (failed)
      return tell(
        `This could not be ${failed === "save" ? "saved" : "removed"}. Please try again.`,
      );
    // The list itself knows whether this tap saved or removed, even while it is still loading.
    if (!current.isSaved(id) || !shouldAskAboutEmail()) return;
    askedThisVisit.current = true;
    const times = describeReminderTimes(reminderHours.current) ?? "24 hours and 1 hour before";
    setNotice({
      releaseId: id,
      text: `Saved. Want an email ${times} releases you save? You can stop anytime.`,
      needsSignIn: false,
      emailQuestion: {
        yes: () => void turnOnEmail(id),
        no: () => {
          rememberNo();
          setNotice(null);
        },
      },
    });
  };

  const declinedKey = userId ? emailQuestionDeclinedKey(userId) : null;
  const shouldAskAboutEmail = () => {
    if (!remindersLive || emailOn.current !== false || askedThisVisit.current) return false;
    try {
      return !declinedKey || localStorage.getItem(declinedKey) === null;
    } catch {
      return true;
    }
  };
  const rememberNo = () => {
    try {
      if (declinedKey) localStorage.setItem(declinedKey, new Date().toISOString());
    } catch {
      // Storage can be blocked. Then the question comes back on the next visit, at most once.
    }
  };

  const turnOnEmail = async (releaseId: string) => {
    setNotice({ releaseId, text: "Turning on reminders...", needsSignIn: false });
    // A yes with no times chosen would send nothing, so it brings back both times.
    const hours = describeReminderTimes(reminderHours.current) ? reminderHours.current : [24, 1];
    const { error } = await upsertNotificationPreferences({
      email_enabled: true,
      reminder_hours: hours,
    });
    if (error)
      return setNotice({
        releaseId,
        text: "Reminders could not be turned on. Please try again in Settings.",
        needsSignIn: false,
        settingsLink: true,
      });
    emailOn.current = true;
    setNotice({
      releaseId,
      text: "Reminders are on for the releases you save.",
      needsSignIn: false,
      settingsLink: true,
    });
  };

  return { saved, notice, loadError, toggle };
}
