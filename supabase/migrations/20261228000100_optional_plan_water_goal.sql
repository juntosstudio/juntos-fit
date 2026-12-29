/*
======================================================
20261228000100_optional_plan_water_goal.sql

Purpose:
    Let a coaching plan omit the water goal when the
    user chooses not to track water.

    Previously the column was NOT NULL and constrained
    to > 0, so creating a plan with tracking disabled
    submitted 0 and failed with SQLSTATE 23514.

    NULL means there is no water target; positive goals
    are still enforced by the existing check constraint.
======================================================
*/

alter table public.coaching_plan_targets
  alter column daily_water_goal_oz drop not null;

comment on column public.coaching_plan_targets.daily_water_goal_oz
is 'Optional daily water goal in ounces. NULL means water tracking is disabled; when present, the value must be greater than zero.';
