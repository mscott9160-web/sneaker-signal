import { describe, expect, it } from "vitest";
import { hasEmailConsent, reminderEmail } from "./email";

describe("reminder email", () => {
  const email = reminderEmail({
    releaseName: "Air Max 1",
    releaseDate: "on Saturday, January 9, 2027 at 10:00 AM EST",
    releaseId: "00000000-0000-4000-8000-0000000000a1",
    appUrl: "https://sneaker-signal.vercel.app",
    functionsUrl: "https://example.supabase.co",
    unsubscribeToken: "6b268f63-a779-4d73-8b83-cc573b30beb9",
  });

  it("offers one-click unsubscribe in the header and a link in the text", () => {
    expect(email.headers["List-Unsubscribe"]).toBe(
      "<https://example.supabase.co/functions/v1/unsubscribe?token=6b268f63-a779-4d73-8b83-cc573b30beb9>",
    );
    expect(email.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(email.text).toContain(
      "https://sneaker-signal.vercel.app/unsubscribe?token=6b268f63-a779-4d73-8b83-cc573b30beb9",
    );
    expect(email.text).toContain("you asked for reminders");
    expect(email.text).toContain(
      "https://sneaker-signal.vercel.app/?release=00000000-0000-4000-8000-0000000000a1",
    );
  });

  it("sends only with a recorded yes and a token", () => {
    const base = {
      email_enabled: true,
      email_consent_at: "2026-12-22T10:00:00Z",
      unsubscribe_token: "t",
    };
    expect(hasEmailConsent(base)).toBe(true);
    expect(hasEmailConsent({ ...base, email_consent_at: null })).toBe(false);
    expect(hasEmailConsent({ ...base, email_enabled: false })).toBe(false);
    expect(hasEmailConsent({ ...base, unsubscribe_token: null })).toBe(false);
  });
});
