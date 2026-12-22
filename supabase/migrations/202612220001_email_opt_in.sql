-- Reminder emails are opt-in (owner decision, 2026-12-22), with one-click unsubscribe.
--
-- * New preferences start with every email off. Saying yes records when (email_consent_at).
-- * Existing rows were turned on by the old default, never by a choice, so they are turned off.
-- * Every row gets a random unsubscribe token for the link and List-Unsubscribe header in each
--   email. unsubscribe_by_token() works without signing in and records when it happened.

alter table public.notification_preferences
  alter column email_enabled set default false,
  alter column digest_enabled set default false,
  add column email_consent_at timestamptz,
  add column unsubscribed_at timestamptz,
  add column unsubscribe_token uuid not null default gen_random_uuid();

create unique index notification_preferences_unsubscribe_token_key
  on public.notification_preferences (unsubscribe_token);

update public.notification_preferences
set email_enabled = false, digest_enabled = false, restock_enabled = false, updated_at = now()
where email_consent_at is null;

-- Visitors write their own row, but the token and the evidence columns are set only here, by
-- the database. The unsubscribe function runs as the table owner, so it is not held back.
create function public.record_email_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.unsubscribe_token := old.unsubscribe_token;
    new.email_consent_at := old.email_consent_at;
    new.unsubscribed_at := old.unsubscribed_at;
  else
    new.unsubscribe_token := gen_random_uuid();
    new.email_consent_at := null;
    new.unsubscribed_at := null;
  end if;
  if new.email_enabled and (tg_op = 'INSERT' or not old.email_enabled) then
    new.email_consent_at := now();
    new.unsubscribed_at := null;
    -- A new yes gets a new link, so an old email (forwarded, or in a log) cannot undo it.
    new.unsubscribe_token := gen_random_uuid();
  end if;
  return new;
end;
$$;

create trigger notification_preferences_record_email_consent
before insert or update on public.notification_preferences
for each row execute function public.record_email_consent();

-- Works without signing in: the token is the proof. Unknown tokens return false.
create function public.unsubscribe_by_token(p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notification_preferences
  set email_enabled = false, digest_enabled = false, restock_enabled = false,
      unsubscribed_at = coalesce(unsubscribed_at, now()), updated_at = now()
  where unsubscribe_token = p_token;
  return found;
end;
$$;

revoke execute on function public.unsubscribe_by_token(uuid) from public;
grant execute on function public.unsubscribe_by_token(uuid) to anon, authenticated, service_role;
revoke execute on function public.record_email_consent() from public, anon, authenticated;
