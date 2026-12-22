# Troubleshooting

Start with what you see. Each section goes from the quickest fix to the slowest.

## The site is down or looks broken

1. Open it on a phone using mobile data. If it works there, the problem is your own connection.
2. Check https://www.vercel-status.com and https://status.supabase.com. If either reports a problem,
   wait for it to clear.
3. Run the site check, which says what failed: GitHub, **Actions**, **Site check**, **Run workflow**.
   On a computer with the code, run `node scripts/check-site.mjs`.
4. If it broke right after an update, undo the update.

## Undo a website update

This changes only the website. It does not change the database.

1. In Vercel, open the project and then **Deployments**.
2. Find the version before the bad one, open its menu, and choose **Instant Rollback**. Vercel's free
   plan can go back only one version.
3. Check the live site.
4. Fix the cause in the code. After a rollback, Vercel stops publishing new updates by itself. Choose
   **Undo Rollback**, or promote the fixed version, to turn that back on.

## Undo a database change

Do not edit or delete a migration that has already run. Write a new one that reverses it, test it
locally, back up, do a dry run, and then apply it. If data was lost, follow
[Backup and Restore](production-readiness.md#backup-and-restore). This needs a developer or Claude.

## The site says "SAMPLE RELEASES, NOT REAL"

It could not read the database, so it is showing examples. Choose **Try again**. If that does not
help, check that the Supabase project is running and not paused, then run the site check.

## The site shows no releases

That is correct when nothing is published for that tab. Publish a release, or check that the one you
expect is not archived or waiting for review after a correction.

## A release has a wrong date, price, or link

1. If you can confirm the right facts now, correct the release and publish it again.
2. If you cannot, archive it. No information is better than wrong information.
3. If you shared it on social media, post a correction there too.

## Two sources disagree

Use the official brand page. If two official pages disagree, set the release to **tentative** and
write the conflict in the review notes. Do not average, guess, or choose the more popular answer.

## A store link is broken

Open it in a private window. If it is dead, replace it with the current official page, or archive the
release if there is none. Saving a new link takes the release off the site until it is reviewed again.

## A release is stale

"Last checked" is more than a week old and the launch is near. Open the official page again, then
review the source again. If the official page is gone, change the status to **tentative** or archive it.

## Someone cannot sign in

- **No email:** check spam, and wait an hour if they tried several times. Until an email provider is
  connected, only members of the Supabase team receive these emails.
- **"Temporarily limited":** the hourly email limit was reached. Wait, then try again.
- **The link opens the wrong page or fails:** links work once and expire. Ask for a new one. If it
  still fails, check the redirect list in Supabase, under Authentication, URL Configuration.

## Someone asks for their account to be deleted

Confirm that they wrote from the address they sign in with. Delete that user in Supabase, under
Authentication, Users. Their saved releases and settings are deleted with it. Reply when it is done.

## Reminder emails must stop now

They are off today. If they are ever on, follow "To disable delivery immediately" in
[Production Scheduler Runbook](production-readiness.md#production-scheduler-runbook).

## A secret key may have leaked

1. Replace the key at the company that issued it. Deleting the message or file is not enough.
2. Put the new key only where the old one was used.
3. Check that the site still works, and look at that company's usage page for activity you do not know.

## After any problem

Write down the date, what visitors saw, the cause, and the fix in the log below. Leave out names,
emails, and keys, because this file is public.

## Problem log

| Date | What happened | Cause and fix |
|---|---|---|
| 2026-12-17 | "Shop" showed before launch day and on cancelled releases | The label ignored the launch time and status. Fixed in pull request 13 |
| 2026-12-17 | A store with a different launch day showed only a time | The date was left out. Fixed in pull request 13 |
| 2026-12-17 | The automatic site check first ran about four hours after it was added | GitHub delays scheduled jobs. A second monitoring service is planned |
| 2026-12-17 | A failed test left a test server connected to the live database, read-only | The test did not check its address. Nothing was changed. Browser tests now refuse any address that is not local |
| 2026-12-17 | Saving while signed out showed its message at the top of the page, away from the release | The message now appears beside the release with a link to sign-in |
| 2026-12-17 | A confirmed release could list a store as only "Tentative" | The store label now says "Availability not confirmed" |
| 2026-12-17 | Searching for a nickname such as "Pink Thunder" found nothing | Search ignored the colorway, where nicknames are stored. It now checks it, with words in any order |
| 2026-12-19 | The speed and load tests could not run | The computer's disk was full, which also broke the test tool's download. The owner freed space, the tool was installed again, and both tests ran |
| 2026-12-19 | An expired or used sign-in link opened the site with no explanation | Nothing read the reason in the address. The page now explains it and shows the sign-in form |
| 2026-12-19 | During an outage, a shared link said its release was no longer listed | The page searched the samples. It now says the release cannot be shown right now |
| 2026-12-19 | A quick tap on save could be undone on screen | An older list replaced it. Taps now win, and requests for one release run in order |
| 2026-12-19 | A connection problem could look like being signed out | The stored sign-in is now kept, with a message to reload |
| 2026-12-19 | The site check could pass while visitors saw samples | It asked for less than the site does. It now checks the security policy and asks for everything the site needs |
| 2026-12-19 | A rejected source could reappear after a correction, and unchecked sources were public | Reopening review reset every source. Only verified sources are reset now, and visitors see only verified ones. Live since 2026-12-21 (migration `202612190001`, pull request 22) |
| 2026-12-19 | A wrong store link could not be removed, and any address was accepted | The release desk can now remove a link, and the database checks that it is on the store's own site. Live since 2026-12-21 (migration `202612190001`, pull request 22) |
| 2026-12-21 | Local database tests could not connect after a computer restart | The local gateway container lost its port. `docker restart supabase_kong_sneaker-signal` fixed it. Local only |
| 2026-12-21 | The live delete-account service refused requests from the site itself | The `APP_URL` function setting still holds an older address from September, so it does not match `https://sneaker-signal.vercel.app`. Reminder email links would also be wrong; reminders are still in dry run, so nothing was sent. Found with a fingerprint check, without reading the value. Fixed 2026-12-22: `APP_URL` is now the site address, checked by fingerprint |
| 2026-12-21 | Exported deletion records could not be loaded back | The CLI writes dates and empty values in a form Postgres cannot read. The backup step now exports dates as text and loads `NULL` as empty. Tested locally |
| 2026-12-22 | Visitors could read editors' private source notes on published releases | Read access to the table covered every column. Migration `202612220002` now grants visitors only the public columns, and editors read notes through `editor_source_notes()`. Fixed live and checked as a visitor |
| 2026-12-22 | The release desk listed only the 200 most recently edited releases | It read one page. It now reads every page (pull request 30), tested with 450 releases |
| 2026-12-22 | The CI `database` job failed before any test ran | A port the local stack needs was busy on GitHub's machine. Re-running the job passed. Nothing to fix in the code |
