import { useEffect, useState } from 'react'
import { WizardQuestion } from './wizard'
import { supabase } from '../lib/supabase'
import { getBrowserTimeZone } from '../utils/timeZone'

const publicKey = import.meta.env.VITE_WEIGH_IN_VAPID_PUBLIC_KEY
const table = 'weigh_in_reminders'

export function WeighInReminderSettings({ userId }) {
  const [time, setTime] = useState('07:00')
  const [subscription, setSubscription] = useState(null)
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const supported = Boolean(publicKey && window.PushManager && navigator.serviceWorker)
  const timeZone = getBrowserTimeZone()

  useEffect(() => {
    if (!supported) return
    let disposed = false

    async function load() {
      const registration = await navigator.serviceWorker.getRegistration()
      const current = await registration?.pushManager.getSubscription()
      if (!current || disposed) return

      setSubscription(current)
      const { data, error } = await supabase.from(table)
        .select('reminder_time')
        .eq('user_id', userId)
        .eq('endpoint', current.endpoint)
        .maybeSingle()

      if (error) throw error
      if (!disposed && data) {
        setTime(data.reminder_time.slice(0, 5))
        setEnabled(true)
      }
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

      const registration = await navigator.serviceWorker.getRegistration()
      if (!registration?.active) throw new Error('Reload Juntos Fit to finish setting up notifications.')

      const current = await registration.pushManager.getSubscription()
        ?? await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: publicKey,
        })
      setSubscription(current)

      const { error } = await supabase.from(table).upsert({
        user_id: userId,
        endpoint: current.endpoint,
        subscription: current.toJSON(),
        reminder_time: time,
        time_zone: timeZone,
      }, { onConflict: 'user_id,endpoint' })
      if (error) throw new Error('Could not save your reminder. Try again.')

      setEnabled(true)
      setMessage('Daily weigh-in reminder saved.')
    } catch (error) {
      setMessage(error.message)
    } finally {
      setBusy(false)
    }
  }

  async function disable() {
    if (!subscription) return
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.from(table).delete()
        .eq('user_id', userId)
        .eq('endpoint', subscription.endpoint)
      if (error) throw error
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
      {!supported ? (
        <p>{publicKey
          ? 'Notifications are unavailable here. On iPhone or iPad, open Juntos Fit from your Home Screen.'
          : 'Reminders are unavailable in this version of Juntos Fit.'}</p>
      ) : (
        <>
          <label>
            Reminder time ({timeZone}){' '}
            <input type="time" value={time} disabled={busy} onChange={(event) => setTime(event.target.value)} />
          </label>
          <button type="button" disabled={busy || !time} onClick={save}>
            {enabled ? 'Update reminder' : 'Enable reminder'}
          </button>
          {enabled && <button type="button" disabled={busy} onClick={disable}>Turn off reminder</button>}
          {message && <p role="status">{message}</p>}
        </>
      )}
    </WizardQuestion>
  )
}
