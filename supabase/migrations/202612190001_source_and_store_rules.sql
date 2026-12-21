-- Findings from the December 19 review: what visitors can see, and which store links are allowed.

-- A correction reopens review of what was verified. A rejected source stays rejected, so it cannot
-- return to the list of sources as if nobody had looked at it.
create or replace function private.reopen_review(p_release_id uuid)
returns void
language sql
set search_path = ''
as $$
  update public.release_sources set verification_status = 'pending'
  where release_id = p_release_id and verification_status = 'verified';
  update public.releases
  set editorial_status = 'needs_review', last_verified_at = null, updated_at = now()
  where id = p_release_id;
$$;

-- Visitors see only sources an editor has verified. Editors still see every source.
alter policy "Public can read release sources" on public.release_sources using (
  verification_status = 'verified' and exists (
    select 1 from public.releases r
    where r.id = release_sources.release_id and r.editorial_status = 'published'
  )
);
alter policy "Public can read sources for published releases" on public.sources using (exists (
  select 1 from public.release_sources rs join public.releases r on r.id = rs.release_id
  where rs.source_id = sources.id and rs.verification_status = 'verified'
    and r.editorial_status = 'published'
));

-- The site a retailer's links must be on, such as nike.com, from its stored official address.
create function private.retailer_host(p_official_url text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(
    substring(lower(p_official_url) from '^https://([a-z0-9.-]+)'), '^(www|us)\.', '');
$$;

-- Adds or replaces the official launch link for a known retailer, on that retailer's own site.
create or replace function public.editor_set_retailer_launch(
  p_release_id uuid, p_retailer_id uuid, p_launch_url text, p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_name text;
  v_official text;
  v_host text;
begin
  perform private.require_editor();
  v_before := private.lock_release(p_release_id);
  if v_before #>> '{release,editorial_status}' = 'archived' then
    raise exception 'Correct the archived release before adding retailers.' using errcode = '22023';
  end if;
  select name, private.retailer_host(official_us_url) into v_name, v_official
  from public.retailers where id = p_retailer_id;
  if not found then
    raise exception 'Choose an approved retailer.' using errcode = '22023';
  end if;
  perform private.require_https_url('Retailer link', p_launch_url);
  v_host := substring(lower(p_launch_url) from '^https://([a-z0-9.-]+)');
  if v_official is null then
    raise exception '% has no official website on record.', v_name using errcode = '22023';
  end if;
  if v_host <> v_official and right(v_host, length(v_official) + 1) <> '.' || v_official then
    raise exception 'A % link must be on %.', v_name, v_official using errcode = '22023';
  end if;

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

-- Removes a wrong store link. Like any commercial change it reopens review, and the audit trail
-- keeps the removed link.
create function public.editor_remove_retailer_launch(
  p_release_id uuid, p_retailer_id uuid, p_reason text default null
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
    raise exception 'Correct the archived release before removing retailers.'
      using errcode = '22023';
  end if;
  delete from public.retailer_launches
  where release_id = p_release_id and retailer_id = p_retailer_id;
  if not found then
    raise exception 'That retailer is not linked to this release.' using errcode = 'P0002';
  end if;
  perform private.reopen_review(p_release_id);

  perform private.record_release_change(
    p_release_id, 'remove_retailer_launch', v_before, p_reason);
end;
$$;

revoke execute on function private.retailer_host(text) from public;
revoke execute on function public.editor_remove_retailer_launch(uuid, uuid, text) from public, anon;
grant execute on function public.editor_remove_retailer_launch(uuid, uuid, text) to authenticated;
