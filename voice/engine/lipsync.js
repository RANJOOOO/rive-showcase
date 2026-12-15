// Phonemes + Kokoro's own durations + the rendered audio -> continuous mouth curves at 100 Hz.
// Each phoneme pulls on four channels with a dominance that fades over time (Cohen & Massaro style), so shapes blend;
// lip closures for M/B/P and lip-teeth contact for F/V are then enforced on top, because those must be seen.

export const RATE = 100, CH = 4 // jaw, wide, teeth, tongue

//        jaw   wide  teeth tongue  how strongly it holds: jaw  lips teeth tongue
const V = {
  i: [.24, .88, .28, .20, 1, 1, .8, .5], ɪ: [.32, .52, .20, .15, .8, .7, .6, .4], ᵻ: [.30, .45, .20, .15, .7, .6, .6, .4],
  e: [.44, .60, .20, .10, 1, .9, .6, .4], ɛ: [.54, .42, .14, .10, 1, .8, .6, .4], æ: [.80, .48, .14, .08, 1.2, .9, .6, .4],
  a: [.94, .16, .08, .05, 1.3, .7, .6, .4], ɑ: [.92, .00, .04, .04, 1.3, .7, .6, .4], ɐ: [.48, .05, .08, .06, .8, .4, .5, .4],
  ʌ: [.62, .04, .08, .06, 1, .6, .5, .4], ə: [.36, .04, .08, .08, .6, .3, .4, .4], ɔ: [.74, -.50, .02, .04, 1.2, 1.1, .6, .4],
  o: [.58, -.72, .00, .04, 1.1, 1.3, .7, .4], ʊ: [.34, -.62, .02, .06, .9, 1, .7, .4], u: [.26, -.95, .00, .08, 1, 1.5, .8, .4],
  ɜ: [.40, -.30, .10, .22, 1, .9, .6, .6], ɚ: [.36, -.28, .10, .22, .9, .8, .6, .6], ɒ: [.80, -.35, .02, .04, 1.2, .9, .6, .4]
}
const C = {
  p: [0, 0, 0, 0, .8, .15, .6, .3], b: [0, 0, 0, 0, .8, .15, .6, .3], m: [0, 0, 0, 0, .8, .15, .6, .3],
  f: [.10, .12, 1, .02, 1.1, .6, 1.8, .5], v: [.10, .12, .95, .02, 1.1, .6, 1.8, .5],
  s: [.09, .50, .95, .10, 1.1, .7, 1.6, .5], z: [.09, .48, .92, .10, 1.1, .7, 1.6, .5],
  ʃ: [.18, -.48, .85, .10, 1, 1.1, 1.5, .5], ʒ: [.18, -.48, .82, .10, 1, 1.1, 1.5, .5],
  t: [.18, .18, .46, .55, .8, .3, .8, 1], d: [.20, .15, .40, .58, .8, .3, .8, 1], n: [.20, .12, .28, .62, .8, .3, .7, 1.1], ɾ: [.30, .12, .20, .50, .6, .2, .5, .9],
  l: [.38, .08, .14, 1, .8, .35, .8, 1.8], θ: [.22, .14, .45, 1, 1, .5, 1.2, 1.9], ð: [.22, .12, .40, .95, 1, .45, 1.1, 1.8],
  ɹ: [.26, -.50, .10, .25, .8, 1, .7, .7], w: [.14, -1, 0, .02, 1.1, 1.9, 1, .5], j: [.20, .72, .25, .22, .8, .9, .7, .5],
  k: [.30, .06, .12, .08, .5, .15, .4, .5], ɡ: [.30, .04, .10, .08, .5, .15, .4, .5], ŋ: [.28, .06, .10, .10, .5, .15, .4, .5], h: [.36, .04, .06, .04, .25, .08, .3, .3], ʔ: [.25, 0, .05, .05, .2, .05, .2, .2]
}
const REST = [0, 0, 0, 0, 1, .7, .9, .9]
const ALIAS = { g: 'ɡ', r: 'ɹ', 'ɫ': 'l', 'ɝ': 'ɜ', 'ʤ': 'ʒ', 'ʧ': 'ʃ', 'x': 'k' }
const isSkip = c => c === 'ˈ' || c === 'ˌ', isLong = c => c === 'ː' || c === '̃' || c === 'ʰ', isPause = c => !c || /[;:,.!?—…"“”()]/.test(c)
const ss = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)

/** times[i]..times[i+1] = seconds of token i. Kokoro rounds each duration to whole 25 ms frames. */
export function tokenTimes(durations, samples, rate = 24000) {
  const t = new Float32Array(durations.length + 1); let s = 0
  for (let i = 0; i < durations.length; i++) { s += Math.max(1, Math.round(durations[i])); t[i + 1] = s }
  const k = samples / rate / s; for (let i = 0; i < t.length; i++) t[i] *= k
  return t
}

export function envelope(pcm, rate = 24000) {
  const hop = rate / RATE, n = Math.ceil(pcm.length / hop), e = new Float32Array(n), w = hop * 0.9
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let k = Math.max(0, Math.round((i + .5) * hop - w)); k < Math.min(pcm.length, (i + .5) * hop + w); k += 2) { s += pcm[k] * pcm[k]; c++ } e[i] = Math.sqrt(s / Math.max(1, c)) }
  const sorted = Float32Array.from(e).sort(), ref = Math.max(.01, sorted[Math.floor(n * .92)]); for (let i = 0; i < n; i++) e[i] = Math.min(1.2, e[i] / ref)
  return e
}

/** segments: {c, s, e, stress} in seconds, pauses included */
export function segments(phonemes, at, times) {
  const seg = []; let stress = 0, pend = -1
  for (let i = 0; i < at.length; i++) {
    const c = at[i] < 0 ? '' : phonemes[at[i]], s = times[i], e = times[i + 1], last = seg[seg.length - 1]
    if (isSkip(c)) { stress = c === 'ˈ' ? 2 : 1; pend = s; continue }
    if (isLong(c) && last) { last.e = e; continue }
    if (c === ' ') { if (last && last.c) last.e = (s + e) / 2; pend = (s + e) / 2; continue }
    if (isPause(c)) { if (last && !last.c) last.e = e; else seg.push({ c: '', s: pend >= 0 ? pend : s, e, stress: 0 }); pend = -1; continue }
    seg.push({ c: ALIAS[c] || c, s: pend >= 0 ? pend : s, e, stress }); pend = -1; if (V[ALIAS[c] || c]) stress = 0
  }
  return seg
}

// Kokoro's durations run late against the audio it renders (about 60 ms, measured on spectrograms), and not evenly.
// Slide every boundary to where the sound really changes: hiss for S/F, silence for stops and pauses, voice for vowels.
const HISS = { s: 1, z: .7, ʃ: 1, ʒ: .7, f: .6, θ: .45 }, STOP = new Set(['p', 'b', 't', 'd', 'k', 'ɡ', ''])
export function align(seg, pcm, env, rate = 24000) {
  const n = env.length, hop = rate / RATE, hf = new Float32Array(n)
  for (let i = 0; i < n; i++) { let d = 0, e = 1e-7; const a = Math.max(1, Math.round((i - .4) * hop)), b = Math.min(pcm.length, (i + 1.4) * hop); for (let k = a; k < b; k++) { const v = pcm[k] - pcm[k - 1]; d += v * v; e += pcm[k] * pcm[k] } hf[i] = Math.min(1, Math.max(0, (d / e - .12) / .7)) * Math.min(1, env[i] * 8) }
  const NC = 4, sum = Array.from({ length: NC }, () => new Float32Array(n + 1)) // prefix sums: hiss, closure, vowel, other voiced
  for (let i = 0; i < n; i++) { const e = Math.min(1, env[i] * 1.3), h = hf[i]; sum[0][i + 1] = sum[0][i] + 1.6 * h - .5; sum[1][i + 1] = sum[1][i] + .9 * (1 - e) - .45 - .3 * h; sum[2][i + 1] = sum[2][i] + e - h - .45; sum[3][i + 1] = sum[3][i] + .45 * e - .9 * h - .05 }
  const cls = c => HISS[c] ? 0 : STOP.has(c) ? 1 : V[c] ? 2 : 3
  const OFF = []; for (let o = -14; o <= 3; o++) OFF.push(o)
  const K = OFF.length, N = seg.length; if (!N) return seg
  const at = (arr, t) => arr[Math.max(0, Math.min(n, t))]
  let cost = new Float64Array(K); const back = []
  for (let k = 0; k < K; k++) cost[k] = .04 * (OFF[k] + 6) ** 2
  for (let i = 0; i < N; i++) { // boundary i -> boundary i+1
    const g = seg[i], c = sum[cls(g.c)], s0 = Math.round(g.s * RATE), e0 = Math.round(g.e * RATE), next = new Float64Array(K).fill(1e9), bk = new Int8Array(K)
    for (let k = 0; k < K; k++) for (let q = 0; q < K; q++) { const s = s0 + OFF[q], e = e0 + OFF[k]; if (e - s < 2) continue; const m = cls(g.c) === 1 && g.c ? s + Math.ceil((e - s) * .6) : e, v = cost[q] - (at(c, m) - at(c, s)) + .05 * (OFF[k] - OFF[q]) ** 2 + .012 * (OFF[k] + 6) ** 2; if (v < next[k]) { next[k] = v; bk[k] = q } }
    back.push(bk); cost = next
  }
  let k = cost.indexOf(Math.min(...cost)); const b = new Float32Array(N + 1)
  for (let i = N; i >= 0; i--) { b[i] = OFF[k] / RATE; if (i) k = back[i - 1][k] }
  return seg.map((g, i) => ({ ...g, s: Math.max(0, g.s + b[i]), e: Math.max(.01, g.e + b[i + 1]), s0: g.s, shift: b[i] }))
}

export function mouthCurves(seg, env, seconds) {
  const n = Math.ceil(seconds * RATE) + 1, out = new Float32Array(n * CH), num = new Float32Array(n * CH), den = new Float32Array(n * CH)
  const close = new Float32Array(n), bite = new Float32Array(n)
  // mouth comes to rest in real silence, but stays shaped through the short closures inside words
  const gate = new Float32Array(n), loud = i => { let m = 0; for (let k = Math.max(0, i - 6); k <= Math.min(env.length - 1, i + 7); k++) if (env[k] > m) m = env[k]; return m }
  for (const g of seg) {
    const v = V[g.c], p = v || C[g.c] || REST, mid = (g.s + g.e) / 2, half = (g.e - g.s) / 2, hold = half * (v ? .45 : .6)
    for (let ch = 0; ch < CH; ch++) {
      const a = p[4 + ch] * (g.stress === 2 ? 1.25 : 1), round = ch === 1 && p[1] < -.4
      const before = round ? .095 : v ? .065 : .05, after = round ? .07 : v ? .06 : .045, target = p[ch] * (ch === 0 && v ? (g.stress === 2 ? 1.08 : g.stress === 1 ? 1 : .88) : 1)
      const i0 = Math.max(0, Math.floor((mid - hold - before * 3.2) * RATE)), i1 = Math.min(n - 1, Math.ceil((mid + hold + after * 3.2) * RATE))
      for (let i = i0; i <= i1; i++) { const d = i / RATE - mid, x = Math.max(0, Math.abs(d) - hold) / (d < 0 ? before : after), w = a * Math.exp(-Math.pow(x, 1.6)); num[i * CH + ch] += w * target; den[i * CH + ch] += w }
    }
    if (g.c === 'p' || g.c === 'b' || g.c === 'm') bump(close, g.s, Math.max(g.s + .055, g.e - (g.c === 'm' ? .008 : .018)), .05, .045)
    if (g.c === 'f' || g.c === 'v') bump(bite, g.s, g.e, .05, .05)
  }
  function bump(a, s, e, up, down) { for (let i = Math.max(0, Math.floor((s - up) * RATE)); i <= Math.min(n - 1, Math.ceil((e + down) * RATE)); i++) { const t = i / RATE, v = t < s ? ss((t - s + up) / up) : t > e ? ss((e + down - t) / down) : 1; if (v > a[i]) a[i] = v } }
  for (let i = 0; i < n; i++) gate[i] = ss((loud(i) - .03) / .12)
  for (let i = 0; i < n; i++) {
    let open = 0, gw = 0; for (let k = -4; k <= 4; k++) { const w = 5 - Math.abs(k); open += w * gate[Math.max(0, Math.min(n - 1, i + k))]; gw += w } open /= gw
    const gain = .66 + .42 * Math.pow(Math.min(1, env[Math.min(env.length - 1, i)] || 0), .7)
    let jaw = den[i * CH] > 1e-3 ? num[i * CH] / Math.max(.25, den[i * CH]) : 0, wide = den[i * CH + 1] > 1e-3 ? num[i * CH + 1] / Math.max(.25, den[i * CH + 1]) : 0
    let teeth = num[i * CH + 2] / Math.max(.3, den[i * CH + 2]), tongue = num[i * CH + 3] / Math.max(.3, den[i * CH + 3])
    jaw *= gain * open; wide *= open; teeth *= open; tongue *= open
    const f = bite[i]; if (f) { jaw += (Math.min(jaw, .1) - jaw) * f; teeth += (1 - teeth) * f; tongue *= 1 - f }
    const c = close[i]; if (c) { jaw *= 1 - c; teeth *= 1 - c; tongue *= 1 - c; wide *= 1 - .4 * c }
    out[i * CH] = Math.min(1, Math.max(0, jaw)); out[i * CH + 1] = Math.max(-1, Math.min(1, wide)); out[i * CH + 2] = Math.min(1, Math.max(0, teeth)); out[i * CH + 3] = Math.min(1, Math.max(0, tongue))
  }
  return out
}

export const wordTimes = (words, at, times) => words.map(w => { let a = -1, b = -1; for (let i = 0; i < at.length; i++) if (at[i] >= w.start && at[i] < w.end) { if (a < 0) a = i; b = i } return { text: w.text, at: w.at, s: a < 0 ? 0 : times[a], e: b < 0 ? 0 : times[b + 1] } })

/** one call used by the worker, the voice-pack builder and the plots */
export function analyse({ phonemes, words, at, durations, pcm }) {
  const times = tokenTimes(durations, pcm.length), seconds = pcm.length / 24000, env = envelope(pcm), seg = align(segments(phonemes, at, times), pcm, env)
  const shift = t => { let v = -.06; for (const g of seg) { if (g.s0 > t + 1e-3) break; v = g.shift } return Math.max(0, t + v) }
  return { seconds, seg, env, curves: mouthCurves(seg, env, seconds), words: wordTimes(words, at, times).map(w => ({ ...w, s: shift(w.s), e: shift(w.e) })) }
}
