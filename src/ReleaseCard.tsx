import { PhotoFallback } from "./PhotoFallback";
import { isSafeRetailerUrl, type Release } from "./release-data";
import {
  formatLastChecked,
  formatReleaseDateTime,
  formatRetailerTime,
  retailerActionLabel,
} from "./release-format";
import { isPlannedDateDropped } from "./release-timing";
import { SaveNoticeMessage } from "./SaveNoticeMessage";
import { StatusTag } from "./StatusTag";
import type { SaveNotice } from "./useSavedReleases";

type Props = {
  release: Release;
  saved: boolean;
  notice: SaveNotice | undefined;
  onSignIn: () => void;
  onToggleSaved: () => void;
  onOpen: (trigger: HTMLElement) => void;
};

/** The name is the card's one main button. Its click area covers the card, below save and shop. */
export function ReleaseCard({ release, saved, notice, onSignIn, onToggleSaved, onOpen }: Props) {
  const retailer = release.retailers.find((item) => isSafeRetailerUrl(item.url));
  const action = retailer && retailerActionLabel(retailer, release);
  return (
    <article className="release-card">
      <div className="release-image" style={{ backgroundColor: release.accent }}>
        {release.image ? (
          <img
            src={release.image}
            alt={`${release.brand} ${release.name} product image`}
            loading="lazy"
          />
        ) : (
          <PhotoFallback brand={release.brand} />
        )}
        <button
          className={`save ${saved ? "saved" : ""}`}
          aria-label={saved ? `Remove ${release.name} from saved releases` : `Save ${release.name}`}
          title={saved ? "Remove saved release" : "Save release"}
          onClick={onToggleSaved}
        >
          {saved ? "♥" : "♡"}
        </button>
        <span className={`release-date ${isPlannedDateDropped(release) ? "dropped" : ""}`}>
          {release.status === "tentative" && release.releaseDate && <small>Expected</small>}
          <b>{release.day}</b>
          <span>{release.month}</span>
        </span>
      </div>
      <SaveNoticeMessage notice={notice} onSignIn={onSignIn} />
      <div className="release-info">
        <div>
          <p className="brand">{release.brand}</p>
          <h3>
            <button
              className="card-open"
              aria-haspopup="dialog"
              onClick={(event) => onOpen(event.currentTarget)}
            >
              {release.name}
            </button>
          </h3>
          <p className="colorway">{release.color}</p>
        </div>
        <div className="release-meta">
          <strong>{release.price}</strong>
          <StatusTag release={release} />
        </div>
      </div>
      <div className="release-signal">
        <span>
          {retailer ? formatRetailerTime(retailer, release) : formatReleaseDateTime(release)}
        </span>
        <span>{formatLastChecked(release.lastVerifiedAt)}</span>
        {retailer ? (
          <a
            href={retailer.url}
            target="_blank"
            rel="noreferrer"
            aria-label={`${action}: ${release.name}${action?.includes(retailer.name) ? "" : ` at ${retailer.name}`} (opens in a new tab)`}
          >
            {action} <b aria-hidden="true">↗</b>
          </a>
        ) : (
          <span className="action-unavailable">No launch link yet</span>
        )}
      </div>
    </article>
  );
}
