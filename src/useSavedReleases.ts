import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import type { Release } from "./release-data";
import { createSavedList } from "./saved-list";
import {
  getNotificationPreferences,
  listSavedReleases,
  removeSavedRelease,
  saveRelease,
  supabase,
  upsertNotificationPreferences,
} from "./supabase-client";

/**
 * Set to "true" only once reminder emails really send. Until then the site never offers them,
 * because the privacy page says they have not started.
 */
const remindersLive = import.meta.env.VITE_REMINDERS_LIVE === "true";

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
      if (active && !error) emailOn.current = Boolean(preferences?.email_enabled);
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
    const saving = !saved.includes(id);
    const failed = await current.toggle(id);
    if (list.current !== current) return;
    if (failed)
      return tell(
        `This could not be ${failed === "save" ? "saved" : "removed"}. Please try again.`,
      );
    if (remindersLive && saving && emailOn.current === false && !askedThisVisit.current) {
      askedThisVisit.current = true;
      setNotice({
        releaseId: id,
        text: "Saved. Want an email 24 hours and 1 hour before it drops? You can stop anytime.",
        needsSignIn: false,
        emailQuestion: {
          yes: () => void turnOnEmail(id),
          no: () => setNotice(null),
        },
      });
    }
  };

  const turnOnEmail = async (releaseId: string) => {
    setNotice({ releaseId, text: "Turning on reminders...", needsSignIn: false });
    const { error } = await upsertNotificationPreferences({ email_enabled: true });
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
