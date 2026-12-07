// Which Orbit goes with the weather. Open-Meteo WMO weather codes.
//
// Only one weather outfit is drawn so far (the raincoat and umbrella), so wet
// and wintry days get that, a dark evening gets sleepy Orbit, a warm clear
// day gets excited Orbit, and anything else gets happy Orbit. When more
// outfits arrive (sunglasses, scarf), add their moods here.
const WET = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]

export function orbitMoodForWeather(weather) {
  if (!weather) return 'weather'
  const codes = [weather.code, weather.days?.[0]?.code]
  if (codes.some(c => WET.includes(c)) || (weather.days?.[0]?.rain ?? 0) >= 50) return 'weather'
  if (weather.night) return 'sleepy'
  if ((weather.temp ?? 0) >= 22 && [0, 1].includes(weather.code)) return 'excited'
  return 'happy'
}
