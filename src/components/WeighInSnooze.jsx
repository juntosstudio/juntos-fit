import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import './weighInSnooze.css'

export const DEFAULT_SNOOZE_MINUTES = 10
export const MAX_DAILY_SNOOZES = 3
export const SNOOZE_MINUTE_OPTIONS = Array.from(
  { length: 12 },
  (_, index) => (index + 1) * 5,
)

const ITEM_HEIGHT = 44

// On iOS the notification itself may not expose action buttons;
// opening it still takes you to Weight, with this in-app wheel.
export function WeighInSnooze({ userId, openInitially = false }) {
  const [open, setOpen] = useState(openInitially)
  const [duration, setDuration] = useState(DEFAULT_SNOOZE_MINUTES)
  const [deviceEndpoint, setDeviceEndpoint] = useState(null)
  const [snoozesUsed, setSnoozesUsed] = useState(null)
  const [pending, setPending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const wheel = useRef(null)

  useEffect(() => {
    let disposed = false
    async function load() {
      if (!('serviceWorker' in navigator)) return
      const registration = await navigator.serviceWorker.ready
      const current = await registration.pushManager?.getSubscription()
      if (!current || disposed) return
      const { data, error } = await supabase.from('weigh_in_reminders')
        .select('snoozes_used,next_snooze_at')
        .eq('user_id', userId)
        .eq('endpoint', current.endpoint)
        .maybeSingle()
      if (error) throw error
      if (!disposed && data) {
        setDeviceEndpoint(current.endpoint)
        setSnoozesUsed(Number(data.snoozes_used ?? 0))
        setPending(Boolean(data.next_snooze_at))
      }
    }
    load().catch(() => {
      if (!disposed) setMessage('Could not load your reminder status.')
    }).finally(() => {
      if (!disposed) setLoading(false)
    })
    return () => { disposed = true }
  }, [userId])

  useEffect(() => {
    if (open && wheel.current) {
      wheel.current.scrollTop = (duration / 5 - 1) * ITEM_HEIGHT
    }
  }, [open])

  function selectDuration(value) {
    setDuration(value)
    wheel.current?.scrollTo({
      top: (value / 5 - 1) * ITEM_HEIGHT,
      behavior: 'smooth',
    })
  }

  function onWheelScroll(event) {
    const index = Math.max(0, Math.min(
      SNOOZE_MINUTE_OPTIONS.length - 1,
      Math.round(event.currentTarget.scrollTop / ITEM_HEIGHT),
    ))
    setDuration(SNOOZE_MINUTE_OPTIONS[index])
  }

  function onWheelKeyDown(event) {
    let next = duration
    if (event.key === 'ArrowDown') next = Math.min(60, duration + 5)
    else if (event.key === 'ArrowUp') next = Math.max(5, duration - 5)
    else if (event.key === 'Home') next = 5
    else if (event.key === 'End') next = 60
    else return
    event.preventDefault()
    selectDuration(next)
  }

  async function snooze() {
    if (!deviceEndpoint || saving || pending || snoozesUsed >= MAX_DAILY_SNOOZES) return
    setSaving(true)
    setMessage('')
    try {
      const { data, error } = await supabase.rpc('snooze_weigh_in_reminder', {
        p_endpoint: deviceEndpoint,
        p_minutes: duration,
      })
      if (error) throw error
      setSnoozesUsed(Number(data.snoozes_used))
      setPending(true)
      setOpen(false)
      setMessage(
        'Reminder snoozed for ' + duration +
        ' minutes. ' + Number(data.remaining) +
        ' snoozes left today.',
      )
    } catch (failure) {
      setMessage(failure.message ?? 'Snooze could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  const remaining = snoozesUsed == null
    ? 0 : Math.max(0, MAX_DAILY_SNOOZES - snoozesUsed)
  const canSnooze = !loading && deviceEndpoint && remaining > 0 && !pending

  return (
    <section className="weigh-in-snooze" aria-label="Morning weigh-in reminder">
      {!open && (
        <button type="button" onClick={() => setOpen(true)}
          disabled={!canSnooze}>
          {pending ? 'Snooze scheduled' : remaining === 0
            ? 'Snooze unavailable' : 'Snooze reminder'}
        </button>
      )}

      {open && (
        <div className="weigh-in-snooze-dialog">
          <h3>Remind me in</h3>
          <p className="weigh-in-snooze-help">
            Scroll to choose a time. Default: 10 minutes.
          </p>
          <div className="weigh-in-wheel-shell">
            <div className="weigh-in-wheel-highlight" aria-hidden="true" />
            <ol ref={wheel} className="weigh-in-wheel"
              role="listbox" tabIndex={0} aria-label="Snooze minutes"
              aria-activedescendant={'snooze-duration-' + duration}
              onScroll={onWheelScroll} onKeyDown={onWheelKeyDown}>
              {SNOOZE_MINUTE_OPTIONS.map((option) => (
                <li key={option} role="option"
                  aria-selected={option === duration}
                  id={'snooze-duration-' + option}
                  onClick={() => selectDuration(option)}>
                  {option} minutes
                </li>
              ))}
            </ol>
          </div>
          <p className="weigh-in-snooze-help">
            {loading ? 'Checking your reminders...' :
              pending ? 'A snooze is already scheduled.' :
              !deviceEndpoint ? 'Enable push reminders in Check-In Settings first.' :
              remaining + ' of 3 snoozes available today.'}
          </p>
          <div className="weigh-in-snooze-actions">
            <button type="button" disabled={!canSnooze || saving}
              onClick={snooze}>
              {saving ? 'Scheduling...' : 'Remind me in ' + duration + ' min'}
            </button>
            <button type="button" onClick={() => setOpen(false)}
              disabled={saving}>Continue check-in</button>
          </div>
        </div>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
}
