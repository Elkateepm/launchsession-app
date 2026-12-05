// The same instructions travel with an idea when it is picked in the planner.
// IDs stay stable so personal favourites survive changes to titles or wording.
export const themes = {
  meet: { label: 'Icebreaker', kind: 'icebreaker', outcome: 'social', paper: '#FFE3A3', ink: '#703706', face: '#FFB938' },
  move: { label: 'Energiser', kind: 'warmup', outcome: 'confidence', paper: '#FFD7CC', ink: '#812D23', face: '#FF795B' },
  team: { label: 'Teamwork', kind: 'game', outcome: 'teamwork', paper: '#DBD5FF', ink: '#463381', face: '#A99BFF' },
  calm: { label: 'Wind down', kind: 'cooldown', outcome: 'wellbeing', paper: '#BFF2DF', ink: '#155949', face: '#44D7AD' },
}

function card(id, theme, title, minutes, group, intro, steps, variation) {
  return { id, theme, title, minutes, group, intro, steps, variation }
}

export const deck = [
  card('pockets', 'meet', 'Impossible pockets', 2, 'Pairs',
    'If your pocket could hold absolutely anything, what would you pull out?',
    ['Mime pulling something enormous from a tiny pocket. Let the group guess what it is.',
      'In pairs, take turns pulling out an imaginary object. It could be a piano, a cloud or even a whole beach.',
      'Invite a pair to show their funniest find. Everyone else can guess or pass.'],
    'Describe the object using three clues instead of acting it out.'),
  card('remote', 'move', 'Human remote control', 5, 'Whole group',
    'Give someone an imaginary remote and let them control the speed of the room.',
    ['Agree three buttons. Play means mime an everyday task, pause means freeze, and slow motion means move very slowly.',
      'Try brushing your teeth together. Call the buttons in a surprising order while everyone stays in their own space.',
      'Pass the remote to a volunteer. Let them choose a new task and invent one more button.'],
    'Play seated using just faces or hands. Show a hand signal with each command.'),
  card('count', 'team', 'Count to ten together', 5, '4–12 per group',
    'Can your group reach ten without deciding who speaks next?',
    ['Ask the group to count from one to ten. Anyone can say the next number, but nobody takes two turns in a row.',
      'If two people speak together, pause and start again at one. Keep the best score as a group.',
      'After a few attempts, ask what helped people spot a gap. Try once more using their ideas.'],
    'Use raised hands instead of voices and have one person count each solo hand.'),
  card('weather', 'calm', 'An indoor rainstorm', 2, 'Whole group',
    'Build a tiny rainstorm that rolls around the room and fades into silence.',
    ['Show a gentle drizzle by rubbing your palms. Invite one side of the group to join, then the middle, then the other side.',
      'Send a second wave of fingertip taps on knees. Follow it with a soft patter using both hands.',
      'Reverse the sounds until the whole room is quiet. Pause together for five seconds.'],
    'Make a silent storm with fluttering fingers. Everyone can watch or join in.'),
  card('choices', 'meet', 'This or that?', 5, 'Whole group',
    'Flying or time travel? Find out where the group agrees and where it splits.',
    ['Offer two playful choices. Show one finger for flying or two for time travel. A closed hand means either or pass.',
      'Reveal everyone’s choices together. Invite one person from each side to explain their pick.',
      'Hand over to the group to invent the next choices. Try a treehouse or a houseboat.'],
    'Let people call out a choice or point to the left or right.'),
  card('echo', 'move', 'Beat detectives', 2, 'Whole group',
    'Copy the rhythm and catch the moment one beat changes.',
    ['Start a short pattern such as tap, tap, clap. Everyone echoes it once.',
      'Repeat it with one beat changed. Ask the group to echo the new version.',
      'Invite a new leader to make a pattern. Finish with everyone playing the favourite together.'],
    'Use quiet gestures such as open hands, fists and a wave.'),
  card('advert', 'team', 'Sell the unsellable', 10, '3–5 per team',
    'Make a brilliant advert for something ridiculous, like an umbrella full of holes.',
    ['Give each team a silly product. Try a square football, invisible socks or a chocolate teapot.',
      'Allow four minutes to invent a surprising use, a slogan and a 20-second advert. Offer speaking, mime and ideas roles.',
      'Watch the adverts. Ask the audience to name one clever idea from each team.'],
    'Teams can give their slogan to the leader to read aloud.'),
  card('postcard', 'calm', 'Postcard from tomorrow', 5, 'Solo or pairs',
    'Imagine tomorrow has gone really well. Send yourself a short spoken postcard.',
    ['Give everyone a quiet moment to imagine one small thing going well tomorrow.',
      'Offer a starting line such as “Hello from tomorrow. I’m glad I tried…” Let people think privately or share with a partner.',
      'Ask everyone to choose one small thing that could help that happen. Sharing is optional.'],
    'Imagine a fictional character’s tomorrow, or show the postcard as a pose.'),
  card('museum', 'meet', 'Museum of ordinary things', 10, 'Pairs',
    'Turn an everyday object into a priceless museum exhibit with an invented past.',
    ['In pairs, pick an imaginary everyday object, such as a spoon or a trainer. Give it a grand museum name.',
      'Invent a history together. Who owned it, where was it found and why is it famous?',
      'Join another pair. Take turns giving a one-minute museum tour and answering one visitor question.'],
    'One partner can narrate while the other mimes the exhibit.'),
  card('mirror', 'move', 'Mirror switch', 5, 'Pairs',
    'Take turns leading slow movements until nobody can tell who is in charge.',
    ['Face a partner with space between you. One person makes slow, comfortable movements and the other copies like a mirror.',
      'Swap leaders after 30 seconds. Try a wave, a shoulder shrug or tracing a shape in the air.',
      'Try a final round without a named leader. See if you can swap smoothly without speaking.'],
    'Play seated. Partners can also copy sounds or words.'),
  card('story', 'team', 'One word at a time', 5, '3–8 per group',
    'Tell a story together when each person can add just one word.',
    ['Start with a curious opening such as “Inside the lift stood a penguin…”',
      'Go around the group, adding one word each. Anyone can say “full stop” to end a sentence or pass their turn.',
      'Give the group one final round to finish the story. Choose a title together.'],
    'Let people contribute a phrase, a sound or a gesture that someone else puts into words.'),
  card('volume', 'calm', 'Turn down the volume', 2, 'Whole group',
    'Ease the group into quiet with an imaginary volume dial.',
    ['Hold up three fingers. Invite a comfortable hum or a gentle hand movement at level three.',
      'Drop to two fingers, then one. Make the sound softer or the movement smaller each time.',
      'Close your hand for silence. Pause, then let a volunteer lead one last round down to zero.'],
    'Use silent finger movements throughout if sound feels distracting.'),
  card('menu', 'meet', 'Dream café', 5, 'Pairs',
    'Open an imaginary café together and invent its most unusual dish.',
    ['Ask partners to introduce themselves and choose a theme for their café, such as space or the ocean.',
      'Each partner adds one imaginary ingredient. Together, name the dish and decide how it is served.',
      'Invite pairs to announce their special. Ask the group which café they would visit first.'],
    'Offer two themes and two ingredients to choose from if starting from scratch feels tricky.'),
  card('freeze', 'move', 'Freeze-frame film', 10, '3–5 per team',
    'Tell a whole film in three frozen poses and let everyone guess the plot.',
    ['Give each team a setting, such as a lost spaceship or a surprise party. Ask them to invent a beginning, a twist and an ending.',
      'Allow four minutes to practise three still pictures. Everyone keeps their own space and chooses a comfortable pose.',
      'Call “next frame” to move each team through its pictures. Ask the audience to tell the story they saw.'],
    'Add a narrator, sound effects or seated hand poses.'),
  card('signal', 'team', 'Pass the signal', 2, '4–10 per group',
    'Send a secret gesture around the circle and see what comes back.',
    ['Make a small gesture, such as two finger taps followed by a wave. Show it to the person beside you.',
      'Pass the gesture around, one person at a time. Everyone copies what they just saw.',
      'Compare the last gesture with the first. Try again in the other direction with a new leader.'],
    'Pass a short sound instead, or have a partner describe each gesture.'),
  card('soundscape', 'calm', 'A place made of sound', 10, '3–6 per group',
    'Create a peaceful place using only gentle sounds, then invite another group to visit.',
    ['Choose a place together, such as a quiet park, a beach or a library. Agree to keep sounds soft.',
      'Each person chooses one sound or gesture that belongs there. Practise adding them one at a time, then fading them out.',
      'Share the soundscape for 30 seconds. Invite listeners to describe what they pictured and which detail they noticed.'],
    'Build the place using descriptive words or still poses instead.'),
  card('superpower', 'meet', 'Tiny superpowers', 2, 'Pairs',
    'Invent a very specific superpower, like always finding the cool side of a pillow.',
    ['Offer an example of a wonderfully small superpower. Give everyone a few seconds to think of one.',
      'In pairs, say your names and swap powers. Ask when your partner’s power would come in handy.',
      'Invite volunteers to introduce their own power to the group.'],
    'Offer a choice between always finding lost socks and always picking the fastest queue.'),
  card('orchestra', 'move', 'Air band', 5, 'Whole group',
    'Conduct an imaginary band and give every section a moment in the spotlight.',
    ['Split the group into three sections. Each invents a repeated movement for a pretend instrument.',
      'Point to a section to bring it in. Raise a palm to pause it. Try different combinations, then bring everyone in together.',
      'Swap conductors. Finish with one big silent final pose.'],
    'Use small seated movements. People can conduct with words, pointing or eye direction.'),
  card('island', 'team', 'Design an island', 10, '3–5 per team',
    'Build an imaginary island where everyone gets to add one feature.',
    ['Ask each team to name a new island. Each person suggests one thing it needs, from a floating library to a giant slide.',
      'Work out how the features connect. Make sure everyone’s idea has a place and agree on one way to welcome visitors.',
      'Give another team a one-minute spoken tour. Ask what they would explore first.'],
    'Offer roles such as naming places, describing sounds or choosing the route.'),
  card('replay', 'calm', 'Slow-motion replay', 5, 'Solo or pairs',
    'Replay a favourite moment from the day as a tiny silent film.',
    ['Invite everyone to think of one moment they enjoyed or found interesting. An imaginary moment works too.',
      'Give them time to turn it into three slow gestures, then practise the sequence quietly.',
      'Invite anyone who wants to share to show a partner. Finish with one word they would give their film.'],
    'People can describe the moment, sign a word or simply keep it in mind.'),
]

export function asPlanActivity(a) {
  const { kind, outcome } = themes[a.theme]
  return {
    title: a.title, minutes: a.minutes, kind, outcome, easier: a.variation,
    details: [a.group + ' · No kit needed', ...a.steps.map((step, i) => (i + 1) + '. ' + step)].join('\n'),
  }
}

// Rotate the first suggestion on the London calendar day. The offset gives
// different organisations a different starting card without storing a feed.
export function dailyCard(day, orgId) {
  const offset = Array.from(orgId || '').reduce((n, c) => n + c.charCodeAt(0), 0)
  const dayNumber = Math.floor(Date.parse(day + 'T12:00:00Z') / 86400000)
  return deck[(dayNumber + offset) % deck.length] || deck[0]
}

export function drawCard(current, seen, random = Math.random) {
  const others = deck.filter(a => a.id !== current)
  const remaining = others.filter(a => !seen.includes(a.id))
  const pool = remaining.length ? remaining : others
  const next = pool[Math.floor(random() * pool.length)]
  return { id: next.id, seen: [...new Set([...(remaining.length ? seen : []), current])] }
}
