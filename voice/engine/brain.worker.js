import { LIB, MODELS } from './config.js'
import { setupTransformers, onProgress } from './net.js'
import { Brain } from './brain.js'
let brain
self.onmessage = async ({ data: m }) => {
  if (m.load) {
    try {
      const tf = await import(LIB.transformers); setupTransformers(tf.env, m.load); onProgress((u, a, b) => self.postMessage({ progress: [u, a, b] }))
      const ex = await tf.pipeline('feature-extraction', MODELS.embed.id, { revision: MODELS.embed.rev, device: 'wasm', dtype: 'q8' })
      brain = new Brain(async a => { const o = await ex(a, { pooling: 'mean', normalize: true }), d = o.dims[1]; return a.map((_, i) => o.data.slice(i * d, i * d + d)) }, m.load); await brain.load(); self.postMessage({ ready: true })
    } catch (e) { self.postMessage({ fail: String(e.message || e) }) }
  } else if (m.commit) brain.commit(m.commit)
  else if (m.think) { const t = performance.now(); try { const r = await brain.think(m.think, m); self.postMessage({ id: m.id, r, ms: performance.now() - t }) } catch (e) { self.postMessage({ id: m.id, error: String(e.stack || e) }) } }
}
