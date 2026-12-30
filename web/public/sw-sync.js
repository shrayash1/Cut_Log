// When the connection returns, ask any open Cut Log window to upload what was logged offline.
self.addEventListener('sync', e => { if (e.tag === 'diary') e.waitUntil(self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage('sync-diary')))) })
