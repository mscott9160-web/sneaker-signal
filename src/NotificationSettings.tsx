import { useEffect, useRef, useState } from "react";
import "./App.css";
import "./LegalPages.css";
import { AccountSignIn } from "./AccountSignIn";
import { DeleteAccount } from "./DeleteAccount";
import { deletionMessages } from "./account-deletion";
import { SiteFooter } from "./SiteFooter";
import {
  defaultPreferences,
  reminderChoices,
  timezoneChoices,
  toggleReminder,
  type Preferences,
} from "./notification-preferences";
import { routePaths } from "./routes";
import { showSignInForm, signInLinkError } from "./sign-in-link";
import {
  getNotificationPreferences,
  supabase,
  upsertNotificationPreferences,
} from "./supabase-client";
import { remindersLive } from "./reminders-live";
import { useAccount } from "./useAccount";
import { Wordmark } from "./Wordmark";

const emailChoices = [
  ["email_enabled", "Release reminders", "For the releases you save."],
  ["digest_enabled", "Weekly digest", "A short list of what is coming up."],
  ["restock_enabled", "Restock alerts", "When a saved pair comes back."],
] as const;

function PreferencesForm() {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [message, setMessage] = useState("Loading your settings...");
  const stored = useRef<Preferences>(defaultPreferences);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const latest = useRef(0);

  useEffect(() => {
    let active = true;
    void getNotificationPreferences().then(({ preferences: loaded, error }) => {
      if (!active) return;
      // Never show defaults after a failed load, because saving them would overwrite real choices.
      if (error) return setMessage("Your settings could not be loaded. Reload the page to retry.");
      stored.current = loaded ?? defaultPreferences;
      setPreferences(stored.current);
      setMessage("");
    });
    return () => {
      active = false;
    };
  }, []);

  if (!preferences) return <p role="status">{message}</p>;

  // Saves run one at a time, so a slow earlier save can never replace a newer choice.
  const change = (update: Partial<Preferences>) => {
    const next = { ...preferences, ...update };
    const operation = ++latest.current;
    setPreferences(next);
    setMessage("Saving...");
    queue.current = queue.current.then(async () => {
      const { error } = await upsertNotificationPreferences({
        email_enabled: next.email_enabled,
        digest_enabled: next.digest_enabled,
        restock_enabled: next.restock_enabled,
        reminder_hours: next.reminder_hours,
        timezone: next.timezone,
      });
      if (!error) stored.current = next;
      if (operation !== latest.current) return;
      if (error) setPreferences(stored.current);
      setMessage(error ? "That change could not be saved. Please try again." : "Saved.");
    });
  };

  return (
    <form className="settings-form" onSubmit={(event) => event.preventDefault()}>
      <fieldset>
        <legend>Emails you want</legend>
        {emailChoices.map(([field, label, detail]) => (
          <label key={field}>
            <input
              type="checkbox"
              checked={preferences[field]}
              onChange={(event) => change({ [field]: event.target.checked })}
            />
            <span>
              {label}
              <small>{detail}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>When to remind you</legend>
        {reminderChoices.map(({ hours, label }) => (
          <label key={hours}>
            <input
              type="checkbox"
              checked={preferences.reminder_hours.includes(hours)}
              onChange={(event) =>
                change({
                  reminder_hours: toggleReminder(
                    preferences.reminder_hours,
                    hours,
                    event.target.checked,
                  ),
                })
              }
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      <div className="settings-timezone">
        <label htmlFor="timezone">Timezone for reminder emails</label>
        <select
          id="timezone"
          value={preferences.timezone}
          onChange={(event) => change({ timezone: event.target.value })}
        >
          {timezoneChoices(preferences.timezone).map(({ zone, label }) => (
            <option value={zone} key={zone}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <p className="settings-message" role="status">
        {message}
      </p>
    </form>
  );
}

/** Reminder emails link here, so this path must keep working: /settings/notifications. */
export function NotificationSettings() {
  const { user, checking, error } = useAccount();
  // Shown after the account is deleted, or when deleting needs a fresh sign-in.
  const [ending, setEnding] = useState<"deleted" | "sign_in_again" | null>(null);
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = "Settings | Sneaker Signal";
  }, []);
  useEffect(() => {
    if (ending === "deleted") done.current?.focus();
    if (ending === "sign_in_again") showSignInForm();
  }, [ending]);
  const signOutThen = (next: "deleted" | "sign_in_again") => {
    // Local only: the account may already be gone, and other devices sign out on their own.
    void supabase?.auth.signOut({ scope: "local" }).finally(() => setEnding(next));
  };

  // Someone whose sign-in link failed needs the form, which says why.
  useEffect(() => {
    if (signInLinkError && !checking && !user) showSignInForm();
    // Only when the page first settles, not after a later sign-out.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [checking]);

  if (ending === "deleted")
    return (
      <main className="app-shell">
        <header className="topbar">
          <Wordmark href={routePaths.home} />
        </header>
        <article className="legal-page">
          <h1 ref={done} tabIndex={-1}>
            Your account has been deleted.
          </h1>
          <p>
            <a href={routePaths.home}>Back to releases</a>
          </p>
        </article>
        <SiteFooter />
      </main>
    );

  return (
    <main className="app-shell">
      <header className="topbar">
        <Wordmark href={routePaths.home} />
        <a className="account-control" href={routePaths.home}>
          Back to releases
        </a>
      </header>
      <article className="legal-page">
        <h1>Settings</h1>
        {ending === "sign_in_again" && !user && (
          <p role="alert">{deletionMessages.sign_in_again}</p>
        )}
        <p>
          {remindersLive
            ? "Reminder emails go only to people who turn them on. You can stop them anytime."
            : "We are not sending reminder emails yet. Your choices are saved for when they start."}
        </p>
        {user && (
          <>
            <p>
              Signed in as <strong className="settings-email">{user.email}</strong>
            </p>
            <PreferencesForm key={user.id} />
            <DeleteAccount
              email={user.email ?? "your account"}
              onDeleted={() => signOutThen("deleted")}
              onSignInAgain={() => signOutThen("sign_in_again")}
            />
          </>
        )}
        {checking && <p role="status">Checking your account...</p>}
        {!checking && !user && supabase && (
          <p role={error ? "status" : undefined}>
            {error
              ? "Your account could not be checked. Reload the page to retry."
              : "Sign in below to see and change your settings."}
          </p>
        )}
      </article>
      {!checking && !user && (
        <AccountSignIn signedInEmail={null} returnPath={routePaths.notifications} />
      )}
      <SiteFooter />
    </main>
  );
}
