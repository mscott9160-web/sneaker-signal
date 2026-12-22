# Sneaker Signal

US sneaker-release intelligence for collectors and everyday buyers: verified release dates, prices,
sources, and official retailer links. US region and USD only. Brands live in the
`brands` table, and adding one also needs `officialHosts` in `src/draft-import.ts`. The site is live in early release and not yet promoted.

## Stack

- React 19, TypeScript, Vite 8. Node 22 in CI.
- Supabase: Postgres 17 migrations, RLS, email auth, and one Deno Edge Function.
- Vitest 5, oxlint, Prettier.
- Planned providers: Vercel (web), Resend (email), Stripe (billing, not started).

## Commands

```sh
npm run lint          # oxlint
npm run format:check  # Prettier check, ts/tsx only
npm test              # vitest run
npm run build         # tsc -b && vite build
```

CI (`.github/workflows/ci.yml`) runs these four, plus a `database` job that runs
`scripts/test-db.sh` and a `browser` job that runs `scripts/test-browser.sh`, both against a local
Supabase stack. Run `npm run format` before committing;
CI fails on formatting.

Local database only, and requires Docker Desktop:

```sh
npx supabase start
npx supabase db lint
npx supabase db reset   # never with --linked
bash scripts/test-db.sh # lint, SQL tests, and the publish-to-visitor test
bash scripts/test-browser.sh # e2e/ in Chrome: saving, opt-in, unsubscribe, deletion, release desk
bash scripts/restore-drill.sh <backup folder> # replaces, checks, then wipes the LOCAL database
```

## Conventions

- Prettier print width is 100; everything else is default. SQL and Markdown are not auto-formatted.
- oxlint uses the react, typescript, and oxc plugins; `react/rules-of-hooks` is an error.
- Tests sit next to their source as `*.test.ts`.
- Put new logic in small tested modules. Do not grow `src/App.tsx`.
- Add a new migration for every schema change; never edit an existing one. Names are
  `YYYYMMDDNNNN_description.sql`.
- Conventional commits (`feat:`, `fix:`, `docs:`, `style:`), small and focused.

## Code map

- `src/Root.tsx`, `src/routes.ts`: serve the release desk at `/editor` and the app everywhere else.
- `src/main.tsx`, `src/ErrorBoundary.tsx`: startup, and the message shown if the app crashes.
- `src/LegalPages.tsx`, `src/SiteFooter.tsx`: privacy, terms, and footer links.
- `src/App.tsx`: the release list. `src/ReleaseCard.tsx`, `src/ReleaseDialog.tsx`: one release, with
  wording in `src/release-format.ts`. `src/release-link.ts`: shareable links and the Back button.
- `src/fonts.css`: our own copies of the fonts, with licenses in `public/font-licenses.txt`. `index.html` preloads two.
- `src/PhotoFallback.tsx`: the brand name shown when there is no approved photo.
- `src/Wordmark.tsx`: the site name and logo. `src/StatusTag.tsx`: the label for each launch state.
- `src/useSavedReleases.ts`: saving, with its message shown beside the release
  (`src/SaveNoticeMessage.tsx`). `src/saved-list.ts`: the order of saves and loads.
- `src/AccountSignIn.tsx`: the only visitor email form. `src/useAccount.ts`: who is signed in.
  `src/sign-in-link.ts`: explains a failed sign-in link.
- `src/NotificationSettings.tsx`: `/settings/notifications`, which reminder emails link to. Defaults
  and checks are in `src/notification-preferences.ts`.
- `src/DeleteAccount.tsx`, `src/account-deletion.ts`: visitors delete their own account on that page,
  through `supabase/functions/delete-account/` (rules in `policy.ts`). Design: `docs/account-deletion.md`.
- Email is opt-in: after a save, `src/useSavedReleases.ts` asks once, only when `VITE_REMINDERS_LIVE`
  is `true`. `src/UnsubscribePage.tsx` (`/unsubscribe`) and `supabase/functions/unsubscribe/`
  (one-click, POST only) turn email off without signing in.
- `public/`: icons, share image, web app manifest, `robots.txt`, and the 404 page.
- `src/Editor.tsx` (access and list), `src/EditorRelease.tsx` (publishing steps), `src/editor-api.ts`
  (database calls), `src/editor-model.ts` (pure logic).
- `src/draft-import.ts` (checks), `src/DraftImport.tsx` (preview): load an AI research file as drafts.
- `.claude/skills/scout/`: Scout, the agent that researches releases and writes that file. Its site
  list is `sites.md`.
- `src/release-data.ts`: `Release` types, `demoReleases`, `toRelease()`, `loadReleases()`.
- `src/release-model.ts`: filtering and verified-status rules.
- `src/release-timing.ts`: Upcoming, This week, Past, and Saved tabs, by each release's timezone.
- `src/supabase-client.ts`: client, auth, saved releases, notification preferences.
- `supabase/migrations/`: schema, seeds, grants, RLS, reminder claims, `public.app_role`.
- `supabase/functions/send-release-reminders/`: `index.ts` handler, with pure logic in `policy.ts`
  and `reminder.ts`.
- `supabase/tests/`: opt-in end-to-end tests for publishing, saving, and notification settings.
  `npm test` skips them; `scripts/test-db.sh` runs them.
- `e2e/`: browser tests, sharing `e2e/helpers.cjs`. They refuse to run unless the site and database
  are local, and delete their own test rows.

## Docs

- `docs/owner-guide.md` (running the site), `docs/troubleshooting.md` (problems, rollback, problem log),
  and `docs/brand.md` (name, logo, colors). The repository is public: keep names, emails, and keys out.
- `docs/product-backlog.md`: priorities, stories (SS-xxx), sprint order, release gates, next slice.
- `docs/production-readiness.md`: checklist, data model, provider boundaries, blockers, runbooks.
  **Completion Rule:** check an item only after implementation AND validation pass.
- `docs/migration-smoke-test.sql` (schema), `docs/rls-behavior-test.sql` (access rules), and
  `docs/editor-workflow-test.sql` (publishing): run all three against the local database after a
  reset. Each file's header shows the command.
- `docs/reminder-scheduler.sql`: manual production template, run by an operator only.
- `.github/agents/`: the Maya Chen UI/UX reviewer, an AI persona and not a real person.

## Data-trust rules

Source tiers, where the higher tier wins on factual fields:

1. Official brand sources
2. Authorized US retailers
3. Licensed or approved feeds
4. Reputable editorial: discovery and corroboration, never sole confirmation of commercial details
5. AI extraction and community tips: discovery or drafting only

- **Never publish AI-only commercial claims** (dates, prices, retailer links, product claims).
  A human must verify them first.
- Publishing requires brand, product name, US region, status, a source, and `last_verified_at`.
- A `confirmed` launch also requires a release date, USD price, and an official destination.
- Same-tier conflicts go to editorial review and stay `tentative` until resolved.
- `releases.status` is the launch state: tentative, confirmed, postponed, cancelled, restock,
  sold_out, expired. Only `confirmed` and `restock` count as verified in the UI.
- `releases.editorial_status` is the workflow state: imported, needs_review, approved, scheduled,
  published, rejected, archived. The public sees only `published`.
- Keep corrections and withdrawals in `editorial_changes`; do not delete history.
- Catalog writes go only through the `editor_*` database functions; direct table writes are revoked.
- Keep the demo fallback working and visibly labeled. Live and demo data must never be confused.
  An empty live catalog is shown as live and empty, not replaced with demo data.
- Render outbound links only when they are safe HTTPS URLs.

## Guardrails

- Never print, read into context, or commit `.env` contents, service-role keys, Resend or Stripe
  keys, or `REMINDER_FUNCTION_SECRET`. Project refs in URLs are fine; key values are not.
- Ask first before `supabase db reset --linked`, `supabase db push`, `supabase functions deploy`,
  `supabase secrets set`, or any SQL against the hosted project.
- Never set `DRY_RUN=false` or do anything that could send email.
- Work on a branch. Ask before pushing, opening a PR, or committing to `main`.
- `npm run dev` uses the hosted project from `.env`. For local testing, set `VITE_SUPABASE_URL` and
  `VITE_SUPABASE_ANON_KEY` in the environment to the local stack's values.
- Ask before anything destructive or external.

## Current status / next slice

As of 2026-12-17:

- Lint, format, tests, and build pass. Local migrations, `db lint`, and all SQL tests pass.
- Editors can save, source, review, publish, correct, and archive releases at `/editor`. Tested
  locally in a browser. The owner can open the hosted release desk; the first real release
  was published there on 2026-12-17.
- Editors can import a research file as unverified drafts. The agent has no database access, and
  brand links must be on the brand's own site. Deployed 2026-12-17.
- All 23 migrations are applied to the hosted project (the last on 2026-12-22). `delete-account` and `unsubscribe` are deployed. Email is opt-in. It has one editor.
- Visitors cannot read `release_sources.editor_notes`, `sources.raw_reference` or `articles.author_id`: grants are per column. Editors read notes through `editor_source_notes()`. Name the columns in any new grant on these tables.
- The hosted project grants fewer default permissions than local. Grant explicitly in every migration.
- The public site is checked from 320px to 1280px. Keep text at 12px or larger, use `--coral-ink` for
  small coral text, and keep buttons at least 44px tall.
- The owner approved `/privacy` and `/terms` on 2026-12-15, the brand disclaimer on 2026-12-17, and removing Google Fonts from `/privacy` on 2026-12-19, and the account deletion text with its 90-day backup limit on 2026-12-21. Get approval again and update them before any change to
  data use, email, affiliate links, or providers. `VITE_CONTACT_EMAIL` must be set before launch.
- `vercel.json` allows only the hosted Supabase project and listed page paths. Update it when either
  changes. The site is live at https://sneaker-signal.vercel.app, and every merge to `main` deploys it.
- Next: publish real releases, and connect an email provider so visitors can get sign-in links.
  See the backlog.
- `origin/claude/ecstatic-edison-el53ee` is unmerged. It has an `/editor` page, legal pages,
  unsubscribe, and Vercel config. Its editor functions are superseded by `202612150001`.
- Reminder email is not live. The fixed function was deployed in dry run on 2026-12-17. Billing is not started.
- `.github/workflows/site-check.yml` checks the live site every few hours (GitHub delays its schedule). Change the address in
  `scripts/check-site.mjs` when the domain changes.
