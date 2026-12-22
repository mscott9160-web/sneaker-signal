import { createClient } from "https://esm.sh/@supabase/supabase-js@2.116.0";
import { handleUnsubscribe } from "./handler.ts";

Deno.serve((request) => {
  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anonKey) return new Response("Unavailable", { status: 503 });
  // The anonymous key is enough: the database function checks the token itself.
  const client = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return handleUnsubscribe(request, async (token) => {
    const { error } = await client.rpc("unsubscribe_by_token", { p_token: token });
    return { error };
  });
});
