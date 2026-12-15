# Sneaker Signal

US sneaker-release intelligence for collectors and everyday buyers: verified release dates, prices,
sources, and official retailer links. US region and USD only. Initial brands are Nike, adidas,
New Balance, and Saucony. The state is production-oriented prototype, not a launched product.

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

CI (`.github/workflows/ci.yml`) runs exactly these four. Run `npm run format` before committing;
CI fails on formatting.

Local database only, and requires Docker Desktop:

```sh
npx supabase start
npx supabase db lint
npx supabase db reset   # never with --linked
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

- `src/App.tsx`: the whole UI in one component.
- `src/release-data.ts`: `Release` types, `demoReleases`, `toRelease()`, `loadReleases()`.
- `src/release-model.ts`: filtering and verified-status rules.
- `src/supabase-client.ts`: client, auth, saved releases, notification preferences.
- `supabase/migrations/`: schema, seeds, grants, RLS, reminder claims, `public.app_role`.
- `supabase/functions/send-release-reminders/`: `index.ts` handler, with pure logic in `policy.ts`
  and `reminder.ts`.

## Docs

- `docs/product-backlog.md`: priorities, stories (SS-xxx), sprint order, release gates, next slice.
- `docs/production-readiness.md`: checklist, data model, provider boundaries, blockers, runbooks.
  **Completion Rule:** check an item only after implementation AND validation pass.
- `docs/migration-smoke-test.sql` (schema) and `docs/rls-behavior-test.sql` (access rules): run both
  against the local database after a reset.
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
- Keep the demo fallback working and visibly labeled. Live and demo data must never be confused.
- Render outbound links only when they are safe HTTPS URLs.

## Guardrails

- Never print, read into context, or commit `.env` contents, service-role keys, Resend or Stripe
  keys, or `REMINDER_FUNCTION_SECRET`. Project refs in URLs are fine; key values are not.
- Ask first before `supabase db reset --linked`, `supabase db push`, `supabase functions deploy`,
  `supabase secrets set`, or any SQL against the hosted project.
- Never set `DRY_RUN=false` or do anything that could send email.
- Work on a branch. Ask before pushing, opening a PR, or committing to `main`.
- Ask before anything destructive or external.

## Current status / next slice

As of 2026-12-15:

- Lint, format, tests, and build pass. Local migrations, `db lint`, and both SQL tests pass.
- The hosted project has not been validated; see Known Blockers in the readiness doc.
- Next slice: prove the database and editorial foundation (SS-001, the smallest SS-002 path, then
  the SS-010 live-read proof). See "Next Recommended Implementation Slice" in the backlog.
- `origin/claude/ecstatic-edison-el53ee` is unmerged and already contains editor publish functions,
  RLS tests, and a database CI job. Check it before building any of these again.
- Reminder email is not live. Billing is not started.
