import { useEffect, type ReactNode } from "react";
import "./App.css";
import "./LegalPages.css";
import { SiteFooter } from "./SiteFooter";
import { contactEmail, routePaths } from "./routes";
import { Wordmark } from "./Wordmark";

// The owner approved this text on 2026-12-19. It has not had a legal review. It describes what the
// site does today. Update it, and the date, before turning on reminder emails, affiliate links,
// payments, analytics, or a new service provider.
const lastUpdated = "December 21, 2026";

function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} | Sneaker Signal`;
  }, [title]);
  return (
    <main className="app-shell">
      <header className="topbar">
        <Wordmark href={routePaths.home} />
        <a className="account-control" href={routePaths.home}>
          Back to releases
        </a>
      </header>
      <article className="legal-page">
        <h1>{title}</h1>
        <p>Last updated {lastUpdated}</p>
        {children}
        {contactEmail && (
          <>
            <h2>Contact</h2>
            <p>
              Email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.
            </p>
          </>
        )}
      </article>
      <SiteFooter />
    </main>
  );
}

export function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        You can browse Sneaker Signal without an account. This page explains what we store if you
        sign in, and which companies help us run the site.
      </p>
      <h2>What we store when you sign in</h2>
      <ul>
        <li>Your email address, used to send your sign-in link and identify your account.</li>
        <li>The releases you save.</li>
        <li>Your notification settings, including reminder times and timezone.</li>
        <li>Account records, such as when you signed up and last signed in.</li>
      </ul>
      <p>
        Your browser also stores your sign-in session so you stay signed in. Signing out removes it.
      </p>
      <h2>Emails</h2>
      <p>
        We send a sign-in link when you ask for one. We do not send release reminders or digests
        yet. You can choose settings for them now, and we will update this page before they start.
      </p>
      <h2>What we do not do</h2>
      <p>
        We do not sell your personal information, run advertising or analytics trackers, or collect
        payment details.
      </p>
      <h2>Companies that help run the site</h2>
      <ul>
        <li>Supabase stores account and release data and handles sign-in.</li>
        <li>Vercel hosts the website.</li>
        <li>Unsplash supplies some photos.</li>
      </ul>
      <p>
        Product photos may also load from other websites. These companies and websites receive your
        IP address and basic browser details when your browser contacts them.
      </p>
      <h2>Links to stores</h2>
      <p>Brand and retailer websites have their own privacy policies.</p>
      <h2>Keeping and deleting your data</h2>
      <p>
        We keep your account data while your account exists. You can remove saved releases at any
        time.
      </p>
      <p>
        You can delete your account from the <a href={routePaths.notifications}>settings page</a>.
        This also deletes your saved releases and notification settings. Copies in our backups are
        deleted within 90 days. We keep a note that an account was deleted, with a random ID and the
        date but not your email, for 90 days. This stops a restored backup from bringing it back.
      </p>
    </LegalPage>
  );
}

export function TermsPage() {
  return (
    <LegalPage title="Terms of use">
      <h2>What Sneaker Signal does</h2>
      <p>
        We publish US sneaker release dates, prices, and links to brands and retailers. Each release
        shows its sources and when it was last verified.
      </p>
      <h2>Check before you buy</h2>
      <p>
        We do not sell sneakers. Brands and retailers can change dates, prices, and stock without
        notice, so confirm the details on their website. We cannot guarantee availability, raffle
        results, or the authenticity of anything sold by someone else.
      </p>
      <h2>Retailer links</h2>
      <p>
        We do not earn commission from retailer links today. If that changes, we will say so here
        and beside the links.
      </p>
      <h2>Your account</h2>
      <p>
        Keep access to your email secure, because anyone who can open your sign-in link can use your
        account. We may suspend accounts that misuse the site.
      </p>
      <h2>Brand names</h2>
      <p>
        Brand and product names belong to their owners. Sneaker Signal is independent and is not
        affiliated with or endorsed by any brand or retailer it lists.
      </p>
    </LegalPage>
  );
}
