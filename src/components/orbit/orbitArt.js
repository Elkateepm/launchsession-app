// Orbit's artwork, one transparent image per mood, in public/orbit/.
//
// These are the Phase 1 draft cut-outs (Dec 2026): lossless WebP, about
// 130-180px tall, extracted from the concept board, so they are sharp up to
// roughly 64px on a retina screen. Use them small. hero.webp (444 x 641) is
// for large spots such as the landing page or sign-in.
//
// A mood missing from this map draws the SVG placeholder in Orbit.jsx, so a
// new mood can be used before its file exists. Replace a file here (same
// name) to update art everywhere.
export const ORBIT_ART = {
  happy: '/orbit/happy.webp',
  excited: '/orbit/excited.webp',
  wink: '/orbit/wink.webp',
  thinking: '/orbit/thinking.webp',
  love: '/orbit/love.webp',
  focused: '/orbit/focused.webp',
  surprised: '/orbit/surprised.webp',
  sleepy: '/orbit/sleepy.webp',
  helpful: '/orbit/helpful.webp',
  // Full-body poses
  celebrating: '/orbit/celebration.webp',
  'celebrating-face': '/orbit/celebrating-face.webp',
  weather: '/orbit/weather.webp',
  working: '/orbit/working.webp',
  learning: '/orbit/learning.webp',
  onboarding: '/orbit/onboarding.webp',
  hero: '/orbit/hero.webp',
}
