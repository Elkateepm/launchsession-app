import React, { useEffect, useState } from 'react'
import { describeMapSettings, demographicSplits, focusBounds, nearest, recordingNotes } from '../../lib/peopleMap'
import { renderStaticMap } from '../../lib/staticMap'
import { BarList, DataTable } from './charts'
import { MUTED, RULE } from './docShared'

// The map's two report sections, as they appear on paper: in the report
// studio's live preview and printout, and in the ready-made funder report.
//
//   WhereTheyLive  a still map of areas, what stands out, the areas in a table
//   WhoTheyAre     gender, age, ethnicity, circumstances, how often they came
//
// Both take a view from buildMapView, so they say exactly what the map on
// Insights says for the same choices. Counts only; no one is named.

const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0)

/** Frame the bubbles (each counted once per person) and the places. */
export function viewBounds(view) {
  return focusBounds([
    ...view.areas.flatMap(a => Array(a.count).fill({ lat: a.lat, lng: a.lng })),
    ...view.places.map(p => p.geo),
  ])?.bounds || null
}

/**
 * The map as a picture. Drawn once per change of what it shows; until then,
 * and anywhere a canvas is not available, a plain box says so.
 */
export function StaticMapImage({ view, colors, width = 716, height = 420, alt }) {
  const [src, setSrc] = useState(null)
  const [failed, setFailed] = useState(false)
  const bounds = viewBounds(view)
  const key = JSON.stringify([bounds, view.areas.map(a => [a.key, a.count, a.hl || 0]), view.places.map(p => p.key), colors, view.highlight?.key])

  useEffect(() => {
    let live = true
    setFailed(false)
    if (!bounds) { setSrc(null); return undefined }
    renderStaticMap({ width, height, bounds, areas: view.areas, places: view.places, colors, highlightLabel: view.highlight?.label || null })
      .then(url => { if (!live) return; setSrc(url); setFailed(!url) })
      .catch(() => { if (live) setFailed(true) })
    return () => { live = false }
    // `key` stands for everything the picture depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, width, height])

  const box = { width: '100%', aspectRatio: `${width} / ${height}`, borderRadius: 8, border: `1px solid ${RULE}`, boxSizing: 'border-box' }
  if (src) return <img src={src} alt={alt} style={{ ...box, display: 'block', objectFit: 'cover' }} />
  return (
    <div role="img" aria-label={alt} style={{ ...box, display: 'grid', placeItems: 'center', background: '#F3F4F6', color: MUTED, fontSize: 12.5 }}>
      {!bounds ? 'Nobody to show on the map.' : failed ? 'The map picture could not be drawn here. The table below has the same figures.' : 'Drawing the map…'}
    </div>
  )
}

export function MapLegend({ view, terms, brand }) {
  const noun = describeMapSettings(view.settings, terms).level.toLowerCase()
  const dot = (bg) => ({ display: 'inline-block', width: 11, height: 11, borderRadius: '50%', background: bg, verticalAlign: -1, marginRight: 6, border: '1.5px solid #fff', boxShadow: `0 0 0 1px ${RULE}` })
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 11.5, color: MUTED, marginTop: 8, lineHeight: 1.5 }}>
      {view.highlight
        ? <><span><span style={dot(brand)} />{view.highlight.label}</span><span><span style={dot('#cbd5e1')} />Everyone else</span><span>Number = {terms.people} in each {noun}</span></>
        : <span><span style={dot(brand)} />Number of {terms.people} living in each {noun}</span>}
      {view.places.some(p => p.geo) && <span><span style={{ ...dot('#0f172a'), borderRadius: '50% 50% 50% 0', transform: 'rotate(-45deg)' }} />Where {terms.sessions} ran</span>}
    </div>
  )
}

export function WhereTheyLive({ view, terms, palette, showTables, maxRows = 10 }) {
  const placed = view.places.filter(p => p.geo)
  const cols = [
    { key: 'label', label: describeMapSettings(view.settings, terms).level },
    { key: 'count', label: terms.People },
    { key: 'share', label: 'Share', format: v => `${v}%` },
    ...(view.previous ? [{ key: 'change', label: 'Change', format: v => (v > 0 ? `+${v}` : v < 0 ? `−${Math.abs(v)}` : '0') }] : []),
    ...(view.highlight ? [{ key: 'hl', label: view.highlight.label, format: v => `${v}%` }] : []),
    ...(placed.length ? [{ key: 'near', label: 'Within a mile' }] : []),
  ]
  const rows = view.areas.slice(0, showTables ? view.areas.length : maxRows).map(a => ({
    label: a.sub && a.sub !== a.label ? `${a.label}, ${a.sub}` : a.label,
    count: a.count,
    share: pct(a.count, view.mapped.length),
    change: a.count - (a.prev || 0),
    hl: pct(a.hl || 0, a.count),
    near: placed.length ? a.people.filter(p => nearest(p.geo, placed).miles <= 1).length : null,
  }))
  if (!view.mapped.length) {
    return <div style={{ fontSize: 13, color: MUTED }}>Nobody to show for these choices in this period{view.shown.length ? ': none of them has a postcode that could be placed' : ''}.</div>
  }
  return (
    <>
      <StaticMapImage view={view} colors={{ brand: palette.mark, onBrand: '#ffffff' }} alt={`Map of where ${view.mapped.length} ${terms.people} live`} />
      <MapLegend view={view} terms={terms} brand={palette.mark} />
      {view.facts.length > 0 && (
        <ul style={{ margin: '14px 0 0', paddingLeft: 18 }}>
          {view.facts.map(f => <li key={f.key} style={{ fontSize: 13, lineHeight: 1.6, color: '#1F2937', marginBottom: 4 }}>{f.text}</li>)}
        </ul>
      )}
      <div style={{ marginTop: 14 }}>
        <DataTable palette={palette} compact columns={cols} rows={rows} />
        {!showTables && view.areas.length > maxRows && (
          <div style={{ fontSize: 11, color: MUTED, marginTop: 6 }}>The {maxRows} {describeMapSettings(view.settings, terms).level.toLowerCase()}s with the most {terms.people}, of {view.areas.length}. The CSV has them all.</div>
        )}
      </div>
    </>
  )
}

function SplitBlock({ title, rows, total, palette, showShare = true }) {
  const list = rows.filter(r => r.count > 0)
  if (!list.length) return null
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: MUTED, letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 9 }}>{title}</div>
      <BarList rows={list.map(r => ({ label: r.label, value: r.count }))} total={total} palette={palette} showShare={showShare} max={12} />
    </div>
  )
}

export function WhoTheyAre({ view, terms, palette, isMobile }) {
  const s = demographicSplits(view.shown, { who: view.settings.who })
  const notes = recordingNotes(view, terms)
  if (!s.total) return <div style={{ fontSize: 13, color: MUTED }}>Nobody to describe for these choices in this period.</div>
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, minmax(0,1fr))', gap: isMobile ? 20 : '22px 30px' }}>
        <SplitBlock title="Gender" rows={s.gender} total={s.total} palette={palette} />
        <SplitBlock title="Age" rows={s.age} total={s.total} palette={palette} />
        <SplitBlock title="Ethnicity" rows={s.ethnicity} total={s.total} palette={palette} />
        {s.needsAsked > 0 && <SplitBlock title="Circumstances" rows={s.needs} total={s.total} palette={palette} />}
        {s.visits.length > 0 && <SplitBlock title={`${terms.Sessions} attended`} rows={s.visits} total={s.total} palette={palette} />}
      </div>
      {notes.length > 0 && (
        <ul style={{ margin: '18px 0 0', paddingLeft: 18 }}>
          {notes.map((n, i) => <li key={i} style={{ fontSize: 12, color: MUTED, lineHeight: 1.55, marginBottom: 4 }}>{n}</li>)}
        </ul>
      )}
    </>
  )
}

/** The hint under a map section's title: who it covers and how it is cut. */
export function mapSectionHint(view, terms, kind) {
  const d = describeMapSettings(view.settings, terms)
  const who = `${view.shown.length} ${d.whoText}`
  const filters = d.filters.length ? ` Only: ${d.filters.join('; ')}.` : ''
  return kind === 'where'
    ? `${who.charAt(0).toUpperCase()}${who.slice(1)}, by ${d.level.toLowerCase()}.${filters}${view.previous ? ' Change is against the period before, of the same length.' : ''}`
    : `${who.charAt(0).toUpperCase()}${who.slice(1)}.${filters} Shares are of all ${view.shown.length}.`
}

