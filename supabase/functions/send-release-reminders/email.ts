/** Builds one reminder email. Every email carries a one-click unsubscribe (RFC 8058). */
export function reminderEmail(input: {
  releaseName: string;
  releaseDate: string;
  appUrl: string;
  functionsUrl: string;
  unsubscribeToken: string;
}) {
  const token = encodeURIComponent(input.unsubscribeToken);
  const settingsUrl = `${input.appUrl}/settings/notifications`;
  const pageUrl = `${input.appUrl}/unsubscribe?token=${token}`;
  const oneClickUrl = `${input.functionsUrl}/functions/v1/unsubscribe?token=${token}`;
  return {
    subject: `${input.releaseName} releases soon`,
    text: [
      `${input.releaseName} releases ${input.releaseDate}.`,
      "",
      "You get this because you asked for reminders about releases you save.",
      `Change your reminders: ${settingsUrl}`,
      `Unsubscribe from all emails: ${pageUrl}`,
    ].join("\n"),
    headers: {
      "List-Unsubscribe": `<${oneClickUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

/** Only people who said yes, and have not unsubscribed since, get email. */
export function hasEmailConsent(preference: {
  email_enabled: boolean;
  email_consent_at: string | null;
  unsubscribe_token: string | null;
}) {
  return Boolean(
    preference.email_enabled && preference.email_consent_at && preference.unsubscribe_token,
  );
}
