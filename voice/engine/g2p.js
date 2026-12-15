// Text -> Kokoro phoneme string, with a map from every phoneme back to its word.
// Text clean-up and phoneme fixes follow kokoro-js 1.2.1 (Apache-2.0, hexgrad / Xenova).
// phonemize(text, lang) is injected so this file runs in a worker and in Node.

const clean = t => t
  .replace(/[‘’]/g, "'").replace(/[“”«»]/g, '"').replace(/[()]/g, ', ')
  .replace(/[^\S\n]+/g, ' ').replace(/\n+/g, '. ')
  .replace(/\bDr\.(?= [A-Z])/g, 'Doctor').replace(/\bMr\.(?= [A-Z])/g, 'Mister').replace(/\bMrs\.(?= [A-Z])/g, 'Missus')
  .replace(/(\d)\s*%/g, '$1 percent').replace(/&/g, ' and ')
  .replace(/(\d),(?=\d{3})/g, '$1').replace(/\$(\d+)(?:\.(\d\d))?/g, (_, d, c) => `${d} dollars${c ? ` and ${c} cents` : ''}`)
  .replace(/(\d+)\.(\d+)/g, (_, a, b) => `${a} point ${b.split('').join(' ')}`)
  .replace(/\b(1[0-2]|[1-9]):([0-5]\d)\b/g, (_, h, m) => m === '00' ? `${h} o'clock` : m[0] === '0' ? `${h} oh ${m[1]}` : `${h} ${m}`)
  .replace(/\s+([,.!?;:])/g, '$1').replace(/([,.!?])(?:\s*,)+/g, '$1').trim()

const fix = s => s.replace(/ʲ/g, 'j').replace(/r/g, 'ɹ').replace(/x/g, 'k').replace(/ɬ/g, 'l').replace(/(?<=nˈaɪn)ti(?!ː)/g, 'di')

const PUNCT = /([;:,.!?—…"]+)/
const bare = s => s.replace(/[ˈˌː\s]/g, '')

// split `ph` (phonemes of a run of words) into words.length pieces using each word's own phonemes as a guide
function alignWords(words, solo, ph) {
  const sp = ph.split(' ').filter(Boolean)
  if (sp.length === words.length) return sp
  // espeak merged or split words: cheapest monotone assignment of characters to words (edit-distance DP)
  const a = [], owner = []
  solo.forEach((s, i) => { for (const c of bare(s)) { a.push(c); owner.push(i) } })
  const b = [...ph], n = a.length, m = b.length, W = m + 1, d = new Float32Array((n + 1) * W)
  for (let j = 1; j <= m; j++) d[j] = j
  for (let i = 1; i <= n; i++) { d[i * W] = i; for (let j = 1; j <= m; j++) { const soft = /[ˈˌː ]/.test(b[j - 1]) ? 0.05 : 1; d[i * W + j] = Math.min(d[(i - 1) * W + j - 1] + (a[i - 1] === b[j - 1] ? 0 : 0.9), d[(i - 1) * W + j] + 1, d[i * W + j - 1] + soft) } }
  const own = new Array(m).fill(-1); let i = n, j = m
  while (i > 0 && j > 0) {
    const soft = /[ˈˌː ]/.test(b[j - 1]) ? 0.05 : 1, v = d[i * W + j]
    if (Math.abs(v - d[(i - 1) * W + j - 1] - (a[i - 1] === b[j - 1] ? 0 : 0.9)) < 1e-4) { own[j - 1] = owner[i - 1]; i--; j-- } else if (Math.abs(v - d[i * W + j - 1] - soft) < 1e-4) j--; else i--
  }
  let last = words.length - 1
  for (let k = m - 1; k >= 0; k--) { if (own[k] < 0) own[k] = /[ˈˌ]/.test(b[k]) ? last : (own.slice(0, k).findLast(x => x >= 0) ?? last); last = own[k] }
  const out = words.map(() => ''); b.forEach((c, k) => { out[own[k]] += c })
  return out.map(s => s.trim())
}

/** @returns {{phonemes:string, words:{text:string, start:number, end:number, at:number}[]}}
 *  start/end index into phonemes; at = character offset of the word in the ORIGINAL text */
export async function g2p(text, phonemize, cache = new Map()) {
  const solo = async w => { let p = cache.get(w); if (p === undefined) { p = fix((await phonemize(w, 'en-us')).join(' ')); if (cache.size > 3000) cache.clear(); cache.set(w, p) } return p }
  const src = clean(text), words = []
  let out = ''
  for (const part of src.split(PUNCT)) {
    if (!part) continue
    if (PUNCT.test(part)) { out = out.trimEnd() + part.replace(/"/g, ''); continue }
    const ws = part.trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)); if (!ws.length) continue
    if (out && !out.endsWith(' ')) out += ' '
    const ph = fix((await phonemize(ws.join(' '), 'en-us')).join(' ')).replace(/ z(?= |$)/g, 'z').trim()
    const pieces = ph.split(' ').length === ws.length ? ph.split(' ') : alignWords(ws, await Promise.all(ws.map(solo)), ph)
    ws.forEach((w, i) => { if (i) out += ' '; const start = out.length; out += pieces[i]; words.push({ text: w, start, end: out.length, at: 0 }) })
  }
  // find each spoken word again in the original text (normalised words such as "90 percent" keep the nearest offset)
  let from = 0; const low = text.toLowerCase()
  for (const w of words) { const k = low.indexOf(w.text.toLowerCase().replace(/[^\p{L}\p{N}'].*$/u, ''), from); if (k >= 0 && k - from < 40) { w.at = k; from = k + 1 } else w.at = from }
  return { phonemes: out.trim(), words }
}

// Kokoro v1.0 vocabulary (tokenizer.json of the pinned model), so no tokenizer download is needed
export const VOCAB = {"$":0,";":1,":":2,",":3,".":4,"!":5,"?":6,"—":9,"…":10,"\"":11,"(":12,")":13,"“":14,"”":15," ":16,"̃":17,"ʣ":18,"ʥ":19,"ʦ":20,"ʨ":21,"ᵝ":22,"ꭧ":23,"A":24,"I":25,"O":31,"Q":33,"S":35,"T":36,"W":39,"Y":41,"ᵊ":42,"a":43,"b":44,"c":45,"d":46,"e":47,"f":48,"h":50,"i":51,"j":52,"k":53,"l":54,"m":55,"n":56,"o":57,"p":58,"q":59,"r":60,"s":61,"t":62,"u":63,"v":64,"w":65,"x":66,"y":67,"z":68,"ɑ":69,"ɐ":70,"ɒ":71,"æ":72,"β":75,"ɔ":76,"ɕ":77,"ç":78,"ɖ":80,"ð":81,"ʤ":82,"ə":83,"ɚ":85,"ɛ":86,"ɜ":87,"ɟ":90,"ɡ":92,"ɥ":99,"ɨ":101,"ɪ":102,"ʝ":103,"ɯ":110,"ɰ":111,"ŋ":112,"ɳ":113,"ɲ":114,"ɴ":115,"ø":116,"ɸ":118,"θ":119,"œ":120,"ɹ":123,"ɾ":125,"ɻ":126,"ʁ":128,"ɽ":129,"ʂ":130,"ʃ":131,"ʈ":132,"ʧ":133,"ʊ":135,"ʋ":136,"ʌ":138,"ɣ":139,"ɤ":140,"χ":142,"ʎ":143,"ʒ":147,"ʔ":148,"ˈ":156,"ˌ":157,"ː":158,"ʰ":162,"ʲ":164,"↓":169,"→":171,"↗":172,"↘":173,"ᵻ":177}
/** ids incl. start/end token, plus the phoneme index of every id (-1 for start/end) */
export function toIds(ph) { const ids = [0], at = [-1]; for (let i = 0; i < ph.length && ids.length < 510; i++) { const v = VOCAB[ph[i]]; if (v !== undefined && ph[i] !== '$') { ids.push(v); at.push(i) } } ids.push(0); at.push(-1); return { ids, at } }
