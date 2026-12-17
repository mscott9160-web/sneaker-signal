import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { AccountSignIn } from "./AccountSignIn";
import { demoReleases, loadReleases, type Release } from "./release-data";
import { useReleaseLink } from "./release-link";
import { catalogLoadFailure } from "./release-model";
import {
  emptyCatalogMessage,
  releasesForTab,
  releaseTabs,
  tabHeadings,
  type ReleaseTab,
} from "./release-timing";
import { ReleaseCard } from "./ReleaseCard";
import { ReleaseDialog } from "./ReleaseDialog";
import { routePaths } from "./routes";
import { SiteFooter } from "./SiteFooter";
import { listSavedReleases, removeSavedRelease, saveRelease, supabase } from "./supabase-client";
import { useAccount } from "./useAccount";

const heroPhoto =
  "https://images.unsplash.com/photo-1514989940723-e8e51635b782?auto=format&fit=crop&q=75";

function formatToday() {
  return new Intl.DateTimeFormat("en-US", { day: "2-digit", month: "short", year: "numeric" })
    .format(new Date())
    .toUpperCase();
}

function App() {
  const [activeTab, setActiveTab] = useState<ReleaseTab>("Upcoming");
  const [search, setSearch] = useState("");
  const [saved, setSavedState] = useState<string[]>([]);
  const [releases, setReleases] = useState<Release[]>(demoReleases);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { releaseId, open: openRelease, close: closeRelease } = useReleaseLink();
  const [dialogTrigger, setDialogTrigger] = useState<HTMLElement | null>(null);
  const [dataSource, setDataSource] = useState<"live" | "demo">("demo");
  const { user, checking: checkingAccount, error: accountError } = useAccount();
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [pendingSaves, setPendingSaves] = useState<string[]>([]);
  const saveOperations = useRef<Record<string, number>>({});

  const fetchReleases = () => {
    setLoading(true);
    setLoadError(null);
    loadReleases()
      .then(({ releases: loadedReleases, error, provenance }) => {
        setReleases(loadedReleases);
        setLoadError(error);
        setDataSource(provenance);
        setLoading(false);
      })
      .catch(() => {
        const failure = catalogLoadFailure<Release>();
        setReleases(failure.releases);
        setDataSource(failure.dataSource);
        setLoadError(failure.loadError);
        setLoading(failure.loading);
      });
  };

  useEffect(() => {
    fetchReleases();
  }, []);
  useEffect(() => {
    if (accountError)
      setAuthMessage("Your account could not be checked. Reload the page to retry.");
  }, [accountError]);
  useEffect(() => {
    if (!user || dataSource !== "live") {
      setSavedState([]);
      return;
    }
    let active = true;
    listSavedReleases(user.id).then(({ savedReleases, error }) => {
      if (!active) return;
      if (error)
        setAuthMessage("Your saved releases could not be loaded. Reload the page to retry.");
      else setSavedState(savedReleases.map((release) => release.release_id));
    });
    return () => {
      active = false;
    };
  }, [dataSource, user]);
  const signOut = async () => {
    if (!supabase) return;
    setAuthBusy(true);
    await supabase.auth.signOut();
    setAuthBusy(false);
  };
  const toggleSaved = async (release: Release) => {
    if (release.provenance !== "live") {
      setAuthMessage("These are sample releases, so they cannot be saved.");
      return;
    }
    if (!supabase || !user) {
      setAuthMessage(supabase ? "Sign in to save releases." : "Saving is not available right now.");
      return;
    }
    const wasSaved = saved.includes(release.id);
    const operation = (saveOperations.current[release.id] ?? 0) + 1;
    saveOperations.current[release.id] = operation;
    setPendingSaves((current) =>
      current.includes(release.id) ? current : [...current, release.id],
    );
    setSavedState((current) =>
      wasSaved ? current.filter((id) => id !== release.id) : [...current, release.id],
    );
    const result = wasSaved
      ? await removeSavedRelease(user.id, release.id)
      : await saveRelease(user.id, release.id);
    if (saveOperations.current[release.id] === operation) {
      setPendingSaves((current) => current.filter((id) => id !== release.id));
      if (result.error) {
        setSavedState((current) =>
          wasSaved ? [...current, release.id] : current.filter((id) => id !== release.id),
        );
        setAuthMessage(
          `${release.name} could not be ${wasSaved ? "removed" : "saved"}. Please try again.`,
        );
      }
    }
  };
  const visibleReleases = useMemo(() => {
    const matches = releases.filter((release) =>
      `${release.brand} ${release.name}`.toLowerCase().includes(search.trim().toLowerCase()),
    );
    return releasesForTab(matches, activeTab, saved);
  }, [activeTab, releases, saved, search]);
  const selectedRelease = loading ? undefined : releases.find((item) => item.id === releaseId);

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="wordmark" href="#top">
          <span>SNKR</span>
          <i>signal</i>
        </a>
        <nav>
          <a className="nav-active" href="#releases">
            Releases
          </a>
        </nav>
        <div className="top-actions">
          <span className="region-badge">US ONLY · USD</span>
          <label className="search">
            <span aria-hidden="true">⌕</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search sneakers..."
              aria-label="Search sneakers"
            />
          </label>
          {user ? (
            <>
              <a className="account-control" href={routePaths.notifications}>
                Settings
              </a>
              <button
                className="account-control"
                onClick={signOut}
                disabled={authBusy}
                aria-label="Sign out"
              >
                Sign out
              </button>
            </>
          ) : checkingAccount ? null : supabase ? (
            <a className="account-control" href="#account">
              Sign in
            </a>
          ) : (
            <span className="inactive-control" aria-label="Sign in unavailable">
              Demo mode
            </span>
          )}
        </div>
      </header>
      <section className="hero" id="top">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className={`live-dot ${dataSource === "demo" ? "demo-dot" : ""}`} />{" "}
            {loading ? "" : dataSource === "live" ? "LIVE · " : "SAMPLE DATA · "}US RELEASES ·{" "}
            {formatToday()}
          </p>
          <h1>
            The pulse of
            <br />
            <em>sneaker culture.</em>
          </h1>
          <p className="hero-deck">
            US release dates, prices, and official launch links, each shown with its source.
          </p>
          <a className="hero-link" href="#releases">
            See upcoming releases <span>↘</span>
          </a>
        </div>
        <div className="hero-art">
          <img
            src={`${heroPhoto}&w=1200`}
            srcSet={`${heroPhoto}&w=640 640w, ${heroPhoto}&w=1200 1200w`}
            sizes="(max-width: 800px) 100vw, 58vw"
            fetchPriority="high"
            alt=""
          />
        </div>
      </section>

      <section className="content" id="releases">
        <div className="section-heading">
          <div>
            <p className="kicker">STAY AHEAD</p>
            <h2>
              {tabHeadings[activeTab]}{" "}
              {!loading && <sup>{visibleReleases.length.toString().padStart(2, "0")}</sup>}
            </h2>
          </div>
          <div className="tabs">
            {releaseTabs.map((tab) => (
              <button
                className={activeTab === tab ? "active" : ""}
                aria-pressed={activeTab === tab}
                onClick={() => setActiveTab(tab)}
                key={tab}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
        {!loading && (
          <div className={`catalog-source ${dataSource}`} role="status">
            <strong>{dataSource === "live" ? "LIVE RELEASES" : "SAMPLE RELEASES, NOT REAL"}</strong>
            <span>
              {dataSource === "live"
                ? "An editor reviews every release before it appears here."
                : (loadError ?? "Live releases are not connected.")}
            </span>
            {loadError && <button onClick={fetchReleases}>Try again</button>}
          </div>
        )}
        {!loading && releaseId && !selectedRelease && (
          <div className="status-message" role="status">
            <p>That release is no longer listed. Here is what is coming up.</p>
          </div>
        )}
        {(authMessage || pendingSaves.length > 0) && (
          <div className="status-message" role="status">
            <p>{authMessage || "Saving release..."}</p>
          </div>
        )}
        {loading && (
          <p className="empty" aria-live="polite">
            Loading releases...
          </p>
        )}
        {!loading && (
          <div className="release-grid">
            {visibleReleases.map((release) => (
              <ReleaseCard
                key={release.id}
                release={release}
                saved={saved.includes(release.id)}
                onToggleSaved={() => void toggleSaved(release)}
                onOpen={(trigger) => {
                  setDialogTrigger(trigger);
                  openRelease(release.id);
                }}
              />
            ))}
          </div>
        )}
        {!loading && visibleReleases.length === 0 && (
          <p className="empty">{emptyCatalogMessage(activeTab, search, releases.length)}</p>
        )}
      </section>

      {selectedRelease && (
        <ReleaseDialog
          key={selectedRelease.id}
          release={selectedRelease}
          returnFocusTo={dialogTrigger}
          onClose={closeRelease}
        />
      )}

      <AccountSignIn signedInEmail={user ? (user.email ?? "your account") : null} />
      <SiteFooter />
    </main>
  );
}

export default App;
