// Release desk: store link rules, the Remove button, private notes, and which sources visitors see.
const { U, A, B, sql, ok, shot, launch, signIn, signedInContext, run } = require("./helpers.cjs");

const tag = Date.now();
const email = `desk${tag}@example.test`;
let browser;

run(
  async () => {
    const session = await signIn(email);
    sql(`update public.profiles set role='editor' where id='${session.user.id}'`);
    browser = await launch();
    for (const width of [320, 375, 1280]) {
      const name = `Desk ${tag} ${width}`;
      const product = sql(`insert into public.products(brand_id,name,slug,colorway)
        select id,'${name}','dk-${tag}-${width}','Red' from public.brands where slug='nike' returning id`);
      const release = sql(`insert into public.releases(product_id,release_at,retail_price,launch_type,status,
        editorial_status,last_verified_at,published_at) values('${product}',now()+interval '3 days',100,'online',
        'confirmed','published',now(),now()) returning id`);
      sql(`insert into public.retailer_launches(release_id,retailer_id,launch_url)
        select '${release}',id,'https://www.nike.com/launch/t/x' from public.retailers where name='Nike'`);
      for (const [kind, status] of [["Good", "verified"], ["Bad", "rejected"]]) {
        const source = sql(`insert into public.sources(source_type,publisher,url,reliability_tier)
          values('brand','Dk${kind} ${tag}','https://www.nike.com/${kind}${tag}${width}',1) returning id`);
        sql(`insert into public.release_sources(release_id,source_id,field_coverage,verification_status,editor_notes)
          values('${release}','${source}','{product,release_at,retail_price}','${status}','Private note ${kind} ${tag}')`);
      }
      const state = () => sql(`select editorial_status from public.releases where id='${release}'`);
      const links = () => sql(`select count(*) from public.retailer_launches where release_id='${release}'`);

      const visitor = await browser.newPage({ viewport: { width, height: 812 } });
      await visitor.goto(`${B}/?release=${release}`, { waitUntil: "networkidle" });
      const details = await visitor.locator("[role=dialog]").innerText();
      ok(`${width} a visitor sees the verified source only`, details.includes(`DkGood ${tag}`) && !details.includes(`DkBad ${tag}`), details.slice(0, 400));
      const rest = await fetch(`${U}/rest/v1/release_sources?select=editor_notes&release_id=eq.${release}`, { headers: { apikey: A } });
      ok(`${width} visitors cannot read editors' notes`, rest.status >= 400 && !details.includes("Private note"), rest.status);

      const context = await signedInContext(browser, session, { width, height: 812 });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${B}/editor`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /^Published \d/i }).click();
      await page.getByRole("button", { name: new RegExp(name) }).click();
      await page
        .getByText(`Last note: Private note Good ${tag}`)
        .first()
        .waitFor({ timeout: 10000 })
        .then(
          () => ok(`${width} the editor still sees their notes`, true),
          (e) => ok(`${width} the editor still sees their notes`, false, e.message.slice(0, 200)),
        );

      const step = page.locator("form.editor-step", { hasText: "Official retailer link" });
      await step.locator("select").selectOption({ label: "Nike" });
      await step.getByLabel("Launch page URL").fill("https://nike.com.evil.example/x");
      await step.getByRole("button", { name: "Save retailer link" }).click();
      const alert = page.getByRole("alert");
      await alert.waitFor();
      ok(`${width} a look-alike store link is refused, the release stays live`, /must be on nike.com/.test(await alert.innerText()) && state() === "published", await alert.innerText());

      const remove = step.getByRole("button", { name: "Remove Nike link", exact: true });
      const box = await remove.boundingBox();
      ok(`${width} Remove is at least 44px tall and on screen`, box.height >= 43.9 && box.x >= 0 && box.x + box.width <= width, JSON.stringify(box));
      await remove.click();
      const confirm = step.getByRole("button", { name: "Confirm: remove Nike link" });
      await confirm.waitFor();
      ok(`${width} the first press only asks`, links() === "1" && state() === "published");
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      ok(`${width} no sideways scrolling`, wide <= 0, wide);
      await step.scrollIntoViewIfNeeded();
      await step.screenshot({ path: shot(`desk-${width}.png`) });

      await confirm.click();
      await page.getByText("Nike link removed. Review the sources again.").waitFor();
      ok(`${width} the second press removes it and reopens review`, links() === "0" && state() === "needs_review", state());
      const reviews = sql(`select string_agg(verification_status::text,',' order by s.publisher)
        from public.release_sources rs join public.sources s on s.id=rs.source_id where release_id='${release}'`);
      ok(`${width} rejected stays rejected, verified resets`, reviews === "rejected,pending", reviews);
      ok(
        `${width} the removal is recorded`,
        sql(`select count(*) from public.editorial_changes e where to_jsonb(e)::text like '%remove_retailer_launch%'
          and to_jsonb(e)::text like '%${release}%'`) === "1",
      );
      await visitor.reload({ waitUntil: "networkidle" });
      ok(`${width} a visitor no longer sees the release`, !(await visitor.locator("body").innerText()).includes(name));
      ok(`${width} no page errors`, !errors.length, errors.join());
      await context.close();
      await visitor.close();
    }
  },
  async () => {
    if (browser) await browser.close();
    try {
      // The change log refuses deletes; test rows only, matched by this run's tag.
      sql(`set session_replication_role=replica;
        delete from public.editorial_changes e where to_jsonb(e)::text like '%${tag}%';
        set session_replication_role=origin;`);
    } catch {}
    sql(`delete from public.releases where product_id in (select id from public.products where slug like 'dk-${tag}%');
      delete from public.products where slug like 'dk-${tag}%';
      delete from public.sources where publisher like 'Dk% ${tag}';
      delete from auth.users where email='${email}'`);
  },
);
