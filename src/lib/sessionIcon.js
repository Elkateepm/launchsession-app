// The picture for a session wherever it is drawn small: Home's day timeline
// drew a football for every session, so a film-making day, a running group and
// a youth drop-in all looked like football.
//
// What the session is called says the most ("Saturday Football", "YE TV
// Film-making"), so the title is read first. Then its type, as chosen in the
// session form. A plain session that names no activity gets a neutral group
// picture rather than a guess.

import { SESSION_TYPES } from './sessionForm'

// Most specific first: "table tennis" before "tennis", "film" before "art".
const FROM_TITLE = [
  [/\bfoot ?ball|\bsoccer|\bfutsal/, '⚽'],
  [/\bbasket ?ball/, '🏀'],
  [/\bnet ?ball|\bvolley ?ball/, '🏐'],
  [/\brugby/, '🏉'],
  [/\bcricket/, '🏏'],
  [/\btable tennis|\bping ?pong/, '🏓'],
  [/\btennis|\bbadminton|\bsquash\b/, '🎾'],
  [/\bbox(ing)?\b|\bmartial|\bkarate|\bjudo|\btaekwondo|\bkickbox/, '🥊'],
  [/\bswim/, '🏊'],
  [/\brun(ning|ners?)?\b|\bjog|\bathletic|\bparkrun/, '🏃'],
  [/\bcycl|\bbike|\bbmx\b/, '🚴'],
  [/\bclimb|\bboulder/, '🧗'],
  [/\bgym\b|\bfitness|\bworkout|\bcircuits?\b|\bboot ?camp/, '🏋️'],
  [/\byoga|\bmindful|\bmeditat|\bwellbeing/, '🧘'],
  [/\bdanc/, '💃'],
  [/\bfilm|\bmovie|\btv\b|\bvideo|\bmedia\b|\bphoto|\bpodcast|\bradio\b/, '🎬'],
  [/\bmusic|\bdj\b|\bband\b|\bsing|\bchoir|\brap\b|\bdrum|\bguitar/, '🎵'],
  [/\bdrama|\btheatre|\btheater|\bacting\b/, '🎭'],
  [/\barts?\b|\bcraft|\bpaint|\bdraw|\bgraffiti|\bpottery/, '🎨'],
  [/\bcook|\bbak(e|ing)|\bfood\b|\bkitchen|\bchef/, '🍳'],
  [/\bgam(e|es|ing)\b|\besports|\bconsole/, '🎮'],
  [/\bcod(e|ing)\b|\btech\b|\bcomputer|\bstem\b|\brobot/, '💻'],
  [/\bchess/, '♟️'],
  [/\bgarden|\ballotment|\bnature|\bforest school/, '🌱'],
  [/\bwalk|\bhike|\bhiking/, '🥾'],
  [/\bfishing/, '🎣'],
  [/\bhomework|\bstudy|\btutor|\brevision|\breading|\bbook club/, '📚'],
  [/\bmentor/, '🤝'],
  [/\btrip\b|\bouting|\bexcursion/, '🚌'],
  [/\bcamp\b|\bresidential/, '🏕️'],
  [/\bparty|\bcelebrat|\bawards?\b/, '🎉'],
]

const TYPE_ICON = Object.fromEntries(SESSION_TYPES.map(t => [t.key, t.icon]))
// Types too general to say what happens: these get the neutral picture.
const GENERAL = new Set(['activity', 'custom'])
export const NEUTRAL_ICON = '👥'

export function sessionIcon(session) {
  const title = String(session?.title || '').toLowerCase()
  for (const [pattern, icon] of FROM_TITLE) if (pattern.test(title)) return icon
  const type = session?.session_type
  return type && !GENERAL.has(type) && TYPE_ICON[type] ? TYPE_ICON[type] : NEUTRAL_ICON
}

// Where the session's picture can be an Orbit icon instead of an emoji:
// journeys, celebrations and study sessions have a prop that says it better
// (a map, a trophy, a book). Everything else keeps its emoji — Orbit icons
// are a garnish on a few session kinds, not a replacement set. Returns null
// when the emoji should stay; renderers pass the emoji as the fallback, so
// organisations with Orbit turned off keep today's look.
const ORBIT_FROM_TITLE = [
  [/\bchristmas\b|\bxmas\b|\bsanta\b|\bfestive\b/, 'christmas'],
  [/\btrip\b|\bouting\b|\bexcursion\b|\bcamp\b|\bresidential\b/, 'travel'],
  [/\bawards?\b/, 'trophy'],
  [/\bparty\b|\bcelebrat/, 'celebrating'],
  [/\bhomework\b|\bstudy\b|\btutor/, 'learning'],
  [/\brevision\b|\breading\b|\bbook club\b/, 'learning'],
]

const ORBIT_FROM_TYPE = { trip: 'travel', residential: 'travel', competition: 'trophy', celebration: 'celebrating', training: 'learning' }

export function orbitIconForSession(session) {
  const title = String(session?.title || '').toLowerCase()
  for (const [pattern, icon] of ORBIT_FROM_TITLE) if (pattern.test(title)) return icon
  return ORBIT_FROM_TYPE[session?.session_type] || null
}
