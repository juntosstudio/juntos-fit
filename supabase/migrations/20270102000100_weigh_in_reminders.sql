/*
 * Daily weigh-in web-push subscriptions and same-day snoozes.
 * Every device has its own subscription. Only service_role
 * dispatches; authenticated users may manage their own devices.
 */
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
  ),
  reminder_time time not null,
  time_zone text not null,
  last_sent_on date,
  snoozes_used smallint not null default 0
    check (snoozes_used between 0 and 3),
  next_snooze_at timestamptz,
  primary key (user_id, endpoint)
);

alter table public.weigh_in_reminders enable row level security;
revoke all on public.weigh_in_reminders from public, anon, authenticated;
grant select, delete on public.weigh_in_reminders to authenticated;
grant insert (user_id, endpoint, subscription, reminder_time, time_zone),
      update (user_id, endpoint, subscription, reminder_time, time_zone)
  on public.weigh_in_reminders to authenticated;
grant all on public.weigh_in_reminders to service_role;

create policy "Users manage own weigh-in reminders"
on public.weigh_in_reminders
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

/* A notification is sent only if today's daily/weekly check-in
 * is not already complete. Daily drafts are stored separately.
 * Claiming via FOR UPDATE SKIP LOCKED prevents concurrent
 * dispatchers from claiming the same reminder twice.
 */
create function public.claim_due_weigh_in_reminders()
returns table (
  user_id uuid,
  endpoint text,
  subscription jsonb,
  sent_on date,
  snoozes_used smallint,
  dispatch_kind text
)
language sql
set search_path = ''
as $$
  with due as (
    select r.user_id, r.endpoint, local_time.value::date as sent_on,
      case when r.last_sent_on = local_time.value::date
                  and r.next_snooze_at is not null
                  and r.next_snooze_at <= now()
                  and (r.next_snooze_at at time zone r.time_zone)::date
                    = local_time.value::date
           then 'snooze' else 'initial' end as dispatch_kind
    from public.weigh_in_reminders r
    join pg_catalog.pg_timezone_names tz on tz.name = r.time_zone
    cross join lateral (
      select now() at time zone tz.name as value
    ) local_time
    where (
      (
        r.last_sent_on is distinct from local_time.value::date
        and local_time.value::time >= r.reminder_time
        and local_time.value::time - r.reminder_time < interval '3 hours'
      )
      or (
        r.last_sent_on = local_time.value::date
        and r.next_snooze_at is not null
        and r.next_snooze_at <= now()
        and (r.next_snooze_at at time zone r.time_zone)::date
          = local_time.value::date
      )
    )
    and exists (
      select 1
      from public.coaching_plans p
      left join public.start_checkins s
        on s.coaching_plan_id = p.id
      where p.user_id = r.user_id and p.status = 'active'
        and p.start_date <= local_time.value::date
        and (
          (p.start_date = local_time.value::date and
            (s.status is null or s.status <> 'completed'))
          or (p.start_date < local_time.value::date and s.status = 'completed')
        )
        and local_time.value::date
          <= coalesce(p.end_date, p.start_date + p.program_length_weeks * 7)
        and not exists (
          select 1 from public.daily_checkins d
          where d.coaching_plan_id = p.id
            and d.checkin_date = local_time.value::date
        )
        and not exists (
          select 1 from public.weekly_checkins w
          where w.coaching_plan_id = p.id
            and w.checkin_date = local_time.value::date
            and w.status = 'completed'
        )
    )
    order by r.last_sent_on nulls first, r.user_id, r.endpoint
    limit 100 for update of r skip locked
  )
  update public.weigh_in_reminders r
  set last_sent_on = due.sent_on,
      snoozes_used = case when due.dispatch_kind = 'initial'
        then 0 else r.snoozes_used end,
      next_snooze_at = null
  from due
  where r.user_id = due.user_id and r.endpoint = due.endpoint
  returning r.user_id, r.endpoint, r.subscription, r.last_sent_on,
    r.snoozes_used, due.dispatch_kind;
$$;

revoke all on function public.claim_due_weigh_in_reminders()
  from public, anon, authenticated;
grant execute on function public.claim_due_weigh_in_reminders()
  to service_role;

/* One snooze is scheduled per notification. All limits are enforced
 * server-side; the UI picker is not a security boundary.
 */
create function public.snooze_weigh_in_reminder(
  p_endpoint text,
  p_minutes integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_today date;
  v_sent_on date;
  v_count smallint;
  v_pending timestamptz;
  v_next timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Sign in to snooze your reminder.';
  end if;

  if p_minutes is null or p_minutes < 5 or p_minutes > 60 or p_minutes % 5 <> 0 then
    raise exception 'Choose 5 to 60 minutes in 5-minute increments.';
  end if;

  select r.time_zone, r.last_sent_on, r.snoozes_used, r.next_snooze_at
    into v_tz, v_sent_on, v_count, v_pending
  from public.weigh_in_reminders r
  where r.user_id = auth.uid() and r.endpoint = p_endpoint
  for update;

  if not found then
    raise exception 'Enable weigh-in reminders on this device first.';
  end if;

  v_today := (now() at time zone v_tz)::date;

  if v_sent_on is distinct from v_today then
    raise exception 'No reminder has been sent today.';
  end if;

  if v_pending is not null then
    raise exception 'You already have a pending snooze.';
  end if;

  if v_count >= 3 then
    raise exception 'You have reached the three-snooze daily limit.';
  end if;

  if not exists (
    select 1
    from public.coaching_plans p
    left join public.start_checkins s on s.coaching_plan_id = p.id
    where p.user_id = auth.uid() and p.status = 'active'
      and p.start_date <= v_today
      and (
        (p.start_date = v_today and
          (s.status is null or s.status <> 'completed'))
        or (p.start_date < v_today and s.status = 'completed')
      )
      and v_today <= coalesce(p.end_date, p.start_date + p.program_length_weeks * 7)
      and not exists (
        select 1 from public.daily_checkins d
        where d.coaching_plan_id = p.id and d.checkin_date = v_today
      )
      and not exists (
        select 1 from public.weekly_checkins w
        where w.coaching_plan_id = p.id and w.checkin_date = v_today
          and w.status = 'completed'
      )
  ) then
    raise exception 'Today’s check-in is complete or no longer due.';
  end if;

  v_next := now() + make_interval(mins => p_minutes);
  if (v_next at time zone v_tz)::date <> v_today then
    raise exception 'Choose a shorter snooze. Reminders do not roll into tomorrow.';
  end if;

  update public.weigh_in_reminders r
  set snoozes_used = r.snoozes_used + 1,
      next_snooze_at = v_next
  where r.user_id = auth.uid() and r.endpoint = p_endpoint
  returning r.snoozes_used into v_count;

  return jsonb_build_object(
    'snoozes_used', v_count,
    'remaining', 3 - v_count,
    'next_snooze_at', v_next
  );
end;
$$;

revoke all on function public.snooze_weigh_in_reminder(text, integer)
  from public, anon;
grant execute on function public.snooze_weigh_in_reminder(text, integer)
  to authenticated;
