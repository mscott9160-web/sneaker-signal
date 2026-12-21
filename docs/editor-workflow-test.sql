-- Editorial workflow checks (SS-002). Run after all migrations against an ISOLATED local
-- database, never production. Everything rolls back, so no rows persist.
--
--   docker exec -i supabase_db_sneaker-signal psql -U postgres -v ON_ERROR_STOP=1 \
--     < docs/editor-workflow-test.sql

begin;

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'workflow-user@example.test'),
  ('00000000-0000-4000-8000-00000000000c', 'workflow-no-profile@example.test'),
  ('00000000-0000-4000-8000-00000000000e', 'workflow-editor@example.test');
update public.profiles set role = 'editor' where id = '00000000-0000-4000-8000-00000000000e';
delete from public.profiles where id = '00000000-0000-4000-8000-00000000000c';

-- Runs a statement that must fail with the expected SQLSTATE and message fragment.
create function pg_temp.expect_error(p_sql text, p_state text, p_message text default '')
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_state and position(p_message in sqlerrm) > 0 then return; end if;
    raise exception 'expected % "%", got % "%" from: %', p_state, p_message, sqlstate, sqlerrm, p_sql;
  end;
  raise exception 'expected % "%", but this succeeded: %', p_state, p_message, p_sql;
end;
$$;

create temporary table ctx (release_id uuid, source_id uuid, ai_source_id uuid, retailer_id uuid);
insert into ctx (retailer_id) select id from public.retailers where name = 'Nike';
grant select, update on ctx to anon, authenticated;

-- 1. Editor: create, attach a Tier 1 source and an official link.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000e';

update ctx set release_id = public.editor_save_release(jsonb_build_object(
  'brand_slug', 'nike', 'product_name', 'Workflow Test Shoe', 'colorway', 'Test / Grey',
  'release_at', now() + interval '10 days', 'retail_price', 185,
  'launch_type', 'online', 'status', 'confirmed'));

do $$
declare
  c ctx;
  problem text;
begin
  select * into c from ctx;
  perform pg_temp.expect_error(format('select public.editor_publish_release(%L)', c.release_id),
    '22023', 'reviewed and approved');

  perform pg_temp.expect_error(format(
    'select public.editor_set_retailer_launch(%L, %L, %L)', c.release_id, c.retailer_id,
    'https://nike.com@evil.example/x'), '22023', 'https://');
  perform pg_temp.expect_error(format(
    'select public.editor_set_retailer_launch(%L, %L, %L)', c.release_id, c.retailer_id,
    'https://www.notnike.com/x'), '22023', 'must be on nike.com');
  perform pg_temp.expect_error(format(
    'select public.editor_set_retailer_launch(%L, %L, %L)', c.release_id, c.retailer_id,
    'https://nike.com.evil.example/x'), '22023', 'must be on nike.com');
  perform public.editor_set_retailer_launch(c.release_id, c.retailer_id,
    'https://www.nike.com/launch/t/workflow-test');

  -- A verified AI source never makes a release publishable.
  c.ai_source_id := public.editor_attach_source(c.release_id, 'ai_assist', 'AI extraction',
    'https://example.com/ai', array['release_at', 'retail_price']);
  if (select reliability_tier from public.sources where id = c.ai_source_id) <> 5 then
    raise exception 'AI source was not stored as tier 5';
  end if;
  problem := public.editor_review_source(c.release_id, c.ai_source_id, true, 'AI only');
  if problem is null then raise exception 'AI-only release was approved'; end if;
  perform pg_temp.expect_error(format('select public.editor_publish_release(%L)', c.release_id),
    '22023', 'reviewed and approved');

  -- A brand source that does not cover the price is not enough, even next to the AI source.
  c.source_id := public.editor_attach_source(c.release_id, 'brand', 'Nike Launch',
    'https://www.nike.com/launch/date', array['release_at']);
  problem := public.editor_review_source(c.release_id, c.source_id, true, 'Checked date');
  if problem is distinct from 'No verified source covers retail_price.' then
    raise exception 'price coverage not enforced: %', problem;
  end if;

  c.source_id := public.editor_attach_source(c.release_id, 'brand', 'Nike Launch',
    'https://www.nike.com/launch/t/workflow-test', array['release_at', 'retail_price']);
  if (select editorial_status from public.releases where id = c.release_id) <> 'needs_review' then
    raise exception 'attaching a source approved the release without review';
  end if;
  update ctx set source_id = c.source_id, ai_source_id = c.ai_source_id;
end $$;
reset role;

-- 2. Nobody else can act, even on a release that only needs its final steps.
create function pg_temp.expect_denied() returns void language plpgsql as $$
declare c ctx;
begin
  select * into c from ctx;
  perform pg_temp.expect_error('select public.editor_save_release(''{}'')', '42501');
  perform pg_temp.expect_error(format(
    'select public.editor_attach_source(%L, ''brand'', ''x'', ''https://example.com'', array[''release_at''])',
    c.release_id), '42501');
  perform pg_temp.expect_error(format(
    'select public.editor_set_retailer_launch(%L, %L, ''https://example.com'')',
    c.release_id, c.retailer_id), '42501');
  perform pg_temp.expect_error(format(
    'select public.editor_remove_retailer_launch(%L, %L)', c.release_id, c.retailer_id), '42501');
  perform pg_temp.expect_error(format(
    'select public.editor_review_source(%L, %L, true, ''x'')', c.release_id, c.source_id), '42501');
  perform pg_temp.expect_error(format(
    'select public.editor_publish_release(%L)', c.release_id), '42501');
  perform pg_temp.expect_error(format(
    'select public.editor_archive_release(%L, ''x'')', c.release_id), '42501');
  perform pg_temp.expect_error('select private.require_editor()', '42501');
  if exists (select 1 from public.releases where id = c.release_id) then
    raise exception 'an unpublished release is visible to a non-editor';
  end if;
end $$;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
do $$ begin
  perform pg_temp.expect_denied();
  if exists (select 1 from public.editorial_changes) then
    raise exception 'a regular user can read the audit trail';
  end if;
end $$;
-- is_editor() is NULL for a user without a profile row; the check must still deny.
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000c';
do $$ begin perform pg_temp.expect_denied(); end $$;
reset role;
set local role anon;
set local request.jwt.claim.sub = '';
do $$ begin perform pg_temp.expect_denied(); end $$;
reset role;

-- 3. Editor finishes the review, then publishes.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000e';
do $$
declare
  c ctx;
  problem text;
begin
  select * into c from ctx;
  problem := public.editor_review_source(c.release_id, c.source_id, true, 'Matched launch page');
  if problem is not null then raise exception 'review should approve: %', problem; end if;
  if (select editorial_status from public.releases where id = c.release_id) <> 'approved' then
    raise exception 'reviewed release is not approved';
  end if;
  perform public.editor_publish_release(c.release_id, 'Launch confirmed');

  -- Editors cannot bypass the rules or rewrite history with direct writes.
  perform pg_temp.expect_error(format(
    'update public.releases set retail_price = 1 where id = %L', c.release_id), '42501');
  perform pg_temp.expect_error('delete from public.editorial_changes', '42501');
  perform pg_temp.expect_error('update public.sources set reliability_tier = 1', '42501');
end $$;
reset role;

set local role anon;
set local request.jwt.claim.sub = '';
do $$ begin
  if not exists (select 1 from public.releases r join ctx on ctx.release_id = r.id
    where r.published_at is not null and r.last_verified_at is not null) then
    raise exception 'the published release is not publicly readable';
  end if;
end $$;
reset role;

-- 4. A correction withdraws the release and needs a new review; archiving needs a reason.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000e';
do $$
declare
  c ctx;
  v_actions text[];
begin
  select * into c from ctx;
  perform pg_temp.expect_error(format(
    'select public.editor_save_release(''{"retail_price": 190}'', %L)', c.release_id),
    '22023', 'reason');
  perform public.editor_save_release('{"retail_price": 190}', c.release_id, 'Brand changed price');
  if not exists (select 1 from public.releases where id = c.release_id and retail_price = 190
    and editorial_status = 'needs_review' and last_verified_at is null and release_at is not null) then
    raise exception 'correction did not reopen review or lost other fields';
  end if;
  perform pg_temp.expect_error(format('select public.editor_publish_release(%L)', c.release_id),
    '22023', 'reviewed and approved');

  if public.editor_review_source(c.release_id, c.source_id, true, 'Rechecked price') is not null then
    raise exception 'second review should approve';
  end if;
  perform public.editor_publish_release(c.release_id);
  perform public.editor_review_source(c.release_id, c.source_id, false, 'Page withdrawn');
  if (select editorial_status from public.releases where id = c.release_id) <> 'needs_review' then
    raise exception 'rejecting the only qualifying source left the release published';
  end if;

  perform pg_temp.expect_error(format(
    'select public.editor_archive_release(%L, '' '')', c.release_id), '22023', 'reason');
  perform public.editor_archive_release(c.release_id, 'Test complete');

  -- 5. Every successful step left one attributed audit row, and refused steps left none.
  select array_agg(changed_fields ->> 'action' order by changed_fields ->> 'action') into v_actions
  from public.editorial_changes
  where record_id = c.release_id and editor_id = '00000000-0000-4000-8000-00000000000e';
  if v_actions is distinct from array['archive', 'attach_source', 'attach_source', 'attach_source',
    'correct', 'create', 'publish', 'publish', 'reject_source', 'set_retailer_launch',
    'verify_source', 'verify_source', 'verify_source', 'verify_source'] then
    raise exception 'unexpected audit trail: %', v_actions;
  end if;
  if not exists (select 1 from public.editorial_changes where record_id = c.release_id
    and reason = 'Brand changed price'
    and (changed_fields #>> '{before,release,retail_price}')::numeric = 185
    and (changed_fields #>> '{after,release,retail_price}')::numeric = 190) then
    raise exception 'audit row does not preserve the old and new price';
  end if;
end $$;
reset role;

-- 6. Deleting an editor's account keeps the change history and only removes the link to the person.
do $$
declare
  before_count integer;
begin
  select count(*) into before_count from public.editorial_changes
  where editor_id = '00000000-0000-4000-8000-00000000000e';
  if before_count = 0 then
    raise exception 'the test editor has no history to keep';
  end if;
  delete from auth.users where id = '00000000-0000-4000-8000-00000000000e';
  if exists (select 1 from public.editorial_changes
    where editor_id = '00000000-0000-4000-8000-00000000000e')
    or (select count(*) from public.editorial_changes where editor_id is null) < before_count then
    raise exception 'deleting an editor lost or kept the wrong history';
  end if;
end $$;

-- 7. A confirmed release needs a date, a price, a store link, and more than a news source.
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000f', 'rules-editor@example.test');
update public.profiles set role = 'editor' where id = '00000000-0000-4000-8000-00000000000f';
create temporary table rules (release_id uuid, good_id uuid, bad_id uuid, unread_id uuid);
grant select, insert on rules to anon, authenticated;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000f';

do $$
declare
  nike uuid := (select id from public.retailers where name = 'Nike');
  adidas uuid := (select id from public.retailers where name = 'adidas');
  complete jsonb := jsonb_build_object('brand_slug', 'nike', 'product_name', 'Rules Test Shoe',
    'release_at', now() + interval '10 days', 'retail_price', 185, 'launch_type', 'online',
    'status', 'confirmed');
  page text := 'https://www.nike.com/launch/t/rules-test';
  r uuid;
  good uuid;
  bad uuid;
  unread uuid;
  problem text;
  retailer record;
begin
  foreach problem in array array['release_at', 'retail_price', 'retailer', 'news'] loop
    r := public.editor_save_release(case when problem in ('release_at', 'retail_price')
      then complete - problem else complete end);
    if problem <> 'retailer' then
      perform public.editor_set_retailer_launch(r, nike, page);
    end if;
    good := public.editor_attach_source(r,
      (case when problem = 'news' then 'editorial' else 'brand' end)::public.source_type,
      'Rules source', page, array['release_at', 'retail_price']);
    if coalesce(public.editor_review_source(r, good, true, 'Checked'), '') not like (case problem
      when 'release_at' then '%launch date and time%' when 'retail_price' then '%retail price%'
      when 'retailer' then '%official retailer link%' else '%brand, retailer, or licensed%' end) then
      raise exception 'a confirmed release was accepted without: %', problem;
    end if;
  end loop;

  -- Every retailer accepts its own official address, and no other retailer's.
  r := public.editor_save_release(complete);
  for retailer in select id, name, official_us_url from public.retailers loop
    perform public.editor_set_retailer_launch(r, retailer.id, retailer.official_us_url);
    if retailer.id <> nike then
      perform pg_temp.expect_error(format(
        'select public.editor_set_retailer_launch(%L, %L, %L)', r, retailer.id, page),
        '22023', 'must be on');
    end if;
  end loop;

  -- Removing a wrong link reopens review, keeps history, and does not revive a rejected source.
  r := public.editor_save_release(complete);
  perform public.editor_set_retailer_launch(r, nike, page);
  perform public.editor_set_retailer_launch(r, adidas, 'https://www.adidas.com/us/wrong');
  bad := public.editor_attach_source(r, 'editorial', 'Wrong page', 'https://example.com/wrong',
    array['release_at']);
  good := public.editor_attach_source(r, 'brand', 'Nike', page, array['release_at', 'retail_price']);
  perform public.editor_review_source(r, bad, false, 'Wrong shoe');
  perform public.editor_review_source(r, good, true, 'Checked');
  perform public.editor_publish_release(r);
  perform public.editor_remove_retailer_launch(r, adidas);
  if (select editorial_status from public.releases where id = r) <> 'needs_review'
    or (select count(*) from public.retailer_launches where release_id = r) <> 1 then
    raise exception 'removing a link did not reopen review or removed the wrong link';
  end if;
  if (select verification_status from public.release_sources where source_id = bad) <> 'rejected'
    or (select verification_status from public.release_sources where source_id = good) <> 'pending'
  then
    raise exception 'reopening review changed the wrong sources';
  end if;
  if not exists (select 1 from public.editorial_changes where record_id = r
    and changed_fields ->> 'action' = 'remove_retailer_launch'
    and changed_fields #>> '{before,retailer_launches}' like '%adidas.com/us/wrong%') then
    raise exception 'the removed link is not in the history';
  end if;
  perform pg_temp.expect_error(format(
    'select public.editor_remove_retailer_launch(%L, %L)', r, adidas), 'P0002', 'not linked');

  unread := public.editor_attach_source(r, 'editorial', 'Not reviewed', 'https://example.com/new',
    array['product']);
  perform public.editor_review_source(r, good, true, 'Checked again');
  perform public.editor_publish_release(r);
  insert into rules values (r, good, bad, unread);
  if (select count(*) from public.release_sources where release_id = r) <> 3 then
    raise exception 'an editor cannot see every source';
  end if;
end $$;
reset role;

-- Visitors see only the verified source, in both tables.
set local role anon;
set local request.jwt.claim.sub = '';
do $$
declare v rules;
begin
  select * into v from rules;
  if (select array_agg(source_id) from public.release_sources where release_id = v.release_id)
      is distinct from array[v.good_id]
    or (select array_agg(id) from public.sources where id in (v.good_id, v.bad_id, v.unread_id))
      is distinct from array[v.good_id] then
    raise exception 'a visitor can see a source that no editor verified';
  end if;
end $$;
reset role;

-- 8. A launch day without an announced time is stored as midnight where the release launches.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000f';
do $$
declare
  r uuid;
  v public.releases;
begin
  r := public.editor_save_release(jsonb_build_object(
    'brand_slug', 'nike', 'product_name', 'No Time Shoe', 'release_at', '2027-03-07T18:45:00Z',
    'release_timezone', 'America/Los_Angeles', 'retail_price', 120, 'launch_time_known', false));
  select * into v from public.releases where id = r;
  if v.launch_time_known or v.release_at <> '2027-03-07T08:00:00Z'::timestamptz then
    raise exception 'an unannounced time was not kept as the launch day: % %',
      v.launch_time_known, v.release_at;
  end if;
  -- Announcing the time later keeps the time the editor gives.
  perform public.editor_save_release(jsonb_build_object(
    'launch_time_known', true, 'release_at', '2027-03-07T18:00:00Z'), r, 'Time announced');
  select * into v from public.releases where id = r;
  if not v.launch_time_known or v.release_at <> '2027-03-07T18:00:00Z'::timestamptz then
    raise exception 'an announced time was not saved: % %', v.launch_time_known, v.release_at;
  end if;
  -- A release saved without the field keeps an announced time.
  r := public.editor_save_release(jsonb_build_object(
    'brand_slug', 'nike', 'product_name', 'Timed Shoe', 'release_at', '2027-03-07T15:00:00Z'));
  if not (select launch_time_known from public.releases where id = r) then
    raise exception 'a new release should have an announced time by default';
  end if;
end $$;
reset role;

rollback;

\echo 'Editorial workflow checks passed.'
