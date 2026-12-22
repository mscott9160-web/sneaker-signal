import { useEffect, useRef, useState } from "react";
import "./App.css";
import "./LegalPages.css";
import { SiteFooter } from "./SiteFooter";
import { routePaths } from "./routes";
import { readUnsubscribeToken, unsubscribe, type UnsubscribeResult } from "./unsubscribe";
import { Wordmark } from "./Wordmark";

const messages: Record<UnsubscribeResult, string> = {
  done: "You are unsubscribed. Sneaker Signal will not email you reminders.",
  unknown_link: "This link no longer works. Sign in and turn off emails in Settings instead.",
  failed: "That did not work. Nothing was changed. Please try again.",
};

/**
 * Where the link in each email leads. It asks before changing anything, because mail scanners
 * open every link in an email. Mail apps' own Unsubscribe button uses the one-click service.
 */
export function UnsubscribePage() {
  // Read once, then take the token out of the address bar and the browser history.
  const [token] = useState(() => readUnsubscribeToken(window.location.search));
  const [result, setResult] = useState<UnsubscribeResult | "working" | null>(null);
  const outcome = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    document.title = "Unsubscribe | Sneaker Signal";
    if (window.location.search) window.history.replaceState(null, "", routePaths.unsubscribe);
  }, []);
  useEffect(() => {
    if (result && result !== "working") outcome.current?.focus();
  }, [result]);

  const confirm = async () => {
    if (!token || result === "working") return;
    setResult("working");
    setResult(await unsubscribe(token));
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <Wordmark href={routePaths.home} />
      </header>
      <article className="legal-page unsubscribe-page">
        <h1>Unsubscribe</h1>
        {!token ? (
          <p>
            This unsubscribe link is incomplete. Sign in and turn off emails in{" "}
            <a href={routePaths.notifications}>Settings</a> instead.
          </p>
        ) : result === "done" || result === "unknown_link" ? (
          <p ref={outcome} tabIndex={-1} role="status">
            {messages[result]} <a href={routePaths.notifications}>Go to Settings</a>
          </p>
        ) : (
          <>
            <p>
              Stop all reminder emails from Sneaker Signal? Sign-in links still arrive when you ask
              for one. You can turn reminders back on in Settings.
            </p>
            {result === "failed" && (
              <p ref={outcome} tabIndex={-1} role="alert">
                {messages.failed}
              </p>
            )}
            <button type="button" className="unsubscribe-button" onClick={() => void confirm()}>
              {result === "working" ? "Unsubscribing..." : "Stop all reminder emails"}
            </button>
          </>
        )}
        <p>
          <a href={routePaths.home}>Back to releases</a>
        </p>
      </article>
      <SiteFooter />
    </main>
  );
}
