/** A deletion needs a fresh sign-in on the session making the request, not just on the account. */
export const MAX_SIGN_IN_AGE_SECONDS = 15 * 60;

/** The site's own addresses. Without any, every request is refused. */
export function allowedOrigins(appUrl: string | undefined, extra: string | undefined) {
  return [appUrl, ...(extra ?? "").split(",")]
    .map((value) => value?.trim().replace(/\/$/, ""))
    .filter((value): value is string => Boolean(value) && isSiteOrigin(value!));
}

/** https only. Plain http is allowed just for this computer, for local testing. */
function isSiteOrigin(value: string) {
  return (
    /^https:\/\/[^/]+$/.test(value) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(value)
  );
}

export function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

/** The token's claims. Only read after the auth server has accepted the same token. */
export function readClaims(token: string): Record<string, unknown> | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = atob(
      part
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .padEnd(Math.ceil(part.length / 4) * 4, "="),
    );
    const claims = JSON.parse(json);
    return claims && typeof claims === "object" ? claims : null;
  } catch {
    return null;
  }
}

/** True when this session last proved who it is within the limit, by any sign-in method. */
export function signedInRecently(claims: Record<string, unknown> | null, nowSeconds: number) {
  const amr = claims?.amr;
  if (!Array.isArray(amr)) return false;
  const times = amr
    .map((entry) =>
      entry && typeof entry === "object" ? (entry as { timestamp?: unknown }).timestamp : null,
    )
    .filter((time): time is number => typeof time === "number" && Number.isFinite(time));
  if (times.length === 0) return false;
  const age = nowSeconds - Math.max(...times);
  return age >= -60 && age <= MAX_SIGN_IN_AGE_SECONDS;
}

export function bearerToken(header: string | null) {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
}
