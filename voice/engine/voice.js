// Kokoro output -> a trimmed, level-matched clip with mouth curves and word times. Shared by the worker and the pack builder.
import { analyse, RATE, CH } from './lipsync.js'

/** r = {phonemes, words, at, durations, pcm}; returns {pcm, curves, words, seconds, seg} */
export function makeClip(r) {
  const a = analyse(r), env = a.env, n = env.length; let i0 = 0, i1 = n - 1
  while (i0 < n && env[i0] < .025) i0++; while (i1 > i0 && env[i1] < .03) i1--
  i0 = Math.max(0, i0 - 5); i1 = Math.min(n, i1 + 9)
  const t0 = i0 / RATE, pcm = r.pcm.slice(i0 * 240, i1 * 240), curves = a.curves.slice(i0 * CH, (i1 + 1) * CH)
  let pk = 0; const loud = []; for (let i = i0; i < i1; i++) loud.push(env[i]); for (const v of pcm) pk = Math.max(pk, Math.abs(v))
  let s = 0, c = 0; for (let i = 0; i < pcm.length; i++) if (env[i0 + Math.floor(i / 240)] > .25) { s += pcm[i] * pcm[i]; c++ }
  const g = Math.min(.13 / Math.sqrt(s / Math.max(1, c)), .97 / Math.max(.01, pk)), N = pcm.length; for (let i = 0; i < N; i++) pcm[i] *= g * Math.min(1, i / 120, (N - 1 - i) / 480)
  return { pcm, curves, seconds: N / 24000, words: a.words.map(w => ({ text: w.text, at: w.at, s: Math.max(0, w.s - t0), e: Math.max(0, w.e - t0) })), seg: a.seg.map(g => ({ c: g.c, s: g.s - t0, e: g.e - t0 })) }
}
