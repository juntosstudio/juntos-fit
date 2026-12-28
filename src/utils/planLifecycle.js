import { getWeeklyCheckInDateForWeek } from './dates'
import { getDateKeyForTimeZone } from './timeZone'

export function getPlanCompletionDate(plan) {
  if (!plan?.start_date || !plan?.program_length_weeks) return null
  return getWeeklyCheckInDateForWeek(plan.start_date, plan.checkin_day, Number(plan.program_length_weeks))
}

export function isPlanReadyToComplete(plan, today) {
  const end = getPlanCompletionDate(plan)
  const date = today ?? getDateKeyForTimeZone(plan?.time_zone)
  return plan?.status === 'active' && Boolean(end) && date >= end
}
