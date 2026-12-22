import { describe, expect, it } from "vitest";
import { allowedOrigins, bearerToken, readClaims, signedInRecently } from "./policy";

const token = (claims: object) =>
  `x.${btoa(JSON.stringify(claims)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_")}.y`;
const now = 1_800_000_000;

describe("account deletion rules", () => {
  it("accepts only the site's own addresses", () => {
    expect(
      allowedOrigins("https://sneaker-signal.vercel.app/", " https://sneakersignal.app ,"),
    ).toEqual(["https://sneaker-signal.vercel.app", "https://sneakersignal.app"]);
    expect(allowedOrigins(undefined, undefined)).toEqual([]);
    expect(allowedOrigins("https://a.example/path", "javascript:x")).toEqual([]);
    expect(allowedOrigins("http://sneaker-signal.vercel.app", "http://127.0.0.1:5317")).toEqual([
      "http://127.0.0.1:5317",
    ]);
  });

  it("reads the sign-in time of this session from its token", () => {
    const fresh = readClaims(token({ amr: [{ method: "otp", timestamp: now - 60 }] }));
    expect(signedInRecently(fresh, now)).toBe(true);
    const old = readClaims(token({ amr: [{ method: "otp", timestamp: now - 16 * 60 }] }));
    expect(signedInRecently(old, now)).toBe(false);
  });

  it("refuses when the sign-in time is missing or unreadable", () => {
    expect(signedInRecently(readClaims(token({})), now)).toBe(false);
    expect(signedInRecently(readClaims(token({ amr: [{ method: "otp" }] })), now)).toBe(false);
    expect(signedInRecently(readClaims("not-a-token"), now)).toBe(false);
    expect(signedInRecently(readClaims("a.%%%.b"), now)).toBe(false);
    expect(signedInRecently(readClaims(token({ amr: [{ timestamp: now + 3600 }] })), now)).toBe(
      false,
    );
  });

  it("takes the token only from a bearer header", () => {
    expect(bearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});
