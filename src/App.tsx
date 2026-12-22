import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { AccountSignIn } from "./AccountSignIn";
import { demoReleases, loadReleases, type Release } from "./release-data";
import { useReleaseLink } from "./release-link";
import { catalogLoadFailure, matchesSearch } from "./release-model";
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
import { showSignInForm, signInLinkError } from "./sign-in-link";
import { supabase } from "./supabase-client";
import { useAccount } from "./useAccount";
import { useSavedReleases } from "./useSavedReleases";
import { Wordmark } from "./Wordmark";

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
  const [releases, setReleases] = useState<Release[]>(demoReleases);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { releaseId, open: openRelease, close: closeRelease } = useReleaseLink();
  const [dialogTrigger, setDialogTrigger] = useState<HTMLElement | null>(null);
  const [dataSource, setDataSource] = useState<"live" | "demo">("demo");
  const { user, checking: checkingAccount, error: accountError } = useAccount();
  const [authMessage, setAuthMessage] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [wantsSignIn, setWantsSignIn] = useState(false);
  const {
    saved,
    notice,
    loadError: savedError,
    toggle,
  } = useSavedReleases(user, dataSource === "live");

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
  // Someone whose sign-in link failed needs the form, which says why.
  useEffect(() => {
    if (signInLinkError && !loading && !checkingAccount && !user) setWantsSignIn(true);
    // Only when the page first settles, not after a later sign-out.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, checkingAccount]);
  // The release details must finish closing first, or they would take the focus back.
  useEffect(() => {
    if (!wantsSignIn || releaseId) return;
    setWantsSignIn(false);
    showSignInForm();
  }, [releaseId, wantsSignIn]);
  const signOut = async () => {
    if (!supabase) return;
    setAuthBusy(true);
    await supabase.auth.signOut();
    setAuthBusy(false);
  };
  const goToSignIn = () => {
    setWantsSignIn(true);
    if (releaseId) closeRelease();
  };
  const noticeFor = (id: string) => (notice?.releaseId === id ? notice : undefined);
  const visibleReleases = useMemo(() => {
    const matches = releases.filter((release) => matchesSearch(release, search));
    return releasesForTab(matches, activeTab, saved);
  }, [activeTab, releases, saved, search]);
  const selectedRelease = loading ? undefined : releases.find((item) => item.id === releaseId);

  return (
    <main className="app-shell">
      <header className="topbar">
        <Wordmark href="#top" />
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
      {/* Results must be visible while typing, so the intro makes room for them. */}
      {search.trim() ? (
        <h1 className="sr-only">Search releases</h1>
      ) : (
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
      )}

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
            <p>
              {dataSource === "live"
                ? "That release is no longer listed. Here is what is coming up."
                : "That release cannot be shown right now. The releases below are samples."}
            </p>
          </div>
        )}
        {(authMessage || savedError) && (
          <div className="status-message" role="status">
            <p>
              {authMessage || "Your saved releases could not be loaded. Reload the page to retry."}
            </p>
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
                // While its details are open, the message shows there, not twice.
                notice={selectedRelease?.id === release.id ? undefined : noticeFor(release.id)}
                onSignIn={goToSignIn}
                onToggleSaved={() => void toggle(release)}
                onOpen={(trigger) => {
                  setDialogTrigger(trigger);
                  openRelease(release.id);
                }}
              />
            ))}
          </div>
        )}
        {!loading && visibleReleases.length === 0 && (
          <p className="empty">
            {activeTab === "Saved" && user && (savedError || dataSource === "demo")
              ? "Your saved releases cannot be shown right now."
              : emptyCatalogMessage(activeTab, search, releases.length)}
          </p>
        )}
      </section>

      {selectedRelease && (
        <ReleaseDialog
          key={selectedRelease.id}
          release={selectedRelease}
          saved={saved.includes(selectedRelease.id)}
          notice={noticeFor(selectedRelease.id)}
          onSignIn={goToSignIn}
          onToggleSaved={() => void toggle(selectedRelease)}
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
