import { useEffect, useState } from 'react'
import { closeCoachingPlan, loadPastPlans, loadPlanRecap } from '../../services/planHistoryService'
import { formatDate, formatGoal } from '../../utils/formatters'

function PlanRecap({ planId, showHistory = false }) {
  const [recap, setRecap] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let disposed = false
    loadPlanRecap(planId).then((result) => {
      if (!disposed) setRecap(result)
    }).catch(() => {
      if (!disposed) setFailed(true)
    })
    return () => { disposed = true }
  }, [planId])

  if (failed) return <p role="alert">Could not load this plan’s check-ins.</p>
  if (!recap) return <p role="status">Loading plan summary…</p>

  const { startingWeight, endingWeight, daily, weekly, target } = recap
  const weightChange = startingWeight != null && endingWeight != null
    ? Number(endingWeight) - Number(startingWeight)
    : null

  return (
    <>
      <dl>
        <dt>Starting weight</dt>
        <dd>{startingWeight == null ? 'No entry' : `${startingWeight} lb`}</dd>
        <dt>Last recorded weight</dt>
        <dd>{endingWeight == null ? 'No entry' : `${endingWeight} lb`}</dd>
        {weightChange != null && <>
          <dt>Weight change</dt>
          <dd>{weightChange > 0 ? '+' : ''}{weightChange.toFixed(1)} lb</dd>
        </>}
        <dt>Check-ins</dt>
        <dd>{daily.length} daily, {weekly.length} weekly</dd>
        {target && <>
          <dt>Latest nutrition targets</dt>
          <dd>{target.calorie_target} calories · {target.protein_grams} g protein · {target.carb_grams} g carbs · {target.fat_grams} g fat</dd>
        </>}
      </dl>
      {showHistory && daily.length > 0 && <details>
        <summary>Daily Check-Ins</summary>
        <ul>{daily.map((entry) => <li key={entry.checkin_date}>
          {formatDate(entry.checkin_date)} · {entry.morning_weight == null ? 'No weight recorded' : `${entry.morning_weight} lb`}
        </li>)}</ul>
      </details>}
      {showHistory && weekly.length > 0 && <details>
        <summary>Weekly Check-Ins</summary>
        <ul>{weekly.map((entry) => <li key={entry.week_number}>
          Week {entry.week_number} · {formatDate(entry.checkin_date)}
        </li>)}</ul>
      </details>}
    </>
  )
}

export function PlanLifecycle({ userId, plan, planEndDate, today, onClosed }) {
  const [pastPlans, setPastPlans] = useState(null)
  const [selectedPlanId, setSelectedPlanId] = useState(null)
  const [reviewing, setReviewing] = useState(false)
  const [closing, setClosing] = useState(false)
  const [error, setError] = useState('')
  const [historyError, setHistoryError] = useState(false)

  useEffect(() => {
    let disposed = false
    loadPastPlans(userId).then((plans) => {
      if (!disposed) {
        setPastPlans(plans)
        setHistoryError(false)
      }
    }).catch(() => {
      if (!disposed) setHistoryError(true)
    })
    return () => { disposed = true }
  }, [userId, plan?.id])

  async function confirmClose() {
    setClosing(true)
    setError('')
    try {
      await closeCoachingPlan(plan.id)
      setReviewing(false)
      setSelectedPlanId(plan.id)
      await onClosed()
    } catch {
      setError('Could not close this plan. Try again.')
    } finally {
      setClosing(false)
    }
  }

  const selectedPlan = pastPlans?.find(({ id }) => id === selectedPlanId)
  return (
    <section className="plan-card">
      {plan && <>
        <h2>{planEndDate && today >= planEndDate ? 'Your plan reached its end date' : 'Finish this plan'}</h2>
        {reviewing ? <>
          <PlanRecap key={plan.id} planId={plan.id} />
          <p>Close this plan to keep its results in Past Plans and choose a goal and targets for your next plan.</p>
          {plan.goal !== 'maintenance' && <p>If you’re happy with your progress, consider maintenance for your next plan.</p>}
          <button type="button" disabled={closing} onClick={confirmClose}>
            {closing ? 'Closing…' : 'Close plan'}
          </button>
          <button type="button" disabled={closing} onClick={() => setReviewing(false)}>Cancel</button>
          {error && <p role="alert">{error}</p>}
        </> : <button type="button" onClick={() => setReviewing(true)}>Review and close plan</button>}
      </>}
      <h2>Past Plans</h2>
      {historyError ? <p role="alert">Could not load past plans.</p>
        : !pastPlans ? <p role="status">Loading past plans…</p>
        : pastPlans.length === 0 ? <p>No past plans yet.</p>
        : <ul>{pastPlans.map((pastPlan) => <li key={pastPlan.id}>
          <button type="button" aria-expanded={pastPlan.id === selectedPlanId}
            onClick={() => setSelectedPlanId(pastPlan.id === selectedPlanId ? null : pastPlan.id)}>
            {formatGoal(pastPlan.goal)} · Started {formatDate(pastPlan.start_date)}
            {pastPlan.plan_closed_on && ` · Closed ${formatDate(pastPlan.plan_closed_on)}`}
          </button>
        </li>)}</ul>}
      {selectedPlan && <PlanRecap key={selectedPlan.id} planId={selectedPlan.id} showHistory />}
    </section>
  )
}
