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
    <div className="save-notice" role="alert">
      <span>{notice.text}</span>
      {notice.needsSignIn && <button onClick={onSignIn}>Go to sign-in</button>}
    </div>
  );
}
