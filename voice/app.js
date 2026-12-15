// Connects the voice engine to the Rive scene. The scene owns every look; this file only moves numbers.
import { createEngine } from './engine/engine.js'
const $ = s => document.querySelector(s), canvas = $('canvas'), stage = $('#stage'), q = new URLSearchParams(location.search)
const STATES = { idle: 0, listening: 1, hearing: 2, thinking: 3, speaking: 4 }, CARDS = ['refund', 'email', 'chat', 'bug']
let vm, V = {}, engine, bands = new Float32Array(24), narrow = false, started = false, lastMove = 0

const r = new rive.Rive({ src: q.get('riv') || 'pip_voice.riv', canvas, autoplay: true, autoBind: true, artboard: 'Pip Voice', stateMachine: 'Voice Machine',
  layout: new rive.Layout({ fit: rive.Fit.Contain }), onLoad() { vm = window.vm = r.viewModelInstance; fit(); bind(); requestAnimationFrame(tick) },
  onLoadError(e) { $('#note').textContent = 'The scene could not load. Please refresh.'; console.error(e) } })

// Wide screens: cover. Tall screens: keep the desk and the cards (middle 800 units) in view.
function fit() {
  const w = innerWidth, h = innerHeight, s = Math.min(h / 900, w / 830); narrow = w <= 900
  stage.style.width = 1600 * s + 'px'; stage.style.height = 900 * s + 'px'; stage.style.top = narrow ? '40%' : '50%'; stage.style.left = narrow ? `calc(50% + ${20 * s}px)` : '50%'; stage.classList.toggle('fade', h > 900 * s + 2); stage.classList.toggle('sides', w > 1600 * s + 2)
  $('#cap').style.top = `calc(40% + ${narrow ? 385 * s : 0}px)`
  r.resizeDrawingSurfaceToCanvas(Math.min(devicePixelRatio || 1, narrow ? 2 : 1.5))
}
addEventListener('resize', () => vm && fit())

const num = n => V[n] ??= vm.number(n)
function bind() {
  for (let i = 0; i < 24; i++) V['b' + i] = vm.number('band' + i)
  for (const c of CARDS) vm.boolean(c + 'Done').on(() => engine?.setInbox(inbox()))
  vm.string('cursor').on(() => canvas.style.cursor = vm.string('cursor').value === 'pointer' ? 'pointer' : 'default')
}
const inbox = () => Object.fromEntries(CARDS.map(c => [c, vm.boolean(c + 'Done').value]))
addEventListener('pointermove', () => lastMove = performance.now())

const text = { caption: '', heard: '' }
function say(k, t) { text[k] = t; if (narrow) { $('#cap').textContent = text.caption; if (text.heard) { const s = document.createElement('small'); s.textContent = text.heard; $('#cap').append(s) } } vm.string(k).value = narrow ? '' : t }

let tint = 0, tintNow = 0
function tick(t) {
  requestAnimationFrame(tick)
  if (Math.abs(tint - tintNow) > .2) num('tint').value = tintNow += (tint - tintNow) * .09
  if (started) {
    const m = engine.mouth(); engine.spectrum(bands)
    num('jaw').value = m.jaw * 100; num('wide').value = m.wide * 100; num('teeth').value = m.teeth * 100; num('tongue').value = m.tongue * 100
    num('talking').value = m.talking * 100; num('level').value = engine.level() * 100
    for (let i = 0; i < 24; i++) V['b' + i].value = bands[i] * 100
  }
  if (t - lastMove > 2600) { // nobody is pointing at anything: look at the visitor, with small living drifts
    num('_pointerX').value = 800 + 70 * Math.sin(t / 2300) + 40 * Math.sin(t / 810); num('_pointerY').value = 520 + 40 * Math.sin(t / 1900)
  }
}

const act = {
  file: a => { vm.boolean(a.card + 'Done').value = true }, reopen: a => { vm.boolean(a.card + 'Done').value = false },
  fileAll: () => vm.trigger('sortAll').trigger(), reset: () => vm.trigger('reset').trigger(),
  wave: () => vm.trigger('wave').trigger(), jump: () => vm.trigger('jump').trigger(),
  lights: a => { vm.boolean('night').value = !a.on; document.body.classList.toggle('day', a.on) },
  color: a => { vm.color('pipColor').value = (0xff000000 | parseInt(a.hex.replace('#', ''), 16)) >>> 0; tint = /ff5f25/i.test(a.hex) || /orange/i.test(a.name || '') ? 0 : 100 },
}
let heardTimer
function wire(e) {
  e.addEventListener('state', ({ detail: d }) => num('state').value = STATES[d.state] ?? 0)
  e.addEventListener('caption', ({ detail: d }) => { say('caption', d.text); if (d.text) $('#live').textContent = d.text })
  e.addEventListener('heard', ({ detail: d }) => { clearTimeout(heardTimer); say('heard', d.text ? `“${d.text.length > 90 ? '…' + d.text.slice(-88) : d.text}”` : ''); if (d.final) heardTimer = setTimeout(() => say('heard', ''), 9000) })
  e.addEventListener('action', ({ detail: a }) => act[a.type]?.(a))
  e.addEventListener('metrics', ({ detail: m }) => { if (m.mic && m.totalMs) $('#speed').textContent = `Last spoken answer started in ${(m.totalMs / 1000).toFixed(1)} s` })
  e.addEventListener('progress', ({ detail: p }) => { if (started) { if ($('#deep').disabled && p.pct < 1) $('#deep').textContent = `Getting the bigger brain… ${Math.round(p.pct * 100)}%`; return } $('#go i').style.transform = `scaleX(${p.pct > 1 ? p.pct / 100 : p.pct})`; $('#go b').textContent = `Waking up… ${Math.round(p.pct > 1 ? p.pct : p.pct * 100)}%` })
  e.addEventListener('error', ({ detail: d }) => { console.warn('[pip]', d.message); if (d.fatal) { $('#go b').textContent = 'Try again'; $('#go').disabled = false; $('#note').textContent = d.message } else $('#speed').textContent = d.message })
}
$('#go').onclick = async () => {
  if (!vm) return; $('#go').disabled = true
  try {
    if (!engine) { engine = window.engine = createEngine(); wire(engine) }
    await engine.load(); await engine.start(); engine.setInbox(inbox()); started = true; $('#deep').hidden = !engine.info.webgpu
    document.body.className = document.body.className.replace('off', 'on'); act.wave()
    engine.say('Hi, I’m Pip! I’ve got four messages here. Tell me what to do with them.')
  } catch (err) { console.error(err); $('#go').disabled = false; $('#go b').textContent = 'Try again'; $('#note').textContent = err.message }
}
$('#deep').onclick = async () => {
  const b = $('#deep'); b.disabled = true; const ok = await engine.enableDeep()
  b.textContent = ok ? 'Ask anything. Pip is small and can be wrong.' : 'Switch on the deep brain (258 MB)'; b.disabled = ok
}
const ask = t => { if (t.trim()) engine.ask(t.trim()) }
document.querySelectorAll('.try button').forEach(b => b.onclick = () => ask(b.textContent))
$('form').onsubmit = e => { e.preventDefault(); ask($('#txt').value); $('#txt').value = '' }
$('#mic').onclick = () => { const m = $('#mic').getAttribute('aria-pressed') !== 'true'; $('#mic').setAttribute('aria-pressed', m); $('#mic').setAttribute('aria-label', m ? 'Unmute microphone' : 'Mute microphone'); engine.mute(m) }
