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

rollback;

\echo 'Editorial workflow checks passed.'
