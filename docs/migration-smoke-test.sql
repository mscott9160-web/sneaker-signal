-- Run after `npx supabase db reset` against the local Supabase database.
-- This is intentionally read-only and verifies the SS-001/SS-002 foundation.

do $$
declare
  missing text;
begin
  select string_agg(c.relname, ', ') into missing from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and not c.relrowsecurity;
  if missing is not null then
    raise exception 'RLS is disabled on: %', missing;
  end if;

  select string_agg(name, ', ') into missing from unnest(array[
    'releases_upcoming_idx', 'releases_product_idx', 'retailer_launches_release_idx',
    'release_sources_source_idx', 'articles_published_idx', 'release_reminder_deliveries_pending_idx',
    'release_reminder_deliveries_user_idx', 'release_reminder_deliveries_retry_idx']) name
  where to_regclass('public.' || name) is null;
  if missing is not null then
    raise exception 'indexes are missing: %', missing;
  end if;

  if not exists (select 1 from pg_trigger where tgrelid = 'auth.users'::regclass
    and tgname = 'on_auth_user_created' and tgenabled <> 'D') then
    raise exception 'new-user trigger is missing or disabled';
  end if;

  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
    and proname in ('editor_save_release', 'editor_attach_source', 'editor_set_retailer_launch',
      'editor_remove_retailer_launch', 'editor_review_source', 'editor_publish_release',
      'editor_archive_release')) <> 7 then
    raise exception 'editorial workflow functions are missing or duplicated';
  end if;

  select string_agg(proname, ', ') into missing from pg_proc
  where pronamespace = 'public'::regnamespace and proname like 'editor\_%'
    and has_function_privilege('anon', oid, 'execute');
  if missing is not null then
    raise exception 'anon can execute: %', missing;
  end if;

  select string_agg(distinct api_role || ' on ' || tbl, ', ') into missing
  from unnest(array['anon', 'authenticated']) api_role,
    unnest(array['brands', 'products', 'releases', 'sources', 'release_sources', 'retailers',
      'retailer_launches', 'price_observations', 'editorial_changes']) tbl
  where has_table_privilege(api_role, 'public.' || tbl, 'insert, update, delete, truncate');
  if missing is not null then
    raise exception 'direct catalog writes are still granted to: %', missing;
  end if;

  if exists (select 1 from public.releases r join public.products p on p.id = r.product_id
    where r.editorial_status = 'published' and p.slug in ('air-max-95-og-neon',
      'samba-og-wales-bonner-cream', '990v6-made-in-usa-vintage-grey', 'progrid-omni-9-silver-green')) then
    raise exception 'prototype seed releases are still published';
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'app_role'
  ) then
    raise exception 'public.app_role is missing';
  end if;

  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'is_editor') then
    raise exception 'profiles.is_editor still exists';
  end if;

  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and column_name = 'role') then
    raise exception 'profiles.role is missing';
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'releases' and policyname = 'Editors can manage releases') then
    raise exception 'editor release policy is missing';
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'articles' and policyname = 'Editors can manage articles') then
    raise exception 'editor article policy is missing';
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'releases' and policyname = 'Public can read published releases') then
    raise exception 'public release-read policy is missing';
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'saved_releases' and policyname = 'Users can manage own saved releases') then
    raise exception 'saved-release ownership policy is missing';
  end if;
end;
$$;