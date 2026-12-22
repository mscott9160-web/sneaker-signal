// Lets a signed-in visitor delete their own account. See docs/account-deletion.md.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.116.0";
import {
  allowedOrigins,
  bearerToken,
  corsHeaders,
  readClaims,
  signedInRecently,
} from "./policy.ts";

/** `reason` tells the page which message to show. It never contains personal data. */
function reply(status: number, body: Record<string, unknown>, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  const origins = allowedOrigins(Deno.env.get("APP_URL"), Deno.env.get("DELETE_ACCOUNT_ORIGINS"));
  if (!origin || !origins.includes(origin)) return new Response(null, { status: 403 });
  const headers = corsHeaders(origin);
  // The browser asks first. Without an answer it never sends the real request.
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, { reason: "method" }, headers);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return reply(503, { reason: "unavailable" }, headers);

  const token = bearerToken(request.headers.get("authorization"));
  if (!token) return reply(401, { reason: "signed_out" }, headers);
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  // The auth server checks the token. The person is never taken from the request body.
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  const user = userData?.user;
  if (userError || !user) return reply(401, { reason: "signed_out" }, headers);

  if (!signedInRecently(readClaims(token), Math.floor(Date.now() / 1000)))
    return reply(403, { reason: "sign_in_again" }, headers);

  // Asked as the person, with their own token. No clear answer means no deletion.
  const asUser = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: isEditor, error: editorError } = await asUser.rpc("is_editor");
  if (editorError || typeof isEditor !== "boolean")
    return reply(503, { reason: "editor_check_failed" }, headers);
  if (isEditor) return reply(403, { reason: "editor" }, headers);

  const { data: recordId, error: recordError } = await admin.rpc("start_account_deletion", {
    p_user_id: user.id,
  });
  if (recordError || typeof recordId !== "string") {
    console.warn("account deletion failed", { stage: "record" });
    return reply(500, { reason: "failed" }, headers);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    // A delete can fail after it has already happened, for example on a timeout. Ask again.
    const { data: still, error: lookupError } = await admin.auth.admin.getUserById(user.id);
    if (lookupError?.status !== 404 && (lookupError || still?.user)) {
      // Still there: the record stays pending, so a restore never acts on it.
      console.warn("account deletion failed", { stage: "delete" });
      return reply(500, { reason: "failed" }, headers);
    }
  }

  // The account is gone. Mark the record done, trying again before giving up; a record left
  // pending is marked done by the daily cleanup, because its account no longer exists.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const { error: finishError } = await admin.rpc("finish_account_deletion", { p_id: recordId });
    if (!finishError) break;
    if (attempt === 3) console.warn("account deletion record not finished", { stage: "finish" });
  }
  console.log("account deleted");
  return reply(200, { deleted: true }, headers);
});
