// Orbit's Play Corner content: the seasonal pools and the small pure helpers
// behind the Home widget. Everything here is data or a pure function so the
// jokes, verdicts and vote splits can be tested without rendering anything.
//
// Seasons follow the London calendar the rest of the app uses: the caller
// passes Hub's `today` (a Europe/London YYYY-MM-DD string) and the season is
// read from its month, so the widget never disagrees with the registers
// about what day it is.

export const SEASONS = ['winter', 'spring', 'summer', 'autumn']

export function seasonForDate(today) {
  const month = Number(String(today || '').slice(5, 7))
  if (month === 12 || month === 1 || month === 2) return 'winter'
  if (month >= 3 && month <= 5) return 'spring'
  if (month >= 6 && month <= 8) return 'summer'
  return 'autumn'
}

// Whole days from `today` to the next Christmas Day (0 on the day itself).
// Date.UTC keeps this pure calendar maths: both inputs are plain dates, so
// no timezone can shift the answer by an hour.
export function daysToChristmas(today) {
  const [y, m, d] = String(today || '').split('-').map(Number)
  if (!y || !m || !d) return null
  const from = Date.UTC(y, m - 1, d)
  let target = Date.UTC(y, 11, 25)
  if (from > target) target = Date.UTC(y + 1, 11, 25)
  return Math.round((target - from) / 86400000)
}

// The Would You Rather split has to be stable: the same question must show
// the same percentages every render, or the "club verdict" visibly changes
// its mind. A tiny string hash seeds it instead of Math.random. The range
// is kept between 32 and 68 so neither side ever looks like a walkover.
export function splitFor(question) {
  const text = `${question?.a || ''}|${question?.b || ''}`
  let hash = 0
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0
  const a = 32 + (hash % 37)
  return { a, b: 100 - a }
}

// Pick a different index from the current one so "Another one" never repeats
// the joke that is already on screen. rng is injectable for tests.
export function nextIndex(length, current, rng = Math.random) {
  if (length <= 1) return 0
  let next = Math.floor(rng() * length)
  if (next === current) next = (next + 1) % length
  return next
}

// The vibe verdict: one playful line from what today actually holds. Order
// matters — a session tonight beats a quiet day, and a birthday always gets
// a mention because somebody has to organise the singing.
export function vibeFor({ season, sessionsToday = 0, birthdays = 0, daysToXmas = null }) {
  const busy = sessionsToday > 0
  if (season === 'winter') {
    if (daysToXmas === 0) return 'Christmas Day. Orbit is wearing his best hat.'
    if (busy && birthdays > 0) return 'Festively chaotic (in a good way)'
    if (busy) return 'Cosy, busy, slightly tinsel-dusted'
    if (birthdays > 0) return 'Quiet day, but there is cake to organise'
    if (daysToXmas != null && daysToXmas <= 25) return 'Calm before the festive storm'
    return 'Hibernation mode: engaged'
  }
  if (season === 'spring') {
    if (busy && birthdays > 0) return 'Springing into action, with cake'
    if (busy) return 'Fresh energy, muddy trainers'
    if (birthdays > 0) return 'A gentle day with a birthday in it'
    return 'Budding quietly in the background'
  }
  if (season === 'summer') {
    if (busy && birthdays > 0) return 'Full summer chaos (the good kind)'
    if (busy) return 'Sunshine and sign-in sheets'
    if (birthdays > 0) return 'Slow day, sweet celebrations'
    return 'Ice-lolly o’clock approaches'
  }
  if (busy && birthdays > 0) return 'Crisp, busy, cake-adjacent'
  if (busy) return 'Conker season energy'
  if (birthdays > 0) return 'A mellow day with candles on it'
  return 'Leaf-kicking weather out there'
}

// The seasonal chip in the vibe strip: one small fact that changes through
// the year. Winter counts down to Christmas while it is close enough to
// matter, then switches to new-year lines rather than counting to next
// December, which would read as a bug.
export function seasonalChip({ season, today, daysToXmas = null }) {
  const month = Number(String(today || '').slice(5, 7))
  if (season === 'winter') {
    if (daysToXmas === 0) return 'Christmas Day'
    if (daysToXmas === 1) return 'Christmas Eve'
    if (month === 12 && daysToXmas != null && daysToXmas <= 25) return `${daysToXmas} days to Christmas`
    if (month === 1) return 'New year, fresh games'
    return 'Lighter evenings coming'
  }
  if (season === 'spring') return month === 3 ? 'Spring has sprung' : 'Longer days, louder clubs'
  if (season === 'summer') return month === 8 ? 'Peak ice-cream season' : 'Summer session season'
  return month === 10 ? 'Spooky season (friendly kind)' : 'Conker season'
}

// Palette per season. Tints stay translucent so the card sits on the app's
// own surface colour in light and dark mode; only the accents are solid.
export const SEASON_THEME = {
  winter: {
    label: 'Winter',
    tint: 'linear-gradient(150deg, rgba(91,61,240,.10), rgba(220,38,38,.07) 55%, rgba(22,163,74,.08))',
    accent: '#B91C1C', accentSoft: 'rgba(220,38,38,.10)',
    gold: '#B45309',
    confetti: ['#DC2626', '#16A34A', '#F59E0B', '#5B3DF0', '#F8FAFC'],
  },
  spring: {
    label: 'Spring',
    tint: 'linear-gradient(150deg, rgba(22,163,74,.10), rgba(236,72,153,.07) 55%, rgba(245,158,11,.08))',
    accent: '#15803D', accentSoft: 'rgba(22,163,74,.10)',
    gold: '#B45309',
    confetti: ['#16A34A', '#EC4899', '#F59E0B', '#38BDF8', '#A3E635'],
  },
  summer: {
    label: 'Summer',
    tint: 'linear-gradient(150deg, rgba(245,158,11,.12), rgba(56,189,248,.09) 55%, rgba(236,72,153,.07))',
    accent: '#B45309', accentSoft: 'rgba(245,158,11,.12)',
    gold: '#0369A1',
    confetti: ['#F59E0B', '#38BDF8', '#EC4899', '#22C55E', '#FDE68A'],
  },
  autumn: {
    label: 'Autumn',
    tint: 'linear-gradient(150deg, rgba(234,88,12,.11), rgba(180,83,9,.08) 55%, rgba(124,58,237,.07))',
    accent: '#C2410C', accentSoft: 'rgba(234,88,12,.10)',
    gold: '#7C3AED',
    confetti: ['#EA580C', '#D97706', '#DC2626', '#7C3AED', '#FBBF24'],
  },
}

export const ORBIT_LINES = {
  winter: [
    'Psst. I know 47 festive jokes and I am not afraid to use them.',
    'My circuits are warmed up. Mostly by the fairy lights.',
    'I have checked the list twice. You are all on the good one.',
    'Snow is just confetti that arrives slowly.',
  ],
  spring: [
    'I have a flower on my antenna and zero regrets.',
    'Spring cleaning? I reorganised my joke drawer.',
    'New season, new games. Same excellent robot.',
    'I saw a daffodil today. We nodded at each other.',
  ],
  summer: [
    'Sunglasses on. Registers ready. Let’s go.',
    'I run on sunshine and good attendance.',
    'Ice lollies are just edible confetti. Discuss.',
    'My favourite summer sport is competitive shade-finding.',
  ],
  autumn: [
    'I have collected 14 conkers and named them all.',
    'Crunchy leaves are nature’s bubble wrap.',
    'Friendly spooky only. I scare easily.',
    'Autumn is just summer in a cosy jumper.',
  ],
}

// groan is Orbit's own rating, 1 (genuinely funny) to 5 (call the groan
// police). The meter fills to it when the punchline lands.
export const JOKES = {
  winter: [
    { setup: 'What do you call an elf who sings?', punchline: 'A wrapper!', groan: 4 },
    { setup: 'Why did Santa go to music school?', punchline: 'To improve his wrapping skills!', groan: 3 },
    { setup: 'What do snowmen eat for breakfast?', punchline: 'Snowflakes!', groan: 5 },
    { setup: 'Why was the snowman looking through the carrots?', punchline: 'He was picking his nose!', groan: 2 },
    { setup: 'What do you get if you cross a snowman with a vampire?', punchline: 'Frostbite!', groan: 3 },
    { setup: 'How does a penguin build its house?', punchline: 'Igloos it together!', groan: 4 },
    { setup: 'What did one Christmas tree say to the other?', punchline: 'Lighten up!', groan: 5 },
    { setup: 'Why did the turkey join the band?', punchline: 'Because it had the drumsticks!', groan: 3 },
    { setup: 'What do reindeer hang on their Christmas trees?', punchline: 'Hornaments!', groan: 4 },
    { setup: 'Why is it so cold at Christmas?', punchline: 'Because it’s Decembrrr!', groan: 5 },
    { setup: 'What does Santa suffer from if he gets stuck in a chimney?', punchline: 'Claustrophobia!', groan: 2 },
    { setup: 'How do you know Santa is good at karate?', punchline: 'He has a black belt!', groan: 3 },
  ],
  spring: [
    { setup: 'Why did the Easter egg hide?', punchline: 'It was a little chicken!', groan: 4 },
    { setup: 'What do you call a rabbit with fleas?', punchline: 'Bugs Bunny!', groan: 3 },
    { setup: 'Why are frogs so happy?', punchline: 'They eat whatever bugs them!', groan: 2 },
    { setup: 'What did the seed say to the flower?', punchline: 'Thanks for pollen me through!', groan: 4 },
    { setup: 'Why did the bee get married?', punchline: 'Because he found his honey!', groan: 3 },
    { setup: 'What do you call a sheep with no legs?', punchline: 'A cloud!', groan: 5 },
    { setup: 'How does a chick dance?', punchline: 'Chick to chick!', groan: 4 },
    { setup: 'Why did the gardener plant a light bulb?', punchline: 'To grow a power plant!', groan: 3 },
    { setup: 'What did one daffodil say to the other?', punchline: 'You’re blooming lovely!', groan: 4 },
    { setup: 'Why do birds fly south in winter?', punchline: 'Because it’s too far to walk!', groan: 2 },
  ],
  summer: [
    { setup: 'What do you call a fish with no eyes?', punchline: 'A fsh!', groan: 3 },
    { setup: 'Why did the ice cream go to the doctor?', punchline: 'It was feeling a bit melty!', groan: 4 },
    { setup: 'What do sharks like to eat with peanut butter?', punchline: 'Jellyfish!', groan: 3 },
    { setup: 'Why don’t oysters share their pearls?', punchline: 'Because they’re shellfish!', groan: 2 },
    { setup: 'What did the beach say to the tide?', punchline: 'Long time, no sea!', groan: 4 },
    { setup: 'Why did the sun go to school?', punchline: 'To get brighter!', groan: 3 },
    { setup: 'What do you call a seagull that flies over the bay?', punchline: 'A bagel!', groan: 5 },
    { setup: 'How do you make a tissue dance?', punchline: 'Put a little boogie in it!', groan: 3 },
    { setup: 'Why did the football team go to the beach?', punchline: 'To practice their sand-wiches!', groan: 4 },
    { setup: 'What did the pirate say on his 80th birthday?', punchline: 'Aye matey!', groan: 2 },
  ],
  autumn: [
    { setup: 'Why do trees hate going to school in autumn?', punchline: 'They get stumped by the questions!', groan: 4 },
    { setup: 'What do you call a pumpkin that works at the youth club?', punchline: 'A gourd-eous helper!', groan: 5 },
    { setup: 'Why did the scarecrow win an award?', punchline: 'Because he was outstanding in his field!', groan: 2 },
    { setup: 'What is a ghost’s favourite dessert?', punchline: 'I-scream!', groan: 3 },
    { setup: 'Why do leaves change colour in autumn?', punchline: 'They’re blushing from all the attention!', groan: 4 },
    { setup: 'What did one conker say to the other?', punchline: 'You’re a tough nut to crack!', groan: 3 },
    { setup: 'Why did the skeleton go to the party alone?', punchline: 'He had no body to go with!', groan: 2 },
    { setup: 'What do you call a witch at the beach?', punchline: 'A sandwich!', groan: 5 },
    { setup: 'Why did the apple go out with the fig?', punchline: 'Because it couldn’t find a date!', groan: 3 },
    { setup: 'What is a tree’s least favourite month?', punchline: 'Sep-timber!', groan: 4 },
  ],
}

export const WOULD_YOU_RATHER = {
  winter: [
    { a: 'Build a giant snowman', b: 'Have a snowball fight' },
    { a: 'Always have to sing instead of speak', b: 'Dance everywhere you go' },
    { a: 'Hot chocolate with marshmallows', b: 'Warm spiced apple juice' },
    { a: 'Wrap 100 presents perfectly', b: 'Unwrap 100 presents slowly' },
    { a: 'Ride in Santa’s sleigh', b: 'Drive the snowplough' },
    { a: 'Snow on Christmas Day', b: 'Sunshine on Christmas Day' },
    { a: 'Be an elf in the toy workshop', b: 'Be a reindeer on the sleigh team' },
    { a: 'Ice skating', b: 'Sledging down a big hill' },
  ],
  spring: [
    { a: 'Hunt for Easter eggs', b: 'Decorate Easter eggs' },
    { a: 'Plant a sunflower', b: 'Grow your own strawberries' },
    { a: 'Be a baby lamb for a day', b: 'Be a duckling for a day' },
    { a: 'Picnic in the park', b: 'Den building in the woods' },
    { a: 'Hop everywhere like a bunny', b: 'Waddle everywhere like a duck' },
    { a: 'Fly a kite', b: 'Blow giant bubbles' },
    { a: 'Find a four-leaf clover', b: 'Spot a double rainbow' },
    { a: 'Chocolate egg', b: 'Hot cross bun' },
  ],
  summer: [
    { a: 'Ice cream cone', b: 'Ice lolly' },
    { a: 'Water fight', b: 'Water slide' },
    { a: 'Build the biggest sandcastle', b: 'Dig the deepest hole' },
    { a: 'Swim like a dolphin', b: 'Fly like a seagull' },
    { a: 'Beach day', b: 'Park picnic day' },
    { a: 'Watermelon', b: 'Strawberries' },
    { a: 'Camp in a tent', b: 'Sleep under the stars' },
    { a: 'Football in the park', b: 'Rounders in the park' },
  ],
  autumn: [
    { a: 'Carve a pumpkin', b: 'Make a leaf collage' },
    { a: 'Conker championship', b: 'Leaf-pile jumping' },
    { a: 'Dress as a friendly ghost', b: 'Dress as a pumpkin' },
    { a: 'Bonfire night fireworks', b: 'Cosy film night' },
    { a: 'Apple bobbing', b: 'Treacle toffee' },
    { a: 'Be a squirrel for a day', b: 'Be an owl for a day' },
    { a: 'Crunchy leaves', b: 'Muddy puddles' },
    { a: 'Pumpkin soup', b: 'Baked potato' },
  ],
}

export const CHALLENGES = {
  winter: [
    { title: 'Santa’s sack', how: 'Name 10 things you might find in Santa’s sack. Shout them out, no repeats!' },
    { title: 'Snowman builders', how: 'In pairs, mime building a snowman together. The group guesses each part as you add it.' },
    { title: 'Reindeer relay', how: 'Balance a soft ball on your head and walk to the far wall and back. Drop it, start again!' },
    { title: 'Festive freeze', how: 'Dance to imaginary music. When the leader shouts “Freeze!”, hold your silliest festive pose.' },
    { title: 'Penguin waddle', how: 'Waddle across the room like a penguin, keeping a beanbag between your knees.' },
    { title: 'Carol singers', how: 'Hum a Christmas tune. First person to guess it wins the round.' },
    { title: 'Gift wrap race', how: 'Mime wrapping a present as fast as you can — tape, ribbon, the lot. Neatest finish wins.' },
    { title: 'Snowball keep-up', how: 'Keep a balloon (the snowball) in the air as a whole group. Count the touches out loud.' },
  ],
  spring: [
    { title: 'Animal alphabet', how: 'Name an animal for as many letters of the alphabet as you can. A to Z, go!' },
    { title: 'Bunny hops', how: 'How many bunny hops can the whole group do together in 60 seconds?' },
    { title: 'Egg and spoon', how: 'Walk the length of the room balancing a ball on a spoon. Wobbling allowed, dropping isn’t.' },
    { title: 'Spring sounds', how: 'Mime a spring sound — a lamb, a bee, rain. The group guesses what you are.' },
    { title: 'Flower power', how: 'Name 10 flowers or plants. Bonus point if anyone can mime one growing.' },
    { title: 'Duckling follow', how: 'Line up behind a leader and copy their waddle, turns and all. No overtaking!' },
    { title: 'Rainbow race', how: 'Find something in the room for every colour of the rainbow. Point, don’t grab!' },
    { title: 'Seed to tree', how: 'Start curled up tiny and grow into the tallest tree you can be, in slow motion.' },
  ],
  summer: [
    { title: 'Beach bag', how: 'Name 10 things you’d pack for the beach. The sillier, the better.' },
    { title: 'Keepy-uppy', how: 'Keep a balloon up as a group and count every touch. Beat your last score!' },
    { title: 'Ice cream flavours', how: 'Invent the wildest ice cream flavours you can. The group votes for the winner.' },
    { title: 'Seagull impressions', how: 'Best seagull impression wins — sound, strut and chip-stealing stare included.' },
    { title: 'Sunshine statues', how: 'Strike a summer pose — surfing, swimming, sunbathing. Hold it until time’s up!' },
    { title: 'Alphabet backwards', how: 'Say the alphabet backwards with a partner, taking alternate letters.' },
    { title: 'Water carriers', how: 'Mime carrying a full bucket across the room without spilling a drop.' },
    { title: 'Animal athletes', how: 'Name 10 animals. Then act out how each one would run a race.' },
  ],
  autumn: [
    { title: 'Conker count', how: 'Name 10 things that fall from trees in autumn. Conkers count double.' },
    { title: 'Leaf pile leap', how: 'Mime jumping into the biggest leaf pile ever. Biggest splash of leaves wins.' },
    { title: 'Friendly ghosts', how: 'Float around the room like the friendliest ghost ever. Waving encouraged.' },
    { title: 'Pumpkin faces', how: 'Pull your best pumpkin face and hold it. The group picks the scariest (friendly-scary).' },
    { title: 'Squirrel stash', how: 'Mime hiding acorns all over the room. Can the group remember every hiding spot?' },
    { title: 'Bonfire crackle', how: 'Make firework sounds with just your voice — whistles, pops and crackles.' },
    { title: 'Owl eyes', how: 'Stare without blinking for as long as you can. Last owl blinking wins.' },
    { title: 'Harvest haul', how: 'Name 10 fruits and vegetables. Extra point for one nobody else thought of.' },
  ],
}

export const COMPLIMENTS = {
  winter: [
    'You’re the reason someone’s winter evening got warmer.',
    'Your register-taking is so smooth, Santa asked for tips.',
    'You make this place feel like the good list.',
    'Somewhere out there, a young person is telling someone about today. Because of you.',
    'You’re basically a human hot chocolate: warm, reliable, everyone’s favourite.',
    'The tinsel is jealous of how much you sparkle.',
    'You turned up, you cared, you made it count. That’s the whole job, done brilliantly.',
    'If kindness were snow, you’d be a blizzard.',
  ],
  spring: [
    'You help good things grow around here.',
    'Your energy is basically sunshine with a sign-in sheet.',
    'Somebody’s confidence bloomed today because you noticed them.',
    'You’re the reason this place feels fresh.',
    'Like a daffodil: cheerful, dependable, impossible to ignore.',
    'You plant seeds of confidence everywhere you go.',
    'The group is lucky you showed up. So is Orbit.',
    'You make ordinary Tuesdays feel like new beginnings.',
  ],
  summer: [
    'You bring the sunshine, even when the forecast doesn’t.',
    'Your sessions are the highlight of somebody’s summer.',
    'You’re cooler than an ice lolly on a hot day. Just.',
    'Somebody will remember this summer because you were in it.',
    'You make hard work look like a beach day.',
    'If enthusiasm were sunscreen, you’d be factor 50.',
    'You’re the reason the register is full and the room is happy.',
    'Orbit ran the numbers: you’re officially brilliant.',
  ],
  autumn: [
    'You’re the cosy jumper of this team: warm and always there when needed.',
    'Somebody’s autumn got brighter because you showed up.',
    'Your kindness is falling everywhere, like the good kind of leaves.',
    'You make this place feel like a bonfire: warm, bright, everyone gathers round.',
    'Orbit has collected the evidence: you’re a keeper.',
    'You turn grey days golden.',
    'The young people here are lucky, and they know it.',
    'You’re outstanding in your field. The scarecrows agree.',
  ],
}
