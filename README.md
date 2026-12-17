# Sneaker Signal

> US sneaker release dates, prices, and official links, each shown with its source.

**Live site:** https://sneaker-signal.vercel.app

Release information is scattered across brand calendars, retailer pages, raffles, and news sites.
Sneaker Signal puts it in one US catalog and shows where each fact came from. A person checks every
release before it is published.

**Status:** live and in early release. The catalog is small, reminder emails are off, and there are
no paid plans or affiliate links yet.

## What works today

- Browse upcoming, this week's, and past US releases from 12 brands, and search them.
- Open a release for its date, time, price, status, sources, and official store links, and share it.
- Sign in with an emailed link, save releases, and choose notification settings. Sign-in email is
  limited until an email provider is connected.
- Editors research, check, publish, correct, and archive releases at `/editor`. Every change is kept
  in an audit history.
- If live data cannot load, the site shows sample releases that are clearly labeled as not real.

## How it is built

| Part | Tool |
|---|---|
| Website | React 19, TypeScript, Vite, hosted on Vercel |
| Database and sign-in | Supabase: Postgres with row-level security, email links |
| Reminder emails | Supabase Edge Function, running in test mode only |
| Checks | Vitest, SQL access tests, oxlint, Prettier, GitHub Actions |

Design choices worth a look:

- **Source rules are enforced by the database.** A confirmed release cannot be published without a
  date, price, official link, and verified source. AI research alone can never be published.
- **Visitors can read only published releases.** SQL tests prove the access rules on every change.
- **An end-to-end test** publishes a release as an editor and reads it back as a visitor.

## Documentation

| Read this | For |
|---|---|
| [Owner guide](docs/owner-guide.md) | Running the site: publishing, corrections, weekly routine |
| [Troubleshooting](docs/troubleshooting.md) | What to do when something breaks, and how to undo a change |
| [Brand guide](docs/brand.md) | Name, logo, colors, and wording |
| [Production readiness](docs/production-readiness.md) | Checklist, data rules, providers, operator steps |
| [Product backlog](docs/product-backlog.md) | Priorities, stories, and release gates |
| [CLAUDE.md](CLAUDE.md) | Code map and rules for contributors and AI assistants |

## Run it locally

You need Node 22. Without settings, the site runs with labeled sample releases.

```sh
npm install
npm run dev
```

To use real data, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. For a local database, start
Docker Desktop, then run `npx supabase start`.

Before opening a pull request:

```sh
npm run lint
npm run format:check
npm test
npm run build
bash scripts/test-db.sh   # needs the local database
```

Never commit `.env` files, passwords, or private keys. Back up and do a dry run before changing a
hosted database; the steps are in [production readiness](docs/production-readiness.md#backup-and-restore).

## About

Built by [Myles B. Scott](https://github.com/mscott9160-web). Sneaker Signal is independent and is not
affiliated with or endorsed by any brand or retailer it lists.
