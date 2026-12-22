import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase-client";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the token from an unsubscribe link. Anything else is treated as a broken link. */
export function readUnsubscribeToken(search: string) {
  const token = new URLSearchParams(search).get("token")?.trim() ?? "";
  return uuidPattern.test(token) ? token : null;
}

export type UnsubscribeResult = "done" | "unknown_link" | "failed";

/** Works without signing in: the token in the link is the proof. */
export async function unsubscribe(token: string): Promise<UnsubscribeResult> {
  const client = supabase as unknown as SupabaseClient | null;
  if (!client) return "failed";
  try {
    const { data, error } = await client.rpc("unsubscribe_by_token", { p_token: token });
    if (error) return "failed";
    return data === true ? "done" : "unknown_link";
  } catch {
    return "failed";
  }
}
