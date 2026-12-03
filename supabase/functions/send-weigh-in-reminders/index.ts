import { createClient } from 'npm:@supabase/supabase-js@2'
import webPush from 'npm:web-push@3.6.7'
import { timingSafeEqual } from 'node:crypto'

function canDispatch(request: Request) {
  const secret = Deno.env.get('WEIGH_IN_CRON_SECRET')
  const supplied = request.headers.get('x-weigh-in-cron-secret')
  if (!secret || !supplied) return false
  const encoder = new TextEncoder()
  const expected = encoder.encode(secret)
  const actual = encoder.encode(supplied)
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (!canDispatch(request)) return new Response(null, { status: 401 })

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
    console.error('Could not claim weigh-in reminders', error.code)
    return new Response(null, { status: 500 })
  }

  let failed = 0
  for (let offset = 0; offset < data.length; offset += 10) {
    await Promise.all(data.slice(offset, offset + 10).map(async (row) => {
      try {
        await webPush.sendNotification(row.subscription, 'juntos-weigh-in', {
          TTL: 900,
          timeout: 5000,
        })
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        const retryable = status == null || status === 429 || status >= 500
        if (!retryable && status !== 404 && status !== 410) {
          failed += 1
          console.error('Weigh-in push request rejected', status)
          return
        }
        const query = supabase.from('weigh_in_reminders')
        const rollback = status === 404 || status === 410
          ? query.delete()
          : query.update({ last_sent_on: null })
        const { error: updateError } = await rollback.eq('user_id', row.user_id)
          .eq('endpoint', row.endpoint).eq('last_sent_on', row.sent_on)
        if (updateError || (status !== 404 && status !== 410)) failed += 1
      }
    }))
  }

  return Response.json({ claimed: data.length, failed })
})
