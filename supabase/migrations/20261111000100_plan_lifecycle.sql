-- Only the authenticated owner may finish or extend a plan.
-- Both operations lock the plan row and are safe to retry.
create or replace function public.complete_coaching_plan(p_plan_id uuid)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  v_plan public.coaching_plans%rowtype;
  v_today date;
begin
  if auth.uid() is null then raise exception 'Sign in to manage your plan.'; end if;
  select * into v_plan from public.coaching_plans
    where id = p_plan_id and user_id = auth.uid() for update;
  if not found then raise exception 'Plan not found.'; end if;
  if v_plan.status = 'completed' then return v_plan.id; end if;
  if v_plan.status <> 'active' then raise exception 'Only an active plan can be completed.'; end if;
  v_today := (now() at time zone coalesce(v_plan.time_zone, 'UTC'))::date;
  if v_today < v_plan.start_date then raise exception 'This plan has not started yet.'; end if;
  update public.coaching_plans set status = 'completed', end_date = v_today, updated_at = now()
    where id = v_plan.id;
  return v_plan.id;
end;
$$;
revoke all on function public.complete_coaching_plan(uuid) from public;
grant execute on function public.complete_coaching_plan(uuid) to authenticated;

create or replace function public.extend_coaching_plan(p_plan_id uuid, p_expected_weeks integer, p_new_weeks integer)
returns uuid language plpgsql security definer set search_path = public, pg_temp
as $$
declare v_plan public.coaching_plans%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to manage your plan.'; end if;
  select * into v_plan from public.coaching_plans
    where id = p_plan_id and user_id = auth.uid() for update;
  if not found then raise exception 'Plan not found.'; end if;
  if v_plan.status <> 'active' then raise exception 'Only an active plan can be extended.'; end if;
  if p_expected_weeks is null or p_new_weeks is null or
    p_new_weeks <= p_expected_weeks or p_new_weeks > p_expected_weeks + 52 or p_new_weeks > 32767
    then raise exception 'Choose between 1 and 52 additional weeks.'; end if;
  if v_plan.program_length_weeks = p_new_weeks then return v_plan.id; end if;
  if v_plan.program_length_weeks <> p_expected_weeks
    then raise exception 'This plan changed. Refresh and try again.'; end if;
  update public.coaching_plans set program_length_weeks = p_new_weeks, end_date = null, updated_at = now()
    where id = v_plan.id;
  return v_plan.id;
end;
$$;
revoke all on function public.extend_coaching_plan(uuid, integer, integer) from public;
grant execute on function public.extend_coaching_plan(uuid, integer, integer) to authenticated;
