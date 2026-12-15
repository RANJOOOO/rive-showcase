// Downloads that survive a dropped connection: resume with Range requests, retry, then keep the file in the browser cache.
import { MODELS } from './config.js'
export const CACHE = 'pip-models-v1'
let host = 'https://huggingface.co/', report = null
export const setHost = h => { if (h) host = h }
export const hostUrl = () => host
export const onProgress = f => { report = f }
export const fileUrl = (m, file) => `${host}${m.id}/resolve/${m.rev}/${file}`
const sleep = ms => new Promise(r => setTimeout(r, ms))
const store = async () => { try { return typeof caches !== 'undefined' ? await caches.open(CACHE) : null } catch { return null } }

export async function getFile(url, { cache = true } = {}) {
  const c = cache ? await store() : null, hit = await c?.match(url).catch(() => null)
  if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); report?.(url, b.length, b.length, true); return b }
  let chunks = [], got = 0, total = 0, tries = 0
  for (;;) {
    try {
      const r = await fetch(url, got ? { headers: { Range: `bytes=${got}-` } } : {})
      if (r.status === 404) throw Object.assign(new Error('404 ' + url), { fatal: true })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      if (got && r.status !== 206) { chunks = []; got = 0 } // server ignored the range: start again
      const len = +r.headers.get('content-length') || 0; if (!got) total = r.headers.get('content-encoding') ? 0 : len
      const rd = r.body.getReader()
      for (;;) {
        const { done, value } = await Promise.race([rd.read(), sleep(25000).then(() => { throw new Error('stalled') })])
        if (done) break; chunks.push(value); got += value.length; tries = 0; report?.(url, got, total, false)
      }
      if (total && got < total) throw new Error('cut off')
      break
    } catch (e) { if (e.fatal || ++tries > 8) throw e; await sleep(Math.min(8000, 400 * 2 ** tries)) }
  }
  const b = new Uint8Array(got); let o = 0; for (const x of chunks) { b.set(x, o); o += x.length }
  try { await c?.put(url, new Response(b, { headers: { 'content-length': String(got) } })) } catch (e) { console.warn('[pip] not cached: ' + e.message) } // storage full or private mode: run from memory
  return b
}

const subs = new Map()
/** answer a request for `url` with another file, converted on the way */
export const substitute = (url, from, convert) => subs.set(url, [from, convert])

/** stand-in for fetch, for transformers.js */
export async function cachedFetch(url, opt = {}) {
  let u = String(url?.url || url); for (const m of Object.values(MODELS)) u = u.replace(`${m.id}/resolve/main/`, `${m.id}/resolve/${m.rev}/`) // the library asks for 'main' now and then
  if (!u.startsWith(host) || (opt.method && opt.method !== 'GET')) return fetch(url, opt)
  const range = new Headers(opt.headers || {}).get('range')
  try {
    const sub = subs.get(u); if (range && sub) return new Response('x', { status: 206, headers: { 'content-range': 'bytes 0-0/1', 'content-length': '1' } })
    const b = sub ? sub[1](await getFile(sub[0])) : await getFile(u)
    return range ? new Response(b.slice(0, 1), { status: 206, headers: { 'content-range': `bytes 0-0/${b.length}`, 'content-length': '1' } }) : new Response(b, { headers: { 'content-length': String(b.length) } })
  } catch (e) { if (e.fatal) return new Response('', { status: 404 }); throw e }
}
export function setupTransformers(env, o) {
  setHost(o.modelHost); env.allowLocalModels = false; env.remoteHost = host; env.useBrowserCache = false; env.fetch = cachedFetch
  if (env.backends.onnx.wasm) env.backends.onnx.wasm.numThreads = o.threads || 1
}
