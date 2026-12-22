import { describe, expect, it } from "vitest";
import { dropRepeats, withNotes } from "./editor-api";
import type { EditorRelease } from "./editor-model";

const release = (id: string, sourceIds: string[]) =>
  ({
    id,
    release_sources: sourceIds.map((source_id) => ({
      source_id,
      field_coverage: [],
      verification_status: "verified",
      editor_notes: null,
      sources: null,
    })),
  }) as unknown as EditorRelease;

describe("private source notes", () => {
  it("puts each note back on its own release and source", () => {
    const [a, b] = withNotes(
      [release("r1", ["s1", "s2"]), release("r2", ["s1"])],
      [
        { release_id: "r1", source_id: "s2", editor_notes: "Checked the brand page" },
        { release_id: "r2", source_id: "s1", editor_notes: "Retailer time differs" },
      ],
    );
    expect(a.release_sources.map((link) => link.editor_notes)).toEqual([
      null,
      "Checked the brand page",
    ]);
    expect(b.release_sources[0].editor_notes).toBe("Retailer time differs");
  });
});

describe("releases loaded in pages", () => {
  it("keeps one copy of a release that moved between pages", () => {
    const rows = dropRepeats([release("r1", []), release("r2", []), release("r1", [])]);
    expect(rows.map((row) => row.id)).toEqual(["r1", "r2"]);
  });
});
