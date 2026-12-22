# Sneaker Signal Production Readiness

Working checklist for the US MVP. Keep items unchecked until the implementation and its validation are complete.

## Product Scope

- Region: United States
- Audience: Collectors and everyday sneaker buyers
- Brands: Nike, adidas, New Balance, Saucony, ASICS, PUMA, Reebok, Converse, Vans, HOKA, On, and Salomon
- Data: Manual curation assisted by AI and approved feeds
- Revenue: Affiliate links and subscriptions
- Notifications: Email first; smartphone app and push notifications later

## Build Order

- [x] 1. Finalize the paid subscription promise.
- [x] 2. Define the release data model and source hierarchy.
- [x] 3. Choose the backend, database, authentication, email, and payment providers.
- [x] 4. Build the database and protected editorial workflow. (Releases only. Articles are a separate item below.)
- [x] 5. Replace hardcoded releases with approved database records. (Live since 2026-12-17. Sample releases remain only as a labeled fallback.)
- [x] 6. Add release details and official retailer links. (Each release has its own shareable link.)
- [x] 7. Implement persistent saved releases. (Tested locally in a browser; a save was seen in the hosted database on 2026-12-17.)
- [ ] 8. Add real email signup and reminder delivery. (Sign-in works, but email reaches only the Supabase team until a provider is connected. Reminders are in dry run.)
- [ ] 9. Add automated tests for ingestion, filtering, saving, signup, unsubscribe, and retailer links. (Ingestion, filtering, retailer links, saving, and notification settings run in CI; saving and settings against the database since 2026-12-19. The emailed sign-in link and unsubscribe are checked only in a local browser run.)

## Paid Subscription Promise

### Product Promise

Sneaker Signal Plus helps US collectors avoid missing relevant releases, restocks, and price opportunities across the supported brands.

### Free Experience

- Browse verified upcoming releases and sneaker news.
- Search and filter the public catalog.
- View release details, sources, and official retailer links.
- Save a limited number of releases.
- Receive the weekly editorial digest.

### Paid Experience

- Unlimited saved releases and followed brands.
- Custom release reminders by email, including configurable timing.
- Restock and price-change alerts where verified data is available.
- Early access to newly verified release information when editorially appropriate.
- Collector dashboard with upcoming, saved, bought, missed, and passed releases.
- Priority access to advanced filters such as retailer, launch type, price range, and release status.

### Boundary Conditions

- A subscription does not guarantee inventory, successful checkout, authenticity, or access to an exclusive product.
- Alerts only use verified data and clearly label uncertain or changing release information.
- Sponsored content and affiliate recommendations remain disclosed for every user tier.
- Smartphone push notifications are deferred until the web and email workflows show sustained demand.

### Launch Acceptance Criteria

- The free and paid feature boundary is visible before checkout.
- Users can start, manage, cancel, and restore a subscription.
- Billing state is controlled by the payment provider and reconciled through verified webhooks.
- Paid reminder preferences persist across sessions and devices.
- Every paid alert includes a release detail link, source, US timing, and retailer destination when available.
- The team measures trial or checkout conversion, active paid subscribers, alert engagement, cancellations, and failed payments before expanding the paid feature set.

## Release Data Model

### Core Entities

- `Brand`: id, name, slug, supported status, official US URL.
- `Product`: id, brand id, model name, slug, style code/SKU, colorway, category, gender or sizing group, approved image references.
- `Release`: id, product id, US release date/time, timezone, retail price, currency, launch type, status, region, last-verified timestamp, published timestamp.
- `Retailer`: id, name, official URL, US coverage, affiliate partner status.
- `RetailerLaunch`: release id, retailer id, launch URL, launch date/time, launch method, availability status, last-checked timestamp.
- `Source`: id, source type, publisher, URL, reliability tier, captured timestamp, raw reference.
- `ReleaseSource`: release or retailer-launch id, source id, field coverage, verification status, editor notes.
- `PriceObservation`: release id, retailer id, amount, currency, observed timestamp, price type.
- `EditorialChange`: record id, editor, changed fields, previous values, new values, reason, timestamp.

### Required Release Fields

An upcoming release cannot be published without a brand, product name, US region, release status, source reference, and last-verified timestamp. A confirmed launch also requires a release date, retail price, currency, and at least one official brand or retailer destination.

Dates must be stored as timezone-aware timestamps and displayed in the user's local timezone with the US launch timezone included. Prices must remain in USD for the MVP. Records must support tentative dates, postponements, cancellations, restocks, sold-out states, and expiration without deleting history.

### Source Hierarchy

1. **Tier 1: Official brand sources**: supported brands' launch calendars, product pages, emails, and official social announcements.
2. **Tier 2: Authorized US retailer sources**: approved retailer launch calendars, product pages, raffle pages, and inventory feeds.
3. **Tier 3: Licensed or approved data feeds**: partner feeds with documented freshness, field coverage, and usage rights.
4. **Tier 4: Reputable editorial reporting**: established sneaker publications used for discovery and corroboration, not sole confirmation of commercial details.
5. **Tier 5: AI extraction and community tips**: discovery or drafting inputs only; never sufficient for publication without human verification.

When sources disagree, the higher tier controls factual fields. If two sources in the same tier disagree, the record enters editorial review and is labeled tentative until resolved. Every published release must retain the supporting source and verification history.

### Column Access

Visitors can read only listed columns of `release_sources`, `sources`, and `articles` (migration `202612220002`). Editors' notes, internal source labels, and author account IDs stay private; the release desk loads notes through `editor_source_notes()`. A new column on these tables is hidden from visitors until a migration grants it. Check with `has_column_privilege('anon', 'public.<table>', '<column>', 'select')`.

### Data Quality Rules

- Deduplicate by brand plus style code/SKU where available, then normalized product and colorway as a fallback.
- Re-verify confirmed releases within 24 hours of launch and tentative releases whenever a new source appears.
- Mark records stale instead of silently presenting old data.
- Never publish AI-generated dates, prices, retailer links, or product claims without human approval.
- Preserve corrections and withdrawn releases in the audit history.

## MVP Provider Decisions

### Supabase: Backend Foundation

Use Supabase for PostgreSQL, database migrations, email authentication, row-level security, object storage, and server-side functions. This keeps the first production system small while providing a durable path for releases, users, editorial review, saved items, and notification preferences.

### Vercel: Web Deployment

Deploy the React web application through Vercel with separate preview and production environments. Production secrets must remain server-side, and deployments must run the build and automated test checks before promotion.

### Resend: Email Delivery

Use Resend for transactional and marketing email during the MVP. Keep transactional release alerts separate from marketing newsletters, record consent and suppression status, and include unsubscribe and preference-management links in every marketing message.

### Stripe: Subscriptions and Billing

Use Stripe Checkout for starting subscriptions and Stripe Customer Portal for billing management. Stripe webhooks are authoritative for subscription status, renewal, cancellation, failed payment, and entitlement changes. Never treat a client-side success screen as proof of payment.

### Provider Boundaries

- The browser calls the application API; provider secrets never ship to the client.
- Supabase Row Level Security protects user-owned saves, preferences, and subscription records.
- Stripe customer and subscription IDs are stored in the database, but Stripe remains the billing system of record.
- Resend delivery events update email status without exposing provider credentials.
- All provider callbacks are signature-verified, idempotent, logged, and safe to replay.
- The deployment environment must define separate development, preview, and production credentials.

### Initial Environment Variables

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (platform-provided server variable; never add this as a custom secret)
- `RESEND_API_KEY` (server only)
- `STRIPE_SECRET_KEY` (server only)
- `STRIPE_WEBHOOK_SECRET` (server only)
- `STRIPE_PRICE_ID_PLUS`
- `APP_URL`

### Release Reminder Delivery

The `send-release-reminders` Edge Function is service-role-only. It reads saved releases and notification preferences, claims each due `(user, release, reminder_hours)` once in `release_reminder_deliveries`, and sends through Resend. It never returns or exposes the service-role key.

Required server secrets:

- `SUPABASE_SERVICE_ROLE_KEY` (provided automatically to the Edge Function)
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL`
- `REMINDER_FUNCTION_SECRET`
- `APP_URL` (required in production so every reminder includes a preferences/unsubscribe destination)

Local setup and deployment:

```sh
npx supabase db lint
npx supabase db reset
npx supabase secrets set RESEND_API_KEY=... RESEND_FROM_EMAIL=... REMINDER_FUNCTION_SECRET=... APP_URL=https://sneaker-signal.example
npx supabase functions serve send-release-reminders --env-file supabase/.env
npx supabase functions deploy send-release-reminders --no-verify-jwt
```

Invoke it only from a protected scheduler with `POST` and `x-reminder-secret: $REMINDER_FUNCTION_SECRET`. The function does not accept browser authorization headers or CORS requests. In production, missing server or provider secrets fail closed with a generic `503`; a no-send response is available only when `DRY_RUN=true` is explicitly configured. Do not put any of these values in Vite variables, source control, or browser requests.

### Production Scheduler Runbook

Use Supabase `pg_cron` plus `pg_net` only after enabling both extensions in the production project. The scheduler runs hourly at five minutes past the hour (`5 * * * *`), which matches the function's one-hour delivery window while keeping the job to 24 invocations per day. The function's database claim is the duplicate-delivery guard; overlapping invocations are safe because a delivery lease prevents a second claim.

The repository intentionally does not create this job in a migration. A migration cannot safely discover or provision the already-deployed Edge Function secret, and embedding `REMINDER_FUNCTION_SECRET` in SQL would expose it in source control or migration history. Instead, use [docs/reminder-scheduler.sql](reminder-scheduler.sql) after creating a Vault secret named `sneaker-signal-reminder-function-secret`. The script reads `vault.decrypted_secrets` only when `pg_net` executes the request, refuses an unset project URL or missing secret, and leaves an existing job unchanged.

#### Dry-run first

1. Deploy the function with `DRY_RUN=true` and the production server secrets except that no email is sent while this flag is enabled.
2. Create the Vault secret with the exact same random value configured as the function's `REMINDER_FUNCTION_SECRET`. Never paste that value into the SQL file, a migration, browser code, or logs.
3. Invoke the deployed function manually with `POST`, `Content-Type: application/json`, and `x-reminder-secret`. Confirm a `200` response containing `"dry_run":true`, and confirm `sent` is `0`. `would_send` counts the reminders that were due.
4. Run [docs/reminder-scheduler.sql](reminder-scheduler.sql) once in the production SQL Editor. Confirm the job exists in Dashboard -> Integrations -> Cron and inspect `net._http_response` or the function logs after the next hourly run.
5. Set `DRY_RUN=false` (any other value, or none, stays in dry run) only after the dry-run response, function logs, candidate data, and provider configuration are verified. Invoke once manually and confirm the expected delivery and `release_reminder_deliveries` state before relying on the hourly job.

The scheduler sends only `Content-Type: application/json` and the protected `x-reminder-secret` header. It does not send a service-role key or browser `Authorization` header. Keep the function deployed with `--no-verify-jwt`; the function's dedicated secret is its invocation control. Treat the Vault secret and the function environment value as one credential pair and rotate both together.

To disable delivery immediately, disable or unschedule `sneaker-signal-send-release-reminders` in Dashboard -> Integrations -> Cron, or run `select cron.unschedule('sneaker-signal-send-release-reminders');`. To revoke invocation access, rotate or remove `REMINDER_FUNCTION_SECRET` from the Edge Function, then rotate or remove the matching Vault secret with `select vault.delete_secret('<vault-secret-id>');` after looking up its id by name. Do not delete a secret by guessing its id. Re-enable only after a new pair has been configured and the dry-run procedure has passed again. Existing in-flight HTTP requests may finish; disabling the cron job prevents future invocations.

Reminders require a saved release with `editorial_status = 'published'`, `status = 'confirmed'`, a valid future `release_at`, email turned on with a recorded yes (`email_consent_at`), and a selected positive reminder hour. Postponed, cancelled, sold-out, and expired releases are excluded. Invalid preference timezones fall back to the release timezone, then UTC. Production sends fail closed without `APP_URL`.

Email is opt-in (owner decision, 2026-12-22, migration `202612220001`). New accounts start with every email off, and the database records when someone says yes. Every reminder has a `/settings/notifications` link, a `/unsubscribe?token=` link that asks before changing anything, and `List-Unsubscribe` plus `List-Unsubscribe-Post` headers. Those headers point to the `unsubscribe` function, which mail apps call with one click. That function accepts only POST, so a link scanner opening it changes nothing.

Limits to know:

- Consent covers reminder emails only. The weekly digest and restock alerts send nothing yet; give each its own recorded yes before they do.
- The database protects the consent time from browsers only. Admin scripts and the service role can still set it, so never set `email_consent_at` without a real choice behind it.
- Ticking "Release reminders" in Settings records a yes today, under the note that reminders have not started. That person gets reminders once they go live.
- Each yes gets a new unsubscribe link, so an old email cannot undo it.

Before turning reminders on:

1. Deploy `unsubscribe` with `--no-verify-jwt`, and redeploy `send-release-reminders`.
2. Get the owner's approval for the privacy page's email section, and add Resend to its list of providers.
3. Set `VITE_REMINDERS_LIVE=true` in Vercel and redeploy. Only then does the site ask "Want an email before it drops?" after a save.
4. Send one real reminder to the owner's own inbox, and check that both unsubscribe routes work, before setting `DRY_RUN=false` (the owner sets it).

A reminder is sent once per planned send time, so a rescheduled release gets a new one. A failed send is retried on later hourly runs until it succeeds, reaches 3 attempts, or the release launches, and every attempt carries the same Resend idempotency key. Only the 24-hour and 1-hour reminders can be stored. A release whose time is not announced gets only the 24-hour reminder. Reads go page by page, so more than 1,000 saves are all included.

The delivery table uses a unique key, database claim function, lease timestamps, retry timestamps, and bounded attempt counts. Network and transient provider failures are retried with capped exponential backoff; exhausted or permanent failures become `dead_letter`. A lease is always cleared after a fetch or provider response so an exception cannot strand the row. Resend acknowledgement and the database update cannot be atomic: a provider may accept a message before the function loses its response, so a later retry can duplicate it. Configure and use a provider-supported idempotency key when Resend exposes one, and monitor dead-letter rows.

## Additional Implementation To-Dos

- [ ] Create development and production Supabase projects. (One hosted project serves production. Development uses the local stack.)
- [ ] Run the initial migration in development and verify all tables, indexes, triggers, and RLS policies. (Passes locally as of 2026-12-15, including indexes and triggers. All migrations are applied to the hosted project; the full test files have not been run there.)
- [x] Replace the editor boolean with the `public.app_role` enum before inviting additional staff; only the `editor` role receives protected editorial policies, and profile self-updates cannot change roles.
- [ ] Add protected editor policies for creating, reviewing, publishing, archiving, and correcting releases and articles. (Releases: done in `202612150001` with the `/editor` release desk, tested locally. Articles: still open.)
- [ ] Add article records with author, category, source, publication status, published timestamp, and correction history.
- [ ] Add a seed-data review step so no demo dates, placeholder profiles, or unverified image URLs reach production. (`202611130002` archives the prototype seeds; applied to the hosted project on 2026-12-15, where all four are archived. Still open: a review step for future seeds.)
- [x] Add `docs/migration-smoke-test.sql`, `docs/rls-behavior-test.sql`, and `docs/editor-workflow-test.sql`; run all three after `npx supabase db reset` against the isolated local database or hosted development project.
- [x] Document the backup, restore, and migration rollback procedure. (Backup and restore are below and were drilled on 2026-12-17. Undoing an update is in [troubleshooting](troubleshooting.md); it has not been practiced.)
- [x] Add an operational runbook for stale sources, conflicting dates, broken retailer links, and emergency unpublishing. (See [troubleshooting](troubleshooting.md) and the [owner guide](owner-guide.md).)

## Known Blockers

### Local Supabase Requires Docker

**Status:** Resolved on 2026-12-15. The WSL and virtualization failure recorded on 2026-08-16 no longer occurs. Docker Desktop must be running before any local Supabase command.

**Evidence (Supabase CLI 3.6.0, Postgres 17, local stack only):**

- [x] `wsl --status` reports default version 2 with the `docker-desktop` distro.
- [x] `docker info` reaches a healthy Linux engine (29.7.2).
- [x] `npx supabase start` starts the stack and applies every migration.
- [x] `npx supabase db lint` reports no schema errors.
- [x] `npx supabase db reset` applies every migration from an empty database.
- [x] `docs/migration-smoke-test.sql` passes: roles, policies, RLS on every public table, indexes, the new-user trigger, function permissions, and no direct catalog writes.
- [x] `docs/rls-behavior-test.sql` passes: anonymous catalog reads, user isolation, blocked self-promotion to editor, and reminder claim leases with bounded attempts.
- [x] `docs/editor-workflow-test.sql` passes: create, Tier 1 source, review, publish, correct, and archive with audit rows; regular users, users without a profile, and anonymous visitors are refused; AI-only releases cannot be published.
- [x] `supabase/tests/editorial-live-read.test.ts` passes: a release published by a signed-in editor loads through `loadReleases()` as live, then disappears when archived.
- [x] The `/editor` release desk passes a local browser run at 1280px and 375px (not in CI): emailed sign-in link (local mailbox), draft, review, publish, correct, archive, and refusal of a non-editor.
- [x] `bash scripts/test-db.sh` runs every database check above. The CI `database` job uses the same script and passed on GitHub on 2026-12-15.

**Defect found and fixed:** anonymous reads of `brands`, `products`, `releases`, and other catalog tables failed with `permission denied for function is_editor`, because the editor policies also applied to `anon`. Migration `202611130001` scopes them to `authenticated`.

### Hosted Project Partly Validated

**Status:** Mostly resolved on 2026-12-17. All 23 migrations are applied (the last on 2026-12-22), one editor is assigned, the site is deployed, and it shows its first published release as live. Signed-out visitors can read published releases only and are refused on private tables. The anonymous and signed-in roles cannot write to catalog tables, and anonymous visitors cannot run the editor functions. A hosted backup was restored locally. Still open: the full SQL test files have not been run against the hosted project.

The hosted project grants fewer default permissions than the local stack, so a local pass can hide a missing grant. New migrations must grant every permission they need explicitly. The three migrations passed the SQL tests locally with the hosted permissions copied in; the end-to-end API test has not been run that way.

Editors sign in by emailed link, so add the deployed `/editor` URL to the redirect allow list in Supabase Auth. Assign the first editor by setting `profiles.role` to `editor` as an administrator; users cannot change their own role.

### Backup and Restore

Run by an operator. Keep backups outside this public repository; they contain user emails and sign-in tokens.

1. Back up before every hosted migration: `supabase db dump --remote` three times, with `--role-only`, with no extra flag, and with `--data-only --use-copy`, saved as `roles.sql`, `schema.sql`, and `data.sql`. Also save the deletion records on their own: `supabase db query --remote --read-only "select id, user_id, requested_at::text as requested_at, status, done_at::text as done_at from private.account_deletions" -o csv > account-deletions.csv` (dates as text, so they load back). Before exporting, run `select private.prune_account_deletions()` if the daily cleanup job is not installed. Delete backups older than 90 days, as the privacy page promises.
2. Prove it: `bash scripts/restore-drill.sh /path/to/backup`. It replaces the local database, checks every restored row count, and then wipes the copy. The 2026-12-17 backup and all three 2026-12-21 hosted backups passed.
3. For a real recovery, restore into a new Supabase project in the order the script uses. A plain restore is not enough:
   - Backups leave out the `on_auth_user_created` trigger. Recreate it, or new users get no profile.
   - Skip sign-in sessions and tokens. Everyone signs in again.
   - Backups also leave out migration history, the hourly reminder job, Edge Functions and their secrets, and Auth settings (site address, redirect list, email provider). Set those up again by hand.
   - Update the Vercel settings and the allowed address in `vercel.json` to the new project.
   - Delete again every account deleted after the backup was made: follow [reapply-account-deletions.sql](reapply-account-deletions.sql) with the newest `account-deletions.csv`, not the one in the restored backup.
   - Redeploy `delete-account` with `--no-verify-jwt` and set `APP_URL` (and `DELETE_ACCOUNT_ORIGINS` for any second address).

A recovery into a new hosted project has not been practiced.

### Changing the Domain

1. Add the domain to the Vercel project and wait until it loads over HTTPS.
2. In Supabase, under Authentication, URL Configuration, set the Site URL to the new address. Add the new `/editor` and `/settings/notifications` addresses to the redirect list. Sign-in links use the Site URL when an address is not on that list.
3. Replace `https://sneaker-signal.vercel.app` in `index.html`, `public/robots.txt`, `public/sitemap.xml`, and `scripts/check-site.mjs`.
4. Update the `APP_URL` function secret, which reminder emails use for links. The `delete-account` function also accepts requests only from `APP_URL` and the comma-separated `DELETE_ACCOUNT_ORIGINS`: keep the old address in `DELETE_ACCOUNT_ORIGINS` until it redirects. From any other address, such as a Vercel preview, account deletion fails and the page says it could not confirm.
5. Sign in once from a phone and share one release link to check the preview.

### Downtime Alert

`.github/workflows/site-check.yml` runs `scripts/check-site.mjs` on a 30-minute schedule, but GitHub actually starts it every 3 to 7 hours (checked 2026-12-21). It is not a substitute for a downtime alert. It loads each page, checks the security headers, and reads the live catalog the way a visitor's browser does. When it fails, GitHub emails the person who last changed the schedule, if their GitHub notifications for Actions are on. GitHub can delay scheduled runs: the first one started about four hours after the check was added. GitHub also pauses them after 60 days without repository activity. Run it by hand with `node scripts/check-site.mjs`.

For faster alerts, add UptimeRobot. Its free plan checks every 5 minutes and allows commercial use (checked 2026-12-17). Not set up yet.

1. Create a free account at https://uptimerobot.com and confirm your email address.
2. Add a monitor of type **Keyword**. Set the URL to the live home page and the keyword to `Sneaker Signal`.
3. Set it to alert when the keyword **does not exist**, every 5 minutes, and choose your email address for alerts.
4. Save it, and confirm that it shows as up. Use the test notification to confirm that the email reaches you.

This only shows that the page is being served. It does not test the database or sign-in, so keep the GitHub check too. Change the URL when the domain changes.

### Speed and Load

Measured on the live home page on 2026-12-19, signed out, with 1 published release.

| Check | Result |
|---|---|
| Lighthouse 13.9, phone (3 runs) | Performance 91 to 93; accessibility, best practices, and SEO 100 |
| Lighthouse 13.9, desktop (1 run) | Performance 99; accessibility, best practices, and SEO 100 |
| Main picture shown, phone | 3.1 to 3.3 seconds on a simulated slow connection. The target is 2.5 |
| Load: 50 visitors, 4 visits each, in 6 seconds | 0 errors. Median visit 0.3 seconds, 95% within 0.75 seconds |

The load test read pages and the catalog from one computer. It did not cover sign-in, saving, email, a
large catalog, or more than 50 visitors. These results are
from before the fonts moved from Google to our own site. In a local comparison of 5 phone runs each, that
change showed the first text about 0.7 seconds sooner and the main picture about 0.3 seconds sooner.

### Free Plan Limits

Checked 2026-12-17. Check again before relying on them.

| Service | Limit | Effect |
|---|---|---|
| Supabase | Paused after 1 week of inactivity | Live releases and sign-in would stop. What counts as activity is not confirmed |
| Supabase | No automatic backups | Make them by hand. Paid plans keep 7 days of daily backups and never pause |
| Supabase | 500 MB database, 5 GB data transfer, 50,000 monthly users | Far above current use |
| Vercel Hobby | 100 GB data transfer, 1 million requests | Going over can block the feature for 30 days |
| Vercel Hobby | Personal, non-commercial use only | Move to a paid plan before the site earns money |

### Sign-in Email

Supabase's built-in email service is for testing: 2 emails an hour for the whole project, and only to members of the Supabase team. Connect a custom email provider in Supabase Auth, with a verified domain, before promoting the site. Then raise the hourly limit, which starts at 30.

## Completion Rule

Check an item only after the implementation is complete and the relevant validation has passed. Update this checklist as each item is finished, then review the remaining production-readiness blockers before moving to the next phase.
