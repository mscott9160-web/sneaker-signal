/** Shown when a release has no approved photo. Plain text only, never a brand logo. */
export function PhotoFallback({ brand }: { brand: string }) {
  return (
    <div className="image-fallback">
      <strong>{brand}</strong>
      <span>No photo yet</span>
    </div>
  );
}
