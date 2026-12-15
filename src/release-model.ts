export type ReleaseRecord = {
  id: number;
  brand: string;
  name: string;
  status: string;
};

export const VERIFIED_STATUSES = ["confirmed", "restock"] as const;

export function catalogLoadFailure<T>() {
  return {
    releases: [] as T[],
    loading: false,
    loadError: "Releases are unavailable right now. Please try again.",
    dataSource: "demo" as const,
  };
}

export function filterReleases(
  releases: ReleaseRecord[],
  search: string,
  savedIds: number[],
  savedOnly: boolean,
) {
  const query = search.trim().toLowerCase();
  const matches = releases.filter((release) =>
    `${release.brand} ${release.name}`.toLowerCase().includes(query),
  );
  return savedOnly ? matches.filter((release) => savedIds.includes(release.id)) : matches;
}

/** Explains an empty list without implying a search when the visitor did not search. */
export function emptyCatalogMessage(tab: string, search: string, releaseCount: number) {
  if (releaseCount === 0) return "No releases are published yet. Check back soon.";
  if (search.trim()) return "No releases match your search.";
  if (tab === "Saved") return "You have not saved any releases yet.";
  if (tab === "This week") return "No releases are scheduled this week.";
  return "No releases to show.";
}

export function isVerifiedRelease(status: string) {
  return VERIFIED_STATUSES.includes(status as (typeof VERIFIED_STATUSES)[number]);
}
