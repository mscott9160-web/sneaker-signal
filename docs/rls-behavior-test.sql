-- Behavioral RLS checks. Run after all migrations against an ISOLATED database
-- (local `npx supabase db reset` or a throwaway development project), never production.
-- Everything runs inside a transaction that is rolled back, so no rows persist.
--
--   docker exec -i supabase_db_sneaker-signal psql -U postgres -v ON_ERROR_STOP=1 \
--     < docs/rls-behavior-test.sql
--
-- Supabase grants table privileges to anon/authenticated by default and relies on RLS,
-- so a blocked write may affect zero rows instead of raising. Checks assert the outcome.
--
-- Any failed expectation raises an exception and aborts the run.

begin;

-- Fixtures (created as the table owner, bypassing RLS).
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-00000000000a', 'rls-user-a@example.test'),
  ('00000000-0000-4000-8000-00000000000b', 'rls-user-b@example.test'),
  ('00000000-0000-4000-8000-00000000000e', 'rls-editor@example.test');

insert into public.profiles (id) values
  ('00000000-0000-4000-8000-00000000000a'),
  ('00000000-0000-4000-8000-00000000000b'),
  ('00000000-0000-4000-8000-00000000000e')
on conflict (id) do nothing;
update public.profiles set role = 'editor' where id = '00000000-0000-4000-8000-00000000000e';

insert into public.brands (name, slug, supported) values ('RLS Test Brand', 'rls-test-brand', true)
on conflict (slug) do nothing;
insert into public.products (brand_id, name, slug)
select id, 'RLS Test Shoe', 'rls-test-shoe' from public.brands where slug = 'rls-test-brand';

insert into public.releases (id, product_id, region, release_at, release_timezone, status, editorial_status, last_verified_at)
select '00000000-0000-4000-8000-0000000000a1', id, 'US', now() + interval '3 days', 'America/New_York', 'confirmed', 'published', now()
from public.products where slug = 'rls-test-shoe';
insert into public.releases (id, product_id, region, release_at, release_timezone, status, editorial_status)
select '00000000-0000-4000-8000-0000000000d1', id, 'US', now() + interval '5 days', 'America/New_York', 'tentative', 'needs_review'
from public.products where slug = 'rls-test-shoe';

insert into public.saved_releases (user_id, release_id) values
  ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-0000000000a1');

-- 1. Anonymous visitors see published releases only and cannot write.
set local role anon;
set local request.jwt.claim.sub = '';
do $$
declare
  affected integer;
  catalog_table text;
begin
  -- Every catalog table must be readable without error, even when it has no visible rows.
  foreach catalog_table in array array['brands', 'products', 'releases', 'sources', 'release_sources',
    'retailers', 'retailer_launches', 'price_observations', 'articles'] loop
    execute format('select count(*) from public.%I', catalog_table);
  end loop;
  if not exists (select 1 from public.releases where id = '00000000-0000-4000-8000-0000000000a1') then
    raise exception 'anon cannot read a published release';
  end if;
  if exists (select 1 from public.releases where id = '00000000-0000-4000-8000-0000000000d1') then
    raise exception 'anon can read an unpublished (needs_review) release';
  end if;
  begin
    update public.releases set retail_price = 1 where id = '00000000-0000-4000-8000-0000000000a1';
    get diagnostics affected = row_count;
    if affected <> 0 then
      raise exception 'anon was allowed to update a release';
    end if;
  exception when insufficient_privilege then null;
  end;
  begin
    if exists (select 1 from public.saved_releases) then
      raise exception 'anon was allowed to read saved_releases';
    end if;
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. Signed-in user A is isolated from user B.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
do $$
declare
  affected integer;
begin
  if exists (select 1 from public.saved_releases where user_id = '00000000-0000-4000-8000-00000000000b') then
    raise exception 'user A can read user B saved releases';
  end if;
  if exists (select 1 from public.notification_preferences where user_id <> '00000000-0000-4000-8000-00000000000a') then
    raise exception 'user A can read another user''s notification preferences';
  end if;

  insert into public.saved_releases (user_id, release_id)
  values ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1');

  begin
    insert into public.saved_releases (user_id, release_id)
    values ('00000000-0000-4000-8000-00000000000b', '00000000-0000-4000-8000-0000000000a1');
    raise exception 'user A inserted a save on behalf of user B';
  exception when insufficient_privilege or unique_violation then null;
  end;

  delete from public.saved_releases where user_id = '00000000-0000-4000-8000-00000000000b';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'user A deleted user B saved releases';
  end if;

  update public.notification_preferences set email_enabled = false
  where user_id = '00000000-0000-4000-8000-00000000000b';
  get diagnostics affected = row_count;
  if affected <> 0 then
    raise exception 'user A updated user B notification preferences';
  end if;

  if public.is_editor() then
    raise exception 'regular user is treated as an editor';
  end if;
end $$;
reset role;

-- 3. User B's data survived user A's attempts.
do $$
begin
  if not exists (select 1 from public.saved_releases where user_id = '00000000-0000-4000-8000-00000000000b') then
    raise exception 'user B saved release was removed by another user';
  end if;
end $$;

-- 4. Editors are recognised by the role helper.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000e';
do $$
begin
  if not public.is_editor() then
    raise exception 'editor role is not recognised';
  end if;
end $$;
reset role;

-- 5. A user cannot promote themselves to editor through the API.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
do $$
begin
  begin
    update public.profiles set role = 'editor' where id = '00000000-0000-4000-8000-00000000000a';
  exception when insufficient_privilege or check_violation then null;
  end;
end $$;
reset role;
do $$
begin
  if (select role from public.profiles where id = '00000000-0000-4000-8000-00000000000a') <> 'user' then
    raise exception 'user escalated their own role to editor';
  end if;
end $$;

-- 6. Reminder candidate data is readable by the service role only.
set local role service_role;
do $$
begin
  if not exists (select 1 from public.saved_releases) then
    raise exception 'service_role cannot read saved releases for reminders';
  end if;
end $$;
reset role;

-- 7. Claim leases: one live claim per reminder, reclaimable after expiry, bounded attempts.
set local role service_role;
do $$
declare
  claimed integer;
  attempt integer;
begin
  for attempt in 1..4 loop
    select count(*) into claimed from public.claim_release_reminder_delivery(
      '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 24,
      now(), now() + interval '10 minutes');
    if attempt <= 3 and claimed <> 1 then
      raise exception 'claim attempt % should have succeeded', attempt;
    elsif attempt = 4 and claimed <> 0 then
      raise exception 'claim exceeded max_attempts';
    end if;

    select count(*) into claimed from public.claim_release_reminder_delivery(
      '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 24,
      now(), now() + interval '10 minutes');
    if claimed <> 0 then
      raise exception 'a leased reminder was claimed twice';
    end if;

    update public.release_reminder_deliveries set lease_until = now() - interval '1 minute'
    where user_id = '00000000-0000-4000-8000-00000000000a';
  end loop;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
do $$
begin
  perform public.claim_release_reminder_delivery(
    '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 1,
    now(), now() + interval '10 minutes');
  raise exception 'a signed-in user claimed a reminder delivery';
exception when insufficient_privilege then null;
end $$;
reset role;

-- 8. A sent reminder is not sent again, but a rescheduled release gets a new one.
set local role service_role;
do $$
declare claimed integer;
begin
  update public.release_reminder_deliveries set status = 'sent', attempt_count = 1
  where user_id = '00000000-0000-4000-8000-00000000000a' and reminder_hours = 24;
  select count(*) into claimed from public.claim_release_reminder_delivery(
    '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 24,
    now(), now() + interval '10 minutes');
  if claimed <> 0 then
    raise exception 'a sent reminder was claimed again';
  end if;
  select count(*) into claimed from public.claim_release_reminder_delivery(
    '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 24,
    now() + interval '30 minutes', now() + interval '10 minutes');
  if claimed <> 0 then
    raise exception 'a small time correction sent the reminder again';
  end if;
  select count(*) into claimed from public.claim_release_reminder_delivery(
    '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-0000000000a1', 24,
    now() + interval '2 days', now() + interval '10 minutes');
  if claimed <> 1 then
    raise exception 'a rescheduled release did not get a new reminder';
  end if;
end $$;
reset role;

-- 9. Only the reminders the settings page offers can be stored.
do $$
begin
  begin
    update public.notification_preferences set reminder_hours = '{24,1,5}'
    where user_id = '00000000-0000-4000-8000-00000000000a';
    raise exception 'an unsupported reminder hour was stored';
  exception when check_violation then null;
  end;
end $$;

-- 10. Deletion records: only the delete-account function's service role can write them.
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
do $$
begin
  begin
    perform public.start_account_deletion('00000000-0000-4000-8000-00000000000a');
    raise exception 'a signed-in user recorded an account deletion';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from private.account_deletions;
    raise exception 'a signed-in user read the deletion records';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role anon;
do $$
begin
  perform public.finish_account_deletion(gen_random_uuid());
  raise exception 'a visitor finished an account deletion';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role service_role;
do $$
declare v_id uuid;
begin
  v_id := public.start_account_deletion('00000000-0000-4000-8000-0000000000ff');
  perform public.finish_account_deletion(v_id);
end $$;
reset role;
do $$
begin
  if (select status from private.account_deletions
      where user_id = '00000000-0000-4000-8000-0000000000ff') <> 'done' then
    raise exception 'a finished deletion is not marked done';
  end if;
end $$;

-- 11. Cleanup keeps a finished deletion even if it was never marked done, and honours 90 days.
do $$
begin
  insert into private.account_deletions (user_id, requested_at, status, done_at) values
    ('00000000-0000-4000-8000-0000000000f1', now() - interval '2 hours', 'pending', null),
    ('00000000-0000-4000-8000-0000000000f2', now() - interval '100 days', 'done', now() - interval '100 days'),
    ('00000000-0000-4000-8000-00000000000a', now() - interval '2 days', 'pending', null);
  perform private.prune_account_deletions();
  if (select status from private.account_deletions
      where user_id = '00000000-0000-4000-8000-0000000000f1') is distinct from 'done' then
    raise exception 'a deleted account left pending was not kept as done';
  end if;
  if exists (select 1 from private.account_deletions
      where user_id in ('00000000-0000-4000-8000-0000000000f2', '00000000-0000-4000-8000-00000000000a')) then
    raise exception 'cleanup kept a record past 90 days, or a failed deletion';
  end if;
end $$;

-- 12. Email is opt-in: off by default, a yes is recorded by the database, and the unsubscribe
--     link works without signing in.
reset role;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000c1', 'optin@example.test');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000c1';
do $$
declare v record;
begin
  -- A new account gets a row automatically. Then the browser tries to forge the evidence columns.
  select * into v from public.notification_preferences where user_id = '00000000-0000-4000-8000-0000000000c1';
  if v.email_enabled or v.digest_enabled or v.email_consent_at is not null then
    raise exception 'a new account has email on, or a yes it never gave';
  end if;
  update public.notification_preferences
  set email_consent_at = now() - interval '1 year', unsubscribe_token = '00000000-0000-4000-8000-000000000123'
  where user_id = '00000000-0000-4000-8000-0000000000c1';
  select * into v from public.notification_preferences where user_id = '00000000-0000-4000-8000-0000000000c1';
  if v.email_consent_at is not null or v.unsubscribe_token = '00000000-0000-4000-8000-000000000123' then
    raise exception 'a visitor set their own consent time or unsubscribe token';
  end if;
  update public.notification_preferences set email_enabled = true
  where user_id = '00000000-0000-4000-8000-0000000000c1';
  select * into v from public.notification_preferences where user_id = '00000000-0000-4000-8000-0000000000c1';
  if v.email_consent_at is null or v.email_consent_at < now() - interval '1 minute' then
    raise exception 'saying yes did not record the consent time';
  end if;
end $$;
reset role;
create temporary table optin_token on commit drop as
  select unsubscribe_token from public.notification_preferences
  where user_id = '00000000-0000-4000-8000-0000000000c1';
grant select on optin_token to anon, authenticated;
set local role anon;
do $$
begin
  if public.unsubscribe_by_token(gen_random_uuid()) then
    raise exception 'an unknown unsubscribe link reported success';
  end if;
  if not public.unsubscribe_by_token((select unsubscribe_token from optin_token)) then
    raise exception 'a real unsubscribe link did not work without signing in';
  end if;
end $$;
reset role;
do $$
declare v record;
begin
  select * into v from public.notification_preferences where user_id = '00000000-0000-4000-8000-0000000000c1';
  if v.email_enabled or v.unsubscribed_at is null then
    raise exception 'unsubscribing did not turn email off and record when';
  end if;
end $$;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-0000000000c1';
update public.notification_preferences set email_enabled = true
where user_id = '00000000-0000-4000-8000-0000000000c1';
reset role;
do $$
begin
  if (select unsubscribed_at from public.notification_preferences
      where user_id = '00000000-0000-4000-8000-0000000000c1') is not null then
    raise exception 'turning email back on kept the old unsubscribe marker';
  end if;
  if (select unsubscribe_token from public.notification_preferences
      where user_id = '00000000-0000-4000-8000-0000000000c1') = (select unsubscribe_token from optin_token) then
    raise exception 'a new yes kept the old unsubscribe link, so an old email could undo it';
  end if;
end $$;

-- 13. Editors' private notes, internal labels, and author IDs are never readable by visitors.
reset role;
insert into public.sources (id, source_type, publisher, url, reliability_tier, raw_reference)
values ('00000000-0000-4000-8000-0000000000b7', 'brand', 'Notes Test Brand', 'https://example.com/notes', 1, 'internal-label');
insert into public.release_sources (release_id, source_id, field_coverage, verification_status, editor_notes)
values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000b7', '{product}', 'verified', 'Private: called the store');
set local role anon;
set local request.jwt.claim.sub = '';
do $$
begin
  if not exists (select 1 from public.release_sources where source_id = '00000000-0000-4000-8000-0000000000b7') then
    raise exception 'visitors can no longer see a verified source on a published release';
  end if;
  begin
    perform editor_notes from public.release_sources limit 1;
    raise exception 'visitors can read editors'' private notes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform raw_reference from public.sources limit 1;
    raise exception 'visitors can read internal source labels';
  exception when insufficient_privilege then null;
  end;
  begin
    perform author_id from public.articles limit 1;
    raise exception 'visitors can read article author account IDs';
  exception when insufficient_privilege then null;
  end;
  begin
    perform * from public.editor_source_notes(array['00000000-0000-4000-8000-0000000000a1'::uuid]);
    raise exception 'visitors can call the editor notes function';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000a';
do $$
begin
  begin
    perform editor_notes from public.release_sources limit 1;
    raise exception 'signed-in visitors can read editors'' private notes';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.editor_source_notes(array['00000000-0000-4000-8000-0000000000a1'::uuid])) then
    raise exception 'a signed-in visitor got editor notes from the function';
  end if;
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-00000000000e';
do $$
begin
  if (select editor_notes from public.editor_source_notes(array['00000000-0000-4000-8000-0000000000a1'::uuid])
      where source_id = '00000000-0000-4000-8000-0000000000b7') is distinct from 'Private: called the store' then
    raise exception 'an editor cannot load their notes';
  end if;
end $$;
reset role;

rollback;

\echo 'RLS behavior checks passed.'
