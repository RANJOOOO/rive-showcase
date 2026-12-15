// Pip's voice agent. Everything runs on the visitor's device: hearing, speech to text, brain, voice, lip-sync.
// This file is the conductor: workers do the heavy work, the main thread only schedules audio and reads curves.
import { MODELS, RUNTIME_MB, VOICE, TURN } from './config.js'
import { chatMessages } from './brain.js'

const here = f => new URL(f, import.meta.url)
const key = s => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
const GAP = .11, LEAD = .04 // pause between sentences; how far the lips run ahead of the sound
const sentences = t => (key(t).match(/[^.!?]+(?:\.(?=\d)[^.!?]*)*[.!?]+["')]*|[^.!?]+$/g) || []).map(s => s.trim()).filter(s => /[\p{L}\p{N}]/u.test(s))

/** caption phrases: under 60 characters, broken at commas or words */
function phrases(text) {
  const out = []; let at = 0
  while (text.length - at > 58) {
    const w = text.slice(at, at + 58); let cut = Math.max(w.lastIndexOf(', '), w.lastIndexOf('; '), w.lastIndexOf(': ')) + 1
    if (cut < 18) cut = text.length - at < 100 ? w.lastIndexOf(' ', Math.ceil((text.length - at) / 2) + 6) : w.lastIndexOf(' ')
    if (cut < 1) cut = 58
    out.push({ at, text: text.slice(at, at + cut).trim() }); at += cut; while (text[at] === ' ') at++
  }
  out.push({ at, text: text.slice(at).trim() }); return out.filter(p => p.text)
}

export function createEngine(options) { return new Engine(options) }

class Engine extends EventTarget {
  state = 'idle'
  #o; #w = {}; #ready = null; #ctx; #g = {}; #pack = null; #inbox = { refund: false, email: false, chat: false, bug: false }
  #clips = new Map(); #jobs = new Map(); #thinks = new Map(); #n = 0; #epoch = 0
  #utt = null; #cut = null; #turn = null; #timer = 0; #capTimer = 0; #events = []
  #mouth = { jaw: 0, wide: 0, teeth: 0, tongue: 0, talking: 0 }; #play = []; #off = 0; #lastPoll = 0; #lat = 0; #latAt = 0
  #level = 0; #time = new Float32Array(1024); #freq = new Uint8Array(1024); #bands = null; #spec = new Float32Array(24)
  #mic = null; #muted = false; #voice = null; #voiceState = 'off'; #deep = 'off'; #deepReady = null; #prog = new Map(); #total = 1; #loaded = false; #llm = null; #pct = 0

  constructor(o = {}) {
    super(); const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
    const mobile = /Android|iPhone|iPad|Mobile/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
    this.#o = { modelHost: '', voiceDevice: 'auto', pack: true, small: mobile, eagerVoice: !mobile && !navigator.connection?.saveData, defaultColor: { hex: '#FF5F25', name: 'orange' }, micStream: null, log: false, ...globalThis.PIP_ENGINE, ...o }
    this.info = { mobile, gpu: '', webgpu: false, voiceDevice: '', threads: 1 }
  }

  // ---------------------------------------------------------------- loading
  load() { return this.#ready ??= this.#load().catch(e => { this.#ready = null; this.#emit('error', { message: `Pip could not wake up: ${e.message}`, fatal: true }); throw e }) }
  async #load() {
    const cores = navigator.hardwareConcurrency || 4; this.info.threads = globalThis.crossOriginIsolated ? Math.max(1, Math.min(4, cores >> 1)) : 1
    let ad = null; try { ad = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }) } catch { /* no WebGPU */ }
    this.info.webgpu = !!ad; this.info.gpu = ad ? [ad.info?.vendor, ad.info?.architecture].filter(Boolean).join(' ') || 'unknown' : 'none'
    if (!ad) { this.#deep = 'none'; this.#emit('error', { message: 'No WebGPU in this browser: new sentences take longer and the deep brain is off.', fatal: false }) }
    this.#audio()
    const stt = this.#o.small ? MODELS.sttSmall : MODELS.stt, gpuEar = !!ad && !this.info.mobile && this.#o.gpuEar !== false; this.#total = RUNTIME_MB + MODELS.vad.mb + stt.mb + MODELS.embed.mb + (this.#o.pack ? 9.5 : 0)
    const [, , brain, pack] = await Promise.allSettled([this.#start('vad'), this.#start('stt', { small: this.#o.small, gpu: gpuEar }), this.#start('brain', { defaultColor: this.#o.defaultColor }), this.#o.pack ? this.#loadPack() : null])
    if (brain.status === 'rejected') throw new Error(brain.reason.message)
    if (pack.status === 'rejected') this.#log('voice pack missing, every sentence will be made live', pack.reason)
    if (!this.#w.vad?.ok || !this.#w.stt?.ok) { if (!this.#w.vad?.ok && !this.#w.stt?.ok && !navigator.onLine) throw new Error('the connection dropped'); this.#emit('error', { message: 'Pip cannot hear in this browser, but you can type to him.', fatal: false }) }
    this.info.hearing = this.#w.stt?.info?.device || 'none'; this.#loaded = true; this.#progress('Ready', 1)
    if (!this.#pack) this.#loadVoice().catch(() => {}); else if (this.#o.eagerVoice) this.#whenQuiet(() => this.#loadVoice().catch(() => {}))
  }
  /** heavy background loading waits for a calm moment, so it never slows an answer down */
  #whenQuiet(f) { let calm = 0; const i = setInterval(() => { calm = this.#utt || this.#turn ? 0 : calm + 1; if (calm >= 6) { clearInterval(i); f() } }, 1000) }
  #start(name, extra = {}) {
    const w = new Worker(here(`./${name}.worker.js`), { type: 'module', name: 'pip-' + name }); const slot = this.#w[name] = { w, ok: false }
    return new Promise((ok, no) => {
      w.onerror = e => { slot.ok = false; no(new Error(e.message || name + ' worker failed')) }
      w.onmessage = ({ data: m }) => {
        if (m.progress) { const [u, a, b] = m.progress; this.#prog.set(u, [a, b]); this.#progress(name) } else if (m.ready) { slot.ok = true; slot.info = m; ok(m) }
        else if (m.fail) { this.#log(name, m.fail); slot.ok ? this.#emit('error', { message: m.fail, fatal: false }) : no(new Error(m.fail)) } else if (m.note) this.#log(m.note)
        else this['on_' + name]?.(m)
      }
      w.postMessage({ load: { modelHost: this.#o.modelHost && new URL(this.#o.modelHost, location.href).href, threads: name === 'tts' ? this.info.threads : name === 'stt' ? Math.min(2, this.info.threads) : 1, ...extra } })
    })
  }
  #progress(name, pct) {
    let a = 0; for (const [x] of this.#prog.values()) a += x; a /= 1e6
    if (this.#loaded && this.#deep !== 'loading' && pct !== 1) return
    const p = this.#deep === 'loading' ? Math.min(.99, (a - this.#deepBase) / this.#deepTotal) : pct ?? Math.min(.98, a / this.#total); this.#pct = Math.max(this.#deep === 'loading' ? 0 : this.#pct, p)
    this.#emit('progress', { pct: this.#pct, label: { vad: 'Opening ears', stt: 'Learning to listen', brain: 'Warming up the brain', pack: 'Clearing throat', llm: 'Waking the deep brain', tts: 'Tuning the voice' }[name] || name, loadedMB: Math.round(a * 10) / 10 })
  }
  #deepBase = 0; #deepTotal = 1
  async #loadPack() {
    const j = await (await fetch(here('./pack/voice.json'))).json(), r = await fetch(here('./pack/voice.bin')); if (!r.ok) throw new Error('no pack')
    const b = await r.arrayBuffer(); this.#prog.set('pack', [b.byteLength, b.byteLength]); this.#pack = { clips: j.clips, b }; this.#progress('pack')
  }
  /** the live voice, needed only for sentences that are not in the pack */
  #loadVoice() {
    return this.#voice ??= (async () => {
      this.#voiceState = 'loading'; const dev = this.#o.voiceDevice === 'auto' ? (this.info.mobile ? 'wasm' : /nvidia|apple/.test(this.info.gpu) ? 'webgpu' : this.info.threads > 2 ? 'wasm32' : 'wasm') /* not on integrated graphics: it froze the scene for up to a second */ : this.#o.voiceDevice
      const m = await this.#start('tts', { voiceDevice: dev }); this.info.voiceDevice = m.device; this.info.voiceRtf = +m.rtf.toFixed(2); this.#voiceState = 'ready'; this.#emit('voice', { device: m.device, rtf: m.rtf })
    })().catch(e => { this.#voiceState = 'failed'; this.#emit('error', { message: 'The live voice could not load, so new sentences appear as text only.', fatal: false }); throw e })
  }
  enableDeep() {
    if (this.#deep === 'none') { this.#emit('error', { message: 'The deep brain needs WebGPU, which this browser does not have.', fatal: false }); return Promise.resolve(false) }
    return this.#deepReady ??= (async () => {
      await this.load(); let a = 0; for (const [x] of this.#prog.values()) a += x; this.#deepBase = a / 1e6; this.#deepTotal = MODELS.llm.mb + (this.#voiceState === 'ready' ? 0 : (/nvidia|apple/.test(this.info.gpu) || this.info.threads > 2 ? MODELS.tts.mbGpu : MODELS.tts.mbCpu)); this.#deep = 'loading'; this.#pct = 0
      try { await Promise.all([this.#start('llm'), this.#loadVoice().catch(() => {})]); this.#progress('llm', 1); this.#deep = 'ready'; this.#emit('deep', { ready: true }); return true } catch (e) { this.#deep = 'off'; this.#deepReady = null; this.#w.llm?.w.terminate(); this.#emit('error', { message: 'The deep brain could not load. Pip still works without it.', fatal: false }); return false }
    })()
  }

  // ---------------------------------------------------------------- audio graph
  #audio() {
    if (this.#ctx) return; const c = this.#ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)({ latencyHint: 'interactive' }), g = this.#g
    g.voice = c.createGain(); g.out = c.createGain(); g.ana = c.createAnalyser(); g.micAna = c.createAnalyser()
    for (const a of [g.ana, g.micAna]) { a.fftSize = 2048; a.smoothingTimeConstant = .62; a.minDecibels = -82; a.maxDecibels = -22 }
    const d = c.createDelay(.05), dg = c.createGain(); d.delayTime.value = .0107; dg.gain.value = VOICE.robot // a whisper of metal: one short, quiet reflection
    g.voice.connect(g.out); g.voice.connect(d); d.connect(dg); dg.connect(g.out); g.out.gain.value = .95; g.out.connect(g.ana); g.out.connect(c.destination)
    const hz = c.sampleRate / 2048; this.#bands = new Uint16Array(25); for (let i = 0; i < 25; i++) this.#bands[i] = Math.max(i ? this.#bands[i - 1] + 1 : 3, Math.round(95 * (7600 / 95) ** (i / 24) / hz))
  }
  async start() {
    this.#audio(); const resume = this.#ctx.resume(); await this.load(); await resume
    if (this.#mic) return true
    let s = null
    try { s = (typeof this.#o.micStream === 'function' ? this.#o.micStream(this) : this.#o.micStream) || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, ...this.#o.constraints } }) } catch (e) {
      this.#emit('error', { message: e.name === 'NotFoundError' ? 'No microphone found. You can type to Pip instead.' : 'Microphone is off. You can type to Pip instead.', fatal: false }); this.#set('idle'); return false
    }
    if (!this.#w.vad?.ok || !this.#w.stt?.ok) { s.getTracks().forEach(t => t.stop()); return false }
    const c = this.#ctx, g = this.#g; await c.audioWorklet.addModule(here('./mic-worklet.js'))
    const node = new AudioWorkletNode(c, 'pip-mic', { numberOfInputs: 2, numberOfOutputs: 1 }), src = c.createMediaStreamSource(s), ch = new MessageChannel()
    this.#w.vad.w.postMessage({ clear: 1 }); this.#w.vad.w.postMessage({ port: ch.port1 }, [ch.port1]); node.port.postMessage({ port: ch.port2, on: !this.#muted }, [ch.port2])
    src.connect(node, 0, 0); g.out.connect(node, 0, 1); src.connect(g.micAna); const z = c.createGain(); z.gain.value = 0; node.connect(z); z.connect(c.destination)
    this.#mic = { s, node, src, z }; if (this.state === 'idle') this.#set('listening'); return true
  }
  mute(on) { this.#muted = !!on; if (this.#mic) { this.#mic.s.getAudioTracks().forEach(t => { t.enabled = !on }); this.#mic.node.port.postMessage({ on: !on }) } if (on) { this.#w.vad?.w.postMessage({ clear: 1 }); this.#turn = null; if (this.state === 'hearing') this.#set('listening') } }
  stop() {
    this.#interrupt(); this.#cut = null; this.#turn = null; this.#w.vad?.w.postMessage({ clear: 1 })
    if (this.#mic) { const m = this.#mic; this.#mic = null; m.node.port.postMessage({ on: false }); m.src.disconnect(); m.node.disconnect(); m.z.disconnect(); try { this.#g.out.disconnect(m.node) } catch { /* already gone */ } if (!this.#o.micStream) m.s.getTracks().forEach(t => t.stop()) }
    this.#set('idle')
  }

  // ---------------------------------------------------------------- hearing
  on_vad(m) {
    const T = this.#turn
    if (m.start) { if (this.#utt) this.#interrupt(true); this.#turn = { id: m.start, ver: 0, barge: m.barge, at: m.at }; clearTimeout(this.#capTimer); this.#set('hearing'); this.#emit('speechstart', { at: m.at, barge: m.barge }) }
    else if (m.spec) { if (!T || T.id !== m.spec) return; Object.assign(T, { ver: m.ver, last: m.last, voiced: m.voiced, text: null, r: null, sent: performance.now() }); this.#w.stt.w.postMessage({ kind: 'spec', id: m.spec, ver: m.ver, audio: m.audio }, [m.audio.buffer]) }
    else if (m.partial) this.#w.stt.w.postMessage({ kind: 'partial', id: m.partial, ver: m.ver, audio: m.audio }, [m.audio.buffer])
    else if (m.resume) { if (T?.id === m.resume) { T.quiet = T.end = false; T.r = null; T.text = null; T.ver++; this.#w.stt.w.postMessage({ abort: T.id }); this.#set('hearing') } }
    else if (m.quiet) { if (T?.id === m.quiet) { T.quiet = true; this.#set('thinking'); this.#tryCommit() } }
    else if (m.end) { if (T?.id === m.end) { T.end = true; this.#tryCommit() } }
    else if (m.drop) { if (T?.id === m.drop) { this.#turn = null; this.#falseAlarm() } }
  }
  async on_stt(m) {
    const T = this.#turn; if (!T || m.id !== T.id) return
    if (m.kind === 'partial') { if (T.text == null && m.text) this.#emit('heard', { text: m.text, final: false }); return }
    if (m.ver !== T.ver) return
    T.stt = m.ms; let text = m.text || ''; const bare = text.toLowerCase().replace(/[^a-z ]/g, '').trim()
    if (T.voiced < .4 && /^(you|thank you|thanks for watching|bye|oh|ah|uh|hm+|mm+|the|so|i|a)$/.test(bare)) text = '' // what speech models write for a cough or a click
    T.text = text; if (text) { this.#emit('heard', { text, final: false }); const ver = T.ver, r = await this.#think(text); if (this.#turn !== T || T.ver !== ver) return; T.r = r; r.utt = this.#prepare(r.say, r.acts) }
    this.#tryCommit()
  }
  #tryCommit() {
    const T = this.#turn; if (!T || !(T.quiet || T.end) || T.text == null) return
    if (!T.text) { if (!T.end && T.voiced > .5) return; this.#w.vad.w.postMessage({ take: T.id }); this.#turn = null; this.#falseAlarm(); return }
    if (!T.r || (!T.end && !T.r.complete)) return
    this.#w.vad.w.postMessage({ take: T.id }); this.#turn = null
    if (T.barge && this.#isEcho(T.text)) { this.#falseAlarm(); return }
    this.#emit('heard', { text: T.text, final: true }); this.#reply(T.r, { last: T.last, sttMs: T.stt, spec: T.sent })
  }
  /** nobody was really talking: pick the sentence up again */
  #falseAlarm() { const c = this.#cut; this.#cut = null; if (c?.segs.length) this.#run({ ...c, epoch: ++this.#epoch, at: 0, metrics: null }); else this.#set(this.#mic ? 'listening' : 'idle') }
  #isEcho(text) { if (!this.#cut) return false; const w = text.toLowerCase().match(/[a-z']+/g) || [], s = new Set(this.#cut.said.toLowerCase().match(/[a-z']+/g)); return w.length >= 2 && w.filter(x => s.has(x)).length / w.length > .75 }

  // ---------------------------------------------------------------- thinking
  #think(text) {
    const id = ++this.#n, inbox = { ...this.#inbox }; for (const a of this.#cut?.acts || []) this.#apply(inbox, a)
    return new Promise(ok => { this.#thinks.set(id, ok); this.#w.brain.w.postMessage({ id, think: text, inbox, deep: this.#deep === 'loading' ? 'off' : this.#deep }) })
  }
  on_brain(m) { const f = this.#thinks.get(m.id); this.#thinks.delete(m.id); if (m.error) { this.#log(m.error); f?.({ kind: 'unclear', say: ["Sorry, I didn't catch that."], acts: [], memory: null, complete: true }) } else f?.({ ...m.r, ms: m.ms }) }
  #apply(box, a) { if (a.type === 'file') box[a.card] = true; else if (a.type === 'reopen') box[a.card] = false; else if (a.type === 'fileAll' || a.type === 'reset') for (const k in box) box[k] = a.type === 'fileAll' }
  #reply(r, t) {
    const c = this.#cut; this.#cut = null // actions he was about to do still count, unless he was told to stop
    if (c && !/^(stop)$/.test(r.kind)) for (const a of c.acts) this.#act(a)
    if (r.memory) this.#w.brain.w.postMessage({ commit: r.memory })
    if (r.suggestDeep) this.#emit('suggestdeep', {})
    const u = r.utt || this.#prepare(r.say, r.acts); u.metrics = { ...t, brainMs: r.ms, kind: r.kind }
    if (r.kind === 'llm') { u.open = true; this.#llm = { id: ++this.#n, u, r }; this.#w.llm.w.postMessage({ id: this.#llm.id, messages: chatMessages(r.llm, { turns: r.memory.turns.slice(0, -1).filter(t => t.llm) }) }) }
    this.#set('thinking'); this.#run(u)
  }
  on_llm(m) {
    const L = this.#llm; if (!L || L.id !== m.id) return
    if (m.sentence) { L.got = true; const e = this.#prepare((this.info.voiceRtf || 1) > .7 ? m.sentence.split(/(?<=[^,]{18,},)\s+(?=[^,]{12,})/) : [m.sentence], []); L.u.segs.push(...e.segs); L.u.said += ' ' + m.sentence; this.#pump() }
    if (m.error) this.#log(m.error)
    if (m.done) { this.#emit('deepmetrics', { firstTokenMs: m.firstMs, totalMs: m.ms }); if (!L.got) L.u.segs.push(...this.#prepare(["I'd only be guessing, so I won't."], []).segs); L.u.open = false; this.#llm = null; const t = L.r.memory.turns.at(-1); if (m.text) { t.p = m.text; t.llm = true; L.r.memory.reply = [m.text] } this.#w.brain.w.postMessage({ commit: L.r.memory }); this.#pump() }
  }
  ask(text) { return this.#ask(String(text || '').trim()) }
  async #ask(text) {
    if (!text) return; const t0 = performance.now(); this.#audio(); this.#ctx.resume(); if (!this.#loaded) await this.load()
    if (this.#utt) this.#interrupt(true); this.#turn = null; this.#w.vad?.w.postMessage({ clear: 1 }); this.#emit('heard', { text, final: true }); this.#set('thinking')
    const r = await this.#think(text); this.#reply(r, { typed: t0 })
  }
  setInbox(b) { if (b) for (const k in this.#inbox) if (k in b) this.#inbox[k] = !!b[k] }

  // ---------------------------------------------------------------- speaking
  say(text) { const t = performance.now(); this.#audio(); this.#ctx.resume(); if (this.#utt) this.#interrupt(); this.#cut = null; const u = this.#prepare(sentences(String(text)), []); u.metrics = { typed: t, kind: 'say' }; this.#run(u) }
  /** sentences with {n} action marks -> utterance; starts fetching or rendering its audio at once */
  #prepare(say, acts) {
    const u = { epoch: ++this.#epoch, segs: [], at: 0, open: false, acts: [], said: '' }
    for (const raw of say) {
      const list = []; let text = '', k = 0; raw.replace(/\{(\d)\}/g, (m, n, i) => { text += raw.slice(k, i); k = i + m.length; list.push({ a: acts[+n], at: text.length }); return '' }); text = key(text + raw.slice(k))
      const s = { text, acts: list, clip: null }; s.p = this.#clip(text, u.epoch).then(c => { s.clip = c || { seconds: Math.max(.9, text.length / 15) * VOICE.rate, words: [], none: true } }, () => { s.clip = { seconds: Math.max(.9, text.length / 15) * VOICE.rate, words: [], none: true } }).then(() => this.#pump())
      u.segs.push(s); u.acts.push(...list.map(x => x.a)); u.said += ' ' + text
    }
    return u
  }
  async #clip(text, epoch) {
    const hit = this.#clips.get(text); if (hit) { this.#clips.delete(text); this.#clips.set(text, hit); return hit }
    const p = this.#pack?.clips[text]; let c
    if (p) {
      const [off, nf, nc, seconds, w] = p, words = []; for (let i = 0; i < w.length; i += 3) words.push({ at: w[i], s: w[i + 1] / 100, e: w[i + 2] / 100 })
      c = { buf: await this.#ctx.decodeAudioData(this.#pack.b.slice(off, off + nf)), q: new Uint8Array(this.#pack.b, off + nf, nc), seconds, words, ms: 0 }
    } else {
      await this.#loadVoice(); const id = ++this.#n, m = await new Promise((ok, no) => { this.#jobs.set(id, { ok, no, epoch }); this.#w.tts.w.postMessage({ id, epoch, text }) })
      const buf = this.#ctx.createBuffer(1, m.pcm.length, 24000); buf.copyToChannel(m.pcm, 0); const q = new Uint8Array(m.curves.length); for (let i = 0; i < q.length; i++) q[i] = i % 4 === 1 ? (m.curves[i] + 1) * 127.5 : m.curves[i] * 255
      c = { buf, q, seconds: m.seconds, words: m.words, ms: m.ms }
    }
    this.#clips.set(text, c); if (this.#clips.size > 48) this.#clips.delete(this.#clips.keys().next().value); return c
  }
  on_tts(m) { const j = this.#jobs.get(m.id); this.#jobs.delete(m.id); if (m.error) { this.#log(m.error); j?.no(new Error(m.error)) } else j?.ok(m) }
  #run(u) { this.#utt = u; const c = this.#ctx, g = this.#g.voice.gain; g.cancelScheduledValues(c.currentTime); g.setValueAtTime(1, c.currentTime); u.next = 0; u.src = []; this.#pump() }
  /** put every sentence that is ready on the clock, in order */
  #pump() {
    const u = this.#utt, c = this.#ctx; if (!u) return
    while (u.at < u.segs.length && u.segs[u.at].clip) {
      const s = u.segs[u.at++], k = s.clip, now = c.currentTime, t = Math.max(now + .012, u.next ? u.next + GAP : 0), R = VOICE.rate, len = k.seconds / R; s.t = t; s.end = t + len; u.next = s.end
      if (k.buf) { const b = c.createBufferSource(); b.buffer = k.buf; b.playbackRate.value = R; b.connect(this.#g.voice); b.start(t); b.onended = () => b.disconnect(); u.src.push(b); this.#play.push({ t, end: s.end, q: k.q, R }) }
      const when = at => { const w = k.words.find(w => w.at >= at - 1) || k.words.at(-1); return w ? t + w.s / R : t + len * at / Math.max(1, s.text.length) }
      for (const p of phrases(s.text)) this.#events.push({ t: p.at ? when(p.at) : t, cap: p.text, u })
      for (const x of s.acts) this.#events.push({ t: when(x.at), act: x.a, u })
      if (u.metrics && u.at === 1) { const M = u.metrics, at = this.#latency(), total = M.last != null ? (t + at - M.last) * 1000 : performance.now() - M.typed + (t + at - now) * 1000; u.metrics = null; this.#emit('metrics', { sttMs: Math.round(M.sttMs || 0), brainMs: Math.round((M.brainMs || 0) * 10) / 10, ttsFirstAudioMs: Math.round(k.ms || 0), totalMs: Math.round(total), kind: M.kind, live: !!k.ms, outputMs: Math.round(at * 1000), mic: M.last != null, audioAt: t + at }) }
    }
    this.#events.sort((a, b) => a.t - b.t); if (!this.#timer) this.#timer = setInterval(() => this.#tick(), 20)
  }
  #tick() {
    const u = this.#utt, t = this.#ctx.currentTime - this.#latency(); if (!u) { clearInterval(this.#timer); this.#timer = 0; return }
    while (this.#events.length && this.#events[0].t <= t) { const e = this.#events.shift(); if (e.u !== u) continue; if (this.state !== 'speaking') this.#set('speaking'); clearTimeout(this.#capTimer); if (e.cap) this.#emit('caption', { text: e.cap }); if (e.act) { const i = u.acts.indexOf(e.act); if (i >= 0) u.acts.splice(i, 1); this.#act(e.act) } }
    while (this.#play.length && this.#play[0].end < t - .3) this.#play.shift()
    if (!u.open && u.at >= u.segs.length && t > u.next + .05) { this.#utt = null; clearInterval(this.#timer); this.#timer = 0; this.#events.length = 0; this.#set(this.#mic ? 'listening' : 'idle'); this.#capTimer = setTimeout(() => { if (!this.#utt) this.#emit('caption', { text: '' }) }, 1100) }
  }
  #act(a) { this.#apply(this.#inbox, a); this.#emit('action', { ...a }) }
  /** fade the voice out and drop everything that was queued; keep = remember the rest in case it was a false alarm */
  #interrupt(keep) {
    const u = this.#utt; if (!u) return; const c = this.#ctx, g = this.#g.voice.gain, now = c.currentTime; this.#utt = null
    g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(0, now + TURN.fade); for (const b of u.src) { try { b.stop(now + TURN.fade + .01) } catch { /* not started */ } }
    this.#play = this.#play.filter(p => p.t < now + TURN.fade); for (const p of this.#play) if (p.end > now) p.cut = now // the mouth closes with the fade
    this.#events.length = 0; this.#w.tts?.w.postMessage({ cancel: u.epoch }); for (const [id, j] of this.#jobs) if (j.epoch === u.epoch && !keep) this.#jobs.delete(id)
    if (this.#llm) { this.#llm = null; this.#w.llm?.w.postMessage({ abort: 1 }) }
    const i = u.segs.findIndex(s => !s.end || s.end > now); this.#cut = keep ? { ...u, open: false, segs: i < 0 ? [] : u.segs.slice(i).map(s => ({ ...s, acts: s.acts.filter(x => u.acts.includes(x.a)), t: 0, end: 0 })), acts: [...u.acts] } : null
    clearInterval(this.#timer); this.#timer = 0; this.#emit('caption', { text: '' }); this.#emit('interrupted', { at: now })
  }
  #latency() { const n = performance.now(); if (n - this.#latAt > 500) { this.#latAt = n; const c = this.#ctx; this.#lat = Math.min(.3, c.outputLatency || c.baseLatency || .01) } return this.#lat }

  // ---------------------------------------------------------------- polled every frame: no allocation below
  mouth() {
    const m = this.#mouth, c = this.#ctx; if (!c) return m
    const p = performance.now() / 1000, raw = p - c.currentTime; this.#off = Math.abs(raw - this.#off) > .06 ? raw : this.#off + (raw - this.#off) * .08 // the audio clock moves in steps; smooth it
    const dt = Math.min(.1, p - this.#lastPoll), t = p - this.#off - this.#latency() + LEAD; this.#lastPoll = p
    let j = 0, w = 0, e = 0, o = 0, on = 0
    for (let i = 0; i < this.#play.length; i++) {
      const s = this.#play[i]; if (t < s.t - .25 || t > s.end + .25) continue; on = 1; if (t < s.t || t > s.end) continue
      const x = (t - s.t) * s.R * 100, a = Math.min(x | 0, (s.q.length >> 2) - 2), f = Math.min(1, x - a), q = s.q, b = a * 4; let k = 1; if (s.cut) { k = 1 - (t - s.cut) / .12; if (k <= 0) { on = 0; continue } if (k > 1) k = 1 }
      j = (q[b] + (q[b + 4] - q[b]) * f) / 255 * k; w = ((q[b + 1] + (q[b + 5] - q[b + 1]) * f) / 127.5 - 1) * k; e = (q[b + 2] + (q[b + 6] - q[b + 2]) * f) / 255 * k; o = (q[b + 3] + (q[b + 7] - q[b + 3]) * f) / 255 * k
    }
    m.jaw = j; m.wide = w > -.008 && w < .008 ? 0 : w; m.teeth = e; m.tongue = o; m.talking += (on - m.talking) * Math.min(1, dt * (on ? 14 : 8)); if (m.talking < .004) m.talking = 0
    return m
  }
  #source() { return this.state === 'speaking' ? this.#g.ana : this.#mic && !this.#muted && this.state !== 'thinking' ? this.#g.micAna : null }
  level() {
    const a = this.#ctx && this.#source(); let v = 0
    if (a) { const b = this.#time; a.getFloatTimeDomainData(b); let s = 0; for (let i = 0; i < 1024; i += 2) s += b[i] * b[i]; const r = Math.sqrt(s / 512); v = r < .0012 ? 0 : Math.min(1, Math.pow(r / .16, .6)) }
    this.#level += (v - this.#level) * (v > this.#level ? .5 : .16); return this.#level < .003 ? 0 : this.#level
  }
  spectrum(out) {
    const a = this.#ctx && this.#source(), S = this.#spec; if (a) a.getByteFrequencyData(this.#freq)
    for (let i = 0; i < 24; i++) { let v = 0; if (a) { const b = this.#bands[i], e = this.#bands[i + 1]; for (let k = b; k < e; k++) if (this.#freq[k] > v) v = this.#freq[k]; v = Math.max(0, (v / 255 - .12 + i * .004) / .88); v = v > 1 ? 1 : v } S[i] += (v - S[i]) * (v > S[i] ? .55 : .2); out[i] = S[i] < .004 ? 0 : S[i] }
    return out
  }

  #set(s) { if (this.state !== s) { this.state = s; this.#emit('state', { state: s }) } }
  #emit(n, detail) { this.dispatchEvent(new CustomEvent(n, { detail })) }
  #log(...a) { if (this.#o.log) console.warn('[pip]', ...a) }
  /** for tests and debugging */
  get clock() { return this.#ctx?.currentTime || 0 }
  get context() { return this.#ctx }
  get output() { return this.#g.out }
}
