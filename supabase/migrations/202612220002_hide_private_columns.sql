-- Visitors could read every column of these tables. Row rules limit which rows they see, not
-- which columns, so editors' private notes on published sources were public. Grant only the
-- columns the site shows. Editors load their notes through editor_source_notes().

revoke select on table public.release_sources from anon, authenticated;
grant select (release_id, source_id, field_coverage, verification_status, created_at)
  on table public.release_sources to anon, authenticated;

-- raw_reference is an internal label from the first seed data. author_id is an account ID.
revoke select on table public.sources from anon, authenticated;
grant select (id, source_type, publisher, url, reliability_tier, captured_at, created_at)
  on table public.sources to anon, authenticated;

revoke select on table public.articles from anon, authenticated;
grant select (id, title, slug, excerpt, body, category, source_url, editorial_status, published_at,
  updated_at, created_at)
  on table public.articles to anon, authenticated;

-- Editors only. Anyone else gets nothing back, not an error that reveals whether notes exist.
create function public.editor_source_notes(p_release_ids uuid[])
returns table (release_id uuid, source_id uuid, editor_notes text)
language sql
stable
security definer
set search_path = ''
as $$
  select rs.release_id, rs.source_id, rs.editor_notes
  from public.release_sources rs
  where public.is_editor()
    and rs.release_id = any (p_release_ids)
    and rs.editor_notes is not null;
$$;

revoke execute on function public.editor_source_notes(uuid[]) from public, anon;
grant execute on function public.editor_source_notes(uuid[]) to authenticated;
