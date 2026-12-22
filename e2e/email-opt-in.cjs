// Email opt-in after saving, and the unsubscribe page. Needs VITE_REMINDERS_LIVE=true.
const { B, sql, ok, shot, launch, signIn, signedInContext, run } = require("./helpers.cjs");

const tag = Date.now();
const emails = [];
let browser;

const addRelease = (name, slug, offset) => {
  const product = sql(`insert into public.products(brand_id,name,slug)
    select id,'${name}','${slug}' from public.brands where slug='nike' returning id`);
  return sql(`insert into public.releases(product_id,release_at,retail_price,status,editorial_status,
    last_verified_at,published_at) values('${product}',now()+interval '${offset}',100,'confirmed','published',
    now(),now()) returning id`);
};
const preference = (id) =>
  sql(`select email_enabled||' '||(email_consent_at is not null)||' '||(unsubscribed_at is not null)
    from public.notification_preferences where user_id='${id}'`);
const card = (page, name) => page.locator(".release-card").filter({ hasText: name }).first();
const saveButton = (page, name) => card(page, name).getByRole("button", { name: /save/i }).first();
const question = (page) => page.getByRole("button", { name: "Yes, email me" });

run(
  async () => {
    addRelease("Optin Test Shoe", `optin-${tag}`, "2 days");
    addRelease("Optin Second Shoe", `optin2-${tag}`, "2 days 1 hour");
    browser = await launch();
    for (const width of [320, 1280]) {
      const errors = [];
      const email = `optin${tag}${width}@example.test`;
      emails.push(email);
      const session = await signIn(email);
      const id = session.user.id;
      ok(`${width} a new account starts with email off and no yes recorded`, preference(id) === "false false false", preference(id));

      const context = await signedInContext(browser, session, { width, height: 812 }, { onlyIfEmpty: true });
      const page = await context.newPage();
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`${B}/`, { waitUntil: "networkidle" });
      await saveButton(page, "Optin Test Shoe").click();
      await question(page).waitFor({ timeout: 10000 });
      ok(
        `${width} after saving, it asks before emailing`,
        await page.getByText("Want an email 24 hours and 1 hour before releases you save?").first().isVisible(),
      );
      const box = await question(page).boundingBox();
      ok(`${width} the yes button is 44px+ and on screen`, box.height >= 44 && box.x + box.width <= width, JSON.stringify(box));
      ok(`${width} nothing changes until they answer`, preference(id) === "false false false");

      if (width === 320) {
        await page.getByRole("button", { name: "No thanks" }).click();
        ok("No thanks keeps email off", preference(id) === "false false false");
        await saveButton(page, "Optin Second Shoe").click();
        await page.waitForTimeout(1200);
        ok("it does not ask again on the same visit", (await question(page).count()) === 0);

        await page.reload({ waitUntil: "networkidle" });
        await saveButton(page, "Optin Test Shoe").click(); // unsave
        await page.waitForTimeout(800);
        await saveButton(page, "Optin Test Shoe").click(); // save again
        await page.waitForTimeout(1500);
        ok("No thanks is remembered after a reload", (await question(page).count()) === 0);

        await page.evaluate(() => {
          for (const key of Object.keys(localStorage))
            if (key.includes("email-question-declined")) localStorage.removeItem(key);
        });
        await page.reload({ waitUntil: "networkidle" });
        await saveButton(page, "Optin Test Shoe").click();
        await page.waitForTimeout(800);
        await saveButton(page, "Optin Test Shoe").click();
        await question(page).waitFor({ timeout: 10000 });
        ok("the question is announced politely, not as an alert", (await page.locator(".save-notice[role=status]").count()) > 0);
        sql(`update public.notification_preferences set reminder_hours='{}' where user_id='${id}'`);
      }

      await question(page).click();
      await page.getByText("Reminders are on for the releases you save.").first().waitFor({ timeout: 10000 });
      ok(`${width} yes turns email on and records when`, preference(id) === "true true false", preference(id));
      if (width === 320)
        ok(
          "a yes with no times chosen brings back both times",
          sql(`select reminder_hours::text from public.notification_preferences where user_id='${id}'`) === "{24,1}",
        );
      ok(`${width} a link to Settings follows`, await page.getByRole("link", { name: "Change in Settings" }).first().isVisible());
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`${width} no sideways scrolling`, wide <= 0, wide);
      await page.locator(".save-notice").first().screenshot({ path: shot(`optin-${width}.png`) });

      // The unsubscribe link from the email, opened while signed out.
      const token = sql(`select unsubscribe_token from public.notification_preferences where user_id='${id}'`);
      const visitor = await browser.newContext({ viewport: { width, height: 812 } });
      const unsubscribe = await visitor.newPage();
      unsubscribe.on("pageerror", (e) => errors.push(String(e)));
      await unsubscribe.goto(`${B}/unsubscribe?token=${token}`, { waitUntil: "networkidle" });
      ok(`${width} opening the link changes nothing`, preference(id) === "true true false");
      ok(`${width} the token leaves the address bar`, !unsubscribe.url().includes("token"), unsubscribe.url());
      await unsubscribe.getByRole("button", { name: "Stop all reminder emails" }).click();
      const done = unsubscribe.getByText("You are unsubscribed.", { exact: false });
      await done.waitFor({ timeout: 10000 });
      ok(`${width} confirming unsubscribes without signing in`, preference(id) === "false true true", preference(id));
      ok(
        `${width} focus moves to the result`,
        await done.evaluate((e) => e === document.activeElement || e.closest("[tabindex]") === document.activeElement),
      );
      await unsubscribe.screenshot({ path: shot(`unsubscribe-${width}.png`) });
      await unsubscribe.goto(`${B}/unsubscribe?token=nope`, { waitUntil: "networkidle" });
      ok(`${width} a broken link is explained`, await unsubscribe.getByText("This unsubscribe link is incomplete.", { exact: false }).isVisible());
      ok(`${width} no page errors`, !errors.length, errors.join("|").slice(0, 300));
      await context.close();
      await visitor.close();
    }
  },
  async () => {
    if (browser) await browser.close();
    const products = `select id from public.products where slug in ('optin-${tag}','optin2-${tag}')`;
    sql(`delete from public.saved_releases where release_id in (select id from public.releases where product_id in (${products}));
      delete from public.releases where product_id in (${products});
      delete from public.products where slug in ('optin-${tag}','optin2-${tag}');
      ${emails.length ? `delete from auth.users where email in ('${emails.join("','")}')` : "select 1"}`);
  },
);
