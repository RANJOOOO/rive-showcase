// Pip's live voice: Kokoro-82M. Three ways to run it: 'webgpu' and 'wasm32' compute in fp32 from the half-size fp16 file,
// 'wasm' is the small 8 bit model for phones. With COOP/COEP headers wasm32 uses several threads and beats an integrated GPU.
import { LIB, MODELS, VOICE } from './config.js'
import { getFile, fileUrl, setHost, onProgress } from './net.js'
import { g2p, toIds } from './g2p.js'
import { makeClip } from './voice.js'
import { toFloat32 } from './onnx-f32.js'
let ort, sess, style, phonemize, words = new Map(), cache = new Map(), cacheSec = 0, jobs = [], busy = false
const NOSPIN = { session: { intra_op: { allow_spinning: '0' } } } // waiting threads must not burn cores the scene needs
const post = (m, t) => self.postMessage(m, t || [])
self.onmessage = async ({ data: m }) => {
  if (m.load) { try { await load(m.load) } catch (e) { post({ fail: String(e.message || e) }) } return }
  if (m.cancel) { jobs = jobs.filter(j => j.epoch !== m.cancel); return }
  jobs.push(m); if (busy) return; busy = true
  while (jobs.length) { const j = jobs.shift(); try { await say(j) } catch (e) { post({ id: j.id, epoch: j.epoch, error: String(e.message || e) }) } }
  busy = false
}
async function load(o) {
  setHost(o.modelHost); onProgress((u, a, b) => post({ progress: [u, a, b] })); const M = MODELS.tts, t0 = performance.now()
  ort = await import(LIB.ort + 'ort.webgpu.min.mjs'); ort.env.wasm.wasmPaths = { mjs: LIB.ort + 'ort-wasm-simd-threaded.asyncify.mjs', wasm: LIB.ort + 'ort-wasm-simd-threaded.asyncify.wasm' }; ort.env.wasm.numThreads = o.threads || 1; ort.env.webgpu.powerPreference = 'high-performance'
  const [p, s] = await Promise.all([import(LIB.phonemizer), getFile(fileUrl(M, `voices/${VOICE.name}.bin`))]); phonemize = p.phonemize; style = new Float32Array(s.buffer, 0, s.length >> 2)
  let device = o.voiceDevice
  const big = async ep => ort.InferenceSession.create(toFloat32(await getFile(fileUrl(M, M.gpu))), { executionProviders: [ep], extra: NOSPIN })
  if (device === 'webgpu') {
    try { sess = await big('webgpu'); const a = await synth('Hello there.'); let e = 0; for (const v of a.pcm) e += v * v; if (!(e / a.pcm.length > 1e-4)) throw new Error('silent or broken output') } catch (e) { post({ note: 'Kokoro on WebGPU failed (' + (e.message || e) + '), using WebAssembly' }); device = 'wasm32'; sess = null }
  }
  if (!sess && device === 'wasm32') try { sess = await big('wasm') } catch (e) { post({ note: 'fp32 voice failed: ' + e.message }); device = 'wasm' }
  if (!sess) sess = await ort.InferenceSession.create(await getFile(fileUrl(M, M.cpu)), { executionProviders: ['wasm'], extra: NOSPIN })
  await synth('Hi.'); const t = performance.now(), c = await synth('One more second of my voice.'); post({ ready: true, device, rtf: (performance.now() - t) / 1000 / (c.pcm.length / 24000), ms: performance.now() - t0 })
}
async function synth(text) {
  const g = await g2p(text, phonemize, words), { ids, at } = toIds(g.phonemes), n = Math.max(0, ids.length - 2)
  const r = await sess.run({ input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]), style: new ort.Tensor('float32', style.slice(n * 256, n * 256 + 256), [1, 256]), speed: new ort.Tensor('float32', [VOICE.speed], [1]) })
  return { ...g, at, pcm: r.waveform.data, durations: r.durations.data }
}
async function say({ id, epoch, text }) {
  const t = performance.now(); let c = cache.get(text)
  if (!c) { c = makeClip(await synth(text)); delete c.seg; cache.set(text, c); cacheSec += c.seconds; for (const [k, v] of cache) { if (cacheSec < 60) break; cache.delete(k); cacheSec -= v.seconds } }
  const pcm = c.pcm.slice(), curves = c.curves.slice(); post({ id, epoch, pcm, curves, seconds: c.seconds, words: c.words, ms: performance.now() - t }, [pcm.buffer, curves.buffer])
}
