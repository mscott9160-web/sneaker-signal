import { checkIsEditor } from "./editor-api";
import { supabase } from "./supabase-client";

export type DeletionOutcome = "deleted" | "sign_in_again" | "editor" | "refused" | "unknown";

/** The person types this, in any letter case, to confirm. */
export const confirmWord = "DELETE";
export const isConfirmed = (typed: string) => typed.trim().toUpperCase() === confirmWord;

/** Turns the server's answer into what the page says. No answer at all is "unknown". */
export function deletionOutcome(status: number | null, reason: unknown): DeletionOutcome {
  if (status === null) return "unknown";
  if (status === 200) return "deleted";
  if (reason === "sign_in_again" || status === 401) return "sign_in_again";
  if (reason === "editor") return "editor";
  // A gateway timeout may hide a deletion that went through.
  if (status === 502 || status === 504) return "unknown";
  return "refused";
}

export const deletionMessages: Record<Exclude<DeletionOutcome, "deleted">, string> = {
  sign_in_again: "For your safety, sign in again to delete your account.",
  editor: "This account manages releases, so it cannot be deleted here.",
  refused: "Your account could not be deleted. Nothing was changed. Please try again.",
  unknown: "We could not confirm whether your account was deleted.",
};

export async function requestAccountDeletion(): Promise<DeletionOutcome> {
  if (!supabase) return "refused";
  try {
    const { data, error } = await supabase.functions.invoke("delete-account", { method: "POST" });
    if (!error) return deletionOutcome(200, (data as { reason?: unknown } | null)?.reason);
    const response = (error as { context?: unknown }).context;
    if (!(response instanceof Response)) return "unknown";
    const body = (await response.json().catch(() => null)) as { reason?: unknown } | null;
    return deletionOutcome(response.status, body?.reason);
  } catch {
    return "unknown";
  }
}

/** After an unclear answer, asks the auth server whether the account still exists. */
export async function accountStillExists(): Promise<boolean | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return true;
    const status = (error as { status?: number } | null)?.status;
    // The server no longer knows this person: the account is gone.
    if (status && [401, 403, 404].includes(status)) return false;
    return null;
  } catch {
    return null;
  }
}

/** Editors cannot delete themselves here. Null means the check failed: offer a retry instead. */
export async function isEditorAccount(): Promise<boolean | null> {
  const { data, error } = await checkIsEditor();
  return error || typeof data !== "boolean" ? null : data;
}
