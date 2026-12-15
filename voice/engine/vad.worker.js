// Hearing: Silero VAD on every 32 ms frame, end-of-turn timing, and barge-in that ignores Pip's own voice.
import { LIB, MODELS, TURN } from './config.js'
import { getFile, fileUrl, setHost, onProgress } from './net.js'
let sess, ort, state, ctx = new Float32Array(64), sr, port, gen = 0
const FR = 512 / 16000, post = (m, t) => self.postMessage(m, t || [])
const hist = [], PRE = Math.ceil(TURN.preRoll / FR) // frames before speech started
let seg = null, run = 0, refEnv = 0, refHot = 0, leak = .15, micH = new Float32Array(32), refH = new Float32Array(32), hi = 0, floor = .004
const q = []; let busy = false

self.onmessage = async ({ data: m }) => {
  if (m.load) {
    try {
      setHost(m.load.modelHost); onProgress((u, a, b) => post({ progress: [u, a, b] }))
      ort = await import(LIB.ort + 'ort.webgpu.min.mjs'); ort.env.wasm.wasmPaths = { mjs: LIB.ort + 'ort-wasm-simd-threaded.asyncify.mjs', wasm: LIB.ort + 'ort-wasm-simd-threaded.asyncify.wasm' }; ort.env.wasm.numThreads = 1
      sess = await ort.InferenceSession.create(await getFile(fileUrl(MODELS.vad, MODELS.vad.file)), { executionProviders: ['wasm'] }); sr = new ort.Tensor('int64', BigInt64Array.from([16000n]), []); reset()
      await infer(new Float32Array(512)); reset(); post({ ready: true })
    } catch (e) { post({ fail: String(e.message || e) }) }
  }
  if (m.port) { port = m.port; port.onmessage = e => { q.push(e.data); pump() } }
  if (m.take) { if (seg && seg.id === m.take) seg = null } // the turn was accepted, the next speech is a new one
  if (m.clear) { seg = null; run = 0; hist.length = 0; reset() }
}
const reset = () => { state = new ort.Tensor('float32', new Float32Array(256), [2, 1, 128]); ctx.fill(0) }
async function infer(f) { const x = new Float32Array(576); x.set(ctx); x.set(f, 64); ctx.set(f.subarray(448)); const r = await sess.run({ input: new ort.Tensor('float32', x, [1, 576]), state, sr }); state = r.stateN; return r.output.data[0] }
async function pump() { if (busy || !sess) return; busy = true; while (q.length) { const d = q.shift(); try { frame(d, await infer(d.f)) } catch (e) { post({ fail: String(e) }) } } busy = false }

// how alike the last 0.6 s of microphone and loudspeaker loudness are, at the best delay (0 to 250 ms)
function echoLike() { let best = 0; const n = 18; for (let lag = 0; lag <= 8; lag++) { let a = 0, b = 0, aa = 0, bb = 0, ab = 0; for (let i = 0; i < n; i++) { const x = Math.sqrt(micH[(hi - i + 64) & 31]), y = Math.sqrt(refH[(hi - i - lag + 64) & 31]); a += x; b += y; aa += x * x; bb += y * y; ab += x * y } const c = (n * ab - a * b) / Math.sqrt(Math.max(1e-12, (n * aa - a * a) * (n * bb - b * b))); if (c > best) best = c } return best }

function frame({ f, t, ref }, p) {
  let e = 0; for (let i = 0; i < 512; i++) e += f[i] * f[i]; const rms = Math.sqrt(e / 512)
  hi = (hi + 1) & 31; micH[hi] = rms; refH[hi] = ref; refEnv = Math.max(ref, refEnv * .86); refHot = ref > .004 ? 10 : refHot - 1; const talking = refHot > 0
  if (p < .2) floor += (Math.min(rms, .05) - floor) * .03
  let speech
  if (talking && !seg) {
    const expect = leak * refEnv, strong = p > TURN.onTalking && rms > Math.max(.008, floor * 2.5, expect * 1.7)
    if (!strong && refEnv > .02) leak = Math.min(1, Math.max(.002, rms > expect ? leak * 1.3 : leak * .98)) // learn how loud his voice still is in the microphone (about the 93rd percentile)
    speech = strong
  } else speech = p > (seg ? TURN.off : TURN.on) && rms > (seg ? 0 : Math.max(.0015, floor * 1.3))
  hist.push(f); if (hist.length > PRE + 8) hist.shift()
  if (!seg) {
    run = speech ? run + 1 : Math.max(0, run - 1)
    if (run >= (talking ? TURN.bargeFrames : 2)) {
      if (talking && echoLike() > .86) { run = 1; return }
      const k = Math.min(hist.length, PRE + run); seg = { id: ++gen, buf: hist.slice(-k), voiced: run, last: t, start: t - run * FR, sil: 0, stage: 0, ver: 0, barge: talking }; run = 0
      post({ start: seg.id, at: seg.start, barge: talking })
    }
    return
  }
  seg.buf.push(f)
  if (speech) { seg.voiced++; seg.last = t; if (seg.stage) { seg.stage = 0; seg.ver++; post({ resume: seg.id }) } seg.sil = 0 } else seg.sil = t - seg.last
  const s = seg.sil, dur = seg.buf.length * FR
  if (s >= TURN.speculate && seg.stage === 0) {
    seg.stage = 1
    if (seg.voiced * FR < TURN.minSpeech) { if (s > .3) { post({ drop: seg.id }); seg = null } else seg.stage = 0; return }
    audio('spec')
  } else if (s >= TURN.commit && seg.stage === 1) { seg.stage = 2; post({ quiet: seg.id }) } else if (s >= TURN.commitSlow && seg.stage === 2) { seg.stage = 3; post({ end: seg.id }) }
  else if (!seg.stage && seg.partial !== undefined ? seg.buf.length - seg.partial >= 28 : seg.buf.length === 34) { seg.partial = seg.buf.length; audio('partial') } // live words while someone talks for longer
  if (seg && dur > TURN.maxUtterance) { if (seg.stage < 1) audio('spec'); seg.stage = 3; post({ end: seg.id }) }
}
function audio(kind) { // trailing silence is cut to 100 ms: shorter input, faster transcript
  const cut = kind === 'spec' ? Math.max(0, Math.round(seg.sil / FR) - 3) : 0, b = cut ? seg.buf.slice(0, -cut) : seg.buf, a = new Float32Array(b.length * 512); b.forEach((x, i) => a.set(x, i * 512))
  post({ [kind]: seg.id, ver: seg.ver, audio: a, last: seg.last, voiced: seg.voiced * FR, barge: seg.barge }, [a.buffer])
}
