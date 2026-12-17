export const VERIFIED_STATUSES = ["confirmed", "restock"] as const;

export function catalogLoadFailure<T>() {
  return {
    releases: [] as T[],
    loading: false,
    loadError: "Releases are unavailable right now. Please try again.",
    dataSource: "demo" as const,
  };
}

const searchable = (text: string) => text.toLowerCase().replace(/['’]/g, "");

/** True when every word appears in the brand, name, or colorway, which often holds the nickname. */
export function matchesSearch(
  release: { brand: string; name: string; color: string },
  search: string,
) {
  const text = searchable(`${release.brand} ${release.name} ${release.color}`);
  return searchable(search)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function isVerifiedRelease(status: string) {
  return VERIFIED_STATUSES.includes(status as (typeof VERIFIED_STATUSES)[number]);
}
