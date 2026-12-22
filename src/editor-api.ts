import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReleaseDraft } from "./draft-import";
import type { EditorRelease } from "./editor-model";
import { loadAllPages, type Page } from "./load-pages";
import { supabase } from "./supabase-client";

export type Option = { id: string; name: string; slug: string };
export type Result<T> = { data: T | null; error: string | null };
export type EditorData = {
  releases: EditorRelease[];
  brands: Option[];
  retailers: Pick<Option, "id" | "name">[];
};

// The shared Database type only covers what the public app uses, so the editor types its own
// results. Authorization is enforced by the database functions, not here.
const client = supabase as unknown as SupabaseClient | null;

async function call<T>(name: string, args?: Record<string, unknown>): Promise<Result<T>> {
  if (!client) return { data: null, error: "Supabase is not configured." };
  try {
    const { data, error } = await client.rpc(name, args);
    return { data: error ? null : (data as T), error: error?.message ?? null };
  } catch {
    return { data: null, error: "The server could not be reached. Try again." };
  }
}

export const checkIsEditor = () => call<boolean>("is_editor");

type SourceNote = { release_id: string; source_id: string; editor_notes: string | null };

/** Puts each private note back on its source. A source without a note gets null. */
export function withNotes(releases: EditorRelease[], notes: SourceNote[]): EditorRelease[] {
  const byKey = new Map(notes.map((note) => [`${note.release_id}/${note.source_id}`, note]));
  return releases.map((release) => ({
    ...release,
    release_sources: (release.release_sources ?? []).map((link) => ({
      ...link,
      editor_notes: byKey.get(`${release.id}/${link.source_id}`)?.editor_notes ?? null,
    })),
  }));
}

const releaseColumns =
  "id, release_at, launch_time_known, release_timezone, retail_price, launch_type, status, " +
  "editorial_status, " +
  "products(name, colorway, style_code, image_url, brands(name, slug)), " +
  "retailer_launches(retailer_id, launch_url), release_sources(source_id, field_coverage, " +
  "verification_status, sources(publisher, url, reliability_tier))";

/** One page of releases, newest change first, with the private notes editors may read. */
async function loadReleasePage(
  db: SupabaseClient,
  from: number,
  to: number,
): Promise<Page<EditorRelease>> {
  const page = await db
    .from("releases")
    .select(releaseColumns)
    .order("updated_at", { ascending: false })
    .order("id")
    .range(from, to);
  if (page.error) return { data: null, error: page.error.message };
  const rows = (page.data ?? []) as unknown as EditorRelease[];
  if (rows.length === 0) return { data: [], error: null };
  // Notes are private, so visitors cannot read them from the table. Editors get them here.
  const notes = await db.rpc("editor_source_notes", {
    p_release_ids: rows.map((release) => release.id),
  });
  if (notes.error) return { data: null, error: notes.error.message };
  return { data: withNotes(rows, (notes.data ?? []) as SourceNote[]), error: null };
}

export const releasePageSize = 200;

export async function loadEditorData(): Promise<Result<EditorData>> {
  if (!client) return { data: null, error: "Supabase is not configured." };
  const db = client;
  try {
    const [releases, brands, retailers] = await Promise.all([
      loadAllPages((from, to) => loadReleasePage(db, from, to), releasePageSize),
      db.from("brands").select("id, name, slug").eq("supported", true).order("name"),
      db.from("retailers").select("id, name").order("name"),
    ]);
    const error = releases.error ?? brands.error?.message ?? retailers.error?.message;
    if (error) return { data: null, error };
    return {
      data: {
        releases: dropRepeats(releases.data ?? []),
        brands: brands.data as Option[],
        retailers: retailers.data as EditorData["retailers"],
      },
      error: null,
    };
  } catch {
    return { data: null, error: "The server could not be reached. Try again." };
  }
}

/** A release edited while pages load can move to a later page. Keep only its first copy. */
export function dropRepeats(releases: EditorRelease[]): EditorRelease[] {
  const seen = new Set<string>();
  return releases.filter((release) => !seen.has(release.id) && seen.add(release.id));
}

export const saveRelease = (
  fields: Record<string, string | null>,
  releaseId: string | null,
  reason: string,
) =>
  call<string>("editor_save_release", {
    p_fields: fields,
    p_release_id: releaseId,
    p_reason: reason || null,
  });

export const setRetailerLaunch = (releaseId: string, retailerId: string, url: string) =>
  call<null>("editor_set_retailer_launch", {
    p_release_id: releaseId,
    p_retailer_id: retailerId,
    p_launch_url: url.trim(),
  });

export const removeRetailerLaunch = (releaseId: string, retailerId: string) =>
  call<null>("editor_remove_retailer_launch", {
    p_release_id: releaseId,
    p_retailer_id: retailerId,
  });

export const attachSource = (
  releaseId: string,
  source: { type: string; publisher: string; url: string; coverage: string[] },
) =>
  call<string>("editor_attach_source", {
    p_release_id: releaseId,
    p_source_type: source.type,
    p_publisher: source.publisher,
    p_url: source.url.trim(),
    p_field_coverage: source.coverage,
  });

/** Resolves to what still blocks publishing, or null data when the release is approved. */
export const reviewSource = (
  releaseId: string,
  sourceId: string,
  verified: boolean,
  notes: string,
) =>
  call<string>("editor_review_source", {
    p_release_id: releaseId,
    p_source_id: sourceId,
    p_verified: verified,
    p_notes: notes,
  });

export const publishRelease = (releaseId: string) =>
  call<null>("editor_publish_release", { p_release_id: releaseId });

export const archiveRelease = (releaseId: string, reason: string) =>
  call<null>("editor_archive_release", { p_release_id: releaseId, p_reason: reason });

/** Saves research as drafts that still need review. It never verifies a source or publishes. */
export async function importDrafts(
  drafts: ReleaseDraft[],
  data: Pick<EditorData, "brands" | "retailers">,
): Promise<Result<{ saved: number; problems: string[] }>> {
  let saved = 0;
  const problems: string[] = [];
  for (const draft of drafts) {
    const release = await saveRelease(
      draft.fields,
      null,
      `Imported AI-assisted research. ${draft.notes}`.trim(),
    );
    if (!release.data) {
      problems.push(`${draft.name} was not saved: ${release.error}`);
      continue;
    }
    saved += 1;
    const id = release.data;
    const missing: string[] = [];
    if (draft.retailer_url) {
      // Each brand is also its own official retailer, under the same name.
      const brand = data.brands.find((item) => item.slug === draft.brand);
      const retailer = data.retailers.find((item) => item.name === brand?.name);
      const linked = retailer && (await setRetailerLaunch(id, retailer.id, draft.retailer_url));
      if (!linked || linked.error) missing.push("retailer link");
    }
    for (const source of draft.sources)
      if ((await attachSource(id, source)).error) missing.push(`${source.publisher} source`);
    if (missing.length)
      problems.push(`${draft.name} was saved, but add this by hand: ${missing.join(", ")}`);
  }
  return { data: { saved, problems }, error: null };
}
