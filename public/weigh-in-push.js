self.addEventListener('push', (event) => {
  if (event.data?.text() !== 'juntos-weigh-in') return

  event.waitUntil(self.registration.showNotification('Time to weigh in', {
    body: 'Open Juntos Fit to enter your weight.',
    tag: 'juntos-weigh-in',
    data: { weighIn: true },
  }))
})

self.addEventListener('notificationclick', (event) => {
  if (!event.notification.data?.weighIn) return

  event.notification.close()
  const url = new URL('?check-in=weight', self.registration.scope)
  event.waitUntil(self.clients.openWindow(url.href))
})
