// End-to-end proof through the real local Supabase API: an editor publishes a release and the
// app's own loadReleases() shows it as live to a signed-out visitor.
//
// Skipped unless LOCAL_SUPABASE_* are set. It creates and then removes its own rows, and it
// refuses any URL that is not local. To run it, see CLAUDE.md.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const url = process.env.LOCAL_SUPABASE_URL ?? "";
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY ?? "";

if (url && !["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("This test only runs against a local Supabase stack.");

describe.skipIf(!url || !anonKey || !serviceKey)("editorial publish to live read", () => {
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const userIds: string[] = [];
  let admin: SupabaseClient;
  let releaseId: string | undefined;

  const signedInClient = async () => {
    const email = `${randomUUID()}@example.test`;
    const password = randomUUID();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    userIds.push(created.data.user.id);
    const client = createClient(url, anonKey, options);
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return { client, id: created.data.user.id };
  };

  const rpc = async <T>(client: SupabaseClient, name: string, args: object): Promise<T> => {
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error(`${name}: ${error.message}`);
    return data as T;
  };

  const visitorCatalog = async () => {
    vi.resetModules();
    vi.stubEnv("VITE_SUPABASE_URL", url);
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", anonKey);
    const { loadReleases } = await import("../../src/release-data");
    return loadReleases();
  };

  beforeAll(() => {
    admin = createClient(url, serviceKey, options);
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (releaseId) {
      const { data: release } = await admin
        .from("releases")
        .select("product_id, release_sources(source_id)")
        .eq("id", releaseId)
        .single();
      await admin.from("editorial_changes").delete().eq("record_id", releaseId);
      await admin.from("releases").delete().eq("id", releaseId);
      const sourceIds = (release?.release_sources ?? []).map((link) => link.source_id);
      await admin.from("sources").delete().in("id", sourceIds);
      await admin.from("products").delete().eq("id", release?.product_id);
    }
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it("shows a release as live only after an editor reviews and publishes it", async () => {
    const editor = await signedInClient();
    const shopper = await signedInClient();
    const promoted = await admin.from("profiles").update({ role: "editor" }).eq("id", editor.id);
    expect(promoted.error).toBeNull();

    releaseId = await rpc<string>(editor.client, "editor_save_release", {
      p_fields: {
        brand_slug: "nike",
        product_name: "Live Read Test Shoe",
        release_at: new Date(Date.now() + 10 * 86_400_000).toISOString(),
        retail_price: 185,
        launch_type: "online",
        status: "confirmed",
      },
    });
    const retailer = await editor.client.from("retailers").select("id").eq("name", "Nike").single();
    await rpc(editor.client, "editor_set_retailer_launch", {
      p_release_id: releaseId,
      p_retailer_id: retailer.data?.id,
      p_launch_url: "https://www.nike.com/launch/t/live-read-test",
    });
    const sourceId = await rpc<string>(editor.client, "editor_attach_source", {
      p_release_id: releaseId,
      p_source_type: "brand",
      p_publisher: "Nike Launch",
      p_url: "https://www.nike.com/launch/t/live-read-test",
      p_field_coverage: ["release_at", "retail_price"],
    });
    const problem = await rpc(editor.client, "editor_review_source", {
      p_release_id: releaseId,
      p_source_id: sourceId,
      p_verified: true,
      p_notes: "Local end-to-end test",
    });
    expect(problem).toBeNull();

    const refused = await shopper.client.rpc("editor_publish_release", { p_release_id: releaseId });
    expect(refused.error?.code).toBe("42501");
    const before = await visitorCatalog();
    expect(before.provenance).toBe("live");
    expect(before.releases.some((release) => release.id === releaseId)).toBe(false);

    await rpc(editor.client, "editor_publish_release", { p_release_id: releaseId });
    const after = await visitorCatalog();
    expect(after).toEqual(expect.objectContaining({ provenance: "live", error: null }));
    expect(after.releases.find((release) => release.id === releaseId)).toEqual(
      expect.objectContaining({
        provenance: "live",
        brand: "NIKE",
        name: "Live Read Test Shoe",
        price: "$185.00",
        sources: [expect.objectContaining({ reliabilityTier: 1, verificationStatus: "verified" })],
        retailers: [expect.objectContaining({ name: "Nike" })],
      }),
    );

    await rpc(editor.client, "editor_archive_release", {
      p_release_id: releaseId,
      p_reason: "Local end-to-end test finished",
    });
    const archived = await visitorCatalog();
    expect(archived.releases.some((release) => release.id === releaseId)).toBe(false);
  }, 30_000);
});
