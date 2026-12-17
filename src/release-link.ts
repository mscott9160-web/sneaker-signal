import { useEffect, useState } from "react";
import { routePaths } from "./routes";

const parameter = "release";

export function releaseIdFromSearch(search: string) {
  return new URLSearchParams(search).get(parameter)?.trim() || null;
}

export function releasePath(id: string) {
  return `${routePaths.home}?${new URLSearchParams({ [parameter]: id })}`;
}

/**
 * Keeps the open release in the address, so it can be shared and the Back button closes it.
 * Only history entries made here are stepped back through; a shared link is cleared in place.
 */
export function useReleaseLink() {
  const [releaseId, setReleaseId] = useState(() => releaseIdFromSearch(window.location.search));

  useEffect(() => {
    const sync = () => setReleaseId(releaseIdFromSearch(window.location.search));
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const open = (id: string) => {
    window.history.pushState({ openedHere: true }, "", releasePath(id));
    setReleaseId(id);
  };
  const close = () => {
    if (window.history.state?.openedHere) window.history.back();
    else {
      window.history.replaceState(null, "", routePaths.home);
      setReleaseId(null);
    }
  };
  return { releaseId, open, close };
}
