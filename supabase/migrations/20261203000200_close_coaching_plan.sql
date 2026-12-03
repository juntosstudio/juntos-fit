alter table public.coaching_plans add column if not exists plan_closed_on date;

create function public.close_coaching_plan(p_plan_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Sign in to close a plan.';
  end if;

  -- Keep the scheduled dates, targets, and all check-ins on the same plan.
  update public.coaching_plans p
  set status = 'completed',
      plan_closed_on = (now() at time zone coalesce(
        (select name from pg_catalog.pg_timezone_names where name = p.time_zone),
        'UTC'
      ))::date
  where p.id = p_plan_id and p.user_id = v_user_id and p.status = 'active';

  if not found and not exists (
    select 1 from public.coaching_plans p
    where p.id = p_plan_id and p.user_id = v_user_id and p.status = 'completed'
  ) then
    raise exception 'The active plan could not be found.';
  end if;
end;
$$;

revoke all on function public.close_coaching_plan(uuid) from public, anon, authenticated;
grant execute on function public.close_coaching_plan(uuid) to authenticated;
