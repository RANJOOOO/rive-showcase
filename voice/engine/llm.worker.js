// Optional deep brain: LFM2.5-350M on WebGPU, streamed sentence by sentence.
import { LIB, MODELS } from './config.js'
import { setupTransformers, onProgress } from './net.js'
let tf, gen, stop, chain = Promise.resolve()
const post = m => self.postMessage(m)
self.onmessage = ({ data: m }) => { if (m.abort) { stop?.interrupt(); return } chain = chain.then(() => m.load ? load(m.load) : talk(m)) }
async function load(o) {
  try {
    tf = await import(LIB.transformers); setupTransformers(tf.env, o); onProgress((u, a, b) => post({ progress: [u, a, b] }))
    gen = await tf.pipeline('text-generation', MODELS.llm.id, { revision: MODELS.llm.rev, device: 'webgpu', dtype: MODELS.llm.dtype })
    const t = await gen([{ role: 'user', content: 'Say hello.' }], { max_new_tokens: 6, do_sample: false }); if (!/[a-z]{2}/i.test(t[0].generated_text.at(-1).content)) throw new Error('the language model gives no usable text on this GPU')
    post({ ready: true })
  } catch (e) { post({ fail: String(e.message || e) }) }
}
const tidy = s => s.replace(/[*_#`~]|\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/×/g, ' times ').replace(/=/g, ' is ').replace(/\$(0(\.00)?)\b/g, 'nothing').replace(/\s+/g, ' ').trim()
async function talk({ id, messages }) {
  stop = new tf.InterruptableStoppingCriteria(); let buf = '', n = 0, out = '', first = 0; const t0 = performance.now()
  const flush = end => { // send whole sentences only
    for (;;) { const m = buf.match(/^[\s\S]*?[.!?](?=\s|$)(?!\s*$)/) || (end && buf.match(/^[\s\S]*[.!?]/)); if (!m || n >= 2) break; buf = buf.slice(m[0].length); const s = tidy(m[0]); if (/[a-z]/i.test(s) && !/\b(Maya|Tom|Ana|Leo|refunded|processed|business days|invoice was|\$)/.test(s)) { n++; out += s + ' '; post({ id, sentence: s }) } if (n >= 2) stop.interrupt() }
  }
  try { await gen(messages, { max_new_tokens: 64, do_sample: true, temperature: .3, top_p: .9, repetition_penalty: 1.05, stopping_criteria: stop, streamer: new tf.TextStreamer(gen.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: s => { first ||= performance.now() - t0; buf += s; flush(false) } }) }); flush(true) } catch (e) { post({ id, error: String(e.message || e) }) }
  post({ id, done: true, text: out.trim(), firstMs: Math.round(first), ms: Math.round(performance.now() - t0) })
}
