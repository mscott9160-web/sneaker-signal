import { useEffect, useRef, useState } from "react";
import { PhotoFallback } from "./PhotoFallback";
import { isSafeRetailerUrl, sourceCheckLabel, type Release } from "./release-data";
import {
  availabilityLabel,
  formatCheckedDate,
  formatReleaseDateTime,
  formatRetailerTime,
  retailerActionLabel,
  sourceTypeLabel,
} from "./release-format";
import { releasePath } from "./release-link";
import { SaveNoticeMessage } from "./SaveNoticeMessage";
import { StatusTag } from "./StatusTag";
import type { SaveNotice } from "./useSavedReleases";

function ShareButton({ release }: { release: Release }) {
  const [message, setMessage] = useState("");
  const share = async () => {
    const url = window.location.origin + releasePath(release.id);
    try {
      if (navigator.share) await navigator.share({ title: release.name, url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("Link copied.");
      }
    } catch (error) {
      // Closing the phone's share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError"))
        setMessage("The link could not be shared. Copy it from the address bar.");
    }
  };
  return (
    <>
      <button onClick={share}>Share this release</button>
      <span role="status">{message}</span>
    </>
  );
}

type Props = {
  release: Release;
  saved: boolean;
  notice: SaveNotice | undefined;
  onSignIn: () => void;
  onToggleSaved: () => void;
  returnFocusTo: HTMLElement | null;
  onClose: () => void;
};

export function ReleaseDialog({
  release,
  saved,
  notice,
  onSignIn,
  onToggleSaved,
  returnFocusTo,
  onClose,
}: Props) {
  const dialog = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.querySelector<HTMLButtonElement>(".dialog-close")?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const focusable = dialog.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      returnFocusTo?.focus();
    };
  }, [returnFocusTo]);

  return (
    <div
      className="release-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialog}
        className="release-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="release-dialog-title"
        aria-describedby="release-dialog-description"
      >
        <button className="dialog-close" aria-label="Close release details" onClick={onClose}>
          ×
        </button>
        <div className="dialog-image" style={{ backgroundColor: release.accent }}>
          {release.image ? (
            <img src={release.image} alt={`${release.brand} ${release.name} product image`} />
          ) : (
            <PhotoFallback brand={release.brand} />
          )}
        </div>
        <div className="dialog-copy">
          <p className="kicker">
            {release.provenance === "demo" ? "SAMPLE RELEASE, NOT REAL" : "RELEASE DETAILS"}
          </p>
          <p className="brand">{release.brand}</p>
          <h2 id="release-dialog-title">{release.name}</h2>
          <p className="dialog-colorway" id="release-dialog-description">
            {release.color}
          </p>
          <p className="dialog-launch-time">{formatReleaseDateTime(release)}</p>
          <dl className="dialog-details">
            <div>
              <dt>Status</dt>
              <dd>
                <StatusTag release={release} />
              </dd>
            </div>
            <div>
              <dt>Last checked</dt>
              <dd>{formatCheckedDate(release.lastVerifiedAt)}</dd>
            </div>
            <div>
              <dt>Price</dt>
              <dd>{release.price === "TBC" ? "TBC" : `${release.price} ${release.currency}`}</dd>
            </div>
          </dl>
          <div className="retailer-state">
            <h3 className="kicker">OFFICIAL RETAILERS</h3>
            {release.retailers.length > 0 ? (
              <ul>
                {release.retailers.map((retailer) => (
                  <li key={retailer.url}>
                    <div>
                      <strong>{retailer.name}</strong>
                      <small>{availabilityLabel(retailer.availabilityStatus)}</small>
                      <small>{formatRetailerTime(retailer, release)}</small>
                    </div>
                    {isSafeRetailerUrl(retailer.url) ? (
                      <a href={retailer.url} target="_blank" rel="noreferrer">
                        {retailerActionLabel(retailer, release)} <span aria-hidden="true">↗</span>
                      </a>
                    ) : (
                      <span className="action-unavailable">Link unavailable</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Official launch links are not available yet.</p>
            )}
          </div>
          <div className="dialog-actions">
            <button aria-pressed={saved} onClick={onToggleSaved}>
              {saved ? "♥ Saved" : "♡ Save this release"}
            </button>
            <ShareButton release={release} />
          </div>
          <SaveNoticeMessage notice={notice} onSignIn={onSignIn} />
          <div className="source-state">
            <h3 className="kicker">SOURCES</h3>
            {release.sources.length > 0 ? (
              <ul>
                {release.sources.map((source) => (
                  <li key={`${source.url}-${source.publisher}`}>
                    <div>
                      <strong>{source.publisher}</strong>
                      <small>{sourceTypeLabel(source.sourceType)}</small>
                      <small>{sourceCheckLabel(source)}</small>
                    </div>
                    {isSafeRetailerUrl(source.url) ? (
                      <a href={source.url} target="_blank" rel="noreferrer">
                        Open source <span aria-hidden="true">↗</span>
                      </a>
                    ) : (
                      <span className="action-unavailable">Link unavailable</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No sources are listed for this release.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
