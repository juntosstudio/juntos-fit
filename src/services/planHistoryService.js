import { supabase } from '../lib/supabase'

export async function loadPastPlans(userId) {
  const { data, error } = await supabase.from('coaching_plans')
    .select('id, goal, start_date, end_date, status, plan_closed_on')
    .eq('user_id', userId)
    .neq('status', 'active')
    .order('start_date', { ascending: false })
  if (error) throw error
  return data
}

export async function loadPlanRecap(planId) {
  const [start, daily, weekly, target] = await Promise.all([
    supabase.from('start_checkins').select('starting_weight_lbs')
      .eq('coaching_plan_id', planId).eq('status', 'completed').maybeSingle(),
    supabase.from('daily_checkins').select('checkin_date, morning_weight')
      .eq('coaching_plan_id', planId).order('checkin_date', { ascending: false }),
    supabase.from('weekly_checkins').select('checkin_date, week_number')
      .eq('coaching_plan_id', planId).eq('status', 'completed')
      .order('checkin_date', { ascending: false }),
    supabase.from('coaching_plan_targets').select('calorie_target, protein_grams, carb_grams, fat_grams')
      .eq('coaching_plan_id', planId).order('effective_date', { ascending: false }).limit(1).maybeSingle(),
  ])
  for (const result of [start, daily, weekly, target]) {
    if (result.error) throw result.error
  }

  return {
    startingWeight: start.data?.starting_weight_lbs ?? null,
    endingWeight: daily.data.find((row) => Number(row.morning_weight) > 0)?.morning_weight ?? null,
    daily: daily.data,
    weekly: weekly.data,
    target: target.data,
  }
}

export async function closeCoachingPlan(planId) {
  const { error } = await supabase.rpc('close_coaching_plan', { p_plan_id: planId })
  if (error) throw error
}
