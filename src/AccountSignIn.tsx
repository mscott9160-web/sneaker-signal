import { useState, type FormEvent } from "react";
import { signInLinkError } from "./sign-in-link";
import { supabase } from "./supabase-client";

function describeAuthError(message: string) {
  if (message.toLowerCase().includes("rate limit"))
    return "Sign-in emails are temporarily limited. Wait a little while, then try again.";
  return "The sign-in email could not be sent. Check the address and try again.";
}

/** The page's only email form. It creates an account or signs in to an existing one. */
export function AccountSignIn({
  signedInEmail,
  returnPath,
}: {
  signedInEmail: string | null;
  returnPath?: string;
}) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState(signInLinkError ?? "");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        // Supabase uses the home page instead if this address is not on its allowed list.
        options: returnPath
          ? { emailRedirectTo: `${window.location.origin}${returnPath}` }
          : undefined,
      });
      setMessage(error ? describeAuthError(error.message) : "Check your email for a sign-in link.");
    } catch {
      setMessage("The sign-in email could not be sent. Check your connection and try again.");
    }
    setBusy(false);
  };

  return (
    <section className="account-section" id="account" aria-labelledby="account-title">
      <div>
        <h2 id="account-title">
          {signedInEmail ? "You are signed in." : "Save the pairs you want."}
        </h2>
        <p>
          {signedInEmail
            ? `Your saved releases are kept with ${signedInEmail}.`
            : "Sign in with your email to keep a list of releases. No password needed."}
        </p>
      </div>
      {!signedInEmail &&
        (supabase ? (
          <form onSubmit={submit}>
            <label htmlFor="account-email">Email address</label>
            <input
              id="account-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              aria-describedby={message ? "account-message" : undefined}
              required
            />
            <button type="submit" disabled={busy}>
              {busy ? "Sending..." : "Email me a sign-in link"}
            </button>
            {message && (
              <p id="account-message" role="status">
                {message}
              </p>
            )}
          </form>
        ) : (
          <p>Sign-in is not available in demo mode.</p>
        ))}
    </section>
  );
}
