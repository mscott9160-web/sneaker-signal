-- Self-service account deletion (docs/account-deletion.md). A record of each deletion is kept so
-- that a restored backup cannot bring a deleted account back.

-- No link to auth.users: deleting the account must not delete its record.
create table private.account_deletions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  requested_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'done')),
  done_at timestamptz
);
create index account_deletions_done_idx on private.account_deletions (done_at) where status = 'done';

-- private is not exposed through the API, and nobody but the owner and these functions may touch it.
revoke all on table private.account_deletions from public, anon, authenticated;

-- Records older than every backup that could still contain the account (90 days) are removed. A
-- pending record whose account is gone was really deleted, so it is marked done, never dropped.
create function private.prune_account_deletions()
returns void
language sql
security definer
set search_path = ''
as $$
  update private.account_deletions d set status = 'done', done_at = d.requested_at
  where d.status = 'pending' and d.requested_at < now() - interval '1 hour'
    and not exists (select 1 from auth.users u where u.id = d.user_id);
  delete from private.account_deletions d
  where (d.status = 'done' and d.done_at < now() - interval '90 days')
    or (d.status = 'pending' and d.requested_at < now() - interval '1 day'
      and exists (select 1 from auth.users u where u.id = d.user_id));
$$;
revoke execute on function private.prune_account_deletions() from public, anon, authenticated;

-- Called by the delete-account function before it deletes.
create function public.start_account_deletion(p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if p_user_id is null then
    raise exception 'An account is required.' using errcode = '22023';
  end if;
  perform private.prune_account_deletions();
  insert into private.account_deletions (user_id) values (p_user_id) returning id into v_id;
  return v_id;
end;
$$;

-- Called only after the account is really gone. Only done records are re-applied after a restore.
create function public.finish_account_deletion(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.account_deletions set status = 'done', done_at = now()
  where id = p_id and status = 'pending';
$$;

revoke execute on function public.start_account_deletion(uuid) from public, anon, authenticated;
revoke execute on function public.finish_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.start_account_deletion(uuid) to service_role;
grant execute on function public.finish_account_deletion(uuid) to service_role;

-- Prune daily too, so the 90-day promise holds even when nobody deletes an account. Where the
-- scheduler is not installed (local), the backup step runs the same cleanup.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('sneaker-signal-prune-account-deletions', '17 3 * * *',
      'select private.prune_account_deletions()');
  else
    raise notice 'pg_cron is not installed: run select private.prune_account_deletions() with each backup';
  end if;
end $$;
