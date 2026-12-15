import React from 'react'
import { Cake, CalendarDays, Clock3, CloudSun, Radio, Snowflake, Flower2, Sun, Leaf, Sparkles } from 'lucide-react'

// Pieces of Home's intro card: the season tag, the facts row and the
// seasonal decoration behind it. The words come from heroIntro.js (a different name from this file on purpose: macOS would resolve './HeroIntro' to heroIntro.js).

const SEASON_ICON = { snow: Snowflake, blossom: Flower2, sun: Sun, leaves: Leaf, sparkle: Sparkles }
const FACT_ICON = { live: Radio, clock: Clock3, weather: CloudSun, cake: Cake, calendar: CalendarDays }

/** "Thursday 10 December" and the season, as small glass tags. */
export function HeroSeasonTag({ date, season, isMobile }) {
  const Glyph = SEASON_ICON[season?.decor]
  const tag = {
    display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 24,
    padding: '3px 10px', borderRadius: 99, fontSize: isMobile ? 11 : 11.5, fontWeight: 700,
    background: 'rgba(255,255,255,0.14)', color: '#fff', border: '1px solid rgba(255,255,255,0.18)',
    whiteSpace: 'nowrap',
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
      <span style={tag}><CalendarDays size={13} aria-hidden="true" />{date}</span>
      {season?.tag && <span style={tag} data-testid="hero-season">{Glyph && <Glyph size={13} aria-hidden="true" />}{season.tag}</span>}
    </div>
  )
}

/** The facts row. Each fact is a button that opens what it describes. */
export function HeroFacts({ facts, onOpen, isMobile }) {
  if (!facts?.length) return null
  return (
    <div role="list" aria-label="Today at a glance" style={{
      display: 'grid', gap: 8, marginTop: 14, position: 'relative', zIndex: 2,
      gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : `repeat(${Math.min(facts.length, 4)}, minmax(0, 300px))`,
    }}>
      {facts.map(f => {
        const Glyph = FACT_ICON[f.icon] || Clock3
        const wide = isMobile && facts.length % 2 === 1 && f === facts[0]
        return (
          <div role="listitem" key={f.key} style={wide ? { gridColumn: '1 / -1' } : undefined}>
            <button type="button" onClick={() => onOpen?.(f)} className="ls-hero-fact" style={{
              width: '100%', minHeight: 52, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
              display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', borderRadius: 13,
              background: 'rgba(255,255,255,0.11)', border: '1px solid rgba(255,255,255,0.16)', color: '#fff',
              backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
            }}>
              <span aria-hidden="true" style={{
                width: 30, height: 30, borderRadius: 9, flexShrink: 0, display: 'grid', placeItems: 'center',
                background: f.key === 'now' ? 'rgba(74,222,128,0.22)' : 'rgba(255,255,255,0.16)',
              }}><Glyph size={16} /></span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 10.5, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', color: 'rgba(255,255,255,0.78)' }}>{f.label}</span>
                <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', fontSize: 13, fontWeight: 750, lineHeight: 1.3, overflow: 'hidden', overflowWrap: 'anywhere' }}>
                  {f.value}{f.hint && <span style={{ fontWeight: 600, color: 'rgba(255,255,255,0.78)' }}> · {f.hint}</span>}
                </span>
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}

// Fixed positions, so the scatter looks the same on every visit and never
// lands on the greeting or behind the facts: everything sits in the
// right-hand half and the top 55% of the card.
const SPOTS = [
  [62, 14, 14, 0], [71, 58, 10, 1.2], [78, 24, 18, 2.1], [86, 70, 12, 0.6], [92, 18, 10, 2.8],
  [67, 82, 9, 3.4], [83, 44, 15, 1.7], [96, 52, 11, 0.9], [74, 6, 8, 2.4], [89, 88, 13, 3.9],
]

const DECOR_CSS = `
@keyframes lsHeroDrift { 0% { transform: translateY(-6px) rotate(0deg) } 50% { transform: translateY(6px) rotate(12deg) } 100% { transform: translateY(-6px) rotate(0deg) } }
@media (prefers-reduced-motion: no-preference) { .ls-hero-decor > * { animation: lsHeroDrift 7s ease-in-out infinite } }
@media (hover: hover) { .ls-hero-fact { transition: background 160ms ease } .ls-hero-fact:hover { background: rgba(255,255,255,0.2) !important } }
.ls-hero-fact:focus-visible { outline: 2px solid #fff; outline-offset: 2px }
`

/** A light scatter of the season's shapes, behind everything else. */
export function HeroSeasonDecor({ decor, isMobile }) {
  const Glyph = SEASON_ICON[decor]
  return (
    <>
      <style>{DECOR_CSS}</style>
      {Glyph && (
        <div className="ls-hero-decor" aria-hidden="true" data-decor={decor} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}>
          {SPOTS.slice(0, isMobile ? 5 : SPOTS.length).map(([x, y, size, delay], i) => (
            <Glyph key={i} size={size + (isMobile ? 0 : 4)} strokeWidth={1.6} style={{
              position: 'absolute', left: `${isMobile ? x + 4 : x}%`, top: `${Math.round(y * 0.55)}%`,
              color: '#fff', opacity: 0.16 + (i % 3) * 0.05, animationDelay: `${delay}s`,
            }} />
          ))}
        </div>
      )}
    </>
  )
}
