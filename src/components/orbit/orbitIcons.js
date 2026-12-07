// Orbit's icon pack: Orbit with a prop for the job at hand (a calendar for
// planning, a magnifier for searching, a trophy for wins). The artwork lives
// in public/orbit/icons/, optimised from Moe's Orbit-Icon-Pack (192px WebP).
// Each icon ships as an SVG wrapper embedding the WebP: the pixels are
// identical, and text files are what this repo's push route can carry.
//
// Icons follow the same rules as Orbit himself (see Orbit.jsx): they are
// decoration beside a text label, never the only carrier of a message, they
// vanish when an organisation turns Orbit off, and they never appear on
// safeguarding, medical, incident, case-management or HR screens —
// orbitPlacement.test.js enforces that ban for OrbitIcon too.

export const ORBIT_ICONS = [
  'calendar', 'celebrating', 'checklist', 'christmas', 'confused', 'cool',
  'idea', 'launching', 'learning', 'love', 'maintenance', 'searching',
  'sleepy', 'support', 'thinking', 'thumbs-up', 'time', 'travel',
  'trophy', 'warning', 'waving', 'weather', 'wink', 'working',
]

export function orbitIconSrc(name) {
  return ORBIT_ICONS.includes(name) ? `/orbit/icons/${name}.svg` : null
}
