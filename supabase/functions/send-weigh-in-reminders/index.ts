import { createClient } from 'npm:@supabase/supabase-js@2'
import webPush from 'npm:web-push@3.6.7'
import { timingSafeEqual } from 'node:crypto'

type Reminder = {
  user_id: string
  endpoint: string
  subscription: {
    endpoint: string
    expirationTime?: number | null
    keys: { p256dh: string; auth: string }
  }
  sent_on: string
  snoozes_used: number
  dispatch_kind: 'initial' | 'snooze'
}

function authorized(request: Request): boolean {
  const expected = Deno.env.get('WEIGH_IN_CRON_SECRET')
  const actual = request.headers.get('x-weigh-in-cron-secret')
  if (!expected || !actual) return false
  const encoder = new TextEncoder()
  const a = encoder.encode(actual)
  const b = encoder.encode(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (!authorized(request)) return new Response(null, { status: 401 })

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  webPush.setVapidDetails(
    Deno.env.get('WEIGH_IN_VAPID_SUBJECT')!,
    Deno.env.get('WEIGH_IN_VAPID_PUBLIC_KEY')!,
    Deno.env.get('WEIGH_IN_VAPID_PRIVATE_KEY')!,
  )

  const { data, error } = await supabase.rpc('claim_due_weigh_in_reminders')
  if (error) {
    console.error('Reminder claim failed:', error.code)
    return new Response(null, { status: 500 })
  }

  const claimed = (data ?? []) as Reminder[]
  let failed = 0

  for (let i = 0; i < claimed.length; i += 10) {
    await Promise.all(claimed.slice(i, i + 10).map(async (row) => {
      try {
        await webPush.sendNotification(row.subscription, JSON.stringify({
          type: 'juntos-weigh-in',
          canSnooze: row.snoozes_used < 3,
          snoozesUsed: row.snoozes_used,
        }), {
          TTL: 900,
          timeout: 5000,
        })
      } catch (cause) {
        const status = (cause as { statusCode?: number }).statusCode
        // Invalid or expired endpoint: stop bothering the push provider.
        if (status === 404 || status === 410) {
          const { error: cleanupError } = await supabase
            .from('weigh_in_reminders').delete()
            .eq('user_id', row.user_id)
            .eq('endpoint', row.endpoint)
            .eq('last_sent_on', row.sent_on)
          if (cleanupError) failed += 1
          return
        }

        // Requeue this dispatch without resetting the snooze count.
        // The next cron tick may retry it; no client-local timers needed.
        const patch = row.dispatch_kind === 'snooze'
          ? { next_snooze_at: new Date(Date.now() + 60_000).toISOString() }
          : { last_sent_on: null }
        const { error: retryError } = await supabase
          .from('weigh_in_reminders').update(patch)
          .eq('user_id', row.user_id)
          .eq('endpoint', row.endpoint)
          .eq('last_sent_on', row.sent_on)
          .is('next_snooze_at', null)
        failed += 1
        if (retryError) console.error('Reminder requeue failed', retryError.code)
      }
    }))
  }

  return Response.json({ claimed: claimed.length, failed })
})
