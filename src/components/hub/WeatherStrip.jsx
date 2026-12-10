import React, { useState } from 'react'
import { ArrowRight, CloudFog, CloudLightning, Droplet, MapPin, MoonStar, Snowflake, Sun, ThermometerSnowflake, Trees, Umbrella, Wind } from 'lucide-react'
import { WeatherIcon, WeatherScene, skyColour } from './WeatherArt'

const conditions = {
  0: ['sun', 'Clear sky'], 1: ['partly', 'Mostly clear'], 2: ['partly', 'Partly cloudy'], 3: ['cloud', 'Overcast'],
  45: ['fog', 'Fog'], 48: ['fog', 'Freezing fog'],
  51: ['showers', 'Light drizzle'], 53: ['showers', 'Drizzle'], 55: ['rain', 'Heavy drizzle'],
  56: ['rain', 'Freezing drizzle'], 57: ['rain', 'Freezing drizzle'],
  61: ['rain', 'Light rain'], 63: ['rain', 'Rain'], 65: ['rain', 'Heavy rain'],
  66: ['rain', 'Freezing rain'], 67: ['rain', 'Freezing rain'],
  71: ['snow', 'Light snow'], 73: ['snow', 'Snow'], 75: ['snow', 'Heavy snow'], 77: ['snow', 'Snow grains'],
  80: ['showers', 'Rain showers'], 81: ['rain', 'Rain showers'], 82: ['rain', 'Heavy showers'],
  85: ['snow', 'Snow showers'], 86: ['snow', 'Heavy snow showers'],
  95: ['storm', 'Thunderstorm'], 96: ['storm', 'Storm with hail'], 99: ['storm', 'Storm with hail'],
}
const condition = code => conditions[code] || ['cloud', 'Forecast unavailable']
/** "Light rain", or null for a code we don't know. Home's intro card uses it. */
export const weatherLabel = code => conditions[code]?.[1] || null
const degrees = value => value == null ? '—' : `${value}°`
const weekday = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Europe/London' })
const fullDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' })
const dateFor = day => new Date(`${day.iso}T12:00:00Z`)
const row = { display: 'flex', alignItems: 'center', gap: 6 }
const displayFont = 'var(--font-display, sans-serif)'
const frame = {
  background: 'var(--surface, #fff)', color: 'var(--text, #172033)', minWidth: 0,
  borderRadius: 18, border: '1px solid var(--border, #e5e7eb)',
  boxShadow: '0 4px 16px -12px rgba(15,23,42,.2)',
}

// Check the whole day's outlook too. A clear morning can still have storms later.
function outlook(day, current) {
  const codes = [day?.code, current?.code]
  const kinds = codes.map(code => condition(code)[0])
  const temp = current?.temp ?? day?.high
  if (kinds.includes('storm')) return [CloudLightning, 'Plan indoors', 'Thunderstorms are forecast. Line up an indoor activity.', 'warn']
  if (codes.some(code => [48, 56, 57, 66, 67].includes(code))) return [Snowflake, 'Watch for ice', 'Check paths and surfaces before heading out.', 'warn']
  if (kinds.includes('snow')) return [Snowflake, 'Snow on the cards', 'Pack warm layers and check the ground before play.', 'info']
  if (day?.rain >= 50 || codes.some(code => [65, 82].includes(code))) return [Umbrella, 'Plan indoors', 'Rain looks likely. Have a game ready under cover.', 'info']
  // Open-Meteo supplies km/h. Keep the existing wind threshold in those units.
  if (Math.max(current?.wind ?? 0, day?.wind ?? 0) >= 25) return [Wind, 'Hold on to your hats', 'Secure loose kit and pick a sheltered spot.', 'warn']
  if (kinds.includes('rain') || kinds.includes('showers')) return [Umbrella, 'Pack a waterproof', 'Showers are possible. Keep a covered spot in mind.', 'info']
  if (kinds.includes('fog')) return [CloudFog, 'A misty outlook', 'Pick a smaller play area where everyone can stay in sight.', 'info']
  if (temp != null && temp <= 6) return [ThermometerSnowflake, 'Wrap up warm', 'Bring extra layers and start with a game that gets everyone moving.', 'info']
  if (Math.max(day?.high ?? 0, temp ?? 0) >= 27) return [Sun, 'Make time for shade', 'Pack water and plan extra breaks out of the sun.', 'warn']
  if (!codes.some(code => conditions[code]) || (temp == null && day?.high == null)) return [CloudFog, 'Check the forecast', 'Some local weather details are missing.', 'info']
  if (current?.night) return [MoonStar, 'After dark', 'Heading out tonight? Pick a well-lit space and bring an extra layer.', 'violet']
  if (temp != null && temp < 13) return [Trees, 'A good day to get moving', 'It’s a little cool. Bring a layer for breaks between games.', 'ok']
  return [Trees, 'Take it outside', 'The forecast looks good for a park game or a group walk.', 'ok']
}

// Fall back to viewport breakpoints on browsers without container queries.
const query = name => typeof window === 'undefined' || !window.CSSContainerRule ? '@media' : `@container ${name}`
const interactions = `
@keyframes lsWeatherFloat { 50% { transform:translateY(-5px) rotate(2deg) } }
@keyframes lsWeatherDrops { 0% { opacity:0;transform:translateY(-4px) } 40% { opacity:1 } 100% { opacity:0;transform:translateY(6px) } }
.ls-weather-day { background:transparent }
.ls-weather-day:focus-visible { outline:3px solid var(--text,#172033);outline-offset:1px }
@media (hover:hover) { .ls-weather-day:hover { background:var(--surface-hover,#f1f5f9) } }
@media (prefers-reduced-motion:no-preference) {
  .ls-weather-float { animation:lsWeatherFloat 3.8s ease-in-out }
  .ls-weather-drops { animation:lsWeatherDrops 1.4s ease-in-out 3 }
  .ls-weather-day:hover { transform:translateY(-2px) }
}
@media (prefers-reduced-motion:reduce) { .ls-weather-day { transition:none } }
${query('sky')} (max-width:460px) {
  .ls-weather-reading { --reading-size:44px; --condition-size:13px; --reading-pad:16px; --reading-gap:8px; --reading-width:58% }
  .ls-weather-sky-detail { visibility:hidden }
}
${query('sky')} (max-width:330px) {
  .ls-weather-reading { --reading-size:36px; --reading-pad:12px; --reading-gap:5px }
}
${query('forecast')} (max-width:850px) {
  .ls-weather-tip { min-height:63px }
}
${query('forecast')} (max-width:430px) {
  .ls-weather-layout { --weather-pad:12px; --weather-gap:3px; --weather-type:12px }
}
`

function ForecastDays({ days, selected, onSelect, primary }) {
  const showRain = days.some(day => day.rain >= 50)
  return <div role="group" aria-label="Choose a forecast day" style={{
    display: 'grid', gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))`, gap: 'var(--weather-gap, 7px)',
  }}>
    {days.map((day, i) => {
      const active = day === (selected || days[0])
      const [kind, description] = condition(day.code)
      const date = fullDate.format(dateFor(day))
      const rain = day.rain == null ? '' : `, ${day.rain}% chance of precipitation`
      const detail = `${description}, high ${degrees(day.high)}, low ${degrees(day.low)}${rain}`
      return <button type="button" key={day.iso} className="ls-weather-day" aria-pressed={active}
        aria-label={`${i === 0 ? 'Today, ' : ''}${date}, ${detail}`} title={`${date} · ${detail}`}
        onClick={() => onSelect(i ? day.iso : null)} style={{
          ...row, flexDirection: 'column', gap: 3, minWidth: 0, padding: '9px 0', borderRadius: 14,
          font: 'inherit', fontSize: 'var(--weather-type, 13px)', fontWeight: 750, cursor: 'pointer',
          color: 'var(--text)', background: active ? 'var(--org-a10, var(--surface-hover))' : undefined,
          border: `1px solid ${active ? primary : 'transparent'}`,
          boxShadow: active ? `inset 0 0 0 1px ${primary}` : 'none',
        }}>
        <span>{i ? weekday.format(dateFor(day)) : 'Today'}</span>
        <WeatherIcon kind={kind} />
        <span style={{ ...row, gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
          <strong>{degrees(day.high)}</strong>
          <span style={{ color: 'var(--text3)', fontWeight: 550 }}>{degrees(day.low)}</span>
        </span>
        {showRain && <span style={{ ...row, gap: 2, minHeight: 15, fontSize: 11, color: 'var(--info-text)' }}>
          {day.rain >= 50 && <><Droplet size={12} aria-hidden="true" />{day.rain}%</>}
        </span>}
      </button>
    })}
  </div>
}

function Forecast({ weather, primary }) {
  const [choice, setChoice] = useState(null)
  const days = weather.days || []
  const selected = days.find(day => day.iso === choice)
  const day = selected || days[0]
  const current = selected ? null : weather
  const night = Boolean(current?.night)
  const [kind, description] = condition(selected ? selected.code : weather.code)
  // Future days show the forecast high. Only today has a current reading.
  const temp = selected ? selected.high : weather.temp
  const wind = selected ? selected.wind : weather.wind
  const [TipIcon, tip, detail, tone] = outlook(day, current)
  const period = selected ? fullDate.format(dateFor(selected)) : 'Now'
  const wetLabel = ['snow', 'storm'].includes(condition(day?.code)[0]) ? 'precip.' : 'rain'

  return <section aria-label={`Weather in ${weather.city}, degrees Celsius`} style={{ ...frame, overflow: 'hidden', container: 'forecast / inline-size' }}>
    <style>{interactions}</style>
    <div className="ls-weather-layout" style={{ display: 'flex', flexWrap: 'wrap' }}>
      <div aria-live="polite" aria-atomic="true" style={{
        flex: '1 1 340px', minWidth: 0, minHeight: 220, position: 'relative', container: 'sky / inline-size',
        background: skyColour(kind, night), color: night ? '#fff' : '#103453',
      }}>
        <WeatherScene key={period} kind={kind} night={night} />
        <div className="ls-weather-reading" style={{ position: 'relative', padding: '20px 0 63px var(--reading-pad, 24px)', width: 'var(--reading-width, 55%)', overflowWrap: 'anywhere' }}>
          <div style={{ ...row, fontSize: 14, fontWeight: 750 }}>
            <MapPin size={16} strokeWidth={2.4} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{weather.city} · {period}</span>
          </div>
          <div style={{ ...row, gap: 'var(--reading-gap, 13px)', marginTop: 7, minHeight: 58 }}>
            <strong style={{ fontFamily: displayFont, fontSize: 'var(--reading-size, 53px)', letterSpacing: '-.055em', lineHeight: 1.14 }}>{degrees(temp)}</strong>
            <div style={{ fontSize: 'var(--condition-size, 15px)', fontWeight: 750 }}>
              {description}
              <div style={{ marginTop: 3, fontSize: 12, lineHeight: 1.35, fontWeight: 600 }}>
                {day && `High ${degrees(day.high)} · Low ${degrees(day.low)}`}
              </div>
            </div>
          </div>
          <div style={{ ...row, flexWrap: 'wrap', gap: '5px 12px', marginTop: 9, fontSize: 12, fontWeight: 650 }}>
            {day?.rain != null && <span style={row}><Droplet size={14} aria-hidden="true" />{day.rain}% {wetLabel}{!selected && ' today'}</span>}
            {wind != null && <span style={row}><Wind size={16} aria-hidden="true" />{selected && 'Up to '}{Math.round(wind / 1.609344)} mph</span>}
          </div>
        </div>
      </div>
      <div style={{ flex: '1.25 1 380px', minWidth: 0, display: 'grid', alignContent: 'center', gap: 15, padding: '18px var(--weather-pad, 22px)' }}>
        <div className="ls-weather-tip" aria-live="polite" aria-atomic="true" style={{ ...row, gap: 12 }}>
          <span style={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 42, height: 42, borderRadius: 14,
            background: `var(--${tone}-bg)`, color: `var(--${tone}-text)` }}><TipIcon size={23} aria-hidden="true" /></span>
          <div>
            <h2 style={{ margin: 0, fontFamily: displayFont, fontSize: 17, lineHeight: 1.25, letterSpacing: '-.02em' }}>{tip}</h2>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, lineHeight: 1.45, color: 'var(--text3)' }}>{detail}</p>
          </div>
        </div>
        {days.length > 1 && <ForecastDays days={days} selected={selected} onSelect={setChoice} primary={primary} />}
      </div>
    </div>
  </section>
}

export function WeatherStrip({ weather, weatherError, primary = 'var(--org-primary)', onSetup }) {
  if (weatherError) {
    if (!onSetup) return null
    return <button type="button" onClick={onSetup} className="ls-row" style={{
      ...frame, ...row, gap: 12, width: '100%', minHeight: 52, padding: '8px 17px',
      fontFamily: 'inherit', fontSize: 13, fontWeight: 650, cursor: 'pointer', textAlign: 'left',
    }}>
      <WeatherIcon kind="partly" />
      <span style={{ flex: 1 }}>Add your town in Settings to see the local forecast</span>
      <ArrowRight size={18} aria-hidden="true" />
    </button>
  }
  if (!weather) return null
  return <Forecast key={`${weather.city}-${weather.days?.[0]?.iso}`} weather={weather} primary={primary} />
}
