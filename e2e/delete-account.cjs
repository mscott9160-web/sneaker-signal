// Account deletion end to end: the page, the delete-account service, and the database.
const { U, A, B, sql, ok, shot, launch, signIn, signedInContext, run, createClient } = require("./helpers.cjs");

const tag = Date.now();
const emails = [];
let browser;

const account = async (name) => {
  const email = `${name}${tag}@example.test`;
  emails.push(email);
  return signIn(email);
};
const count = (query) => sql(`select count(*) from ${query}`);
const focused = (locator) => locator.evaluate((e) => e === document.activeElement);

run(
  async () => {
    // Someone else, whose data must survive.
    const other = await account("keep");
    const release = sql(`select id from public.releases limit 1`) || null;
    browser = await launch();

    for (const width of [320, 1280]) {
      const session = await account(`del${width}-`);
      const id = session.user.id;
      if (release)
        sql(`insert into public.saved_releases(user_id,release_id) values('${id}','${release}'),
          ('${other.user.id}','${release}') on conflict do nothing`);
      const context = await signedInContext(browser, session, { width, height: 812 });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${B}/settings/notifications`, { waitUntil: "networkidle" });

      const open = page.getByRole("button", { name: "Delete my account" });
      await open.waitFor();
      const box = await open.boundingBox();
      ok(`${width} delete button is 44px+ and on screen`, box.height >= 44 && box.x + box.width <= width, JSON.stringify(box));
      await open.click();
      const heading = page.getByRole("heading", { name: `Delete the account for ${session.user.email}?` });
      await heading.waitFor();
      ok(`${width} focus moves to the confirmation`, await focused(heading));
      await page.keyboard.press("Escape");
      await open.waitFor();
      await page.waitForTimeout(100);
      ok(`${width} Escape closes and returns focus`, await focused(open));

      await open.click();
      const field = page.getByLabel("Type DELETE to confirm");
      await field.fill("delete it");
      await page.getByRole("button", { name: "Permanently delete account" }).click();
      ok(
        `${width} a wrong word is explained and nothing is deleted`,
        (await field.getAttribute("aria-invalid")) === "true" && count(`auth.users where id='${id}'`) === "1",
      );
      ok(`${width} a wrong word moves focus back to the field`, await focused(field));
      ok(`${width} Keep my account comes first`, (await page.locator(".delete-actions button").first().textContent()) === "Keep my account");
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`${width} no sideways scrolling`, wide <= 0, wide);
      await page.locator(".delete-account").screenshot({ path: shot(`delete-${width}.png`) });

      await field.fill("Delete");
      await page.getByRole("button", { name: "Permanently delete account" }).click();
      const done = page.getByRole("heading", { name: "Your account has been deleted." });
      await done.waitFor({ timeout: 20000 });
      ok(`${width} success is shown and focused`, await focused(done));
      ok(
        `${width} the account and personal rows are gone`,
        sql(`select (select count(*) from auth.users where id='${id}')
          +(select count(*) from public.profiles where id='${id}')
          +(select count(*) from public.saved_releases where user_id='${id}')
          +(select count(*) from public.notification_preferences where user_id='${id}')`) === "0",
      );
      ok(
        `${width} the deletion record is kept without email, marked done`,
        sql(`select status||' '||(done_at is not null) from private.account_deletions where user_id='${id}'`) === "done true",
      );
      ok(`${width} the browser is signed out`, await page.evaluate(() => !localStorage.getItem("sb-127-auth-token")));
      const old = createClient(U, A, {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${session.access_token}` } },
      });
      const insert = release ? await old.from("saved_releases").insert({ user_id: id, release_id: release }) : { error: true };
      ok(`${width} the old token cannot save anything`, !!insert.error, JSON.stringify(insert.data));
      ok(`${width} no page errors`, !errors.length, errors.join());
      await context.close();
    }
    ok(
      "the other person is untouched",
      count(`auth.users where id='${other.user.id}'`) === "1" &&
        (!release || count(`public.saved_releases where user_id='${other.user.id}'`) === "1"),
    );

    // Editors are refused, on the page and by the service.
    const editor = await account("ed");
    sql(`update public.profiles set role='editor' where id='${editor.user.id}'`);
    const editorContext = await signedInContext(browser, editor, { width: 375, height: 812 });
    const editorPage = await editorContext.newPage();
    await editorPage.goto(`${B}/settings/notifications`, { waitUntil: "networkidle" });
    await editorPage.getByText("This account manages releases, so it cannot be deleted here.").waitFor();
    ok("an editor sees why, and no delete button", (await editorPage.getByRole("button", { name: "Delete my account" }).count()) === 0);
    const refused = await fetch(`${U}/functions/v1/delete-account`, {
      method: "POST",
      headers: { Origin: B, Authorization: `Bearer ${editor.access_token}`, apikey: A },
    });
    ok("the service refuses an editor", refused.status === 403 && count(`auth.users where id='${editor.user.id}'`) === "1", refused.status);
    await editorContext.close();

    // An old sign-in is refused. Age this session's sign-in record, then refresh: the new token
    // carries the old sign-in time.
    const stale = await account("stale");
    const sessionId = JSON.parse(Buffer.from(stale.access_token.split(".")[1], "base64url")).session_id;
    sql(`update auth.mfa_amr_claims set created_at=now()-interval '1 hour', updated_at=now()-interval '1 hour'
      where session_id='${sessionId}'`);
    const fresh = (await createClient(U, A, { auth: { persistSession: false } }).auth.refreshSession({ refresh_token: stale.refresh_token })).data.session;
    const amr = JSON.parse(Buffer.from(fresh.access_token.split(".")[1], "base64url")).amr;
    ok("the refreshed token carries the old sign-in time", amr.every((a) => Date.now() / 1000 - a.timestamp > 3000), JSON.stringify(amr));
    const staleContext = await signedInContext(browser, fresh, { width: 375, height: 812 });
    const stalePage = await staleContext.newPage();
    await stalePage.goto(`${B}/settings/notifications`, { waitUntil: "networkidle" });
    await stalePage.getByRole("button", { name: "Delete my account" }).click();
    await stalePage.getByLabel("Type DELETE to confirm").fill("DELETE");
    await stalePage.getByRole("button", { name: "Permanently delete account" }).click();
    await stalePage.getByText("For your safety, sign in again to delete your account.").waitFor({ timeout: 20000 });
    ok(
      "an old sign-in must sign in again, and nothing is deleted",
      (await stalePage.locator("#account-email").isVisible()) &&
        count(`auth.users where id='${stale.user.id}'`) === "1" &&
        count(`private.account_deletions where user_id='${stale.user.id}'`) === "0",
    );
    await staleContext.close();
  },
  async () => {
    if (browser) await browser.close();
    if (emails.length) sql(`delete from auth.users where email in ('${emails.join("','")}')`);
  },
);
