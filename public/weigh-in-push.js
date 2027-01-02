self.addEventListener('push', (event) => {
  let payload
  try {
    payload = event.data?.json()
  } catch {
    return
  }
  if (payload?.type !== 'juntos-weigh-in') return

  const canSnooze = payload.canSnooze === true
  event.waitUntil(self.registration.showNotification('Time for your weigh-in', {
    body: canSnooze
      ? 'Enter your weight or snooze your morning reminder.'
      : 'Last reminder for today. Open Juntos Fit to enter your weight.',
    tag: 'juntos-weigh-in',
    data: { weighIn: true, canSnooze },
    // Action buttons depend on the browser. iOS Home Screen web apps
    // do not consistently expose actions, so the in-app wheel is
    // also available when the notification itself is opened.
    actions: canSnooze ? [{ action: 'snooze', title: 'Snooze' }] : [],
  }))
})

self.addEventListener('notificationclick', (event) => {
  if (!event.notification.data?.weighIn) return
  event.notification.close()

  const url = new URL(self.registration.scope)
  url.searchParams.set('check-in', 'weight')
  if (event.action === 'snooze' && event.notification.data.canSnooze) {
    url.searchParams.set('reminder', 'snooze')
  }

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    })
    const existing = windows.find((client) =>
      new URL(client.url).origin === url.origin
    )
    if (existing) {
      await existing.navigate(url.href)
      return existing.focus()
    }
    return self.clients.openWindow(url.href)
  })())
})
