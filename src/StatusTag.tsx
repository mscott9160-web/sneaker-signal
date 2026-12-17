import type { Release } from "./release-data";
import { releaseStatusLabel } from "./release-timing";

/** Each launch state gets its own border and fill as well as its own wording. */
export function StatusTag({ release }: { release: Release }) {
  const label = releaseStatusLabel(release);
  if (!label) return null;
  const tone = label === "DATE PASSED" || !release.status ? "plain" : release.status;
  return <span className={`status-tag status-${tone.replace(/[ _]/g, "-")}`}>{label}</span>;
}
