import { useEffect, useState } from 'react'
import { WizardQuestion } from './wizard'
import { supabase } from '../lib/supabase'
import { getBrowserTimeZone } from '../utils/timeZone'

const vapidPublicKey = import.meta.env.VITE_WEIGH_IN_VAPID_PUBLIC_KEY

function decodeVapidKey(base64) {
  const padded = base64.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(base64.length / 4) * 4, '=')
  const binary = atob(padded)
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export function WeighInReminderSettings({ userId }) {
  const [time, setTime] = useState('07:00')
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const supported = Boolean(
    vapidPublicKey && 'Notification' in window &&
    'PushManager' in window && 'serviceWorker' in navigator,
  )
  const timeZone = getBrowserTimeZone()

  useEffect(() => {
    if (!supported || !userId) return undefined
    let disposed = false

    async function load() {
      const registration = await navigator.serviceWorker.ready
      const current = await registration.pushManager.getSubscription()
      if (!current || disposed) return

      const { data, error } = await supabase.from('weigh_in_reminders')
        .select('reminder_time')
        .eq('user_id', userId)
        .eq('endpoint', current.endpoint)
        .maybeSingle()
      if (error) throw error
      if (disposed || !data) return
      setTime(String(data.reminder_time).slice(0, 5))
      setEnabled(true)
    }

    load().catch(() => {
      if (!disposed) setMessage('Could not load your reminder settings.')
    }).finally(() => {
      if (!disposed) setBusy(false)
    })
    return () => { disposed = true }
  }, [supported, userId])

  async function save() {
    setBusy(true)
    setMessage('')
    try {
      if (await Notification.requestPermission() !== 'granted') {
        throw new Error('Allow notifications for Juntos Fit in your device settings.')
      }

      const registration = await navigator.serviceWorker.ready
      const current = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: decodeVapidKey(vapidPublicKey),
        })

      const { error } = await supabase.from('weigh_in_reminders').upsert({
        user_id: userId,
        endpoint: current.endpoint,
        subscription: current.toJSON(),
        reminder_time: time,
        time_zone: timeZone,
      }, { onConflict: 'user_id,endpoint' })
      if (error) throw error

      setEnabled(true)
      setMessage('Daily weigh-in reminder saved on this device.')
    } catch (failure) {
      setMessage(failure.message ?? 'Could not save your reminder.')
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    setBusy(true)
    setMessage('')
    try {
      const registration = await navigator.serviceWorker.ready
      const current = await registration.pushManager.getSubscription()
      if (current) {
        const { error } = await supabase.from('weigh_in_reminders')
          .delete().eq('user_id', userId).eq('endpoint', current.endpoint)
        if (error) throw error
      }
      setEnabled(false)
      setMessage('Daily weigh-in reminder turned off.')
    } catch {
      setMessage('Could not turn off your reminder. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <WizardQuestion title="Daily weigh-in reminder">
      <p className="wizard-question-helper">
        Receive a reminder even when Juntos Fit is closed. Tap to enter
        your weight, or snooze up to three times with a 10-minute default.
      </p>
      {!supported ? (
        <p>
          {vapidPublicKey
            ? 'Web push is unavailable here. On an iPhone, install and open Juntos Fit from your Home Screen.'
            : 'Push notifications are not configured in this version of Juntos Fit.'}
        </p>
      ) : (
        <>
          <label className="weigh-in-reminder-time">
            Reminder time ({timeZone})
            <input type="time" value={time} disabled={busy}
              onChange={(event) => setTime(event.target.value)} />
          </label>
          <button type="button" disabled={busy || !time} onClick={save}>
            {enabled ? 'Update reminder' : 'Enable reminder'}
          </button>
          {enabled && (
            <button type="button" disabled={busy} onClick={disable}>
              Turn off reminder
            </button>
          )}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </WizardQuestion>
  )
}
