import { useState } from 'react'
import { completePlan, extendPlan } from '../services/planLifecycleService'
import { isPlanReadyToComplete } from '../utils/planLifecycle'

export function PlanLifecycleCard({ plan, onChanged, onCreatePlan, onlyWhenDue = false }) {
  const [confirming, setConfirming] = useState(false)
  const [extraWeeks, setExtraWeeks] = useState('1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!plan || plan.status !== 'active' || (onlyWhenDue && !isPlanReadyToComplete(plan))) return null

  async function finish(startAnother) {
    setBusy(true)
    setError('')
    try {
      await completePlan(plan.id)
      await onChanged()
      if (startAnother) onCreatePlan()
    } catch (failure) {
      setError(failure.message)
    } finally { setBusy(false) }
  }
  async function extend() {
    setBusy(true)
    setError('')
    try {
      await extendPlan(plan, Number(extraWeeks))
      await onChanged()
      setConfirming(false)
    } catch (failure) {
      setError(failure.message)
    } finally { setBusy(false) }
  }
  return <section className="plan-card" aria-label="Plan completion">
    <h2>{isPlanReadyToComplete(plan) ? 'Your planned cycle has reached its end' : 'Manage this cycle'}</h2>
    <p>You can close this plan at any time, including midweek. Your past check-ins and results stay in Progress.</p>
    {!confirming ? <button type="button" onClick={() => setConfirming(true)}>Close this plan</button> : <div>
      <p>Close this plan today and keep its history?</p>
      <button type="button" disabled={busy} onClick={() => finish(false)}>Close plan</button>
      <button type="button" disabled={busy} onClick={() => finish(true)}>Close and set up a new plan</button>
      <button type="button" disabled={busy} onClick={() => setConfirming(false)}>Keep this plan open</button>
    </div>}
    <div className="login-row">
      <label htmlFor="extend-weeks">Extend by weeks</label>
      <input id="extend-weeks" type="number" min="1" max="52" step="1"
        value={extraWeeks} disabled={busy} onChange={(event) => setExtraWeeks(event.target.value)} />
      <button type="button" disabled={busy || !Number.isInteger(Number(extraWeeks)) || Number(extraWeeks) < 1 || Number(extraWeeks) > 52}
        onClick={extend}>Extend plan</button>
    </div>
    {busy && <p role="status">Saving plan...</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}
