// With VITE_REMINDERS_LIVE unset, saving never offers email.
const { B, sql, ok, launch, signIn, signedInContext, run } = require("./helpers.cjs");

const tag = Date.now();
const email = `quiet${tag}@example.test`;
let browser;
let release;

run(
  async () => {
    const product = sql(`insert into public.products(brand_id,name,slug)
      select id,'Quiet Test Shoe','quiet-${tag}' from public.brands where slug='nike' returning id`);
    release = sql(`insert into public.releases(product_id,release_at,retail_price,status,editorial_status,
      last_verified_at,published_at) values('${product}',now()+interval '2 days',100,'confirmed','published',
      now(),now()) returning id`);
    const session = await signIn(email);
    browser = await launch();
    const context = await signedInContext(browser, session, { width: 375, height: 812 });
    const page = await context.newPage();
    await page.goto(`${B}/`, { waitUntil: "networkidle" });
    await page
      .locator(".release-card")
      .filter({ hasText: "Quiet Test Shoe" })
      .first()
      .getByRole("button", { name: /save/i })
      .first()
      .click();
    await page.waitForTimeout(2000);
    ok("the save is stored", sql(`select count(*) from public.saved_releases where release_id='${release}'`) === "1");
    ok(
      "no email question while reminders are not live",
      (await page.getByRole("button", { name: "Yes, email me" }).count()) === 0,
    );
    ok(
      "email stays off",
      sql(`select email_enabled from public.notification_preferences where user_id='${session.user.id}'`) === "f",
    );
  },
  async () => {
    if (browser) await browser.close();
    sql(`delete from public.saved_releases where release_id in (select r.id from public.releases r
        join public.products p on p.id=r.product_id where p.slug='quiet-${tag}');
      delete from public.releases where product_id in (select id from public.products where slug='quiet-${tag}');
      delete from public.products where slug='quiet-${tag}';
      delete from auth.users where email='${email}'`);
  },
);
