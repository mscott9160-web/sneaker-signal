import { PhotoFallback } from "./PhotoFallback";
import { isSafeRetailerUrl, type Release } from "./release-data";
import {
  formatLastChecked,
  formatReleaseDateTime,
  formatRetailerTime,
  retailerActionLabel,
} from "./release-format";
import { isPastRelease, releaseStatusLabel } from "./release-timing";

type Props = {
  release: Release;
  saved: boolean;
  onToggleSaved: () => void;
  onOpen: (trigger: HTMLElement) => void;
};

/** The name is the card's one main button. Its click area covers the card, below save and shop. */
export function ReleaseCard({ release, saved, onToggleSaved, onOpen }: Props) {
  const retailer = release.retailers.find((item) => isSafeRetailerUrl(item.url));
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
        <span className="release-date">
          <b>{release.day}</b>
          {release.month}
        </span>
      </div>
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
          <span>{releaseStatusLabel(release)}</span>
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
            aria-label={`${retailerActionLabel(retailer.launchType, retailer.availabilityStatus, isPastRelease(release))}: ${release.name} at ${retailer.name} (opens in a new tab)`}
          >
            {retailerActionLabel(
              retailer.launchType,
              retailer.availabilityStatus,
              isPastRelease(release),
            )}{" "}
            <b aria-hidden="true">↗</b>
          </a>
        ) : (
          <span className="action-unavailable">No launch link yet</span>
        )}
      </div>
    </article>
  );
}
