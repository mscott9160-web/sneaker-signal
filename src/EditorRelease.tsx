import { useMemo, useState, type FormEvent } from "react";
import {
  archiveRelease,
  attachSource,
  publishRelease,
  removeRetailerLaunch,
  reviewSource,
  saveRelease,
  setRetailerLaunch,
  type EditorData,
  type Result,
} from "./editor-api";
import {
  coverageFields,
  editorTimezones,
  formToFields,
  humanize,
  launchTypes,
  releaseStatuses,
  releaseToForm,
  sortSources,
  sourceBadge,
  sourceTypes,
  type EditorRelease as Release,
  type EditorSource,
  type ReleaseForm,
} from "./editor-model";
import { isSafeRetailerUrl } from "./release-data";

/** Runs an action, reports the outcome, and reloads. Resolves to true when it succeeded. */
export type RunAction = <T>(
  action: () => Promise<Result<T>>,
  describe: (data: T | null) => string,
  selectId?: (data: T | null) => string | null,
) => Promise<boolean>;

type Props = {
  release: Release | null;
  brands: EditorData["brands"];
  retailers: EditorData["retailers"];
  busy: boolean;
  run: RunAction;
};

const emptySource = {
  type: "brand",
  publisher: "",
  url: "",
  coverage: ["release_at", "retail_price"],
};

export function EditorRelease({ release, brands, retailers, busy, run }: Props) {
  const original = useMemo(() => releaseToForm(release), [release]);
  // Null means "no unsaved edits", so a reload after saving shows the stored values.
  const [edited, setEdited] = useState<ReleaseForm | null>(null);
  const [reason, setReason] = useState("");
  const [archiveReason, setArchiveReason] = useState("");

  const form = edited ?? original;
  const fields = formToFields(form, release ? original : null);
  const dirty = edited !== null && Object.keys(fields).length > 0;
  const status = release?.editorial_status;
  const archived = status === "archived";
  const timeKnown = form.launch_time_known !== "false";

  const set = (key: keyof ReleaseForm) => (event: { target: { value: string } }) =>
    setEdited({ ...form, [key]: event.target.value });

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const saved = await run(
      () => saveRelease(fields, release?.id ?? null, reason),
      () => (release ? "Correction saved. Review the sources again." : "Draft created."),
      (id) => id,
    );
    if (saved) {
      setEdited(null);
      setReason("");
    }
  };

  return (
    <>
      <form className="editor-step" onSubmit={save}>
        <h3>1. Release details</h3>
        {status === "published" && (
          <p className="editor-hint">
            Saving a correction takes this release off the site until its sources are reviewed and
            it is published again.
          </p>
        )}
        {archived && (
          <p className="editor-hint">Save with a reason to reopen this release as a draft.</p>
        )}
        <label>
          Brand
          <select value={form.brand_slug} onChange={set("brand_slug")} required>
            <option value="">Choose a brand</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.slug}>
                {brand.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Model name
          <input value={form.product_name} onChange={set("product_name")} required />
        </label>
        <div className="editor-pair">
          <label>
            Colorway
            <input value={form.colorway} onChange={set("colorway")} />
          </label>
          <label>
            Style code
            <input value={form.style_code} onChange={set("style_code")} />
          </label>
        </div>
        <label>
          Approved image URL
          <input
            type="url"
            value={form.image_url}
            onChange={set("image_url")}
            placeholder="https://"
          />
        </label>
        <div className="editor-pair">
          {timeKnown ? (
            <label>
              Launch date and time
              <input
                type="datetime-local"
                value={form.launch_local}
                onChange={set("launch_local")}
              />
            </label>
          ) : (
            <label>
              Launch date
              <input
                type="date"
                value={form.launch_local.slice(0, 10)}
                onChange={(event) =>
                  setEdited({
                    ...form,
                    launch_local: event.target.value ? `${event.target.value}T00:00` : "",
                  })
                }
              />
            </label>
          )}
          <label>
            Launch timezone
            <select value={form.release_timezone} onChange={set("release_timezone")}>
              {[...new Set([form.release_timezone, ...editorTimezones])].map((zone) => (
                <option key={zone} value={zone}>
                  {humanize(zone)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="editor-check">
          <input
            type="checkbox"
            checked={!timeKnown}
            onChange={(event) =>
              setEdited({
                ...form,
                launch_time_known: event.target.checked ? "false" : "true",
                // Ticked: keep the day, the time is not known. Unticked: clear the placeholder
                // midnight so it is never saved as a real time.
                launch_local: event.target.checked
                  ? form.launch_local && `${form.launch_local.slice(0, 10)}T00:00`
                  : "",
              })
            }
          />
          The brand has not announced the time yet
        </label>
        <div className="editor-pair">
          <label>
            Retail price (USD)
            <input
              type="number"
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={form.retail_price}
              onChange={set("retail_price")}
            />
          </label>
          <label>
            Launch type
            <select value={form.launch_type} onChange={set("launch_type")}>
              {launchTypes.map((type) => (
                <option key={type} value={type}>
                  {humanize(type)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Release status
          <select value={form.status} onChange={set("status")}>
            {[...new Set([form.status, ...releaseStatuses])].map((value) => (
              <option key={value} value={value}>
                {humanize(value)}
              </option>
            ))}
          </select>
        </label>
        {release && (
          <label>
            Reason for the correction
            <input value={reason} onChange={(event) => setReason(event.target.value)} required />
          </label>
        )}
        <button
          className="editor-primary"
          disabled={busy || (release !== null && !dirty && !archived)}
        >
          {release ? "Save correction" : "Create draft"}
        </button>
      </form>

      {release && !archived && (
        <>
          <RetailerStep release={release} retailers={retailers} busy={busy} run={run} />
          <SourceStep release={release} busy={busy} run={run} />
          <section className="editor-step">
            <h3>4. Publish</h3>
            <p className="editor-hint">
              {status === "published"
                ? "This release is live on the site."
                : dirty
                  ? "Save or undo your changes in step 1 first."
                  : status === "approved"
                    ? "Review is complete. This release is ready to publish."
                    : "Verify sources that cover the launch facts before publishing."}
            </p>
            {status !== "published" && (
              <button
                className="editor-primary"
                disabled={busy || dirty || status !== "approved"}
                onClick={() =>
                  void run(
                    () => publishRelease(release.id),
                    () => "Published. It is live on the site now.",
                  )
                }
              >
                Publish release
              </button>
            )}
          </section>
          <form
            className="editor-step"
            onSubmit={async (event) => {
              event.preventDefault();
              const done = await run(
                () => archiveRelease(release.id, archiveReason),
                () => "Archived. It is no longer public.",
              );
              if (done) setArchiveReason("");
            }}
          >
            <h3>Archive</h3>
            <p className="editor-hint">Removes the release from the site and keeps its history.</p>
            <label>
              Reason for archiving
              <input
                value={archiveReason}
                onChange={(event) => setArchiveReason(event.target.value)}
                required
              />
            </label>
            <button disabled={busy}>Archive release</button>
          </form>
        </>
      )}
    </>
  );
}

type StepProps = { release: Release; busy: boolean; run: RunAction };

function RetailerStep({
  release,
  retailers,
  busy,
  run,
}: StepProps & { retailers: Props["retailers"] }) {
  const [retailerId, setRetailerId] = useState("");
  const [url, setUrl] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const nameOf = (id: string) => retailers.find((item) => item.id === id)?.name ?? "Retailer";

  const remove = async (id: string) => {
    // The first press asks, because removing a link can take the release off the site.
    if (removingId !== id) return setRemovingId(id);
    const removed = await run(
      () => removeRetailerLaunch(release.id, id),
      () => `${nameOf(id)} link removed. Review the sources again.`,
    );
    if (removed) setRemovingId(null);
  };

  return (
    <form
      className="editor-step"
      onSubmit={async (event) => {
        event.preventDefault();
        const saved = await run(
          () => setRetailerLaunch(release.id, retailerId, url),
          () => "Retailer link saved. Review the sources again.",
        );
        if (saved) {
          setRetailerId("");
          setUrl("");
        }
      }}
    >
      <h3>2. Official retailer link</h3>
      <p className="editor-hint">
        Required for a confirmed release. Changing or removing a link resets the source review
        {release.editorial_status === "published" && " and takes this release off the site"}.
      </p>
      {release.retailer_launches.length > 0 && (
        <ul className="editor-links">
          {release.retailer_launches.map((launch) => (
            <li key={launch.retailer_id}>
              <strong>{nameOf(launch.retailer_id)}</strong>
              <SafeLink url={launch.launch_url} />
              <button type="button" disabled={busy} onClick={() => void remove(launch.retailer_id)}>
                {removingId === launch.retailer_id ? "Confirm: remove" : "Remove"}{" "}
                {nameOf(launch.retailer_id)} link
              </button>
            </li>
          ))}
        </ul>
      )}
      <label>
        Retailer
        <select value={retailerId} onChange={(event) => setRetailerId(event.target.value)} required>
          <option value="">Choose an approved retailer</option>
          {retailers.map((retailer) => (
            <option key={retailer.id} value={retailer.id}>
              {retailer.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Launch page URL
        <input
          type="url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://"
          required
        />
      </label>
      <button disabled={busy}>Save retailer link</button>
    </form>
  );
}

function SourceStep({ release, busy, run }: StepProps) {
  const [source, setSource] = useState(emptySource);

  return (
    <section className="editor-step">
      <h3>3. Sources and review</h3>
      {release.release_sources.length === 0 && (
        <p className="editor-hint">No sources yet. Add the page that confirms the launch facts.</p>
      )}
      {sortSources(release.release_sources).map((link) => (
        <SourceReview key={link.source_id} release={release} link={link} busy={busy} run={run} />
      ))}
      <form
        className="editor-subform"
        onSubmit={async (event) => {
          event.preventDefault();
          const saved = await run(
            () => attachSource(release.id, source),
            () => "Source added. Open it, check the facts, then verify it.",
          );
          if (saved) setSource(emptySource);
        }}
      >
        <h4>Add a source</h4>
        <label>
          Source type
          <select
            value={source.type}
            onChange={(event) => setSource({ ...source, type: event.target.value })}
          >
            {sourceTypes.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </label>
        {["community", "ai_assist"].includes(source.type) && (
          <p className="editor-hint">
            Tier 5 sources are for discovery only. They never make a release publishable.
          </p>
        )}
        <label>
          Publisher
          <input
            value={source.publisher}
            onChange={(event) => setSource({ ...source, publisher: event.target.value })}
            required
          />
        </label>
        <label>
          Source URL
          <input
            type="url"
            value={source.url}
            onChange={(event) => setSource({ ...source, url: event.target.value })}
            placeholder="https://"
            required
          />
        </label>
        <fieldset>
          <legend>What this source confirms</legend>
          {coverageFields.map((field) => (
            <label key={field.value} className="editor-check">
              <input
                type="checkbox"
                checked={source.coverage.includes(field.value)}
                onChange={(event) =>
                  setSource({
                    ...source,
                    coverage: event.target.checked
                      ? [...source.coverage, field.value]
                      : source.coverage.filter((value) => value !== field.value),
                  })
                }
              />
              {field.label}
            </label>
          ))}
        </fieldset>
        <button disabled={busy || source.coverage.length === 0}>Add source</button>
      </form>
    </section>
  );
}

function SourceReview({ release, link, busy, run }: StepProps & { link: EditorSource }) {
  const [notes, setNotes] = useState("");
  const publisher = link.sources?.publisher ?? "Unknown source";
  const badge = sourceBadge(link);

  const review = async (verified: boolean) => {
    const done = await run(
      () => reviewSource(release.id, link.source_id, verified, notes),
      (problem) =>
        problem
          ? `Review saved. Still needed: ${problem}`
          : verified
            ? "Source verified. The release meets the publishing rules."
            : "Source rejected. The release still meets the publishing rules.",
    );
    if (done) setNotes("");
  };

  return (
    <div className="editor-source">
      <p>
        <strong>{publisher}</strong>
        <span className={`editor-badge state-${badge}`}>{badge}</span>
      </p>
      <p className="editor-hint">
        Tier {link.sources?.reliability_tier ?? "unknown"} · Confirms{" "}
        {link.field_coverage
          .map((value) => coverageFields.find((field) => field.value === value)?.label ?? value)
          .join(", ")
          .toLowerCase()}
      </p>
      {link.editor_notes && <p className="editor-hint">Last note: {link.editor_notes}</p>}
      {link.sources && <SafeLink url={link.sources.url} />}
      <label>
        What did you check?
        <input
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Date and price match the launch page"
        />
      </label>
      <div className="editor-actions">
        <button
          className="editor-primary"
          disabled={busy || !notes.trim()}
          onClick={() => void review(true)}
          aria-label={`Verify ${publisher}`}
        >
          Verify
        </button>
        <button
          disabled={busy || !notes.trim()}
          onClick={() => void review(false)}
          aria-label={`Reject ${publisher}`}
        >
          Reject
        </button>
      </div>
    </div>
  );
}

function SafeLink({ url }: { url: string }) {
  return isSafeRetailerUrl(url) ? (
    <a href={url} target="_blank" rel="noreferrer">
      {url} ↗
    </a>
  ) : (
    <span>Unsafe link hidden</span>
  );
}
