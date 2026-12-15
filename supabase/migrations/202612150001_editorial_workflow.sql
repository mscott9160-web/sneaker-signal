-- Protected editorial workflow (backlog SS-002, smallest path).
--
--   save (create or correct) -> attach source / retailer -> review -> publish -> archive
--
-- Editors change catalog data only through these functions. They are SECURITY DEFINER because
-- direct table writes are revoked below; otherwise an editor could skip the publishing rules
-- and the audit row. Each one calls private.require_editor() first, so EXECUTE for
-- authenticated does not grant access by itself.

create schema if not exists private;
revoke all on schema private from public;

-- Fails closed: is_editor() is NULL when the caller has no profile row.
create function private.require_editor()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if public.is_editor() is distinct from true then
    raise exception 'Only editors can manage releases.' using errcode = '42501';
  end if;
end;
$$;

create function private.require_https_url(p_label text, p_url text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  -- Plain host names only: no credentials, so https://nike.com@evil.example is rejected.
  if p_url is null or p_url !~* '^https://[a-z0-9-]+(\.[a-z0-9-]+)+(:[0-9]+)?([/?#]\S*)?$' then
    raise exception '% must be a valid https:// address.', p_label using errcode = '22023';
  end if;
end;
$$;

create function private.release_snapshot(p_release_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'release', to_jsonb(r),
    'product', to_jsonb(p),
    'sources', coalesce((
      select jsonb_agg(to_jsonb(rs) || jsonb_build_object(
        'source_type', s.source_type, 'publisher', s.publisher, 'url', s.url,
        'reliability_tier', s.reliability_tier) order by rs.source_id)
      from public.release_sources rs join public.sources s on s.id = rs.source_id
      where rs.release_id = r.id), '[]'::jsonb),
    'retailer_launches', coalesce((
      select jsonb_agg(to_jsonb(l) order by l.id)
      from public.retailer_launches l where l.release_id = r.id), '[]'::jsonb)
  )
  from public.releases r join public.products p on p.id = r.product_id
  where r.id = p_release_id;
$$;

-- Locks the release for the rest of the transaction and returns its state before the change.
create function private.lock_release(p_release_id uuid)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.releases where id = p_release_id for update;
  if not found then
    raise exception 'Release not found.' using errcode = 'P0002';
  end if;
  return private.release_snapshot(p_release_id);
end;
$$;

create function private.record_release_change(
  p_release_id uuid, p_action text, p_before jsonb, p_reason text
)
returns void
language sql
set search_path = ''
as $$
  insert into public.editorial_changes (table_name, record_id, editor_id, changed_fields, reason)
  values ('releases', p_release_id, auth.uid(),
    jsonb_build_object('action', p_action, 'before', p_before,
      'after', private.release_snapshot(p_release_id)),
    nullif(btrim(p_reason), ''));
$$;

-- Earlier verification does not cover changed facts, so any factual change needs a new review.
create function private.reopen_review(p_release_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.release_sources set verification_status = 'pending' where release_id = p_release_id;
  update public.releases
  set editorial_status = 'needs_review', last_verified_at = null, updated_at = now()
  where id = p_release_id;
$$;

-- Returns NULL when the release meets the rules in docs/production-readiness.md, otherwise a
-- sentence the editor can act on. Source type and tier must both qualify, so an AI or community
-- source never counts, whatever tier it carries.
create function private.release_publish_problem(p_release_id uuid)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  r public.releases;
  v_launch_confirmed boolean;
  v_max_tier integer;
  v_field text;
begin
  select * into r from public.releases where id = p_release_id;
  v_launch_confirmed := r.status in ('confirmed', 'restock');
  -- Editorial reporting (tier 4) can support a tentative release but never confirm one.
  v_max_tier := case when v_launch_confirmed then 3 else 4 end;

  if r.last_verified_at is null or not exists (
    select 1 from public.release_sources rs join public.sources s on s.id = rs.source_id
    where rs.release_id = r.id and rs.verification_status = 'verified'
      and s.source_type not in ('community', 'ai_assist') and s.reliability_tier <= v_max_tier
  ) then
    return case when v_launch_confirmed
      then 'A confirmed release needs a verified brand, retailer, or licensed feed source.'
      else 'Add and verify a source that is not AI-assisted or community-supplied.' end;
  end if;

  if v_launch_confirmed then
    if r.release_at is null then return 'A confirmed release needs a launch date and time.'; end if;
    if r.retail_price is null then return 'A confirmed release needs a retail price.'; end if;
    if not exists (select 1 from public.retailer_launches where release_id = r.id) then
      return 'A confirmed release needs at least one official retailer link.';
    end if;
  end if;

  foreach v_field in array array['release_at', 'retail_price'] loop
    if to_jsonb(r) ->> v_field is not null and not exists (
      select 1 from public.release_sources rs join public.sources s on s.id = rs.source_id
      where rs.release_id = r.id and rs.verification_status = 'verified'
        and s.source_type not in ('community', 'ai_assist') and s.reliability_tier <= v_max_tier
        and v_field = any (rs.field_coverage)
    ) then
      return format('No verified source covers %s.', v_field);
    end if;
  end loop;

  return null;
end;
$$;

-- Creates a draft (p_release_id null) or corrects an existing release. Omitted keys keep their
-- value and a JSON null clears it. Correcting a published release withdraws it until re-reviewed.
create function public.editor_save_release(
  p_fields jsonb, p_release_id uuid default null, p_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_release_id;
  v_before jsonb;
  v_unknown text;
  r public.releases;
  p public.products;
begin
  perform private.require_editor();

  if p_fields is null or jsonb_typeof(p_fields) <> 'object' then
    raise exception 'Release fields must be a JSON object.' using errcode = '22023';
  end if;
  select string_agg(key, ', ') into v_unknown from jsonb_object_keys(p_fields) key
  where key not in ('brand_slug', 'product_name', 'colorway', 'style_code', 'image_url',
    'release_at', 'release_timezone', 'retail_price', 'launch_type', 'status');
  if v_unknown is not null then
    raise exception 'Unknown release fields: %.', v_unknown using errcode = '22023';
  end if;

  if v_id is not null then
    if nullif(btrim(p_reason), '') is null then
      raise exception 'Give a reason for the correction.' using errcode = '22023';
    end if;
    v_before := private.lock_release(v_id);
    select * into r from public.releases where id = v_id;
    select * into p from public.products where id = r.product_id;
    if p_fields ?| array['brand_slug', 'product_name', 'colorway', 'style_code', 'image_url']
      and exists (select 1 from public.releases where product_id = p.id and id <> v_id) then
      raise exception 'Another release uses this product, so its details cannot be changed here.'
        using errcode = '22023';
    end if;
  else
    r.release_timezone := 'America/New_York';
    r.status := 'tentative';
    r.launch_type := 'unknown';
  end if;

  if p_fields ? 'brand_slug' or v_id is null then
    select id into p.brand_id from public.brands
    where slug = p_fields ->> 'brand_slug' and supported;
    if p.brand_id is null then
      raise exception 'Choose a supported brand.' using errcode = '22023';
    end if;
  end if;
  if p_fields ? 'product_name' then p.name := btrim(p_fields ->> 'product_name'); end if;
  if p_fields ? 'colorway' then p.colorway := nullif(btrim(p_fields ->> 'colorway'), ''); end if;
  if p_fields ? 'style_code' then
    p.style_code := nullif(btrim(p_fields ->> 'style_code'), '');
  end if;
  if p_fields ? 'image_url' then p.image_url := nullif(btrim(p_fields ->> 'image_url'), ''); end if;
  if p_fields ? 'release_at' then r.release_at := (p_fields ->> 'release_at')::timestamptz; end if;
  if p_fields ? 'release_timezone' then
    r.release_timezone := p_fields ->> 'release_timezone';
  end if;
  if p_fields ? 'retail_price' then
    r.retail_price := (p_fields ->> 'retail_price')::numeric;
  end if;
  if p_fields ? 'launch_type' then
    r.launch_type := (p_fields ->> 'launch_type')::public.launch_type;
  end if;
  if p_fields ? 'status' then r.status := (p_fields ->> 'status')::public.release_status; end if;

  if nullif(p.name, '') is null then
    raise exception 'Product name is required.' using errcode = '22023';
  end if;
  if r.retail_price <= 0 then
    raise exception 'Retail price must be greater than zero.' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = r.release_timezone) then
    raise exception 'Unknown release timezone.' using errcode = '22023';
  end if;
  if p.image_url is not null then
    perform private.require_https_url('Image URL', p.image_url);
  end if;

  if v_id is null then
    insert into public.products (brand_id, name, slug, style_code, colorway, image_url)
    values (p.brand_id, p.name,
      btrim(regexp_replace(
        lower(p.name || '-' || coalesce(p.colorway, '')), '[^a-z0-9]+', '-', 'g'), '-')
        || '-' || left(gen_random_uuid()::text, 8),
      p.style_code, p.colorway, p.image_url)
    returning id into r.product_id;
    insert into public.releases (product_id, release_at, release_timezone, retail_price,
      launch_type, status, editorial_status)
    values (r.product_id, r.release_at, r.release_timezone, r.retail_price,
      r.launch_type, r.status, 'needs_review')
    returning id into v_id;
  else
    update public.products set brand_id = p.brand_id, name = p.name, style_code = p.style_code,
      colorway = p.colorway, image_url = p.image_url, updated_at = now()
    where id = p.id;
    update public.releases set release_at = r.release_at, release_timezone = r.release_timezone,
      retail_price = r.retail_price, launch_type = r.launch_type, status = r.status
    where id = v_id;
    update public.retailer_launches set launch_at = r.release_at, launch_type = r.launch_type,
      availability_status = r.status
    where release_id = v_id;
    perform private.reopen_review(v_id);
  end if;

  perform private.record_release_change(
    v_id, case when v_before is null then 'create' else 'correct' end, v_before, p_reason);
  return v_id;
end;
$$;

-- Attaches a source as pending. The tier follows from the source type and is not caller-supplied.
create function public.editor_attach_source(
  p_release_id uuid, p_source_type public.source_type, p_publisher text, p_url text,
  p_field_coverage text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_source_id uuid;
begin
  perform private.require_editor();
  v_before := private.lock_release(p_release_id);
  if v_before #>> '{release,editorial_status}' = 'archived' then
    raise exception 'Correct the archived release before adding sources.' using errcode = '22023';
  end if;
  if p_source_type is null or nullif(btrim(p_publisher), '') is null then
    raise exception 'Source type and publisher are required.' using errcode = '22023';
  end if;
  perform private.require_https_url('Source URL', p_url);
  if coalesce(cardinality(p_field_coverage), 0) = 0 or not p_field_coverage <@ array[
    'release_at', 'release_timezone', 'retail_price', 'launch_type', 'status', 'product'] then
    raise exception 'List the release fields this source supports.' using errcode = '22023';
  end if;

  insert into public.sources (source_type, publisher, url, reliability_tier)
  values (p_source_type, btrim(p_publisher), p_url, case p_source_type
    when 'brand' then 1 when 'retailer' then 2 when 'licensed_feed' then 3
    when 'editorial' then 4 else 5 end)
  returning id into v_source_id;
  insert into public.release_sources (release_id, source_id, field_coverage, verification_status)
  values (p_release_id, v_source_id, p_field_coverage, 'pending');

  perform private.record_release_change(p_release_id, 'attach_source', v_before, null);
  return v_source_id;
end;
$$;

-- Adds or replaces the official launch link for a known retailer. Links are commercial claims,
-- so this also reopens review.
create function public.editor_set_retailer_launch(
  p_release_id uuid, p_retailer_id uuid, p_launch_url text, p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform private.require_editor();
  v_before := private.lock_release(p_release_id);
  if v_before #>> '{release,editorial_status}' = 'archived' then
    raise exception 'Correct the archived release before adding retailers.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.retailers where id = p_retailer_id) then
    raise exception 'Choose an approved retailer.' using errcode = '22023';
  end if;
  perform private.require_https_url('Retailer link', p_launch_url);

  insert into public.retailer_launches (release_id, retailer_id, launch_url, launch_at,
    launch_type, availability_status, last_checked_at)
  select r.id, p_retailer_id, p_launch_url, r.release_at, r.launch_type, r.status, now()
  from public.releases r where r.id = p_release_id
  on conflict (release_id, retailer_id) do update set
    launch_url = excluded.launch_url, launch_at = excluded.launch_at,
    launch_type = excluded.launch_type, availability_status = excluded.availability_status,
    last_checked_at = excluded.last_checked_at;
  perform private.reopen_review(p_release_id);

  perform private.record_release_change(p_release_id, 'set_retailer_launch', v_before, p_reason);
end;
$$;

-- Records a human decision on one source. Returns NULL once the release is ready to publish,
-- otherwise what is still missing. Rejecting the last qualifying source withdraws the release.
create function public.editor_review_source(
  p_release_id uuid, p_source_id uuid, p_verified boolean, p_notes text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_problem text;
begin
  perform private.require_editor();
  v_before := private.lock_release(p_release_id);
  if v_before #>> '{release,editorial_status}' = 'archived' then
    raise exception 'Correct the archived release before reviewing it.' using errcode = '22023';
  end if;
  if p_verified is null or nullif(btrim(p_notes), '') is null then
    raise exception 'Record a decision and what you checked.' using errcode = '22023';
  end if;

  update public.release_sources
  set verification_status = case when p_verified then 'verified' else 'rejected' end,
      editor_notes = btrim(p_notes)
  where release_id = p_release_id and source_id = p_source_id;
  if not found then
    raise exception 'That source is not attached to this release.' using errcode = 'P0002';
  end if;
  if p_verified then
    update public.releases set last_verified_at = now() where id = p_release_id;
  end if;

  v_problem := private.release_publish_problem(p_release_id);
  update public.releases set updated_at = now(), editorial_status = case
    when v_problem is not null then 'needs_review'::public.editorial_status
    when editorial_status = 'published' then editorial_status
    else 'approved'::public.editorial_status end
  where id = p_release_id;

  perform private.record_release_change(
    p_release_id, case when p_verified then 'verify_source' else 'reject_source' end,
    v_before, p_notes);
  return v_problem;
end;
$$;

create function public.editor_publish_release(p_release_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_problem text;
begin
  perform private.require_editor();
  v_before := private.lock_release(p_release_id);
  if v_before #>> '{release,editorial_status}' <> 'approved' then
    raise exception 'Only a reviewed and approved release can be published.' using errcode = '22023';
  end if;
  v_problem := private.release_publish_problem(p_release_id);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;

  update public.releases set editorial_status = 'published',
    published_at = coalesce(published_at, now()), updated_at = now()
  where id = p_release_id;
  perform private.record_release_change(p_release_id, 'publish', v_before, p_reason);
end;
$$;

create function public.editor_archive_release(p_release_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform private.require_editor();
  if nullif(btrim(p_reason), '') is null then
    raise exception 'Give a reason for archiving.' using errcode = '22023';
  end if;
  v_before := private.lock_release(p_release_id);
  update public.releases set editorial_status = 'archived', updated_at = now()
  where id = p_release_id;
  perform private.record_release_change(p_release_id, 'archive', v_before, p_reason);
end;
$$;

revoke execute on all functions in schema private from public;
revoke execute on function
  public.editor_save_release(jsonb, uuid, text),
  public.editor_attach_source(uuid, public.source_type, text, text, text[]),
  public.editor_set_retailer_launch(uuid, uuid, text, text),
  public.editor_review_source(uuid, uuid, boolean, text),
  public.editor_publish_release(uuid, text),
  public.editor_archive_release(uuid, text)
from public, anon;
grant execute on function
  public.editor_save_release(jsonb, uuid, text),
  public.editor_attach_source(uuid, public.source_type, text, text, text[]),
  public.editor_set_retailer_launch(uuid, uuid, text, text),
  public.editor_review_source(uuid, uuid, boolean, text),
  public.editor_publish_release(uuid, text),
  public.editor_archive_release(uuid, text)
to authenticated;

-- Supabase grants every privilege on new tables to API roles. Catalog and audit tables become
-- read-only for them; RLS still decides which rows are visible.
revoke insert, update, delete, truncate, references, trigger on table
  public.brands, public.products, public.releases, public.sources, public.release_sources,
  public.retailers, public.retailer_launches, public.price_observations, public.editorial_changes
from anon, authenticated;
revoke all on table public.editorial_changes, public.profiles, public.saved_releases,
  public.notification_preferences from anon;
revoke insert, update, delete, truncate, references, trigger on table public.articles from anon;
-- TRUNCATE is not subject to RLS.
revoke truncate, references, trigger on table public.articles, public.profiles,
  public.saved_releases, public.notification_preferences from authenticated;
grant select on table public.editorial_changes to authenticated;
