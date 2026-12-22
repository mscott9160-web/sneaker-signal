// The release desk shows every release, past the first page of 200.
const { B, sql, ok, launch, signIn, signedInContext, run } = require("./helpers.cjs");

const tag = Date.now();
const email = `many${tag}@example.test`;
let browser;

run(
  async () => {
    const session = await signIn(email);
    sql(`update public.profiles set role='editor' where id='${session.user.id}'`);
    // 450 drafts, each edited a minute before the last, so number 450 lands on the last page.
    sql(`with p as (insert into public.products(brand_id,name,slug)
        select b.id,'Many ${tag} '||g,'mn-${tag}-'||g from public.brands b, generate_series(1,450) g
        where b.slug='nike' returning id,slug)
      insert into public.releases(product_id,release_at,retail_price,launch_type,status,editorial_status,updated_at)
      select id,now()+interval '9 days',100,'online','tentative','needs_review',
        now()-(split_part(slug,'-',3)::int||' minutes')::interval from p`);
    const oldest = sql(`select r.id from public.releases r join public.products p on p.id=r.product_id
      where p.slug='mn-${tag}-450'`);
    const source = sql(`insert into public.sources(source_type,publisher,url,reliability_tier)
      values('brand','Mn ${tag}','https://www.nike.com/mn${tag}',1) returning id`);
    sql(`insert into public.release_sources(release_id,source_id,field_coverage,verification_status,editor_notes)
      values('${oldest}','${source}','{product}','pending','Oldest note ${tag}')`);

    browser = await launch();
    const context = await signedInContext(browser, session, { width: 1280, height: 900 });
    const page = await context.newPage();
    const errors = [];
    const reads = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => r.url().includes("/rest/v1/releases") && reads.push(r.url()));
    await page.goto(`${B}/editor`, { waitUntil: "networkidle" });

    ok("the desk reads releases in pages", reads.length >= 3, reads.length);
    const listed = await page.getByRole("button", { name: new RegExp(`Many ${tag} \\d`) }).count();
    ok("all 450 test releases appear, once each", listed === 450, listed);
    await page.getByRole("button", { name: new RegExp(`Many ${tag} 450(?!\\d)`) }).click();
    await page
      .getByText(`Last note: Oldest note ${tag}`)
      .first()
      .waitFor({ timeout: 10000 })
      .then(
        () => ok("the oldest release's private note loads", true),
        (e) => ok("the oldest release's private note loads", false, e.message.slice(0, 200)),
      );
    ok("no page errors", !errors.length, errors.join());
  },
  async () => {
    if (browser) await browser.close();
    sql(`delete from public.release_sources where source_id in (select id from public.sources where publisher='Mn ${tag}');
      delete from public.sources where publisher='Mn ${tag}';
      delete from public.releases where product_id in (select id from public.products where slug like 'mn-${tag}-%');
      delete from public.products where slug like 'mn-${tag}-%';
      delete from auth.users where email='${email}'`);
  },
);
