import { supabase } from '../lib/supabase'

export async function completePlan(planId) {
  const { data, error } = await supabase.rpc('complete_coaching_plan', { p_plan_id: planId })
  if (error) throw error
  return data
}

export async function extendPlan(plan, additionalWeeks) {
  const { data, error } = await supabase.rpc('extend_coaching_plan', {
    p_plan_id: plan.id,
    p_expected_weeks: Number(plan.program_length_weeks),
    p_new_weeks: Number(plan.program_length_weeks) + Number(additionalWeeks),
  })
  if (error) throw error
  return data
}
