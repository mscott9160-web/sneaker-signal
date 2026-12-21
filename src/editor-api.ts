import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReleaseDraft } from "./draft-import";
import type { EditorRelease } from "./editor-model";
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

export async function loadEditorData(): Promise<Result<EditorData>> {
  if (!client) return { data: null, error: "Supabase is not configured." };
  try {
    const [releases, brands, retailers] = await Promise.all([
      client
        .from("releases")
        .select(
          "id, release_at, launch_time_known, release_timezone, retail_price, launch_type, status, " +
            "editorial_status, " +
            "products(name, colorway, style_code, image_url, brands(name, slug)), " +
            "retailer_launches(retailer_id, launch_url), release_sources(source_id, field_coverage, " +
            "verification_status, editor_notes, sources(publisher, url, reliability_tier))",
        )
        .order("updated_at", { ascending: false })
        .limit(200),
      client.from("brands").select("id, name, slug").eq("supported", true).order("name"),
      client.from("retailers").select("id, name").order("name"),
    ]);
    const error = releases.error ?? brands.error ?? retailers.error;
    if (error) return { data: null, error: error.message };
    return {
      data: {
        releases: releases.data as unknown as EditorRelease[],
        brands: brands.data as Option[],
        retailers: retailers.data as EditorData["retailers"],
      },
      error: null,
    };
  } catch {
    return { data: null, error: "The server could not be reached. Try again." };
  }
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
