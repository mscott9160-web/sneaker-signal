import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import "./Editor.css";
import { checkIsEditor, loadEditorData, type EditorData } from "./editor-api";
import { EditorRelease, type RunAction } from "./EditorRelease";
import { filterFor, humanize, type EditorFilter } from "./editor-model";
import { routePaths } from "./routes";
import { supabase } from "./supabase-client";

type Access = "loading" | "signed-out" | "denied" | "editor" | "error";
type Message = { kind: "error" | "notice"; text: string };

const filters: EditorFilter[] = ["drafts", "published", "archived"];

export function Editor() {
  // Undefined until Supabase reports the stored session.
  const [account, setAccount] = useState<{ id: string; email: string } | null | undefined>();
  const [access, setAccess] = useState<Access>("loading");
  const [accessAttempt, setAccessAttempt] = useState(0);
  const userId = account?.id;

  useEffect(() => {
    document.title = "Release desk | Sneaker Signal";
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setAccount(session ? { id: session.user.id, email: session.user.email ?? "" } : null),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (account === undefined) return;
    if (!userId) {
      setAccess("signed-out");
      return;
    }
    let active = true;
    setAccess("loading");
    void checkIsEditor().then(({ data, error }) => {
      if (active) setAccess(error ? "error" : data === true ? "editor" : "denied");
    });
    return () => {
      active = false;
    };
    // Token refreshes replace the account object; only a different user needs a new check.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [account === undefined, userId, accessAttempt]);

  return (
    <main className="editor-page">
      <header className="editor-header">
        <a className="wordmark" href="/">
          <span>SNKR</span>
          <i>signal</i>
        </a>
        <div>
          <a href="/">View site</a>
          {account && (
            <button onClick={() => void supabase?.auth.signOut({ scope: "local" })}>
              Sign out
            </button>
          )}
        </div>
      </header>
      {supabase && access === "editor" ? (
        <ReleaseDesk />
      ) : (
        <section className="editor-gate">
          <h1>Release desk</h1>
          {!supabase ? (
            <p>The release desk needs a configured Supabase project.</p>
          ) : access === "loading" ? (
            <p role="status">Checking your access...</p>
          ) : access === "signed-out" ? (
            <SignIn />
          ) : access === "denied" ? (
            <p>
              You are signed in as {account?.email}, but this account is not an editor. Ask the site
              owner for access.
            </p>
          ) : (
            <>
              <p role="alert">Your access could not be checked.</p>
              <button onClick={() => setAccessAttempt((attempt) => attempt + 1)}>Try again</button>
            </>
          )}
        </section>
      )}
    </main>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}${routePaths.editor}`,
        shouldCreateUser: false,
      },
    });
    setBusy(false);
    setMessage(
      error
        ? `The sign-in link could not be sent: ${error.message}`
        : "Check your email for a sign-in link.",
    );
  };

  return (
    <form className="editor-step" onSubmit={submit}>
      <p>Sign in with your editor email to receive a one-time link.</p>
      <label>
        Email address
        <input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      <button className="editor-primary" disabled={busy}>
        {busy ? "Sending..." : "Email me a sign-in link"}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}

function ReleaseDesk() {
  const [data, setData] = useState<EditorData | null>(null);
  const [filter, setFilter] = useState<EditorFilter>("drafts");
  const [selected, setSelected] = useState<string | "new" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(true);
  const heading = useRef<HTMLHeadingElement>(null);

  const refresh = useCallback(async () => {
    const result = await loadEditorData();
    if (result.data) setData(result.data);
    return result.error;
  }, []);

  const reload = useCallback(async () => {
    setBusy(true);
    const error = await refresh();
    setMessage(error ? { kind: "error", text: `The catalog could not be loaded: ${error}` } : null);
    setBusy(false);
  }, [refresh]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (selected) heading.current?.focus();
  }, [selected]);

  const open = (id: string | null) => {
    setSelected(id);
    setMessage(null);
  };

  const run: RunAction = async (action, describe, selectId) => {
    setBusy(true);
    setMessage(null);
    const result = await action();
    if (result.error) {
      setMessage({ kind: "error", text: result.error });
      setBusy(false);
      return false;
    }
    const refreshError = await refresh();
    const nextId = selectId?.(result.data);
    if (nextId) setSelected(nextId);
    setMessage(
      refreshError
        ? {
            kind: "error",
            text: "Saved, but the latest data could not be loaded. Reload the page.",
          }
        : { kind: "notice", text: describe(result.data) },
    );
    setBusy(false);
    return true;
  };

  const releases = data?.releases ?? [];
  const visible = releases.filter((release) => filterFor(release.editorial_status) === filter);
  const current = releases.find((release) => release.id === selected) ?? null;

  return (
    <div className={`editor-layout ${selected ? "has-selection" : ""}`}>
      <section className="editor-list" aria-labelledby="editor-list-title">
        <div className="editor-list-heading">
          <h1 id="editor-list-title">Release desk</h1>
          <button className="editor-primary" onClick={() => open("new")} disabled={!data}>
            New release
          </button>
        </div>
        <div className="editor-filters" role="group" aria-label="Filter releases">
          {filters.map((value) => (
            <button key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {humanize(value)}{" "}
              {releases.filter((item) => filterFor(item.editorial_status) === value).length}
            </button>
          ))}
        </div>
        {!selected && <Status message={message} />}
        {!data && !busy && <button onClick={() => void reload()}>Try again</button>}
        {!data && busy && <p role="status">Loading releases...</p>}
        {data && visible.length === 0 && <p>No {filter} yet.</p>}
        <ul className="editor-rows">
          {visible.map((release) => (
            <li key={release.id}>
              <button
                aria-current={release.id === selected ? "true" : undefined}
                onClick={() => open(release.id)}
              >
                <strong>
                  {release.products?.brands?.name} {release.products?.name}
                </strong>
                <span>{describeLaunch(release.release_at, release.release_timezone)}</span>
                <span className="editor-badges">
                  <span className={`editor-badge state-${release.editorial_status}`}>
                    {humanize(release.editorial_status)}
                  </span>
                  <span className="editor-badge">{humanize(release.status)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="editor-detail" aria-labelledby="editor-detail-title">
        {selected ? (
          <>
            <button className="editor-back" onClick={() => open(null)}>
              ← All releases
            </button>
            <h2 id="editor-detail-title" ref={heading} tabIndex={-1}>
              {current
                ? `${current.products?.brands?.name ?? ""} ${current.products?.name ?? ""}`
                : "New release"}
            </h2>
            {current && (
              <span className={`editor-badge state-${current.editorial_status}`}>
                {humanize(current.editorial_status)}
              </span>
            )}
            <Status message={message} />
            <EditorRelease
              key={selected}
              release={current}
              brands={data?.brands ?? []}
              retailers={data?.retailers ?? []}
              busy={busy}
              run={run}
            />
          </>
        ) : (
          <h2 id="editor-detail-title" className="editor-empty">
            Choose a release or create a new one.
          </h2>
        )}
      </section>
    </div>
  );
}

function Status({ message }: { message: Message | null }) {
  return message ? (
    <p
      className={`editor-message ${message.kind}`}
      role={message.kind === "error" ? "alert" : "status"}
    >
      {message.text}
    </p>
  ) : null;
}

function describeLaunch(releaseAt: string | null, timeZone: string) {
  if (!releaseAt) return "Launch date to be confirmed";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(releaseAt));
}
