import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { ImageDown, LocateFixed, MapPin, SlidersHorizontal } from 'lucide-react'
import Icon from '../../lib/icons'
import {
  DIMENSIONS, LEVELS, WHO, activeFilterCount, areaOf, areasCsvBlocks, attendanceSummary, buildMapView, describeMapSettings, dimension, dotsFor,
  facet, fmtMiles, focusBounds, highlightChoices, isHighlighted, milesBetween, nearest, peopleByVisits, recordGaps, sanitizeMapSettings,
  shortName, splitBy, whoSet,
} from '../../lib/peopleMap'
import { usePeopleMapData } from '../../hooks/usePeopleMapData'
import { loadMapNames } from '../../lib/peopleMapService'
import { formatDay } from '../../lib/insights'
import { downloadCsv } from '../../lib/insightsService'
import { previousPeriod } from '../../lib/insights'
import { csvFilename, toCsv } from '../../lib/reportStudio'
import { readBrandColors, renderStaticMap } from '../../lib/staticMap'
import { FactList, SectionLabel, btn, card, chipStyle } from './insightsUi'
import { viewBounds } from './MapSections'

// The map on Insights: where the people you work with live, who they are, and
// how that sits against where you run sessions.
//
// Built to answer a funder's "who do you reach, and where?" in a couple of
// taps: pick who (came / new / everyone), tick what matters, read the map,
// the sentences under it or the list of areas. The period, project and group
// filters are Insights' own, so the map always describes the same slice of
// work as the figures.
//
// Areas by default: one bubble per ward with a count. Dots show one person
// each; tapping a dot, or a name in an area card, shows who they are and how
// often they came. Names are fetched only then, stay on this screen, and
// never reach a picture, a download or a report.

const MapCanvas = lazy(() => import('./MapCanvas'))

// The map's choices outlive a trip to Young People and back ("See these 23",
// then "Back to the map"), for the life of the page. In memory only, and per
// organisation.
let remembered = null

const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : 0)

function Segmented({ value, onChange, options, isMobile, label, stretch }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 12, background: 'var(--surface-hover)', border: '1px solid var(--border)', width: stretch ? '100%' : 'fit-content', boxSizing: 'border-box' }}>
      {options.map(o => {
        const on = value === o.value
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)} style={{
            flex: stretch ? 1 : undefined, display: 'inline-flex', flexDirection: o.count != null && isMobile ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: o.count != null && isMobile ? 0 : 7,
            minHeight: isMobile ? 46 : 34, padding: isMobile ? '4px 6px' : '0 13px', border: 'none', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
            fontSize: isMobile ? 12.5 : 12.5, fontWeight: 800, whiteSpace: 'nowrap',
            background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--org-ink)' : 'var(--text3)', boxShadow: on ? '0 1px 3px rgba(15,23,42,0.12)' : 'none',
          }}>
            {o.label}
            {o.count != null && <span style={{ fontSize: isMobile ? 15 : 12, fontWeight: 850, color: on ? 'var(--text)' : 'var(--text3)', fontVariantNumeric: 'tabular-nums' }}>{o.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

export function FilterPanel({ base, filters, setFilters, who, detail, setDetail, terms, isMobile }) {
  const hidden = detail ? 'ethnicity' : 'ethnicity_detail'
  const dims = DIMENSIONS.filter(d => d.key !== hidden && (!d.onlyFor || d.onlyFor === who))
  const toggle = (key, v) => setFilters(f => {
    const cur = f[key] || []
    return { ...f, [key]: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] }
  })
  const clear = (key) => setFilters(f => ({ ...f, [key]: [] }))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {dims.map(d => {
        const opts = facet(base, filters, d.key)
        const chosen = filters[d.key] || []
        const isEth = d.key === 'ethnicity' || d.key === 'ethnicity_detail'
        return (
          <fieldset key={d.key} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
            <legend style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: 0, marginBottom: 8 }}>
              <span style={{ fontSize: 12, fontWeight: 850, color: 'var(--text2)', letterSpacing: 0.2 }}>{d.label === 'Ethnicity in detail' ? 'Ethnicity' : d.label}</span>
              {chosen.length > 0 && (
                <button type="button" onClick={() => clear(d.key)} style={{ marginLeft: 'auto', border: 'none', background: 'none', padding: '4px 0', color: 'var(--org-ink)', fontSize: 12, fontWeight: 750, cursor: 'pointer', fontFamily: 'inherit' }}>Clear</button>
              )}
            </legend>
            {opts.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.45 }}>
                {d.key === 'needs' ? `Nobody shown has any of these recorded yet. They come from the “About them” questions on each ${terms.person}’s record.` : 'Nothing recorded for the people shown.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {opts.map(o => {
                  const on = chosen.includes(o.value)
                  return (
                    <button key={o.value} type="button" aria-pressed={on} title={o.title || o.label} onClick={() => toggle(d.key, o.value)} style={{
                      ...chipStyle(on, isMobile), minHeight: isMobile ? 40 : 32, padding: isMobile ? '0 12px' : '0 10px', gap: 7, fontSize: 12.5,
                    }}>
                      {on && <Icon name="check" size={13} strokeWidth={2.6} />}
                      {o.label}
                      <span style={{ fontSize: 11, fontWeight: 800, color: on ? 'var(--org-ink)' : 'var(--text3)', fontVariantNumeric: 'tabular-nums' }}>{o.count}</span>
                    </button>
                  )
                })}
              </div>
            )}
            {isEth && (
              <button type="button" onClick={() => { setDetail(!detail); setFilters(f => ({ ...f, ethnicity: [], ethnicity_detail: [] })) }}
                style={{ border: 'none', background: 'none', padding: '8px 0 0', color: 'var(--org-ink)', fontSize: 12, fontWeight: 750, cursor: 'pointer', fontFamily: 'inherit' }}>
                {detail ? 'Show the main groups' : 'Show in detail'}
              </button>
            )}
            {d.key === 'needs' && opts.length > 0 && <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 6 }}>Shows anyone with any you tick.</div>}
          </fieldset>
        )
      })}
    </div>
  )
}

function SplitLine({ title, rows, total }) {
  if (!rows.length) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '74px minmax(0,1fr)', gap: 8, alignItems: 'baseline' }}>
      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{title}</div>
      <div style={{ fontSize: 12.5, color: 'var(--text)', lineHeight: 1.5 }}>
        {rows.slice(0, 3).map((r, i) => (
          <span key={r.value}>{i > 0 && <span style={{ color: 'var(--text-faint)' }}> · </span>}{r.label} <strong>{r.count}</strong><span style={{ color: 'var(--text3)' }}> ({pct(r.count, total)}%)</span></span>
        ))}
        {rows.length > 3 && <span style={{ color: 'var(--text3)' }}> · +{rows.length - 3} more</span>}
      </div>
    </div>
  )
}

const cardBox = (isMobile) => card({
  padding: 14, boxShadow: '0 12px 32px rgba(15,23,42,0.18)', display: 'flex', flexDirection: 'column', gap: 10,
  width: isMobile ? '100%' : 330, maxHeight: isMobile ? undefined : 520, overflowY: isMobile ? 'visible' : 'auto',
})

/** Who lives in an area, most frequent first: tap a name for their card. */
function WhoLivesHere({ people, names, terms, onPick, who }) {
  const [all, setAll] = useState(false)
  if (!names) return <div style={{ fontSize: 12, color: 'var(--text3)' }}>Loading names…</div>
  const list = peopleByVisits(people, names)
  const shown = all ? list : list.slice(0, 6)
  return (
    <div>
      <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 }}>Who lives here</div>
      <div role="list">
        {shown.map(p => {
          const n = names.get(p.id)
          return (
            <div key={p.id} role="listitem">
              <button type="button" onClick={() => onPick(p.id)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 38, padding: '4px 2px', border: 'none', borderTop: '1px solid var(--border-soft)', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                <span style={{ width: 26, height: 26, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--org-a10, var(--surface2))', color: 'var(--org-ink)', fontSize: 11, fontWeight: 900 }}>{(n?.first?.[0] || '?').toUpperCase()}{(n?.last?.[0] || '').toUpperCase()}</span>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n ? `${n.first} ${n.last}`.trim() : terms.Person}</span>
                <span style={{ fontSize: 12, fontWeight: 800, color: p.visits ? 'var(--text2)' : 'var(--text-faint)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                  {p.visits ? `${p.visits}×` : who === 'came' ? '' : 'not this period'}
                </span>
              </button>
            </div>
          )
        })}
      </div>
      {list.length > 6 && (
        <button type="button" onClick={() => setAll(v => !v)} style={{ border: 'none', background: 'none', padding: '6px 0 0', color: 'var(--org-ink)', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          {all ? 'Show fewer' : `Show all ${list.length}`}
        </button>
      )}
    </div>
  )
}

/**
 * One young person, from a tap on their dot or their name: who they are, how
 * often they came, and where they live against where sessions run. On this
 * screen only; pictures, downloads and reports never show individuals.
 */
function PersonCard({ person, name, places, terms, isMobile, previous, rangeLabel, onOpenProfile, onClose, onZoom }) {
  const a = attendanceSummary(person)
  const placed = places.filter(p => p.geo)
  const near = placed.length && person.geo ? nearest(person.geo, placed) : null
  const ageLabel = dimension('age').options.find(o => o.value === person.age)?.label
  const facts = [
    ageLabel && person.age !== 'unknown' ? `Age ${ageLabel}` : null,
    person.gender !== 'Not recorded' ? person.gender : null,
    person.group,
  ].filter(Boolean)
  const stat = (value, label) => (
    <div style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 10, background: 'var(--surface2)' }}>
      <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text)', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text3)', marginTop: 2, lineHeight: 1.3 }}>{label}</div>
    </div>
  )
  const display = name ? `${name.first} ${name.last}`.trim() : terms.Person
  return (
    <div role="dialog" aria-label={display} style={cardBox(isMobile)}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: '50%', flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--org-solid, var(--org-ink))', color: 'var(--org-on-solid, #fff)', fontSize: 14, fontWeight: 900 }}>
          {(name?.first?.[0] || '?').toUpperCase()}{(name?.last?.[0] || '').toUpperCase()}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{display}</div>
          {facts.length > 0 && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{facts.join(' · ')}</div>}
        </div>
      </div>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: a.visits >= 5 ? 'var(--ok-text)' : a.visits ? 'var(--text2)' : 'var(--text3)' }}>{a.pattern}</div>
      <div style={{ display: 'flex', gap: 6 }}>
        {stat(a.visits, `${a.visits === 1 ? terms.session : terms.sessions} came, ${rangeLabel.toLowerCase()}`)}
        {stat(a.rate == null ? '—' : `${a.rate}%`, a.marked ? `of the ${a.marked} they were marked for` : 'not marked on a register')}
        {stat(a.lastCame ? formatDay(a.lastCame) : '—', 'last came')}
      </div>
      {previous && (
        <div style={{ fontSize: 12.5, color: 'var(--text3)' }}><Change d={a.change} /> on the period before ({a.prev})</div>
      )}
      <div style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.5 }}>
        {person.geo?.ward ? <>Lives in <strong>{person.geo.ward}</strong>{person.geo.council ? `, ${person.geo.council}` : ''}.</> : 'No place on the map.'}
        {near && <> About {fmtMiles(near.miles)} from {near.place.name}.</>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {onOpenProfile && person.active && (
          <button type="button" onClick={onOpenProfile} style={{ ...btn('primary', isMobile), minHeight: isMobile ? 44 : 36, fontSize: 12.5 }}><Icon name="children" size={15} />Open profile</button>
        )}
        <button type="button" onClick={onZoom} style={{ ...btn('ghost', isMobile), minHeight: isMobile ? 42 : 34, padding: '0 12px', fontSize: 12.5 }}><LocateFixed size={14} />Zoom in</button>
        <button type="button" onClick={onClose} style={{ ...btn('quiet', isMobile), minHeight: isMobile ? 42 : 34, fontSize: 12.5 }}>Close</button>
      </div>
    </div>
  )
}

function DetailCard({ area, place, mapped, places, terms, onZoom, onClose, isMobile, previous, highlight, onOpenPeople, names, who, onPickPerson }) {
  const placed = places.filter(p => p.geo)
  const shell = (children) => (
    <div role="dialog" aria-label={area ? area.label : place?.name} style={cardBox(isMobile)}>
      {children}
      {area && onOpenPeople && (
        // Names live on the Young People page, behind its own access; the map
        // only hands over who to show.
        <button type="button" onClick={onOpenPeople} style={{ ...btn('primary', isMobile), minHeight: isMobile ? 44 : 36, fontSize: 12.5 }}>
          <Icon name="children" size={15} />See {area.count === 1 ? `this ${terms.person}` : `these ${area.count} ${terms.people}`}
        </button>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={onZoom} style={{ ...btn('ghost', isMobile), minHeight: isMobile ? 42 : 34, padding: '0 12px', fontSize: 12.5 }}><LocateFixed size={14} />Zoom in</button>
        <button type="button" onClick={onClose} style={{ ...btn('quiet', isMobile), minHeight: isMobile ? 42 : 34, fontSize: 12.5 }}>Close</button>
      </div>
    </div>
  )
  if (area) {
    const near = placed.length ? nearest({ lat: area.lat, lng: area.lng }, placed) : null
    return shell(<>
      <div>
        <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>{area.label}</div>
        {area.sub && area.sub !== area.label && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{area.sub}</div>}
        <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 6 }}>
          <strong style={{ fontSize: 20, color: 'var(--text)', marginRight: 4 }}>{area.count}</strong>{area.count === 1 ? terms.person : terms.people} · {pct(area.count, mapped.length)}% of those on the map
        </div>
        {previous && <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3 }}><Change d={area.count - (area.prev || 0)} /> on the period before ({area.prev || 0})</div>}
        {highlight && <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 3 }}>{highlight.label}: <strong>{area.hl || 0}</strong> ({pct(area.hl || 0, area.count)}%)</div>}
      </div>
      <SplitLine title="Gender" rows={splitBy(area.people, 'gender')} total={area.count} />
      <SplitLine title="Age" rows={splitBy(area.people, 'age')} total={area.count} />
      <SplitLine title="Ethnicity" rows={splitBy(area.people, 'ethnicity').map(r => ({ ...r, label: dimension('ethnicity').options.find(o => o.value === r.value)?.label || r.label }))} total={area.count} />
      {near && <div style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.45 }}>Nearest place you ran {terms.sessions}: <strong>{near.place.name}</strong>, about {fmtMiles(near.miles)} away.</div>}
      {onPickPerson && <WhoLivesHere people={area.people} names={names} terms={terms} who={who} onPick={onPickPerson} />}
    </>)
  }
  const within = mapped.filter(p => milesBetween(p.geo, place.geo) <= 1).length
  const closest = mapped.filter(p => nearest(p.geo, placed)?.place.key === place.key).length
  return shell(<>
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.4 }}><MapPin size={13} />Where you ran {terms.sessions}</div>
      <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)', marginTop: 4 }}>{place.name}</div>
      <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{place.postcode} · {place.sessions} {place.sessions === 1 ? terms.session : terms.sessions} in the period</div>
    </div>
    <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.55 }}>
      <strong style={{ color: 'var(--text)' }}>{within}</strong> of the {mapped.length} on the map live within a mile ({pct(within, mapped.length)}%).<br />
      It is the nearest place for <strong style={{ color: 'var(--text)' }}>{closest}</strong>.
    </div>
  </>)
}

function Change({ d }) {
  const tone = d > 0 ? 'var(--ok-text)' : d < 0 ? 'var(--danger-text)' : 'var(--text3)'
  return <span style={{ fontWeight: 800, color: tone, fontVariantNumeric: 'tabular-nums' }}>{d > 0 ? `▲ ${d}` : d < 0 ? `▼ ${Math.abs(d)}` : 'No change'}</span>
}

function FilterSheet({ children, count, onClose, onClear, canClear }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 10600 }} />
      <div role="dialog" aria-modal="true" aria-label="Filters" style={{ position: 'fixed', zIndex: 10601, left: 0, right: 0, bottom: 0, maxHeight: '86vh', display: 'flex', flexDirection: 'column', background: 'var(--surface)', borderRadius: '20px 20px 0 0', paddingBottom: 'env(safe-area-inset-bottom)', boxShadow: '0 30px 80px rgba(0,0,0,0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 18px 10px' }}>
          <div style={{ flex: 1, fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Filters</div>
          <button type="button" aria-label="Close" onClick={onClose} style={{ width: 40, height: 40, borderRadius: 10, border: 'none', background: 'var(--surface-hover)', color: 'var(--text2)', cursor: 'pointer' }}><Icon name="close" size={18} /></button>
        </div>
        <div style={{ overflowY: 'auto', padding: '0 18px 12px', flex: 1 }}>{children}</div>
        <div style={{ display: 'flex', gap: 8, padding: 14, borderTop: '1px solid var(--border-soft)' }}>
          <button type="button" onClick={onClear} disabled={!canClear} style={{ ...btn('ghost', true), opacity: canClear ? 1 : 0.5 }}>Clear all</button>
          <div style={{ flex: 1 }} />
          <button type="button" onClick={onClose} style={btn('primary', true)}>Show {count}</button>
        </div>
      </div>
    </>
  )
}

export default function PeopleMap({ org, terms, isMobile, range, period, projects = [], groups = [], filterLabels = [], onBuildReport, onOpenPeople, onOpenProfile, focusRequest }) {
  const [settings, setSettings] = useState(() => sanitizeMapSettings(remembered?.orgId === org?.id ? remembered.settings : {}))
  useEffect(() => { remembered = { orgId: org?.id, settings } }, [org?.id, settings])
  const [detail, setDetail] = useState(false)
  const [mode, setMode] = useState('areas')
  const [selected, setSelected] = useState(null)
  const [focus, setFocus] = useState(null)
  const [sheet, setSheet] = useState(false)
  const [allAreas, setAllAreas] = useState(false)
  const [imaging, setImaging] = useState(false)
  const rootRef = useRef(null)
  const shownBounds = useRef(null)

  const prev = useMemo(() => (range.valid ? previousPeriod({ from: range.from, to: range.to }) : null), [range.valid, range.from, range.to])
  const data = usePeopleMapData({ orgId: org?.id, from: range.from, to: range.to, valid: range.valid, projects, groups, previous: prev })
  const set = (patch) => setSettings(s => ({ ...s, ...patch }))
  const setFilters = (fn) => setSettings(s => ({ ...s, filters: typeof fn === 'function' ? fn(s.filters) : fn }))
  const who = settings.who

  const view = useMemo(() => buildMapView(data.people, data.places, settings, {
    from: range.from, to: range.to, prevFrom: prev?.from, prevTo: prev?.to, groups, terms,
  }), [data.people, data.places, settings, range.from, range.to, prev, groups, terms])
  const { base, shown, mapped, areas, previous, highlight, active } = view

  const whoCounts = useMemo(() => Object.fromEntries(WHO.map(w => [w.key, whoSet(data.people, w.key, { from: range.from, to: range.to, groups }).length])), [data.people, range.from, range.to, groups])
  // Every mapped person has a place, so the dots line up with `mapped`.
  const dots = useMemo(() => (mode === 'dots'
    ? dotsFor(mapped).map((d, i) => ({ ...d, hl: highlight ? isHighlighted(mapped[i], highlight) : false }))
    : []), [mapped, mode, highlight])
  const hlChoices = useMemo(() => highlightChoices(base), [base])
  const nFilters = activeFilterCount(active)
  const { ready, settled } = data

  // Frame the map when what it is *about* changes -- the period, who, the
  // projects -- but not on every tick of a filter, so someone comparing the
  // girls' map with the boys' keeps their view. In areas mode the frame is
  // made of the bubbles, each counted once per person in it, so a bubble is
  // never cut off at an edge.
  const frame = useMemo(() => focusBounds([
    ...(mode === 'areas' ? areas.flatMap(a => Array(a.count).fill({ lat: a.lat, lng: a.lng })) : mapped.map(p => p.geo)),
    ...view.places.map(p => p.geo),
  ]), [mode, areas, mapped, view.places])
  const frameRef = useRef(frame)
  frameRef.current = frame
  // A zoom asked for from elsewhere (a young person's profile) wins over the
  // automatic framing that changing "who" would otherwise do.
  const pendingFocus = useRef(null)
  const fitKey = `${settled}|${who}|${range.from}|${range.to}|${projects.join(',')}|${groups.join(',')}`
  useEffect(() => {
    if (!settled) return
    if (pendingFocus.current) { setFocus(pendingFocus.current); pendingFocus.current = null; return }
    setFocus({ bounds: frameRef.current?.bounds || null, token: fitKey })
  }, [fitKey, settled])

  // Arriving from a young person's profile: everyone on record (they may not
  // have come this period), their area picked out and zoomed to. Nothing
  // about them is shown on the map; the area card counts the area.
  const peopleRef = useRef(data.people)
  peopleRef.current = data.people
  const handled = useRef(null)
  useEffect(() => {
    if (!settled || !focusRequest?.childId || handled.current === focusRequest.token) return
    handled.current = focusRequest.token
    const person = peopleRef.current.find(p => p.id === focusRequest.childId)
    if (!person?.geo) return
    const area = areaOf(person, settings.level)
    // Framed on the whole area, not on their postcode: the map points at a
    // neighbourhood, never at one household.
    const members = area ? peopleRef.current.filter(p => p.active && areaOf(p, settings.level)?.key === area.key).map(p => p.geo) : [person.geo]
    const zoom = { bounds: focusBounds(members, { keep: 1 })?.bounds, maxZoom: 14, token: `child|${focusRequest.token}` }
    setMode('areas')
    if (area) setSelected(`area:${area.key}`)
    if (settings.who === 'all') setFocus(zoom)
    else { pendingFocus.current = zoom; set({ who: 'all' }) }
    // settings is read at the moment of arrival on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled, focusRequest])

  // Names are fetched only once someone looks at individuals -- dots, or an
  // area card -- and stay on this screen.
  const [names, setNames] = useState(null)
  const wantNames = mode === 'dots' || !!selected
  useEffect(() => {
    if (!wantNames || names || !org?.id) return undefined
    let live = true
    loadMapNames(org.id).then(m => { if (live) setNames(m) }).catch(() => { /* cards fall back to "Young person" */ })
    return () => { live = false }
  }, [wantNames, names, org?.id])

  const namedDots = useMemo(() => (names ? dots.map(d => ({ ...d, name: shortName(names.get(d.id)) })) : dots), [dots, names])

  const selPerson = selected?.startsWith('person:') ? mapped.find(p => `person:${p.id}` === selected) || null : null
  const pickPerson = (id) => {
    const p = mapped.find(x => x.id === id)
    setMode('dots')
    setSelected(`person:${id}`)
    if (p?.geo) setFocus({ bounds: [[p.geo.lat, p.geo.lng], [p.geo.lat, p.geo.lng]], maxZoom: 15, token: `person|${id}|${Date.now()}` })
  }
  const selArea = selected?.startsWith('area:') ? areas.find(a => `area:${a.key}` === selected) : null
  const selPlace = selected?.startsWith('place:') ? view.places.find(p => `place:${p.key}` === selected && p.geo) : null

  const zoomTo = (sel) => {
    if (sel?.startsWith('area:')) {
      const a = areas.find(x => `area:${x.key}` === sel)
      if (a) setFocus({ bounds: focusBounds(a.people.map(p => p.geo), { keep: 1 })?.bounds, maxZoom: 15, token: `${sel}|${Date.now()}` })
    } else if (sel?.startsWith('place:')) {
      const p = view.places.find(x => `place:${x.key}` === sel)
      if (p?.geo) setFocus({ bounds: [[p.geo.lat, p.geo.lng], [p.geo.lat, p.geo.lng]], token: `${sel}|${Date.now()}` })
    }
  }

  const described = describeMapSettings(settings, terms)
  const scopeLabel = [described.who.toLowerCase(), range.label.toLowerCase(), ...described.filters].join(' · ')
  const openPeople = onOpenPeople
    ? (ids, label) => onOpenPeople({ ids, label })
    : null
  const gaps = useMemo(() => recordGaps(shown, terms), [shown, terms])
  const exportCsv = () => downloadCsv(
    csvFilename(`${org?.name || 'insights'} map`, range),
    toCsv(areasCsvBlocks({ areas, places: view.places, level: settings.level, total: mapped.length, terms, rangeLabel: range.label, whoLabel: described.who, filterLabels: [...filterLabels, ...described.filters], previous, highlight })),
  )

  // What is on screen, as a picture to paste into a bid or a slide. Areas
  // only: a picture is for sharing, and one dot per person is not.
  const saveImage = async () => {
    setImaging(true)
    try {
      const url = await renderStaticMap({
        width: 1100, height: 700, bounds: shownBounds.current || viewBounds(view), areas, places: view.places,
        colors: readBrandColors(rootRef.current), highlightLabel: highlight?.label || null,
        caption: `${org?.name ? `${org.name} · ` : ''}${mapped.length} ${terms.people} · ${described.who.toLowerCase()} · ${range.label}`,
      })
      if (!url) throw new Error('no image')
      const a = document.createElement('a')
      a.href = url
      a.download = csvFilename(`${org?.name || 'insights'} map`, range).replace(/\.csv$/, '.png')
      document.body.appendChild(a); a.click(); a.remove()
    } catch {
      window.alert('The map picture could not be made in this browser. The areas download has the same figures.')
    }
    setImaging(false)
  }

  const addToReport = () => onBuildReport?.({
    template: 'blank',
    title: `Where our ${terms.people} live`,
    period: period ? { key: period.key, from: period.from, to: period.to } : { key: 'custom', from: range.from, to: range.to },
    projects, groups,
    sections: ['narrative', 'map_where', 'map_people'],
    map: settings,
  })

  const mapHeight = isMobile ? 'max(340px, 58vh)' : 560
  const visibleAreas = allAreas ? areas : areas.slice(0, 10)
  const levelInfo = LEVELS.find(l => l.key === settings.level)

  if (!range.valid) {
    return <div style={card({ padding: 20, marginTop: 14, fontSize: 13, color: 'var(--text3)' })}>Choose a start and end date to see the map.</div>
  }

  const panel = (
    <FilterPanel base={base} filters={active} setFilters={setFilters} who={who} detail={detail} setDetail={setDetail} terms={terms} isMobile={isMobile} />
  )
  const selectStyle = { minHeight: isMobile ? 40 : 34, maxWidth: isMobile ? '100%' : 220, padding: '0 8px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit' }
  const areaCols = isMobile
    ? '22px minmax(0,1fr) 54px'
    : `26px minmax(0,1.3fr) minmax(0,1.6fr) 52px 46px${previous ? ' 74px' : ''}${highlight ? ' 70px' : ''}`

  return (
    <div ref={rootRef} style={{ marginTop: 14 }}>
      {data.error && (
        <div role="alert" style={card({ padding: 16, marginBottom: 12, borderColor: 'var(--danger-border)', background: 'var(--danger-bg)' })}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--danger-text)' }}>Couldn’t load the map</div>
          <div style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 3 }}>{data.error}</div>
          <button type="button" onClick={data.retry} style={{ ...btn('ghost', isMobile), marginTop: 10 }}>Try again</button>
        </div>
      )}

      {/* Who: the one choice that changes what the map is about. */}
      <div style={card({ padding: isMobile ? 12 : '12px 14px', display: 'flex', alignItems: isMobile ? 'stretch' : 'center', gap: 12, flexDirection: isMobile ? 'column' : 'row', marginBottom: 12, flexWrap: 'wrap' })}>
        {!isMobile && <span style={{ fontSize: 12, fontWeight: 850, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Show</span>}
        <Segmented label={`Which ${terms.people} to show`} value={who} onChange={(v) => { set({ who: v }); setSelected(null) }} isMobile={isMobile} stretch={isMobile}
          options={WHO.map(w => ({ value: w.key, label: isMobile ? w.short : w.label, count: data.loaded ? whoCounts[w.key] : null }))} />
        {!isMobile && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={exportCsv} disabled={!areas.length} style={{ ...btn('ghost', false), minHeight: 34, opacity: areas.length ? 1 : 0.5 }}><Icon name="export" size={15} />Areas</button>
            <button type="button" onClick={saveImage} disabled={!areas.length || imaging} title="A picture of the map as shown, by area" style={{ ...btn('ghost', false), minHeight: 34, opacity: areas.length ? 1 : 0.5 }}><ImageDown size={15} />{imaging ? 'Making…' : 'Image'}</button>
            {onBuildReport && <button type="button" onClick={addToReport} disabled={!settled} style={{ ...btn('primary', false), minHeight: 34 }}><Icon name="reports" size={15} />Add to a report</button>}
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '292px minmax(0,1fr)', gap: 12, alignItems: 'start' }}>
        {!isMobile && (
          <aside aria-label="Filters" style={card({ padding: 16, position: 'sticky', top: 12, maxHeight: 'calc(100vh - 24px)', overflowY: 'auto' })}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <SlidersHorizontal size={16} color="var(--org-ink)" />
              <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)' }}>Filters</div>
              {nFilters > 0 && <button type="button" onClick={() => setFilters({})} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Clear all</button>}
            </div>
            {data.loaded ? panel : <div style={{ height: 300, borderRadius: 12, background: 'var(--surface2)' }} />}
          </aside>
        )}

        <section aria-label="Map" style={card({ padding: isMobile ? 10 : 12, display: 'flex', flexDirection: 'column', gap: 10 })}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {isMobile && (
              <button type="button" onClick={() => setSheet(true)} aria-haspopup="dialog" style={{ ...chipStyle(nFilters > 0, true), gap: 7 }}>
                <SlidersHorizontal size={15} />Filters{nFilters > 0 ? ` (${nFilters})` : ''}
              </button>
            )}
            <Segmented label="Draw as" value={mode} isMobile={isMobile}
              onChange={(v) => { setMode(v); if ((v === 'dots' && selected?.startsWith('area:')) || (v === 'areas' && selected?.startsWith('person:'))) setSelected(null) }}
              options={[{ value: 'areas', label: 'Areas' }, { value: 'dots', label: 'Dots' }]} />
            {mode === 'areas' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 750, color: 'var(--text3)' }}>
                {!isMobile && 'Group by'}
                <select value={settings.level} onChange={e => { set({ level: e.target.value }); setSelected(null) }} aria-label="Group areas by" style={selectStyle}>
                  {LEVELS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
                </select>
              </label>
            )}
            {(
              <>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 750, color: 'var(--text3)' }}>
                  {!isMobile && 'Highlight'}
                  <select value={settings.highlight} onChange={e => set({ highlight: e.target.value })} aria-label="Highlight a group in each area"
                    style={{ ...selectStyle, borderColor: highlight ? 'var(--org-ink)' : 'var(--border)', color: highlight ? 'var(--org-ink)' : 'var(--text)' }}>
                    <option value="">{isMobile ? 'Highlight…' : 'Nothing'}</option>
                    {hlChoices.map(g => <optgroup key={g.key} label={g.label}>{g.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)}
                  </select>
                </label>
              </>
            )}
            <button type="button" aria-pressed={settings.showPlaces} onClick={() => set({ showPlaces: !settings.showPlaces })} style={{ ...chipStyle(settings.showPlaces, isMobile), minHeight: isMobile ? 40 : 34 }}>
              <MapPin size={14} />{isMobile ? 'Places' : `Where ${terms.sessions} ran`}
            </button>
            <button type="button" onClick={() => setFocus({ bounds: frame?.bounds || null, token: `reset|${Date.now()}` })} title="Fit the map to the people shown"
              style={{ ...btn('quiet', isMobile), marginLeft: 'auto', minHeight: isMobile ? 40 : 34, fontSize: 12.5 }}>
              <LocateFixed size={15} />{!isMobile && 'Reset view'}
            </button>
          </div>

          <div style={{ position: 'relative' }}>
            <Suspense fallback={<div style={{ height: mapHeight, borderRadius: 14, background: 'var(--surface2)' }} />}>
              <MapCanvas mode={mode} areas={areas} dots={namedDots} places={view.places} showPlaces={settings.showPlaces} highlight={!!highlight}
                selected={selected} onSelect={setSelected} focus={focus} height={mapHeight}
                onView={(b) => { shownBounds.current = b }}
                label={`Map of where ${mapped.length} ${terms.people} live`} />
            </Suspense>

            <div aria-live="polite" style={{ position: 'absolute', top: 10, left: 10, zIndex: 1000, display: 'flex', gap: 6, flexWrap: 'wrap', maxWidth: 'calc(100% - 20px)', pointerEvents: 'none' }}>
              <span style={{ padding: '6px 11px', borderRadius: 99, background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5, fontWeight: 800, boxShadow: '0 2px 8px rgba(15,23,42,0.18)' }}>
                {ready ? <>{mapped.length} {mapped.length === 1 ? terms.person : terms.people}{mode === 'areas' && areas.length ? ` · ${areas.length} ${levelInfo.noun}${areas.length === 1 ? '' : 's'}` : ''}</> : 'Loading the map…'}
              </span>
              {ready && previous && (
                <span style={{ padding: '6px 11px', borderRadius: 99, background: 'var(--surface)', fontSize: 12, fontWeight: 700, color: 'var(--text3)', boxShadow: '0 2px 8px rgba(15,23,42,0.12)' }}>
                  <Change d={mapped.length - previous.mapped} /> on the period before
                </span>
              )}
              {ready && shown.length > mapped.length && (openPeople
                ? <button type="button" onClick={() => openPeople(shown.filter(p => !p.geo).map(p => p.id), `Not on the map · ${scopeLabel}`)}
                    title={`Open the ${shown.length - mapped.length} on the Young People page to add their postcode`}
                    style={{ pointerEvents: 'auto', padding: '6px 11px', borderRadius: 99, border: 'none', cursor: 'pointer', fontFamily: 'inherit', background: 'var(--warn-bg)', color: 'var(--warn-text)', fontSize: 12, fontWeight: 800, boxShadow: '0 2px 8px rgba(15,23,42,0.12)' }}>
                    {shown.length - mapped.length} not on the map ›
                  </button>
                : <span style={{ padding: '6px 11px', borderRadius: 99, background: 'var(--warn-bg)', color: 'var(--warn-text)', fontSize: 12, fontWeight: 800, boxShadow: '0 2px 8px rgba(15,23,42,0.12)' }}>
                    {shown.length - mapped.length} not on the map
                  </span>)}
            </div>

            {(data.periodLoading || data.locating) && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 1001, display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--surface) 45%, transparent)', borderRadius: 14, pointerEvents: 'none' }}>
                <span style={{ padding: '8px 14px', borderRadius: 99, background: 'var(--surface)', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', boxShadow: '0 2px 10px rgba(15,23,42,0.18)' }}>
                  {data.periodLoading ? 'Loading the period…' : 'Finding postcodes on the map…'}
                </span>
              </div>
            )}

            {settled && shown.length === 0 && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 1001, display: 'grid', placeItems: 'center', padding: 16, pointerEvents: 'none' }}>
                <div style={card({ padding: 18, maxWidth: 360, textAlign: 'center', pointerEvents: 'auto', boxShadow: '0 12px 32px rgba(15,23,42,0.18)' })}>
                  <div style={{ fontSize: 14.5, fontWeight: 850, color: 'var(--text)' }}>
                    {base.length === 0 ? (who === 'came' ? `Nobody was signed in on a register in ${range.label.toLowerCase()}` : who === 'new' ? `No ${terms.people} were added in ${range.label.toLowerCase()}` : `No ${terms.people} on record yet`) : 'Nobody matches those filters'}
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                    {base.length > 0 && <button type="button" onClick={() => setFilters({})} style={btn('primary', isMobile)}>Clear filters</button>}
                    {base.length === 0 && who !== 'all' && <button type="button" onClick={() => set({ who: 'all' })} style={btn('primary', isMobile)}>Show everyone on record</button>}
                  </div>
                </div>
              </div>
            )}

            {!isMobile && selPerson && (
              <div style={{ position: 'absolute', left: 10, bottom: 10, zIndex: 1002 }}>
                <PersonCard person={selPerson} name={names?.get(selPerson.id)} places={view.places} terms={terms} isMobile={false} previous={previous} rangeLabel={range.label}
                  onOpenProfile={onOpenProfile ? () => onOpenProfile(selPerson.id) : null}
                  onZoom={() => pickPerson(selPerson.id)} onClose={() => setSelected(null)} />
              </div>
            )}

            {!isMobile && (selArea || selPlace) && (
              <div style={{ position: 'absolute', left: 10, bottom: 10, zIndex: 1002 }}>
                <DetailCard area={selArea} place={selPlace} mapped={mapped} places={view.places} terms={terms} isMobile={false} previous={previous} highlight={highlight}
                  names={names} who={who} onPickPerson={pickPerson}
                  onOpenPeople={openPeople && selArea ? () => openPeople(selArea.people.map(p => p.id), `${selArea.label} · ${scopeLabel}`) : null}
                  onZoom={() => zoomTo(selected)} onClose={() => setSelected(null)} />
              </div>
            )}
          </div>

          {data.geoError && (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 12, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 700 }}>
              {data.geoError}
              <button type="button" onClick={data.retry} style={{ ...btn('ghost', isMobile), minHeight: 32 }}>Try again</button>
            </div>
          )}

          {isMobile && selPerson && (
            <PersonCard person={selPerson} name={names?.get(selPerson.id)} places={view.places} terms={terms} isMobile previous={previous} rangeLabel={range.label}
              onOpenProfile={onOpenProfile ? () => onOpenProfile(selPerson.id) : null}
              onZoom={() => pickPerson(selPerson.id)} onClose={() => setSelected(null)} />
          )}

          {isMobile && (selArea || selPlace) && (
            <DetailCard area={selArea} place={selPlace} mapped={mapped} places={view.places} terms={terms} isMobile previous={previous} highlight={highlight}
              names={names} who={who} onPickPerson={pickPerson}
              onOpenPeople={openPeople && selArea ? () => openPeople(selArea.people.map(p => p.id), `${selArea.label} · ${scopeLabel}`) : null}
              onZoom={() => zoomTo(selected)} onClose={() => setSelected(null)} />
          )}

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--text3)', fontWeight: 650, padding: '0 2px' }}>
            {mode === 'areas' && highlight && <>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: '50%', background: 'var(--org-solid, var(--org-ink))' }} />{highlight.label}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: '50%', background: '#cbd5e1' }} />Everyone else</span>
            </>}
            {mode === 'areas'
              ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{!highlight && <span style={{ width: 14, height: 14, borderRadius: '50%', background: 'var(--org-solid, var(--org-ink))', border: '2px solid #fff', boxShadow: '0 0 0 1px var(--border)' }} />}Number of {terms.people} living in each {levelInfo.noun}. Tap one to see who.</span>
              : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--org-solid, var(--org-ink))' }} />One dot for each {terms.person}, at their postcode{highlight ? ` (${highlight.label} in full colour)` : ''}. Tap one to see who.</span>}
            {settings.showPlaces && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: '50% 50% 50% 0', transform: 'rotate(-45deg)', background: '#0f172a', border: '2px solid #fff', boxShadow: '0 0 0 1px var(--border)' }} />Where you ran {terms.sessions}{data.unplaced ? ` (${data.unplaced} without a postcode not shown)` : ''}</span>}
          </div>
        </section>
      </div>

      {settled && view.facts.length > 0 && <>
        <SectionLabel>What the map shows</SectionLabel>
        <FactList facts={view.facts} isMobile={isMobile} />
      </>}

      {settled && gaps.length > 0 && <>
        <SectionLabel right={<span style={{ fontSize: 12, color: 'var(--text3)', fontWeight: 650 }}>{openPeople ? 'Open them to fill in what’s missing' : null}</span>}>Records to complete</SectionLabel>
        <div style={card({ padding: isMobile ? '6px 12px' : '6px 16px' })}>
          {gaps.map((g, i) => (
            <div key={g.key} style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 48, padding: '6px 0', borderTop: i ? '1px solid var(--border-soft)' : 'none' }}>
              <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--warn-bg)', color: 'var(--warn-text)', fontSize: 12, fontWeight: 900, fontStyle: 'italic' }}>i</span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--text)', lineHeight: 1.45 }}>
                <strong>{g.ids.length}</strong> of the {shown.length} shown: {g.label}
              </span>
              {openPeople && (
                <button type="button" onClick={() => openPeople(g.ids, `${g.short} · ${scopeLabel}`)} style={{ ...btn('ghost', isMobile), minHeight: isMobile ? 40 : 32, padding: '0 12px', fontSize: 12.5, flexShrink: 0 }}>
                  Open {g.ids.length === 1 ? terms.person : terms.people}
                </button>
              )}
            </div>
          ))}
        </div>
      </>}

      {settled && areas.length > 0 && <>
        <SectionLabel right={isMobile
          ? <button type="button" onClick={exportCsv} style={{ ...btn('quiet', true), minHeight: 32, fontSize: 12.5 }}><Icon name="export" size={14} />Download</button>
          : <span style={{ fontSize: 12, color: 'var(--text3)', fontWeight: 650 }}>Click one to find it on the map</span>}>
          {`By ${levelInfo.noun}`}
        </SectionLabel>
        <div style={card({ padding: isMobile ? '6px 12px' : '6px 16px' })}>
          {!isMobile && (
            <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: areaCols, gap: 10, padding: '8px 4px 6px', fontSize: 10.5, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.4, borderBottom: '1px solid var(--border-soft)' }}>
              <span /><span>{levelInfo.label}</span><span /><span style={{ textAlign: 'right' }}>{terms.People}</span><span style={{ textAlign: 'right' }}>Share</span>
              {previous && <span style={{ textAlign: 'right' }}>Change</span>}
              {highlight && <span style={{ textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={highlight.label}>{highlight.label}</span>}
            </div>
          )}
          <div role="list">
            {visibleAreas.map((a, i) => {
              const on = selected === `area:${a.key}`
              const d = a.count - (a.prev || 0)
              const bar = (h) => (
                <span style={{ display: 'block', position: 'relative', height: h, borderRadius: h / 2, background: 'var(--surface2)', overflow: 'hidden' }}>
                  <span style={{ display: 'block', width: `${Math.max(3, (a.count / areas[0].count) * 100)}%`, height: '100%', background: highlight ? '#cbd5e1' : 'var(--org-ink)', borderRadius: h / 2, position: 'relative' }}>
                    {highlight && <span style={{ position: 'absolute', inset: 0, width: `${pct(a.hl || 0, a.count)}%`, background: 'var(--org-ink)', borderRadius: h / 2 }} />}
                  </span>
                </span>
              )
              return (
                <div key={a.key} role="listitem">
                <button type="button" aria-pressed={on} onClick={() => { setMode('areas'); setSelected(`area:${a.key}`); zoomTo(`area:${a.key}`) }}
                  style={{ display: 'grid', gridTemplateColumns: areaCols, alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '6px 4px', border: 'none', borderTop: i ? '1px solid var(--border-soft)' : 'none', background: on ? 'var(--org-a05, var(--surface2))' : 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', borderRadius: on ? 10 : 0 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-faint)', fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.label}</span>
                    {a.sub && a.sub !== a.label && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.sub}</span>}
                    {isMobile && <span style={{ display: 'block', marginTop: 5 }}>{bar(6)}</span>}
                  </span>
                  {!isMobile && bar(8)}
                  <span style={{ textAlign: 'right' }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 850, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{a.count}</span>
                    {isMobile && previous && <span style={{ display: 'block', fontSize: 11 }}><Change d={d} /></span>}
                    {isMobile && highlight && <span style={{ display: 'block', fontSize: 11, color: 'var(--text3)', fontWeight: 700 }}>{pct(a.hl || 0, a.count)}%</span>}
                  </span>
                  {!isMobile && <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--text3)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct(a.count, mapped.length)}%</span>}
                  {!isMobile && previous && <span style={{ fontSize: 12, textAlign: 'right' }} title={`${a.prev || 0} in the period before`}><Change d={d} /></span>}
                  {!isMobile && highlight && <span style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--org-ink)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct(a.hl || 0, a.count)}%</span>}
                </button>
                </div>
              )
            })}
          </div>
          {areas.length > 10 && (
            <button type="button" onClick={() => setAllAreas(v => !v)} style={{ ...btn('quiet', isMobile), width: '100%', borderTop: '1px solid var(--border-soft)', borderRadius: 0, fontSize: 12.5 }}>
              {allAreas ? 'Show the top 10' : `Show all ${areas.length}`}
            </button>
          )}
        </div>
      </>}

      {settled && mapped.length > 0 && (
        <div style={card({ marginTop: 22, padding: isMobile ? 16 : 18, display: 'flex', alignItems: isMobile ? 'stretch' : 'center', gap: 12, flexDirection: isMobile ? 'column' : 'row', background: 'linear-gradient(120deg, var(--org-a05, var(--surface2)), var(--surface))' })}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14.5, fontWeight: 850, color: 'var(--text)' }}>Use this map in a report</div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5 }}>
              Adds “Where they live” and “Who they are” to a new report with these choices, ready to print, send to a funder and run again next term. Or save the map as a picture for a bid or a slide.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={saveImage} disabled={!areas.length || imaging} style={{ ...btn('ghost', isMobile), flex: isMobile ? 1 : undefined }}><ImageDown size={15} />{imaging ? 'Making…' : 'Save image'}</button>
            {onBuildReport && <button type="button" onClick={addToReport} style={{ ...btn('primary', isMobile), flex: isMobile ? 1 : undefined }}><Icon name="reports" size={15} />Add to a report</button>}
          </div>
        </div>
      )}

      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 12, lineHeight: 1.55 }}>
        Names show only when you tap a dot or an area, on this screen. Postcodes are placed using postcodes.io (Office for National Statistics data); only the postcodes are sent, nothing else about anyone. Ages are worked out at the end of the period{previous ? '; changes compare with the period before, of the same length' : ''}. Pictures, downloads and reports show areas only, never a name or one dot per person. Map © OpenStreetMap contributors.
      </div>

      {isMobile && sheet && (
        <FilterSheet count={shown.length} onClose={() => setSheet(false)} onClear={() => setFilters({})} canClear={nFilters > 0}>
          {panel}
        </FilterSheet>
      )}
    </div>
  )
}
