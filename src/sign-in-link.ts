const errorFields = ["error", "error_code", "error_description", "sb"];

/**
 * Supabase returns a visitor whose sign-in link failed with the reason in the address, and its
 * client says nothing about it. Returns what to tell the visitor, and the address without the error.
 */
export function readSignInLinkError(address: string) {
  const url = new URL(address);
  const fragment = new URLSearchParams(url.hash.slice(1));
  const code = fragment.get("error_code") ?? url.searchParams.get("error_code");
  if (!code && !fragment.has("error") && !url.searchParams.has("error")) return null;

  for (const field of errorFields) {
    fragment.delete(field);
    url.searchParams.delete(field);
  }
  url.hash = fragment.toString();
  return {
    message:
      code === "otp_expired"
        ? "That sign-in link has expired or was already used. Enter your email to get a new one."
        : "That sign-in link did not work. Enter your email to get a new one.",
    path: `${url.pathname}${url.search}${url.hash}`,
  };
}

function takeSignInLinkError() {
  if (typeof window === "undefined") return null;
  const problem = readSignInLinkError(window.location.href);
  // Cleared so that reloading the page does not repeat the message.
  if (problem) window.history.replaceState(window.history.state, "", problem.path);
  return problem?.message ?? null;
}

/** Why the link that opened this page failed. Read once, before the Supabase client starts. */
export const signInLinkError = takeSignInLinkError();

/** Puts the cursor in the sign-in form and shows all of it, including any message below. */
export function showSignInForm() {
  const email = document.getElementById("account-email");
  email?.focus();
  email?.closest("form")?.scrollIntoView({ block: "nearest" });
}
