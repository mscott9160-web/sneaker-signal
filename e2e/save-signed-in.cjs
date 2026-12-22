// Saving a release while signed in: save, a failed removal is undone and explained, then remove.
const { B, sql, ok, shot, launch, signIn, signedInContext, run } = require("./helpers.cjs");

const tag = Date.now();
const email = `save${tag}@example.test`;
let browser;

run(
  async () => {
    const product = sql(`insert into public.products(brand_id,name,slug,colorway)
      select id,'Save Test Shoe','sv-${tag}','Red' from public.brands where slug='nike' returning id`);
    const release = sql(`insert into public.releases(product_id,release_at,retail_price,launch_type,status,
      editorial_status,last_verified_at,published_at) values('${product}',now()+interval '3 days',100,'online',
      'confirmed','published',now(),now()) returning id`);
    const source = sql(`insert into public.sources(source_type,publisher,url,reliability_tier)
      values('brand','Sv ${tag}','https://www.nike.com/sv${tag}',1) returning id`);
    sql(`insert into public.release_sources(release_id,source_id,field_coverage,verification_status)
      values('${release}','${source}','{product}','verified')`);
    const session = await signIn(email);
    const saved = () =>
      sql(`select count(*) from public.saved_releases where user_id='${session.user.id}'`);
    browser = await launch();
    for (const width of [375, 1280]) {
      const context = await signedInContext(browser, session, { width, height: 812 });
      const page = await context.newPage();
      await page.goto(`${B}/?release=${release}`, { waitUntil: "networkidle" });
      const dialog = page.locator("[role=dialog]");
      await dialog.waitFor();

      await dialog.getByRole("button", { name: /Save this release/ }).click();
      await page.waitForTimeout(600);
      ok(
        `${width} saved from details`,
        saved() === "1" && (await dialog.getByRole("button", { name: /Saved/ }).isVisible()),
      );
      await page.screenshot({ path: shot(`save-${width}.png`) });

      await page.route("**/rest/v1/saved_releases**", (route) =>
        route.request().method() === "GET" ? route.continue() : route.abort(),
      );
      await dialog.getByRole("button", { name: /Saved/ }).click();
      await dialog.locator(".save-notice").waitFor({ timeout: 20000 });
      ok(
        `${width} a failed removal is undone and explained`,
        /could not be removed/.test(await dialog.locator(".save-notice").innerText()) &&
          (await dialog.getByRole("button", { name: /Saved/ }).isVisible()) &&
          saved() === "1",
      );

      await page.unroute("**/rest/v1/saved_releases**");
      await dialog.getByRole("button", { name: /Saved/ }).click();
      await page.waitForTimeout(600);
      ok(
        `${width} removed, and the old message clears`,
        saved() === "0" && (await dialog.locator(".save-notice").count()) === 0,
      );
      await context.close();
    }
  },
  async () => {
    if (browser) await browser.close();
    sql(`delete from public.release_sources where source_id in (select id from public.sources where publisher='Sv ${tag}');
      delete from public.sources where publisher='Sv ${tag}';
      delete from public.releases where product_id in (select id from public.products where slug='sv-${tag}');
      delete from public.products where slug='sv-${tag}';
      delete from auth.users where email='${email}'`);
  },
);
