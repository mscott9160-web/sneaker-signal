-- Reminder delivery fixes, found in review before reminder email goes live.

-- Only the two reminders the settings page offers. Clean any other values first.
update public.notification_preferences
set reminder_hours = array(
  select distinct hour from unnest(reminder_hours) hour where hour in (24, 1) order by hour desc)
where not reminder_hours <@ array[24, 1]
  or cardinality(reminder_hours) <> (select count(distinct hour) from unnest(reminder_hours) hour);
alter table public.notification_preferences
  add constraint notification_preferences_reminder_hours_check
  check (reminder_hours <@ array[24, 1] and cardinality(reminder_hours) <= 2);

-- A rescheduled release gets a new reminder: the planned send time is part of the key. A move of
-- less than a day is a correction, such as an announced time, and does not send a second one.
-- Postgres shortened the old constraint's name, so find it by its columns.
do $$
declare v_name text;
begin
  select conname into strict v_name from pg_constraint
  where conrelid = 'public.release_reminder_deliveries'::regclass and contype = 'u'
    and conkey = array(
      select attnum from pg_attribute
      where attrelid = 'public.release_reminder_deliveries'::regclass
        and attname in ('user_id', 'release_id', 'reminder_hours') order by attnum)::smallint[];
  execute format('alter table public.release_reminder_deliveries drop constraint %I', v_name);
end $$;
alter table public.release_reminder_deliveries
  add constraint release_reminder_deliveries_once
    unique (user_id, release_id, reminder_hours, scheduled_for);

-- Same as 202609120009, with the new key.
create or replace function public.claim_release_reminder_delivery(
  p_user_id uuid, p_release_id uuid, p_reminder_hours integer, p_scheduled_for timestamptz,
  p_lease_until timestamptz
)
returns table (id uuid, attempt_count integer, max_attempts integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (
    select 1 from public.release_reminder_deliveries d
    where d.user_id = p_user_id and d.release_id = p_release_id
      and d.reminder_hours = p_reminder_hours and d.status = 'sent'
      and d.scheduled_for <> p_scheduled_for
      and abs(extract(epoch from d.scheduled_for - p_scheduled_for)) < 24 * 60 * 60
  ) then
    return;
  end if;
  return query
  insert into public.release_reminder_deliveries (user_id, release_id, reminder_hours, scheduled_for, status, claimed_at, lease_until, attempt_count)
  values (p_user_id, p_release_id, p_reminder_hours, p_scheduled_for, 'pending', now(), p_lease_until, 1)
  on conflict (user_id, release_id, reminder_hours, scheduled_for) do update
    set status = 'pending', claimed_at = now(), lease_until = p_lease_until,
        next_attempt_at = null,
        attempt_count = public.release_reminder_deliveries.attempt_count + 1,
        error_message = null
    where public.release_reminder_deliveries.status not in ('sent', 'dead_letter')
      and public.release_reminder_deliveries.attempt_count < public.release_reminder_deliveries.max_attempts
      and (public.release_reminder_deliveries.lease_until is null or public.release_reminder_deliveries.lease_until < now())
      and (public.release_reminder_deliveries.next_attempt_at is null or public.release_reminder_deliveries.next_attempt_at <= now())
  returning release_reminder_deliveries.id, release_reminder_deliveries.attempt_count, release_reminder_deliveries.max_attempts;
end;
$$;

revoke all on function public.claim_release_reminder_delivery(uuid, uuid, integer, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_release_reminder_delivery(uuid, uuid, integer, timestamptz, timestamptz) to service_role;
