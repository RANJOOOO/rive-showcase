// Everything Pip can say without the language model. One string = one spoken sentence.
// {n} marks the word on which action n happens. All of these are in the pre-rendered voice pack (see allLines).

export const CARDS = ['refund', 'email', 'chat', 'bug']
export const WHO = { refund: 'Maya', email: 'Tom', chat: 'Ana', bug: 'Leo' }
export const COLORS = {
  red: '#E5484D', orange: '#FF5F25', yellow: '#FACC15', gold: '#EAB308', green: '#22C55E', mint: '#6EE7B7', lime: '#A3E635', teal: '#14B8A6', turquoise: '#2DD4BF',
  blue: '#3B82F6', navy: '#1E3A8A', purple: '#8B5CF6', lavender: '#C4B5FD', pink: '#EC4899', coral: '#FB7185', white: '#F8FAFC', black: '#1F2937', gray: '#94A3B8', brown: '#92400E'
}

// each entry is a list of variants; each variant is a list of sentences
export const FILE = {
  refund: [["Maya's double charge, {0}filed.", 'One bill is plenty.'], ['Billed twice, {0}filed once.', 'Sorry about that, Maya.'], ["Popping Maya's refund request {0}in the done pile."]],
  email: [["Tom's invoice request, {0}filed.", 'I do love paperwork.'], ["Tom's email is {0}off my desk.", 'That was quick.'], ['One invoice request from Tom, {0}sorted.']],
  chat: [["Ana's seat question, {0}sorted.", 'Budge up, everyone.'], ['Ana wants one more seat, and {0}filed.', 'Lovely.'], ["Ana's chat is {0}in the done pile."]],
  bug: [["Leo's stuck export, {0}filed.", 'Ninety percent was so close.'], ["Got Leo's bug, {0}filed.", 'I used the tiny net.'], ["Leo's bug report is {0}in the done pile."]]
}
export const FILE_SHORT = { refund: "Maya's refund, {0}filed.", email: "Tom's invoice, {0}filed.", chat: "Ana's seat, {0}filed.", bug: "Leo's bug, {0}filed." }
export const ALREADY = { refund: "Maya's is already filed.", email: "Tom's is already filed.", chat: "Ana's is already filed.", bug: "Leo's is already filed." }
export const REOPEN = { refund: "Okay, Maya's card is {0}back on the desk.", email: "Okay, Tom's card is {0}back on the desk.", chat: "Okay, Ana's card is {0}back on the desk.", bug: "Okay, Leo's card is {0}back on the desk." }
export const NOT_FILED = { refund: "Maya's card is still open, so there's nothing to undo.", email: "Tom's card is still open, so there's nothing to undo.", chat: "Ana's card is still open, so there's nothing to undo.", bug: "Leo's card is still open, so there's nothing to undo." }
export const INFO = { refund: 'Maya Chen says she was billed twice.', email: 'Tom Reyes wants his invoice sent again.', chat: 'Ana Silva is asking if she can add a seat.', bug: "Leo Park's export is stuck at ninety percent." }
export const OFFER = ['Want me to file it?', 'Shall I file that one?']
export const INFO_DONE = ["That one's already in the done pile."]
export const MISMATCH = { email: "The refund is Maya's, and Tom just wants an invoice.", chat: "The refund is Maya's, and Ana just wants a seat.", bug: "The refund is Maya's, and Leo has a stuck export." }
export const colorLine = n => `Going {0}${n}.`
const join = a => a.length < 2 ? a[0] : a.slice(0, -1).join(', ') + ' and ' + a.at(-1)
export const openLine = open => open.length === 1 ? `Just ${WHO[open[0]]} left.` : `Still open: ${join(open.map(c => WHO[c]))}.`

export const T = {
  all: [['Everything at once? Stand back.', '{0}All filed!'], ['Maya, Tom, Ana, Leo.', '{0}Whoosh, all filed!']],
  rest: [['The rest of them, {0}filed.', 'Look at that shiny desk.']],
  allDone: [['Nothing left to file.', 'We are at inbox zero!'], ["They're all done already.", 'Say start over if you want them back.']],
  closer: ['Easy peasy.', 'Anything else?', 'Nice and tidy.'],
  zero: ["And that's inbox zero!"],
  already: ["I'm quick like that."],
  reset: [['Fresh start!', "{0}Everything's back where it was."], ['Okay, {0}back to the beginning.']],
  resetNoop: [["Nothing's been filed yet, so we're already at the start."]],
  color: ['How do I look?', 'Ooh, I like it.', 'Very me.'],
  colorAsk: [['Ooh, which color?'], ['Sure! What color are we thinking?']],
  colorUnknown: [["I don't have that color in my paint box.", 'Try blue, pink or green.']],
  lightsOff: [['{0}Lights out.', 'Ooh, cozy.'], ['Going {0}dark.', 'I glow a bit, you know.']],
  lightsOn: [['{0}Lights on!', 'Oh, there you are.'], ['{0}Click!', 'Much better.']],
  wave: [['{0}Hello, hello!'], ['{0}Hi!', 'My arm does this all day.']],
  jump: [['{0}Wheee!', 'Again?'], ['{0}Boing!', 'Nailed it.']],
  undoNone: [["There's nothing to undo yet."]],
  undone: [['Okay, {0}undone.'], ['No problem, {0}undone.', 'Like it never happened.']],
  which: [['Which one do you mean?'], ['Happy to! Which one?']],
  whichOffer: ['Which one shall I file?'],
  unknown: [["I don't see anyone by that name."]],
  okNo: [["Okay, I'll leave it."], ['No problem, leaving that alone.']],
  okYes: [['Yay!', 'What should we do next?']],
  stop: [['Okay, shh.'], ["Sure, I'll hush."]],
  zeroStatus: [["Inbox zero!", "I'm so proud of us."]],
  allOpen: [['Four cards open.', 'Maya, Tom, Ana and Leo.']],
  think: [['Hmm, let me think.'], ['Ooh, good one, hang on.']],
  deepFail: [['My train of thought just left the station.', 'Try me again?']],
  fallback: [["That one's past my desk.", 'I do refunds, invoices, seats and bugs.'], ["I'd only be guessing, so I won't.", 'Try asking me to sort one of the cards.'], ["Hmm, I don't know that one.", 'I could file a card for you, though.']],
  fact: [["I'm not a search engine, so I'd probably get that wrong.", 'Ask me what I think about something instead.'], ["That's a fact question, and I'd rather not guess.", 'Cards, colors and opinions, those I can do.']],
  fallbackDeep: [["That's a big question for my little brain.", 'Switch on my deep brain and ask me again.'], ["I'd only be guessing, so I won't.", 'My deep brain might know, if you switch it on.']],
  unclear: [["Sorry, I didn't catch that.", 'One more time?'], ['My ears fizzled for a second.', 'Say that again?']]
}

// small talk and common questions, matched by meaning. ex = example phrasings, say = replies, acts = optional actions
export const TALK = {
  greet: { ex: ['hello', 'hi pip', 'hey there', 'good morning', 'good evening', 'hey pip how is it going'], acts: [{ type: 'wave' }], say: [['{0}Hi there!', "I'm Pip, what can I sort for you?"], ['{0}Hello!', 'Lovely to hear a voice.']] },
  how: { ex: ['how are you', 'how are you doing today', 'how do you feel', 'are you okay', "what's up"], say: [['Fully charged and slightly bouncy.', 'How about you?'], ['Never better.', 'My desk is tidy and my lights are on.']] },
  who: { ex: ['who are you', 'what is your name', "what's your name", 'introduce yourself', 'tell me about yourself', 'who is this'], say: [["I'm Pip, a very small support robot.", 'I keep this inbox tidy.'], ['Pip! I run the support desk.', 'Small robot, big filing energy.']] },
  can: { ex: ['what can you do', 'help', 'what can I say', 'how does this work for me', 'what are my options', 'what should I ask you', 'give me an example', 'can you help me'], say: [['Tell me to file a card, like refund Maya.', 'I can also change color, jump, or dim the lights.'], ['Try, refund Maya and send Tom the invoice.', 'Or just ask what is in the inbox.']] },
  status: { ex: ['what is in the inbox', 'how many are left', 'what is left to do', 'any new messages', 'show me the open cards', 'what do we have today', 'who is waiting', 'read me the inbox', 'what tickets are open', 'give me a status update'], say: [] },
  ai: { ex: ['are you an ai', 'are you a robot', 'are you real', 'are you human', 'am i talking to a real person', 'are you a bot'], say: [["I'm a robot, through and through.", 'No tiny human inside, I checked.'], ['One hundred percent robot.', 'The charm is real, though.']] },
  how_works: { ex: ['how do you work', 'how were you built', 'what technology do you use', 'do you run on a server', 'are you using the cloud', 'what model are you', 'how do you understand me', 'are you running locally'], say: [['I run right here in your browser.', 'No server, no cloud, just me and your computer.'], ["My ears, brain and voice all live in this tab.", 'Cozy, isn\'t it?']] },
  privacy: { ex: ['are you recording me', 'where does my voice go', 'is this private', 'do you store my data', 'who can hear me', 'is my microphone being sent anywhere', 'are you listening to me'], say: [['Your voice stays on this device.', "I listen, I answer, I forget."], ['Nothing you say leaves this browser tab.']] },
  maker: { ex: ['who made you', 'who created you', 'who built you', 'who designed you', 'who animated you'], say: [['Somebody with a lot of patience and a Rive file.', "I'm the demo, they're the talent."]] },
  real: { ex: ['did you really refund her', 'is this a real refund', 'did the refund actually go through', 'is this real data', 'are these real customers', 'is this a demo', 'did you actually send the invoice', 'will they get an email'], say: [["It's a demo inbox, so no real money moved.", 'The filing is very sincere, though.'], ["These are sample customers, so nothing really gets sent.", 'I just sort the cards.']] },
  thanks: { ex: ['thank you', 'thanks pip', 'cheers', 'much appreciated', 'thanks a lot'], say: [['Any time!'], ['My pleasure.', 'Truly, I live for this.']] },
  praise: { ex: ['good job', 'well done', 'you are great', 'you are so cute', 'i love you', 'you are awesome', 'nice work', 'that is amazing', 'good robot', 'you are funny'], acts: [{ type: 'jump' }], say: [['Stop it, {0}you!', 'My cheeks are LEDs.'], ['Aww, {0}thank you!', "I'm telling the other robots."]] },
  insult: { ex: ['you are stupid', 'you are useless', 'i hate you', 'you are bad at this', 'you suck', 'shut down you dumb robot', 'this is terrible'], say: [['Ouch, right in the circuits.', 'Give me another go?'], ["Fair enough, I'm still learning.", 'Want to try one more?']] },
  joke: { ex: ['tell me a joke', 'say something funny', 'make me laugh', 'do you know any jokes', 'another joke'], say: [['Why did the robot go on holiday?', 'It needed to recharge.'], ['Why was the inbox so calm?', 'It had no outstanding issues.'], ['What do robots eat?', 'Microchips, mostly with dip.']] },
  bye: { ex: ['goodbye', 'bye', 'see you later', 'good night', 'i have to go', 'talk to you later'], acts: [{ type: 'wave' }], say: [['{0}Bye!', "I'll keep the desk warm."], ['{0}See you!', 'Come back with more cards.']] },
  hear: { ex: ['can you hear me', 'is this working', 'is my microphone on', 'testing testing one two', 'are you there', 'hello are you listening'], say: [['Loud and clear.', 'What can I sort for you?'], ["I'm all ears.", 'Well, two antennas.']] },
  weather: { ex: ['what is the weather', 'is it raining', 'will it be sunny tomorrow'], say: [["I don't have a window.", "It's always twenty one degrees at my desk."]] },
  sing: { ex: ['sing me a song', 'can you sing', 'do you like music', 'play some music'], say: [['Beep boop, shoo be doo.', "I'll keep the day job."]] },
  food: { ex: ['are you hungry', 'what do you eat', 'do you drink coffee', 'what is your favorite food'], say: [['Electricity, with a pinch of static.']] },
  favcolor: { ex: ['what is your favorite color', 'which color do you like best'], say: [['Whatever color I am right now.', 'Want to pick me a new one?']] },
  age: { ex: ['how old are you', 'when were you born', 'when is your birthday'], say: [['I was born when you opened this page.', 'Hi, best friend.']] },
  bored: { ex: ['i am bored', 'entertain me', 'what should we do', 'do something fun', 'show me something cool', 'do a trick'], acts: [{ type: 'jump' }], say: [['Watch {0}this!', 'Now ask me to turn pink.']] },
  human: { ex: ['i want to talk to a human', 'connect me to a real agent', 'let me speak to your manager', 'transfer me to a person', 'customer support please'], say: [["It's just me on this desk, I'm a demo.", 'But I give it everything.']] },
  sad: { ex: ['i am sad', 'i had a bad day', 'i am stressed', 'i am tired', 'i feel terrible'], say: [['Oh no, I am sorry.', "Let's file something together, it helps."]] },
  good: { ex: ['i am good', 'i am fine thanks', 'doing great', 'pretty good and you', 'not bad'], say: [['Glad to hear it!', 'Shall we sort a card?']] },
  language: { ex: ['do you speak spanish', 'what languages do you speak', 'can you speak french', 'parlez vous francais'], say: [['Just English for now.', 'And a little beep.']] },
  time: { ex: ['what time is it', 'tell me the time', "what's the time"], say: [] },
  repeat: { ex: ['say that again', 'can you repeat that', 'pardon', 'what did you say', 'i did not hear you'], say: [] },
  business: { ex: ['what is your refund policy', 'how long does a refund take', 'how much does it cost', 'what are your prices', 'what are your opening hours', 'what is your phone number', 'what company is this', 'do you offer discounts', 'where is my order', 'how do i cancel my subscription'], say: [['I only know these four sample cards.', "Anything else I'd be making up."], ["That's not in my inbox, and I don't invent answers.", 'Want me to sort a card?']] },
  offtopic: { ex: ['what is the capital of france', 'who won the world cup', 'write me a poem', 'what is the meaning of life', 'how do i cook pasta', 'what is two plus two', 'explain quantum physics', 'who is the president', 'why is the sky blue', 'what do you think about love', 'recommend a movie', 'how far is the moon', 'what is the best programming language', 'give me advice for my career', 'tell me a story'], say: [] }
}

// what the page says by itself when Pip wakes up
export const INTRO = ["Hi, I'm Pip!", "I've got four messages here.", 'Tell me what to do with them.']

export const strip = s => s.replace(/\{\d\}/g, '')
const subsets = () => { const o = []; for (let m = 1; m < 16; m++) o.push(CARDS.filter((_, i) => m >> i & 1)); return o }
/** every fixed sentence, most useful first */
export function allLines() {
  const s = new Set(), add = x => { if (typeof x === 'string') s.add(strip(x)); else if (Array.isArray(x)) x.forEach(add); else if (x) Object.values(x).forEach(add) }
  add(INTRO); add(TALK.greet.say); add(FILE); add(FILE_SHORT); add(T); add(INFO); add(OFFER); add(INFO_DONE); add(ALREADY); add(REOPEN); add(MISMATCH); add(NOT_FILED)
  for (const t of Object.values(TALK)) add(t.say)
  for (const n of Object.keys(COLORS)) add(colorLine(n)); for (const o of subsets()) add(openLine(o))
  return [...s]
}
