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
  // A server error without one of our reasons (a timeout, a crash, a runtime limit) may hide a
  // deletion that went through.
  if (
    status >= 500 &&
    reason !== "failed" &&
    reason !== "unavailable" &&
    reason !== "editor_check_failed"
  )
    return "unknown";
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

/**
 * True only when the auth server says this person no longer exists. An expired or broken sign-in
 * also fails with 401 or 403, so the status alone never counts as proof.
 */
export function accountGone(error: unknown) {
  return (error as { code?: unknown } | null)?.code === "user_not_found";
}

/** After an unclear answer, asks the auth server whether the account still exists. */
export async function accountStillExists(): Promise<boolean | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return true;
    return accountGone(error) ? false : null;
  } catch {
    return null;
  }
}

/** Editors cannot delete themselves here. Null means the check failed: offer a retry instead. */
export async function isEditorAccount(): Promise<boolean | null> {
  const { data, error } = await checkIsEditor();
  return error || typeof data !== "boolean" ? null : data;
}
