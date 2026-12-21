# Account Deletion Design

Status: **design approved by the owner on 2026-12-21.** The privacy page text and the 90-day backup limit still need their own approval before release.

Today a visitor must email us, and the owner deletes the account by hand. This lets people do it themselves from `/settings/notifications`.

## What a visitor sees

1. A "Delete your account" section at the bottom of the settings page, separate from the email choices so it works even if those fail to load. The page heading becomes "Settings"; its address stays the same. The section says: "This permanently deletes your account, saved releases, and notification settings. It cannot be undone. Backup copies are deleted within 90 days."
2. **Delete my account** opens a confirmation in the page and moves focus to its heading. It names the signed-in email address and asks the person to type `DELETE`, in any letter case. **Keep my account** or the Escape key closes it and returns focus to the first button.
3. The final button, **Permanently delete account**, stays enabled. If the word does not match, "Type DELETE to confirm" appears, linked to the field. After sending, it shows "Deleting...", and the other controls and Escape are turned off.
4. On success the browser signs out. "Your account has been deleted." replaces the sign-in form and takes focus, with a link to the releases.
5. If the server refuses: "Your account could not be deleted. Nothing was changed. Please try again." An "email us" link appears only when a contact address is set.
6. If the answer is lost or unclear: "We could not confirm whether your account was deleted." **Check again** asks the server, because a stored sign-in can look valid after the account is gone.
7. Editors see "This account manages releases, so it cannot be deleted here." If that check fails, the page offers a retry and not the delete button.
8. If the session sending the request was signed in more than 15 minutes ago, the server refuses, and the page says: "For your safety, sign in again to delete your account." It then shows the sign-in form. This stops someone using a phone or laptop that was left signed in.

## What is deleted

| Data | Result |
|---|---|
| Email address and sign-in record | Deleted. Supabase's own sign-in logs may keep the address for a short time, so the page does not promise more than "deleted from your account" |
| Profile, saved releases, notification settings, reminder records | Deleted with the account, through existing database rules |
| Backups | Copies made earlier still contain the account until those backups are deleted |
| Deletion record | A random account ID and the date, with no email address. Kept so the account can be deleted again if an older backup is ever restored |
| Emails already sent | Stay in the person's inbox, and for a time in the email provider's records |

## How it works

A new Edge Function, `delete-account`:

- Accepts only `POST`, and only from the site's own addresses. It also answers the browser's `OPTIONS` pre-check from those addresses, or the browser never sends the `POST`.
- Reads the person's identity from their verified sign-in token with `auth.getUser()`. It never accepts a user ID from the request, so nobody can name someone else's account.
- Refuses editors, so the release desk cannot lose its only editor by accident. The owner removes editors by hand. It asks the database with the person's own token (`is_editor()`), and refuses if that check fails or gives no answer.
- Refuses unless the session making the request signed in within the last 15 minutes. It uses that session's own sign-in time from the signed token (`amr`), not the account's latest sign-in, so a newer sign-in on a phone cannot unlock an old session on a forgotten laptop. The browser's claim is never trusted.
- Deletes the account with Supabase's admin API. The service key stays in the function and never reaches the browser.
- Writes the deletion record as pending, deletes the account, then marks the record done. If the delete fails, the record stays pending and is never acted on, so "Nothing was changed" stays true. It logs only success or failure, with no email address or user ID.

An old sign-in token can stay valid for a short time after deletion. It cannot save anything, because every personal table requires an existing account.

### Restoring a backup after deletions

A backup made before someone deleted their account would bring that account back. So:

- The deletion records live in a private table, `private.account_deletions` (account ID, date, pending or done). It has no link to `auth.users`, or deleting the account would delete its record too. Only the service role can add or change rows; visitors and signed-in people get no access, granted explicitly because the live project grants fewer defaults.
- A record is deleted once every backup older than it has expired, about 90 days after the deletion.
- A copy of that table is saved on its own with every backup, outside the backup files.
- After any restore, the owner re-runs the deletion for every record newer than the backup, using the newest copy of the records, not the one inside the restored backup. Only records marked done are re-deleted. `scripts/restore-drill.sh` will check this.

A database function that deletes directly from `auth.users` would avoid a new Edge Function. It was rejected because it puts a powerful function in the database and depends on tables that Supabase manages.

## Tests before release

- A signed-in person can delete only their own account, and another person's data is unchanged.
- A session signed in more than 15 minutes ago is refused, even if the same account signed in again elsewhere. A failed editor check is refused too.
- A failed delete leaves its record pending, and a restore does not act on it.
- The browser's `OPTIONS` pre-check works from the site and is refused from other addresses.
- A deleted account in a restored backup is deleted again by the restore steps.
- Signed-out, expired, and forged requests are refused, and so are editors.
- All personal rows are gone afterwards, and the old token cannot add new ones.
- A repeated request, a failure, and a lost connection each show the right message.
- The confirmation works by keyboard and screen reader, and at 320px, 375px, and 1280px.

## Decisions for the owner

1. **Approve this design?**
2. **How long do we keep backups?** Suggestion: never more than 90 days. Make and test a new one each month, so an old one can always be deleted on time.
3. **Approve this privacy page text?** "You can delete your account from the settings page. This also deletes your saved releases and notification settings. Copies in our backups are deleted within 90 days. We keep a random account number and the deletion date, without your email, for those 90 days so a restored backup cannot bring your account back."

## Release order

1. Build and test locally with Docker.
2. With approval, deploy the function, then test it on the live site with a throwaway account.
3. With approval, publish the settings page and the privacy page together.

To undo it, hide the section and remove the function. Deleted accounts cannot be restored.
