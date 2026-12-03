create table public.weigh_in_reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null check (
    endpoint ~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com|([a-z0-9-]+[.])*notify[.]windows[.]com)/'
    and length(endpoint) <= 2048
  ),
  subscription jsonb not null check (
    subscription->>'endpoint' is not distinct from endpoint
    and subscription->'keys'->>'p256dh' ~ '^[A-Za-z0-9_-]{87}$'
    and subscription->'keys'->>'auth' ~ '^[A-Za-z0-9_-]{22}$'
    and subscription->'keys'->>'p256dh' is not null
    and subscription->'keys'->>'auth' is not null
  ),
  reminder_time time not null check (reminder_time < time '24:00'),
  time_zone text not null,
  last_sent_on date,
  primary key (user_id, endpoint)
);

alter table public.weigh_in_reminders enable row level security;
revoke all on public.weigh_in_reminders from public, anon, authenticated;
grant select, delete on public.weigh_in_reminders to authenticated;
grant insert (user_id, endpoint, subscription, reminder_time, time_zone),
      update (user_id, endpoint, subscription, reminder_time, time_zone)
on public.weigh_in_reminders to authenticated;
grant all on public.weigh_in_reminders to service_role;

create policy "Users manage their own weigh-in reminders"
on public.weigh_in_reminders for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create function public.claim_due_weigh_in_reminders()
returns table (user_id uuid, endpoint text, subscription jsonb, sent_on date)
language sql
set search_path = ''
as $$
  with due as (
    select r.user_id, r.endpoint, local_time.value::date as sent_on
    from public.weigh_in_reminders r
    join pg_catalog.pg_timezone_names tz on tz.name = r.time_zone
    cross join lateral (select now() at time zone tz.name as value) local_time
    where r.last_sent_on is distinct from local_time.value::date
      and local_time.value::time >= r.reminder_time
      and local_time.value::time - r.reminder_time < interval '3 hours'
      and exists (
        select 1
        from public.coaching_plans p
        join public.start_checkins s on s.coaching_plan_id = p.id and s.status = 'completed'
        where p.user_id = r.user_id and p.status = 'active'
          and p.start_date < local_time.value::date
          and local_time.value::date <= coalesce(p.end_date, p.start_date + p.program_length_weeks * 7)
          and not exists (
            select 1 from public.daily_checkins d
            where d.coaching_plan_id = p.id and d.checkin_date = local_time.value::date
          )
          and not exists (
            select 1 from public.weekly_checkins w
            where w.coaching_plan_id = p.id and w.checkin_date = local_time.value::date and w.status = 'completed'
          )
      )
    order by r.last_sent_on nulls first, r.user_id, r.endpoint
    limit 100
    for update of r skip locked
  )
  update public.weigh_in_reminders r
  set last_sent_on = due.sent_on
  from due
  where r.user_id = due.user_id and r.endpoint = due.endpoint
  returning r.user_id, r.endpoint, r.subscription, r.last_sent_on;
$$;

revoke all on function public.claim_due_weigh_in_reminders() from public, anon, authenticated;
grant execute on function public.claim_due_weigh_in_reminders() to service_role;
