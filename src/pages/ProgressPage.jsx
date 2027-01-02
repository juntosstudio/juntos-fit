import { useEffect, useState } from 'react'
import { PlanProgressOverview } from '../components/progress/PlanProgressOverview'
import { ProgressPhotos } from '../components/progress/ProgressPhotos'
import { loadProgressPlans, loadProgressForPlan } from '../services/dashboardService'
import { CheckInHistoryPage } from './CheckInHistoryPage'
import { WeeklySummaryPage } from './WeeklySummaryPage'
import { formatDate, formatGoal } from '../utils/formatters'

export function ProgressPage({
  userId, dashboard, onOpenToday, onOpenCurrentWeek,
  onOpenWeeklyReview, onOpenWeeklyCheckIn, onOpenPlan, onOpenSettings,
}) {
  const [plans, setPlans] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [progress, setProgress] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [view, setView] = useState('progress')
  const [reviewWeek, setReviewWeek] = useState(null)
  const plan = plans.find((entry) => entry.id === selectedId) ?? null
  const ownerId = userId ?? dashboard?.profile?.id
  const isActive = plan?.id === dashboard?.plan?.id && plan?.status === 'active'

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setPlans([])
    setProgress(null)
    loadProgressPlans(ownerId).then((rows) => {
      if (cancelled) return
      setPlans(rows)
      setSelectedId(rows.find((row) => row.status === 'active')?.id ?? rows[0]?.id ?? '')
      if (!rows.length) setLoading(false)
    }).catch((failure) => {
      if (!cancelled) { setError(failure.message); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [ownerId, dashboard?.plan?.id])

  useEffect(() => {
    if (!plan) return
    let cancelled = false
    setProgress(null)
    setLoading(true)
    setError('')
    loadProgressForPlan(ownerId, plan).then((data) => {
      if (!cancelled) setProgress(data)
    }).catch((failure) => {
      if (!cancelled) setError(failure.message)
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [ownerId, plan])

  function openReview(week) {
    setReviewWeek(week)
    setView('review')
  }
  const navigation = {
    onOpenToday, onOpenPlan, onOpenSettings,
    onOpenHistory: () => setView('progress'),
  }
  if (view === 'history' && plan) {
    return <CheckInHistoryPage key={plan.id} userId={ownerId} plan={plan}
      profile={dashboard?.profile} readOnly
      onOpenWeeklySummary={() => openReview(null)}
      {...navigation} onOpenToday={() => setView('progress')} backLabel="Back to Progress" />
  }
  if (view === 'review' && plan) {
    return <WeeklySummaryPage key={plan.id} plan={plan} profile={dashboard?.profile}
      initialWeekNumber={reviewWeek} readOnly
      onBack={() => setView('progress')} {...navigation} />
  }
  return (
    <>
      <main className="container plan-progress-page">
        <h1>Your Progress</h1>
        {loading && <p role="status">Loading your progress...</p>}
        {error && <p role="alert">{error}</p>}
        {!loading && !error && !plans.length && <p>Your progress will appear after you create your first plan.</p>}
        {!loading && progress && plan && <>
          <PlanProgressOverview key={plan.id} plan={plan} {...progress}
            onOpenCurrentWeek={isActive ? onOpenCurrentWeek : null}
            onOpenWeeklyReview={openReview}
            onOpenWeeklyCheckIn={isActive ? onOpenWeeklyCheckIn : null} />
          <ProgressPhotos key={plan.id} userId={ownerId} planId={plan.id} />
        </>}
        {plans.length > 0 && <section className="plan-card">
          <label htmlFor="progress-plan">View a plan</label>
          <select id="progress-plan" value={selectedId}
            onChange={(event) => { setSelectedId(event.target.value); setView('progress') }}>
            {plans.map((entry) => <option key={entry.id} value={entry.id}>
              {formatDate(entry.start_date)} · {formatGoal(entry.goal)} · {entry.program_length_weeks} weeks · {entry.status}
            </option>)}
          </select>
          <p>Choose any past plan to see its results. In Weight Progress, choose ALL to see weight history across every plan.</p>
          <button type="button" onClick={() => setView('history')}>View check-in history</button>
          <button type="button" onClick={() => openReview(null)}>View weekly reviews</button>
        </section>}
      </main>
      <nav className="bottom-navigation" aria-label="Main navigation">
        <button type="button" onClick={onOpenToday}>Today</button>
        <button type="button" className="is-active" aria-current="page">Progress</button>
        <button type="button" onClick={onOpenPlan}>Plan</button>
        <button type="button" disabled>Coach</button>
        <button type="button" onClick={onOpenSettings}>Settings</button>
      </nav>
    </>
  )
}
