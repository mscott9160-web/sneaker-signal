// Saving and notification settings through the real local Supabase API, using the app's own functions.
//
// Skipped unless LOCAL_SUPABASE_* are set. It creates and then removes its own rows, and it
// refuses any URL that is not local. To run it, see CLAUDE.md.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { defaultPreferences } from "../../src/notification-preferences";

const url = process.env.LOCAL_SUPABASE_URL ?? "";
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY ?? "";
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY ?? "";

if (url && !["127.0.0.1", "localhost"].includes(new URL(url).hostname))
  throw new Error("This test only runs against a local Supabase stack.");

type App = typeof import("../../src/supabase-client");

describe.skipIf(!url || !anonKey || !serviceKey)("saving and notification settings", () => {
  const userIds: string[] = [];
  let admin: SupabaseClient;
  let releaseId: string;

  /** A separate copy of the app's client, the way each visitor's browser has its own. */
  const openApp = async (): Promise<App> => {
    vi.resetModules();
    return import("../../src/supabase-client");
  };

  const signedInApp = async () => {
    const email = `${randomUUID()}@example.test`;
    const password = randomUUID();
    const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error) throw created.error;
    const { id } = created.data.user;
    userIds.push(id);
    const app = await openApp();
    const { error } = await app.supabase!.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return { app, id };
  };

  const savedIds = async ({ app, id }: { app: App; id: string }) => {
    const { savedReleases, error } = await app.listSavedReleases(id);
    expect(error).toBeNull();
    return savedReleases.map((release) => release.release_id);
  };

  beforeAll(async () => {
    vi.stubEnv("VITE_SUPABASE_URL", url);
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", anonKey);
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    // Editors are the only people who can add releases, so the test adds its own the same way.
    const editor = await signedInApp();
    const promoted = await admin.from("profiles").update({ role: "editor" }).eq("id", editor.id);
    if (promoted.error) throw promoted.error;
    const client = editor.app.supabase as unknown as SupabaseClient;
    const { data, error } = await client.rpc("editor_save_release", {
      p_fields: { brand_slug: "nike", product_name: "Save Test Shoe" },
    });
    if (error) throw error;
    releaseId = data;
  }, 30_000);

  afterAll(async () => {
    vi.unstubAllEnvs();
    if (releaseId) {
      const release = await admin
        .from("releases")
        .select("product_id")
        .eq("id", releaseId)
        .single();
      await admin.from("editorial_changes").delete().eq("record_id", releaseId);
      await admin.from("releases").delete().eq("id", releaseId);
      await admin.from("products").delete().eq("id", release.data?.product_id);
    }
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it("saves and removes a release for one person only", async () => {
    const shopper = await signedInApp();
    const stranger = await signedInApp();

    expect((await shopper.app.saveRelease(shopper.id, releaseId)).error).toBeNull();
    // A double tap must not fail or save it twice.
    expect((await shopper.app.saveRelease(shopper.id, releaseId)).error).toBeNull();
    expect(await savedIds(shopper)).toEqual([releaseId]);

    expect(await savedIds({ app: stranger.app, id: shopper.id })).toEqual([]);
    expect((await stranger.app.saveRelease(shopper.id, releaseId)).error).not.toBeNull();
    await stranger.app.removeSavedRelease(shopper.id, releaseId);
    expect(await savedIds(shopper)).toEqual([releaseId]);

    expect((await shopper.app.removeSavedRelease(shopper.id, releaseId)).error).toBeNull();
    expect(await savedIds(shopper)).toEqual([]);
  }, 30_000);

  it("refuses to save for someone who is signed out", async () => {
    const shopper = await signedInApp();
    const visitor = await openApp();
    expect((await visitor.saveRelease(shopper.id, releaseId)).error).not.toBeNull();
    expect((await visitor.getNotificationPreferences()).preferences).toBeNull();
    expect(await savedIds(shopper)).toEqual([]);
  }, 30_000);

  it("starts with the defaults the page shows, and keeps each person's changes", async () => {
    const shopper = await signedInApp();
    const stranger = await signedInApp();
    const fresh = await shopper.app.getNotificationPreferences();
    expect(fresh.error).toBeNull();
    expect(fresh.preferences).toMatchObject(defaultPreferences);

    const changed = {
      email_enabled: false,
      digest_enabled: !defaultPreferences.digest_enabled,
      restock_enabled: true,
      reminder_hours: [1],
      timezone: "America/Chicago",
    };
    expect((await shopper.app.upsertNotificationPreferences(changed)).error).toBeNull();
    expect((await shopper.app.getNotificationPreferences()).preferences).toMatchObject(changed);
    expect((await stranger.app.getNotificationPreferences()).preferences).toMatchObject(
      defaultPreferences,
    );
  }, 30_000);

  it("deletes saved releases and settings with the account", async () => {
    const shopper = await signedInApp();
    expect((await shopper.app.saveRelease(shopper.id, releaseId)).error).toBeNull();
    expect((await admin.auth.admin.deleteUser(shopper.id)).error).toBeNull();
    for (const table of ["saved_releases", "notification_preferences"]) {
      const { data, error } = await admin.from(table).select("user_id").eq("user_id", shopper.id);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  }, 30_000);
});
