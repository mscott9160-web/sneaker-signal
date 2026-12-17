import type { User } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import type { Release } from "./release-data";
import { listSavedReleases, removeSavedRelease, saveRelease, supabase } from "./supabase-client";

/** A message about saving one release. It is shown beside that release. */
export type SaveNotice = { releaseId: string; text: string; needsSignIn: boolean };

export function useSavedReleases(user: User | null, live: boolean) {
  const [saved, setSaved] = useState<string[]>([]);
  const [notice, setNotice] = useState<SaveNotice | null>(null);
  const [loadError, setLoadError] = useState(false);
  const operations = useRef<Record<string, number>>({});

  useEffect(() => {
    setNotice(null);
    setLoadError(false);
    if (!user || !live) {
      setSaved([]);
      return;
    }
    let active = true;
    void listSavedReleases(user.id).then(({ savedReleases, error }) => {
      if (!active) return;
      if (error) setLoadError(true);
      else setSaved(savedReleases.map((release) => release.release_id));
    });
    return () => {
      active = false;
    };
  }, [live, user]);

  const toggle = async (release: Release) => {
    const { id } = release;
    const tell = (text: string, needsSignIn = false) =>
      setNotice({ releaseId: id, text, needsSignIn });
    if (release.provenance !== "live") return tell("This is a sample, so it cannot be saved.");
    if (!supabase) return tell("Saving is not available right now.");
    if (!user) return tell("Sign in to save this release.", true);

    const mark = (on: boolean) =>
      setSaved((current) => [...current.filter((item) => item !== id), ...(on ? [id] : [])]);
    const wasSaved = saved.includes(id);
    const operation = (operations.current[id] ?? 0) + 1;
    operations.current[id] = operation;
    setNotice(null);
    mark(!wasSaved);
    const { error } = await (wasSaved ? removeSavedRelease : saveRelease)(user.id, id);
    if (!error || operations.current[id] !== operation) return;
    mark(wasSaved);
    tell(`This could not be ${wasSaved ? "removed" : "saved"}. Please try again.`);
  };

  return { saved, notice, loadError, toggle };
}
