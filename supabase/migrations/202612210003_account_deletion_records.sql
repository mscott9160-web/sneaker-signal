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

-- Called by the delete-account function before it deletes. Also removes records older than every
-- backup that could still contain the account (90 days), and pending ones that never finished.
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
  delete from private.account_deletions
  where (status = 'done' and done_at < now() - interval '90 days')
    or (status = 'pending' and requested_at < now() - interval '1 day');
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
