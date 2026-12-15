// Optional. Gives a static host (GitHub Pages) the two headers that switch on WebAssembly threads: live sentences render about 3x faster.
// Copy this file next to index.html and add, before anything else on the page:
//   <script>if (!crossOriginIsolated && navigator.serviceWorker) navigator.serviceWorker.register('coi-sw.js').then(r => { if (r.active && !navigator.serviceWorker.controller) location.reload(); else r.addEventListener('updatefound', () => r.installing.addEventListener('statechange', e => e.target.state === 'activated' && location.reload())) })</script>
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  const r = e.request; if (r.cache === 'only-if-cached' && r.mode !== 'same-origin') return
  if (r.mode !== 'navigate' && !['worker', 'sharedworker', 'script', 'document', 'iframe'].includes(r.destination)) return // model files go straight to the network
  e.respondWith(fetch(r).then(x => { if (!x.status) return x; const h = new Headers(x.headers); h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'credentialless'); return new Response(x.body, { status: x.status, statusText: x.statusText, headers: h }) }))
})
