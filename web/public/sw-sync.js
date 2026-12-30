// When the connection returns, ask any open Cut Log window to upload what was logged offline.
self.addEventListener('sync', e => { if (e.tag === 'diary') e.waitUntil(self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage('sync-diary')))) })

// Someone tapped a reminder: pass it to the open window, or open one.
self.addEventListener('notificationclick', e => {
  const reminder = e.notification.data?.reminder, action = e.action || 'open'; e.notification.close(); if (!reminder) return
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(([w]) => {
    if (!w) return self.clients.openWindow(`/?reminder=${encodeURIComponent(reminder)}&action=${action}`)
    w.postMessage({ reminder, action }); return action === 'snooze' ? undefined : w.focus()
  }))
})
