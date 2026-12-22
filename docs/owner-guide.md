# Owner Guide

How to run Sneaker Signal day to day. No coding needed. If something is broken, see
[Troubleshooting](troubleshooting.md).

## The short version

1. Scout researches releases and writes a file.
2. You import the file at the release desk. Everything arrives as a private draft.
3. You open each source, check the facts, and publish.
4. Visitors see only what you published.

## Where things are

| What | Where |
|---|---|
| Public site | https://sneaker-signal.vercel.app |
| Release desk | https://sneaker-signal.vercel.app/editor, with your **editor** email |
| Website hosting | Vercel dashboard |
| Database and accounts | Supabase dashboard |
| Code and automatic checks | GitHub |

Your editor account and an ordinary visitor account are separate. If the release desk says "this
account is not an editor", sign out and use the editor email.

Visitors delete their own account under **Settings**. It asks them to type DELETE, and to sign in
again if their sign-in is more than 15 minutes old. Editor accounts cannot be deleted there: ask
Claude to remove an editor.

## Weekly routine

| When | Do this |
|---|---|
| Once a week | Ask Claude to "run Scout for the next 60 days", import the file, then check and publish |
| The day before a launch | Open the official page again. Check the date, time, price, and link |
| Launch day | If the brand changes something, correct or archive the release right away |
| Once a month | Make a backup (ask Claude), and look for releases with an old "Last checked" date |

Aim for at least 8 upcoming releases from 3 or more brands before promoting the site.

## Get new releases

Ask Claude, for example: "Run Scout for February, adidas and New Balance only." Scout saves a file in
your drafts folder and lists what needs checking. It cannot publish or reach the database.

Then at the release desk, open **Import research**, choose the file, read the preview, and import it.

## Check and publish a release

Open the release under drafts and work down the page.

1. **Release details.** Compare every field with the official page. Fix anything wrong and save.
2. **Official retailer link.** Open it. It must go to the right shoe on the official site.
   Choose **Remove** to take off a wrong store. Links must be on that store's own site.
3. **Sources and review.** Open each source and check what it is listed as confirming. Write what you
   checked, then choose **Verify**, or **Reject** if it is wrong. When you add a source yourself, tick
   only the facts that page really shows.
4. **Publish.** The button works once the rules are met. Then open the public site and look at it.

**Rules that never bend**

- The brand's own page wins when sources disagree.
- News sites and AI research can point you to a release. They cannot be the only proof of a date,
  price, or link.
- Use **confirmed** only with an official date, price, and link. Otherwise use **tentative**.
- If the brand gives the day but not the time, tick **The brand has not announced the time yet**.
  Visitors see "time not announced" instead of a guess. Untick it and set the time once it is out.

## What each status means to visitors

| Status | What visitors see |
|---|---|
| Confirmed | A plain label. The link says "Shop" once the launch time passes, on launch day only. With "time not announced" it never says "Shop" |
| Tentative | A dashed label, and the date says "Expected" |
| Postponed | A red label. An old date says "Was" |
| Cancelled | A black label, and the date is struck through |
| Sold out, restock | Its own label |

## Fix a mistake

**Wrong date, price, or link:** open the release, change it, give a reason, and save. It leaves the
site until you review its sources and publish it again, so do all the steps in one sitting.

**It should not be on the site at all:** use **Archive** and give a reason. It disappears from the
site right away and its history is kept. To bring it back, save it with a reason and publish again.

## Photos

Use only a photo you took, or one you have written permission to use. Never copy one from a brand,
store, news site, or Instagram. Without a photo, the card shows the brand name, which is fine.

## Ask a professional first

- Trademark questions about the name or logo
- Changes to the privacy policy or terms, including new email, ads, or affiliate links

## Before the site earns money

Check the plan rules for every service. Vercel's free Hobby plan is for personal, non-commercial use,
so move to a paid plan before adding affiliate links, ads, or subscriptions.

## Still to set up

Do these before promoting the site. Ask Claude for help with any of them, but create the accounts and
enter passwords, payment details, and secret keys yourself.

| What | Why | Steps |
|---|---|---|
| A domain name | A permanent address, and email from your own name | [Changing the domain](production-readiness.md#changing-the-domain) |
| An email service (Resend) | Sign-in email does not reach ordinary visitors yet | [Sign-in email](production-readiness.md#sign-in-email) |
| UptimeRobot | Tells you within minutes if the site is down | [Downtime alert](production-readiness.md#downtime-alert) |
| Cloudflare Turnstile | Stops bots from using the sign-in form. Built, but not published or switched on | Ask Claude to finish sign-in bot protection |
| A contact address for the site | The current one is temporary | Ask Claude once you have the new address |
| Supabase paid plan | The free plan pauses after a quiet week and makes no backups | [Free plan limits](production-readiness.md#free-plan-limits) |

## Keep the accounts safe

- Turn on two-factor sign-in for your email, GitHub, Vercel, Supabase, the domain, and Instagram.
- Keep the recovery codes somewhere safe that is not on the same device.
- Never paste a password or secret key into a chat, document, or GitHub.
- Turn on automatic renewal for the domain.
