import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import type { Release } from "./release-data";
import { createSavedList } from "./saved-list";
import { listSavedReleases, removeSavedRelease, saveRelease, supabase } from "./supabase-client";

/** A message about saving one release. It is shown beside that release. */
export type SaveNotice = { releaseId: string; text: string; needsSignIn: boolean };

export function useSavedReleases(user: User | null, live: boolean) {
  const [saved, setSaved] = useState<string[]>([]);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [loadError, setLoadError] = useState(false);
  const list = useRef<ReturnType<typeof createSavedList> | null>(null);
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
    if (failed && list.current === current)
      tell(`This could not be ${failed === "save" ? "saved" : "removed"}. Please try again.`);
  };

  return { saved, notice, loadError, toggle };
}
