// The instant brain: rules for actions and names, sentence embeddings for small talk. Pure logic, no browser APIs.
// think() never changes memory; it returns the next memory, and the caller commits it when the reply is really used.
// That is what lets the engine think ahead while the visitor may still be talking.
import * as L from './lines.js'
const { CARDS, WHO, T } = L

// what speech-to-text tends to write for each customer
const NAMES = {
  refund: /\b(maya|maia|mya|maja|maiya|myah|meyer|maier|mayer|mia|chen|chan)(['’]?s)?\b/,
  email: /\b(tom|thom|tum|tomb|reyes|rays|thomas)(['’]?s)?\b/,
  chat: /\b(ana|anna|hannah|hanna|silva|sylva|onna|an a)(['’]?s)?\b/,
  bug: /\b(leo|lio|leah|lea|leyo|leon|elio|aaliyah|aliyah|park)(['’]?s)?\b/
}
const TOPIC = {
  refund: /\b(refund|billed|billing|charged?|double charge|money back|overcharged)\b/,
  email: /\b(invoice|e-?mail|receipt)\b/,
  chat: /\b(seats?|chat)\b/,
  bug: /\b(bugs?|export|stuck|ninety percent|90 ?(%|percent))\b/
}
const FILE_V = /^(please |wait |no |oh |now |just |also |then |actually |go ahead and |pip |let'?s |i want to |i'?d like (you )?to |you can |you should |we should |we can |we need to |i need (you )?to )*(re-?file|file|fyle|phile|fire|phil|foul|handle|sort|resolve|refund|reimburse|send|resend|re-send|fix|repair|close|finish|complete|clear|process|answer|reply|respond|add|give|approve|let|do|deal|tick|check off|archive|put|solve|e-?mail|unstick|unblock|knock|mark|take care|help|get|tell|forward|issue|pay)\b/
const REOPEN_V = /\b(re-?open|un-?file|bring (.{0,24} )?back|put (.{0,24} )?back|take (.{0,24} )?out|restore|open (.{0,24} )?again|pull (.{0,24} )?back|reactivate)\b/
const UNDO = /\b(undo|un-?do|revert that|take (that|it) back|go back one|reverse that)\b|^(and do|on do|under) (that|it|this)$/
const RESET = /\b(reset|start (it |this |all )?(over|again|fresh)|start from (scratch|the beginning)|from scratch|restart|(put|bring|reopen|re-open|unfile|open) (everything|all|them all|all of them|everyone)( back| again)?)\b/
const ALL = /\b(everything|every ?one|every ?thing|every (card|ticket|request|one)|all( of)?( (them|it|the cards|cards|four|of it|the tickets|tickets|requests|the requests))?|the lot|whole (inbox|lot|pile|desk)|the (whole )?inbox|each of them)\b/
const REST = /\b(the rest|remaining|the others?|other (ones|three|two)|what'?s left|whatever'?s left)\b/
const EXCEPT = /\b(except|but not|but|apart from|besides|other than|not)\b/
const YES = /^(yes|yeah|yep|yup|ya|sure|okay|ok|please|yes please|go ahead|do it|go for it|of course|absolutely|definitely|sounds good|file it|do that|alright|all right)\b/
const NO = /^(no|nope|nah|not now|leave it|don'?t|no thanks|not yet|never ?mind|skip it)\b/
const STOP = /^(please )?(stop|stop it|stop talking|be quiet|quiet|shush|shh+|shut up|hush|enough|that'?s enough|cancel|cancel that|never ?mind|hold on|wait|wait wait|stop stop|okay stop|pip stop|no stop|no wait)( please| pip| now)*$/
const QUESTION = /^(so |and |well |okay |ok |pip |hey |wait )*(what|what'?s|who|who'?s|whose|why|how|how'?s|when|where|which|is|are|was|were|does|did|has|have|am|tell me (about|what|who|how|more)|explain|describe|do you|do we|remind me|any|can i|may i|could i)\b/
const POLITE = /^(hey |hi |hello |okay |ok |so |um+ |uh+ |well |now |and |then |also |please |pip |pep |robot )*((can|could|would|will) (you|we|u)( please| maybe| kindly| just)?( go ahead and| help me( to)?)?|please|would you mind|i want you to|i'?d like you to|i need you to|let'?s)\s+/
const PRON = /\b(it|that|this|that one|this one|them|those|him|her|his|hers|he|she)\b/
const NOT_NAMES = new Set('the a an my me you it that this them him her his us one card cards ticket tickets customer inbox email invoice refund request everything all please again now up out off for to with of and on in back pip thing stuff something anything bug chat seat desk pile color light lights done today first last next export'.split(' '))
const colorNames = Object.keys(L.COLORS).sort((a, b) => b.length - a.length)
const COLOR_RE = new RegExp(`\\b(${colorNames.join('|')}|grey|violet|aqua|cyan|rose|golden|magenta|beige|silver|maroon|indigo|crimson|peach|olive)\\b`)
const SAME = { grey: 'gray', violet: 'purple', aqua: 'turquoise', cyan: 'turquoise', rose: 'pink', golden: 'gold', magenta: 'pink', silver: 'gray', maroon: 'red', crimson: 'red', indigo: 'purple', peach: 'coral', olive: 'green' }
// looking something up: a 350M model answers these with confidence and is often wrong, so it is never asked
const FACT = /^(who|when|where|which)\b|^(what|what's) (is |are |was |were )?(a |an |the )?(?!.*\b(about|you|your|meaning|best|favou?rite|better|fun|funny|good|nice|like|should|think|up|going on)\b)|\b(capital|president|population|how (far|many|tall|old|big|long|much|high|fast)|won|invented|discovered|latest|news|weather|times|plus|minus|divided)\b/
// Pip just asked "which one?" and one short word came back: these are what a clipped name turns into
const ALMOST = { chat: /^(honest|honou?rs?|onus|on us|anus|anas|on a|onna|owner|another|and a)$/, bug: /^(liar|layer|low|neo|the o|leave|leo's|real)$/, refund: /^(my|mine|mayor|maybe|may|my as|mayas|buyer)$/, email: /^(time|times|tongue|done|top|toms|term)$/ }
const JOINERS = /\b(and then|then|and also|also|plus|as well as|followed by)\b/g

export const freshMemory = () => ({ topic: [], last: [], pending: null, reply: [], turns: [], color: null, lights: true, used: [] })
export const normalise = t => t.toLowerCase().replace(/\bun(red|blue|green|pink|purple|yellow|orange|teal)\b/g, 'turn $1').replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}'%,.;?\- ]/gu, ' ').replace(/\b(um+|uh+|er+m?|hmm+)\b,?/g, ' ').replace(/\s+/g, ' ').trim()
const cardsIn = s => CARDS.filter(c => NAMES[c].test(s)).sort((a, b) => s.search(NAMES[a]) - s.search(NAMES[b]))
const topicsIn = s => CARDS.filter(c => TOPIC[c].test(s)).sort((a, b) => s.search(TOPIC[a]) - s.search(TOPIC[b]))
const mentioned = s => { const n = cardsIn(s); return n.length ? n : topicsIn(s) }

export class Brain {
  /** embed: async (string[]) => unit vectors */
  constructor(embed, { defaultColor = { hex: '#3B82F6', name: 'blue' } } = {}) { this.embed = embed; this.defaultColor = defaultColor; this.memory = freshMemory(); this.ex = null }
  async load() {
    const list = Object.entries(L.TALK).flatMap(([k, v]) => v.ex.map(e => [k, e])), v = []
    for (let i = 0; i < list.length; i += 16) v.push(...await this.embed(list.slice(i, i + 16).map(l => l[1])))
    this.ex = list.map(([k], i) => [k, v[i]])
  }
  commit(m) { if (m) this.memory = m }

  /** inbox: {refund:true means filed}. deep: 'ready' | 'off' (could be switched on) | 'none' */
  async think(text, { inbox = {}, deep = 'none', now = new Date() } = {}) {
    const mem = structuredClone(this.memory), t = normalise(text), open = CARDS.filter(c => !inbox[c]), sim = { ...inbox }
    const R = { kind: '', say: [], acts: [], memory: mem, complete: true, score: 1, llm: null }
    const pick = list => { // rotate through variants, never the same one twice running
      const key = L.strip([].concat(list[0]).join(' ')), prev = mem.used.find(u => u[0] === key)
      const i = prev ? (prev[1] + 1) % list.length : Math.floor(Math.random() * list.length)
      if (prev) prev[1] = i; else { mem.used.push([key, i]); if (mem.used.length > 40) mem.used.shift() }
      return [].concat(list[i])
    }
    const say = (sentences, ...acts) => { const base = R.acts.length; R.acts.push(...acts); for (const s of sentences) R.say.push(s.replace(/\{(\d)\}/g, (_, n) => `{${base + +n}}`)) }
    const done = kind => { R.kind = kind; mem.reply = R.say.map(L.strip); mem.turns.push({ u: text.trim(), p: mem.reply.join(' ') }); mem.turns = mem.turns.slice(-4); return R }
    const C = { mem, sim, say, pick, open }

    const words = t.replace(/[.,;?]/g, ' ').replace(/\s+/g, ' ').trim()
    if (!/[a-z0-9]/.test(words)) { say(pick(T.unclear)); R.complete = false; return done('unclear') }
    if (STOP.test(words)) { mem.pending = null; say(pick(T.stop)); return done('stop') }

    const info = c => {
      if (inbox[c]) say([L.INFO[c], ...L.INFO_DONE])
      else { say([L.INFO[c], ...pick(L.OFFER)]); mem.pending = { type: 'offer', card: c } }
      mem.topic = [c]
    }

    // ---- an answer to something Pip just asked
    const pend = mem.pending; mem.pending = null
    if (pend) {
      let m = mentioned(words); const short = words.split(' ').length <= 6
      if (pend.type === 'offer' && !m.length) {
        if (YES.test(words)) { mem.last = []; this.file(pend.card, C); mem.topic = [pend.card]; return done('action') }
        if (NO.test(words)) { say(pick(T.okNo)); return done('talk') }
      }
      if (pend.type === 'which') {
        if (!m.length) m = CARDS.filter(c => ALMOST[c].test(words))
        if (m.length && short && !NO.test(words) && !QUESTION.test(words)) {
          mem.last = []; mem.topic = m
          for (const c of m) pend.verb === 'reopen' ? this.reopen(c, C) : this.file(c, C, m.length > 1)
          return done('action')
        }
        if (NO.test(words)) { say(pick(T.okNo)); return done('talk') }
      }
      if (pend.type === 'color') {
        const name = words.match(COLOR_RE)?.[1] || (/\b(any|surprise|you (choose|pick)|whatever|random|don'?t care)\b/.test(words) && colorNames[Math.floor(Math.random() * colorNames.length)])
        if (name) { mem.last = []; this.color(name, C); return done('action') }
      }
    }

    // ---- actions
    const cmd = words.replace(POLITE, ''), isQ = QUESTION.test(words) && cmd === words
    if (!isQ) {
      if (/^(don'?t|do not|never)\b/.test(cmd) && (mentioned(cmd).length || PRON.test(cmd))) { say(pick(T.okNo)); return done('talk') }
      if (RESET.test(cmd)) {
        if (!CARDS.some(c => sim[c])) { say(pick(T.resetNoop)); return done('talk') }
        this.reset(C); return done('action')
      }
      if (UNDO.test(cmd) && !mentioned(cmd).length) { this.undo(C); return done('action') }
      const { plan, unsure } = this.plan(t, C)
      if (plan.length || unsure) {
        this.run(plan, unsure, C)
        if (unsure || /\b(and|the|to|a|for|or|but|with|my|then|of|from)$/.test(words)) R.complete = false // probably not finished talking
        return done(R.acts.length ? 'action' : 'ask')
      }
    }

    // ---- questions about the cards
    const m = mentioned(words), [intent, score, second] = await this.match(words); R.score = score
    if (/\b(how many|what'?s left|who'?s left|anything left|what is left|still open|who is (left|open|waiting))\b/.test(words) && !m.length) { this.status(C); return done('answer') }
    const byTopicOnly = m.length && !cardsIn(words).length // "is this a real refund?" is about Pip, not about Maya
    if (m.length && !(byTopicOnly && score > .6 && !['status', 'offtopic'].includes(intent)) && !(intent === 'offtopic' && score > .75)) {
      if (/^(thanks|thank)/.test(words)) { say(pick(L.TALK.thanks.say)); return done('talk') }
      if (m.length === 1) info(m[0]); else { m.slice(0, 3).forEach(c => say([L.INFO[c]])); mem.topic = m }
      return done('answer')
    }
    if (PRON.test(words) && isQ && mem.topic.length === 1 && score < .7 && /\b(want|wants|need|needs|say|said|problem|wrong|about|issue|done|filed|status|happened)\b/.test(words)) { info(mem.topic[0]); return done('answer') }

    // ---- small talk
    if (words.split(' ').length <= 3) {
      if (YES.test(words)) { say(pick(T.okYes)); return done('talk') }
      if (NO.test(words)) { say(pick(T.okNo)); return done('talk') }
    }
    if (score > .58 && intent !== 'offtopic' && (score - second > .03 || score > .72)) {
      if (intent === 'status') { this.status(C); return done('answer') }
      if (intent === 'time') { say([`It's ${now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '').replace(/\s/g, ' ')} where you are.`]); return done('answer') }
      if (intent !== 'repeat') { const k = L.TALK[intent]; say(pick(k.say), ...(k.acts || [])); return done('talk') }
      if (this.memory.reply.length) { say(this.memory.reply); return done('talk') }
    }
    // ---- anything else: the language model if it is on, an honest shrug if not
    R.complete = false
    const n = words.split(' ').length
    if (n > 2 && FACT.test(words.replace(/^(so|and|well|okay|hey|pip|tell me|do you know|can you tell me) /, ''))) { say(pick(T.fact)); return done('fallback') }
    if (deep === 'ready' && n >= 2) { R.llm = text.trim(); say(pick(T.think)); return done('llm') }
    if (n === 1 && score < .45) { say(pick(T.unclear)); return done('unclear') }
    R.suggestDeep = deep === 'off'
    say(pick(deep === 'off' && mem.turns.length % 2 === 0 ? T.fallbackDeep : T.fallback)); return done('fallback')
  }

  /** text -> ordered list of things to do. A clause without a verb borrows the one before it ("file Maya and Tom"). */
  plan(t, { mem, sim }) {
    const list = t.replace(/\?/g, '').replace(JOINERS, ' and ').split(/\s+and\s+|\s*[,;.]\s*|\s+and$|^and\s+/).map(s => (s || '').replace(POLITE, '').replace(/^(pip|please|okay|ok|hey|so|now|actually|oh)\s+/g, '').trim()).filter(Boolean)
    const plan = []; let verb = null, unsure = null
    for (let i = 0; i < list.length; i++) {
      const c = list[i], m = mentioned(c), reopen = REOPEN_V.test(c), file = !reopen && FILE_V.test(c), v = reopen ? 'reopen' : file ? 'file' : null
      if (/^(pip|please|hey|okay|ok|yes|yeah|thanks|thank you|actually)$/.test(c)) continue
      if (QUESTION.test(c) && !v) continue
      if (/\blights?\b|\blamps?\b|\bdark mode\b|\bit'?s (too )?dark\b/.test(c) || (/^(it )?(on|off)$/.test(c) && plan.at(-1)?.do === 'lights')) {
        plan.push({ do: 'lights', on: /\b(on|up|brighter|too dark|it'?s dark)\b/.test(c) ? true : /\b(off|out|down|dim|kill|dark)\b/.test(c) ? false : !mem.lights }); continue
      }
      const col = c.match(COLOR_RE)
      if (col && !m.length && (/\b(turn|be|become|make|go|paint|colou?r|change|switch|wear|into|try|to|in)\b/.test(c) || c.split(' ').length <= 2)) { plan.push({ do: 'color', name: col[1] }); continue }
      if (!m.length && /\b(change|switch|new|different|another|pick|turn)\b.*\bcolou?rs?\b/.test(c)) { plan.push({ do: 'askcolor', random: /random|surprise/.test(c) }); continue }
      if (/\bwave\b|\bsay (hi|hello|hey)\b/.test(c)) { plan.push({ do: 'wave' }); continue }
      if (/\b(jump|hop|leap|bounce|dance|back ?flip|somersault)\b/.test(c)) { plan.push({ do: 'jump' }); continue }
      if (UNDO.test(c) && !m.length) { plan.push({ do: 'undo' }); continue }
      if (/\bjoke\b|make me laugh/.test(c) && plan.length) { plan.push({ do: 'talk', key: 'joke' }); continue }
      const use = v || (m.length && verb) || null
      if (ALL.test(c) && (use || /^(everything|all)\b/.test(c))) {
        const tail = c.split(EXCEPT)
        plan.push(use === 'reopen' ? { do: 'reset' } : { do: 'all', except: tail.length > 1 ? mentioned(tail.slice(1).join(' ')) : [] }); verb = use || 'file'; continue
      }
      if (REST.test(c) && (v || verb)) { plan.push({ do: 'all', except: [] }); verb = 'file'; continue }
      if (use && m.length) {
        const who = cardsIn(c), stranger = !who.length && /^(refund|reimburse|e-?mail) \S+( \S+)?$/.test(c) && c.split(' ').slice(1).find(w => !NOT_NAMES.has(w) && !/^(double|charge|billing|chat|seats?|bugs?|that|for|who|person|guy|lady)$/.test(w))
        if (stranger) { unsure = { name: stranger }; verb = 'file'; continue } // "refund Sarah"
        if (v === 'file' && who.length === 1 && who[0] !== 'refund' && /^(refund|reimburse|give .*(refund|money back)|issue .*refund)\b/.test(c) && !/\brequest\b/.test(c)) { unsure = { mismatch: who[0] }; verb = 'file'; continue } // "refund Tom": right verb, wrong person
        if (/\bnot\b/.test(c)) { const [a, b] = c.split(/\bnot\b/), neg = mentioned(b || ''), p = mentioned(a || '').filter(x => !neg.includes(x)); if (p.length) plan.push({ do: use, cards: p }); continue }
        plan.push({ do: use, cards: m }); verb = use; continue
      }
      if (!v) continue
      verb = v // a verb with no card: a pronoun, an unknown name, or nothing at all
      const rest = c.replace(FILE_V, ' ').replace(REOPEN_V, ' ').trim(), toks = rest.split(' ').filter(w => w && !NOT_NAMES.has(w))
      if (!rest && list[i + 1] && mentioned(list[i + 1]).length) continue // "file, Leo's bug"
      const pool = CARDS.filter(x => v === 'reopen' ? sim[x] : !sim[x] && !plan.some(p => p.cards?.includes(x)))
      const gender = /\b(her|hers|she)\b/.test(c) ? ['refund', 'chat'] : /\b(him|his|he)\b/.test(c) ? ['email', 'bug'] : null
      if (PRON.test(c) || !rest) {
        let cand = gender ? mem.topic.filter(x => gender.includes(x)) : mem.topic
        if (cand.length > 1 && !/\b(them|those|both)\b/.test(c)) cand = []
        if (!cand.length && gender) { const g = pool.filter(x => gender.includes(x)); if (g.length === 1) cand = g }
        if (!cand.length && pool.length === 1) cand = pool
        if (cand.length) plan.push({ do: v, cards: cand }); else if (PRON.test(c) || /^(file|sort|refund|handle|reopen|close|resolve|send)$/.test(c)) unsure = { which: v }
      } else if (/\b(card|ticket|customer|request|one|message|case|issue)\b/.test(c)) { if (pool.length === 1) plan.push({ do: v, cards: pool }); else unsure = { which: v } }
      else if (/^(file|refund|reimburse|reopen|handle|resolve|sort|close)\b/.test(c) && toks.length && toks.length <= 3) unsure = { name: toks[0] }
    }
    return { plan, unsure }
  }

  /** plan -> sentences and actions in spoken order */
  run(plan, unsure, C) {
    const { mem, sim, say, pick } = C, several = plan.length > 1 || !!unsure || plan.some(p => p.cards?.length > 1), topic = []; let filed = 0
    const undoing = plan.length === 1 && plan[0].do === 'undo'; if (!undoing) mem.last = []
    for (const p of plan) {
      if (p.do === 'file') { for (const c of p.cards) if (!topic.includes(c)) { topic.push(c); if (this.file(c, C, several)) filed++ } }
      else if (p.do === 'reopen') { for (const c of p.cards) { topic.push(c); this.reopen(c, C) } }
      else if (p.do === 'all') {
        const todo = CARDS.filter(c => !sim[c] && !p.except.includes(c))
        if (!todo.length) say(pick(T.allDone))
        else if (p.except.length) todo.forEach(c => { this.file(c, C, true); filed++; topic.push(c) })
        else { say(pick(todo.length === 4 ? T.all : T.rest), { type: 'fileAll' }); todo.forEach(card => { mem.last.push({ type: 'file', card }); sim[card] = true }); topic.push(...todo) }
      } else if (p.do === 'reset') this.reset(C)
      else if (p.do === 'color') this.color(p.name, C, several)
      else if (p.do === 'askcolor') { if (p.random) this.color(colorNames[Math.floor(Math.random() * colorNames.length)], C); else { say(pick(T.colorAsk)); mem.pending = { type: 'color' } } }
      else if (p.do === 'lights') { const l = p.on ? T.lightsOn : T.lightsOff; say(several ? l[0].slice(0, 1) : pick(l), { type: 'lights', on: p.on }); mem.last.push({ type: 'lights', on: mem.lights }); mem.lights = p.on }
      else if (p.do === 'wave') say(several ? T.wave[0] : pick(T.wave), { type: 'wave' })
      else if (p.do === 'jump') say(several ? T.jump[0].slice(0, 1) : pick(T.jump), { type: 'jump' })
      else if (p.do === 'talk') say(pick(L.TALK[p.key].say))
      else if (p.do === 'undo') this.undo(C)
    }
    if (topic.length) mem.topic = topic
    if (!unsure) { if (filed > 1) say(CARDS.every(c => sim[c]) ? T.zero : pick(T.closer)); return }
    const left = CARDS.filter(c => !sim[c])
    if (unsure.mismatch) { say([L.MISMATCH[unsure.mismatch], T.whichOffer[0]]); mem.pending = { type: 'which', verb: 'file' } }
    else if (unsure.name) { say(pick(T.unknown)); say([left.length ? L.openLine(left) : T.zeroStatus[0][0]]); mem.pending = { type: 'which', verb: 'file' } }
    else if (unsure.which === 'reopen') { if (left.length === 4) say(pick(T.undoNone)); else { say(pick(T.which)); mem.pending = { type: 'which', verb: 'reopen' } } }
    else if (!left.length) say(pick(T.allDone))
    else { say(pick(T.which)); say([L.openLine(left)]); mem.pending = { type: 'which', verb: 'file' } }
  }

  file(c, { mem, sim, say, pick }, short) {
    if (sim[c]) { say(short ? [L.ALREADY[c]] : [L.ALREADY[c], ...pick(T.already)]); return false }
    sim[c] = true; say(short ? [L.FILE_SHORT[c]] : pick(L.FILE[c]), { type: 'file', card: c }); mem.last.push({ type: 'file', card: c }); return true
  }
  reopen(c, { mem, sim, say }) { if (!sim[c]) { say([L.NOT_FILED[c]]); return } sim[c] = false; say([L.REOPEN[c]], { type: 'reopen', card: c }); mem.last.push({ type: 'reopen', card: c }) }
  reset({ mem, sim, say, pick }) { mem.last = [{ type: 'reset', filed: CARDS.filter(c => sim[c]) }]; mem.topic = []; CARDS.forEach(c => { sim[c] = false }); say(pick(T.reset), { type: 'reset' }) }
  color(word, { mem, say, pick }, short) {
    const name = SAME[word] || word
    if (!L.COLORS[name]) { say(pick(T.colorUnknown)); mem.pending = { type: 'color' }; return }
    mem.last.push({ type: 'color', prev: mem.color }); mem.color = { hex: L.COLORS[name], name }
    say([L.colorLine(name), ...(short ? [] : pick(T.color))], { type: 'color', hex: L.COLORS[name], name })
  }
  undo({ mem, sim, say, pick }) {
    const last = mem.last, acts = []; mem.last = []
    for (const a of [...last].reverse()) {
      if (a.type === 'file') { if (sim[a.card]) { sim[a.card] = false; acts.push({ type: 'reopen', card: a.card }) } }
      else if (a.type === 'reopen') { if (!sim[a.card]) { sim[a.card] = true; acts.push({ type: 'file', card: a.card }) } }
      else if (a.type === 'reset') a.filed.forEach(c => { sim[c] = true; acts.push({ type: 'file', card: c }) })
      else if (a.type === 'color') { const p = a.prev || this.defaultColor; mem.color = a.prev; acts.push({ type: 'color', hex: p.hex, name: p.name }) }
      else if (a.type === 'lights') { mem.lights = a.on; acts.push({ type: 'lights', on: a.on }) }
    }
    if (!acts.length) { say(pick(T.undoNone)); return }
    if (acts.length === 1 && acts[0].type === 'reopen') { say([L.REOPEN[acts[0].card]], acts[0]); mem.topic = [acts[0].card]; return }
    say(pick(T.undone).map(s => s.replace('{0}', acts.map((_, k) => `{${k}}`).join(''))), ...acts)
  }
  status({ open, say, pick, mem }) {
    say(!open.length ? pick(T.zeroStatus) : open.length === 4 ? pick(T.allOpen) : [L.openLine(open)])
    mem.topic = open.length === 1 ? open : []; if (open.length === 1) mem.pending = { type: 'offer', card: open[0] }
  }
  async match(words) {
    const [q] = await this.embed([words]), best = {}
    for (const [k, v] of this.ex) { let s = 0; for (let i = 0; i < q.length; i++) s += q[i] * v[i]; if (!(best[k] >= s)) best[k] = s }
    const r = Object.entries(best).sort((a, b) => b[1] - a[1]); return [r[0][0], r[0][1], r[1][1]]
  }
}

/** The small model never sees the inbox: the rules above answer those questions, and a 350M model mixes the names into everything. */
export function chatMessages(text, memory) {
  const system = `You are Pip, a tiny cheerful robot at a toy support desk, chatting out loud with a visitor. Answer in one short friendly sentence, two at most, under 30 words. Use plain spoken words, no lists, no emoji, no symbols. If you are not sure of a fact, say you are not sure. You do not know any company, customer, price, policy or order.`
  return [{ role: 'system', content: system }, ...memory.turns.slice(-2).flatMap(t => [{ role: 'user', content: t.u }, { role: 'assistant', content: t.p }]), { role: 'user', content: text }]
}
