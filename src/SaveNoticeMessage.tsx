import { routePaths } from "./routes";
import type { SaveNotice } from "./useSavedReleases";

export function SaveNoticeMessage({
  notice,
  onSignIn,
}: {
  notice: SaveNotice | undefined;
  onSignIn: () => void;
}) {
  if (!notice) return null;
  return (
    // A question or a confirmation is announced politely; only problems interrupt.
    <div
      className="save-notice"
      role={notice.emailQuestion || notice.settingsLink ? "status" : "alert"}
    >
      <span>{notice.text}</span>
      {notice.needsSignIn && <button onClick={onSignIn}>Go to sign-in</button>}
      {notice.emailQuestion && (
        <span className="save-notice-actions">
          <button type="button" onClick={notice.emailQuestion.yes}>
            Yes, email me
          </button>
          <button type="button" onClick={notice.emailQuestion.no}>
            No thanks
          </button>
        </span>
      )}
      {notice.settingsLink && <a href={routePaths.notifications}>Change in Settings</a>}
    </div>
  );
}
