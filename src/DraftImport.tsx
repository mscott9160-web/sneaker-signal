import { useRef, useState, type ChangeEvent } from "react";
import { parseDrafts, type ParsedDrafts } from "./draft-import";
import { importDrafts, type EditorData } from "./editor-api";
import { describeLaunch } from "./editor-model";
import type { RunAction } from "./EditorRelease";

type Props = { data: EditorData; busy: boolean; run: RunAction };

/** Previews a research file and saves it as drafts. Reviewing and publishing stay manual. */
export function DraftImport({ data, busy, run }: Props) {
  const [parsed, setParsed] = useState<ParsedDrafts | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return setParsed(null);
    try {
      setParsed(parseDrafts(await file.text(), data.releases));
    } catch {
      setParsed({ drafts: [], problems: ["The file could not be read."] });
    }
  };

  const clear = () => {
    setParsed(null);
    if (input.current) input.current.value = "";
  };

  const save = async () => {
    if (!parsed) return;
    const { drafts } = parsed;
    const done = await run(
      () => importDrafts(drafts, data),
      (result) =>
        [`Saved ${countDrafts(result?.saved ?? 0)} for review.`, ...(result?.problems ?? [])].join(
          " ",
        ),
    );
    if (done) clear();
  };

  return (
    <details className="editor-import">
      <summary>Import research</summary>
      <label>
        Research file
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          onChange={(event) => void read(event)}
          disabled={busy}
        />
      </label>
      {parsed && (
        <div role="status">
          {parsed.problems.length > 0 && (
            <>
              <p>Skipped:</p>
              <ul>
                {parsed.problems.map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </>
          )}
          {parsed.drafts.map((draft) => (
            <article className="editor-source" key={draft.style_code}>
              <p>
                <strong>{draft.name}</strong> {draft.fields.colorway} ({draft.style_code})
              </p>
              <p>
                {describeLaunch(
                  draft.fields.release_at,
                  draft.fields.release_timezone ?? "America/New_York",
                )}
                , {draft.fields.retail_price ? `$${draft.fields.retail_price}` : "no price"}
              </p>
              {draft.notes && <p className="editor-hint">{draft.notes}</p>}
              <p>
                {draft.sources.map((source) => (
                  <a key={source.url} href={source.url} target="_blank" rel="noreferrer">
                    {source.publisher}
                  </a>
                ))}
              </p>
            </article>
          ))}
        </div>
      )}
      {parsed && parsed.drafts.length > 0 && (
        <>
          <p className="editor-hint">
            Check each fact against its source before you verify it. Nothing is published here.
          </p>
          <button className="editor-primary" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving..." : `Save ${countDrafts(parsed.drafts.length)}`}
          </button>
        </>
      )}
    </details>
  );
}

function countDrafts(count: number) {
  return `${count} ${count === 1 ? "draft" : "drafts"}`;
}
