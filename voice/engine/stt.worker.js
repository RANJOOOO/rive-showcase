// Speech to text: Moonshine on WebAssembly. If this computer turns out to be slow at it and has WebGPU, the encoder moves there.
// The half-precision encoder gives wrong text on WebGPU, so it is widened to fp32 in memory first (onnx-f32.js).
import { LIB, MODELS } from './config.js'
import { setupTransformers, onProgress, substitute, fileUrl } from './net.js'
import { toFloat32 } from './onnx-f32.js'
let model, proc, tok, stop, next = null, busy = false, now = null, perSec = .15 // perSec: encoder seconds per second of audio, learned
const yieldCh = new MessageChannel(), breathe = () => new Promise(r => { yieldCh.port1.onmessage = r; yieldCh.port2.postMessage(0) })
const post = m => self.postMessage(m)
self.onmessage = async ({ data: m }) => {
  if (m.load) {
    try {
      const tf = await import(LIB.transformers), M = m.load.small ? MODELS.sttSmall : MODELS.stt; setupTransformers(tf.env, m.load); onProgress((u, a, b) => post({ progress: [u, a, b] }))
      const o = { revision: M.rev }, open = gpu => tf.MoonshineForConditionalGeneration.from_pretrained(M.id, { ...o, device: { encoder_model: gpu ? 'webgpu' : 'wasm', decoder_model_merged: 'wasm' }, dtype: { encoder_model: gpu ? 'fp32' : 'q8', decoder_model_merged: 'q8' }, session_options: { extra: { session: { disable_quant_qdq: '1', intra_op: { allow_spinning: '0' } } } } })
      proc = await tf.AutoProcessor.from_pretrained(M.id, o); model = await open(false); let gpu = false
      const wave = s => ({ input_values: new tf.Tensor('float32', new Float32Array(s * 16000).map((_, i) => Math.sin(i * i / 9e5) * .2), [1, s * 16000]) }), time = async (m, s) => { const t = performance.now(), d = Object.values(await m.sessions.model.run(wave(s)))[0].data; if (!d.every(Number.isFinite)) throw new Error('broken numbers'); return performance.now() - t }
      await time(model, 1); const cpu = await time(model, 3)
      if (m.load.gpu && cpu > 480) {
        substitute(fileUrl(M, 'onnx/encoder_model.onnx'), fileUrl(M, 'onnx/encoder_model_fp16.onnx'), toFloat32)
        try { const g = await open(true); for (const s of [1, 2, 3]) await time(g, s); if (await time(g, 3) < cpu * .7) { await model.dispose(); model = g; gpu = true } else await g.dispose() } catch (e) { post({ note: 'speech encoder on WebGPU not used: ' + (e.message || e) }) }
      }
      tok = proc.tokenizer; stop = new tf.InterruptableStoppingCriteria()
      // let messages in between tokens, so a transcript that is no longer wanted stops at once
      const D = model.sessions.decoder_model_merged, E = model.sessions.model, dr = D.run.bind(D), er = E.run.bind(E); D.run = async (...a) => { await breathe(); return dr(...a) }; E.run = async (...a) => { const t = performance.now(), r = await er(...a); if (now?.sec) perSec += ((performance.now() - t) / 1000 / now.sec - perSec) * .3; return r }
      await run(new Float32Array(16000).map(() => (Math.random() - .5) * .01)); post({ ready: true, device: gpu ? 'webgpu' : 'wasm' })
    } catch (e) { post({ fail: String(e.message || e) }) }
    return
  }
  if (m.abort) { if (now?.id === m.abort) { now.dead = true; stop.interrupt() } if (next?.id === m.abort) next = null; return }
  if (m.kind === 'partial' && (busy || perSec * m.audio.length / 16000 > .2)) return // live words are nice, a late answer is not
  next = m; if (busy) { if (now) { now.dead = true; stop.interrupt() } return } busy = true // only the newest audio matters
  while (next) { const j = now = next; next = null; j.sec = j.audio.length / 16000; const t = performance.now(); let text = ''; try { text = await run(j.audio) } catch (e) { post({ oops: String(e) }) } now = null; if (!j.dead) post({ id: j.id, ver: j.ver, kind: j.kind, text, ms: performance.now() - t }) }
  busy = false
}
async function run(a) {
  stop.reset()
  let pk = 0; for (const v of a) pk = Math.max(pk, Math.abs(v)); if (pk > .001) { const g = Math.min(12, .5 / pk); if (g > 1.3) for (let i = 0; i < a.length; i++) a[i] *= g }
  const ids = await model.generate({ ...await proc(a), max_new_tokens: Math.min(90, Math.ceil(a.length / 16000 * 7) + 6), stopping_criteria: stop }), s = tok.batch_decode(ids, { skip_special_tokens: true })[0].trim()
  return /(\b[\w']+\b)(\W+\1\b){3,}/i.test(s) || !/[a-z0-9]/i.test(s) ? '' : s
}
