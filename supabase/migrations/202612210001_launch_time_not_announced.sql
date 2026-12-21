-- Some brands announce a launch day before its time. Editors can now say so, and the site shows
-- "time not announced" instead of a made-up midnight. Changing this flag is a commercial
-- correction, so it reopens review like any other.
alter table public.releases add column launch_time_known boolean not null default true;

-- Same as 202612150001, plus the launch_time_known field.
create or replace function public.editor_save_release(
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
    'release_at', 'release_timezone', 'retail_price', 'launch_type', 'status', 'launch_time_known');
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
    r.launch_time_known := true;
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
  if p_fields ? 'launch_time_known' then
    r.launch_time_known := coalesce((p_fields ->> 'launch_time_known')::boolean, true);
  end if;

  if nullif(p.name, '') is null then
    raise exception 'Product name is required.' using errcode = '22023';
  end if;
  if r.retail_price <= 0 then
    raise exception 'Retail price must be greater than zero.' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = r.release_timezone) then
    raise exception 'Unknown release timezone.' using errcode = '22023';
  end if;
  -- Without an announced time, keep only the day: midnight where the release launches.
  if not r.launch_time_known and r.release_at is not null then
    r.release_at := (date_trunc('day', r.release_at at time zone r.release_timezone))
      at time zone r.release_timezone;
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
      launch_type, status, editorial_status, launch_time_known)
    values (r.product_id, r.release_at, r.release_timezone, r.retail_price,
      r.launch_type, r.status, 'needs_review', r.launch_time_known)
    returning id into v_id;
  else
    update public.products set brand_id = p.brand_id, name = p.name, style_code = p.style_code,
      colorway = p.colorway, image_url = p.image_url, updated_at = now()
    where id = p.id;
    update public.releases set release_at = r.release_at, release_timezone = r.release_timezone,
      retail_price = r.retail_price, launch_type = r.launch_type, status = r.status,
      launch_time_known = r.launch_time_known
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

-- The grants on editor_save_release carry over, because the function is replaced, not dropped.
-- Visitors read the new column through the existing table-wide select grant.
