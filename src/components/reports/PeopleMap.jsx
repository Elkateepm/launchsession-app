import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { LocateFixed, MapPin, SlidersHorizontal } from 'lucide-react'
import Icon from '../../lib/icons'
import {
  DIMENSIONS, LEVELS, WHO, activeFilterCount, areasCsvBlocks, buildAreas, buildPlaces, dimension, dotsFor,
  facet, fmtMiles, focusBounds, mapFacts, matches, milesBetween, nearest, parsePostcode, sessionsInScope,
  splitBy, toMapPerson, whoSet, withoutOnlyFor,
} from '../../lib/peopleMap'
import { geocodePostcodes, loadMapPeople, loadMapSessions, loadMapVisits } from '../../lib/peopleMapService'
import { downloadCsv } from '../../lib/insightsService'
import { csvFilename, toCsv } from '../../lib/reportStudio'
import { dayInLondon } from '../../lib/today'
import { FactList, SectionLabel, btn, card, chipStyle } from './insightsUi'

// The map on Insights: where the people you work with live, who they are, and
// how that sits against where you run sessions.
//
// Built to answer a funder's "who do you reach, and where?" in a couple of
// taps: pick who (came / new / everyone), tick what matters, read the map,
// the sentences under it or the list of areas. The period, project and group
// filters are Insights' own, so the map always describes the same slice of
// work as the figures.
//
// Areas, not addresses: the default draws one bubble per ward with a count.
// Dots are there for seeing the spread, but no name, address or detail about
// anyone is ever shown or downloaded from here.

const MapCanvas = lazy(() => import('./MapCanvas'))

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

function FilterPanel({ base, filters, setFilters, who, detail, setDetail, terms, isMobile }) {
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

function DetailCard({ area, place, mapped, places, terms, onZoom, onClose, isMobile }) {
  const placed = places.filter(p => p.geo)
  const shell = (children) => (
    <div role="dialog" aria-label={area ? area.label : place?.name} style={card({ padding: 14, boxShadow: '0 12px 32px rgba(15,23,42,0.18)', display: 'flex', flexDirection: 'column', gap: 10, width: isMobile ? '100%' : 320 })}>
      {children}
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
      </div>
      <SplitLine title="Gender" rows={splitBy(area.people, 'gender')} total={area.count} />
      <SplitLine title="Age" rows={splitBy(area.people, 'age')} total={area.count} />
      <SplitLine title="Ethnicity" rows={splitBy(area.people, 'ethnicity').map(r => ({ ...r, label: dimension('ethnicity').options.find(o => o.value === r.value)?.label || r.label }))} total={area.count} />
      {near && <div style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.45 }}>Nearest place you ran {terms.sessions}: <strong>{near.place.name}</strong>, about {fmtMiles(near.miles)} away.</div>}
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

export default function PeopleMap({ org, terms, isMobile, range, projects = [], groups = [], filterLabels = [] }) {
  const orgId = org?.id
  const [who, setWho] = useState('came')
  const [filters, setFilters] = useState({})
  const [detail, setDetail] = useState(false)
  const [mode, setMode] = useState('areas')
  const [level, setLevel] = useState('ward')
  const [showPlaces, setShowPlaces] = useState(true)
  const [selected, setSelected] = useState(null)
  const [focus, setFocus] = useState(null)
  const [sheet, setSheet] = useState(false)
  const [allAreas, setAllAreas] = useState(false)

  const [people, setPeople] = useState(null)
  const [visits, setVisits] = useState(null)
  const [sess, setSess] = useState(null)
  const [periodLoading, setPeriodLoading] = useState(true)
  const [geo, setGeo] = useState(null)
  const [error, setError] = useState('')
  const [geoError, setGeoError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!orgId) return undefined
    let live = true
    loadMapPeople(orgId)
      .then(rows => { if (live) setPeople(rows) })
      .catch(e => { if (live) setError(e.message || `Could not load your ${terms.people}.`) })
    return () => { live = false }
  }, [orgId, attempt, terms.people])

  useEffect(() => {
    if (!orgId || !range.valid) return undefined
    let live = true
    setPeriodLoading(true)
    setError('')
    Promise.all([
      loadMapVisits({ orgId, from: range.from, to: range.to, projects }),
      loadMapSessions({ orgId, from: range.from, to: range.to, projects }),
    ]).then(([v, s]) => {
      if (!live) return
      setVisits(v); setSess(s); setPeriodLoading(false)
    }).catch(e => { if (live) { setError(e.message || 'Could not load the period.'); setPeriodLoading(false) } })
    return () => { live = false }
  }, [orgId, range.valid, range.from, range.to, projects, attempt])

  const groupSessionIds = useMemo(() => {
    const ids = new Set()
    if (!groups.length || !visits || !people) return ids
    people.forEach(c => { if (groups.includes(c.group_name)) visits.get(c.id)?.forEach(id => ids.add(id)) })
    return ids
  }, [groups, visits, people])

  const placeInfo = useMemo(() => (sess
    ? buildPlaces(sessionsInScope(sess.sessions, { groups, groupSessionIds }), sess)
    : { places: [], unplaced: 0 }), [sess, groups, groupSessionIds])

  useEffect(() => {
    if (!people || !sess) return undefined
    let live = true
    setGeoError('')
    geocodePostcodes([...people.map(c => c.postcode), ...placeInfo.places.map(p => p.postcode)])
      .then(m => { if (live) setGeo(m) })
      .catch(e => { if (live) setGeoError(e.message || 'Could not look up the postcodes.') })
    return () => { live = false }
  }, [people, sess, placeInfo, attempt])

  const all = useMemo(() => (people || []).map(c => toMapPerson(c, {
    onDate: range.to,
    visits: visits?.get(c.id)?.size || 0,
    geo: geo?.get(parsePostcode(c.postcode)?.postcode) || null,
    joinedOn: dayInLondon(c.created_at),
  })), [people, visits, geo, range.to])

  const whoCounts = useMemo(() => Object.fromEntries(WHO.map(w => [w.key, whoSet(all, w.key, { from: range.from, to: range.to, groups }).length])), [all, range.from, range.to, groups])
  const base = useMemo(() => whoSet(all, who, { from: range.from, to: range.to, groups }), [all, who, range.from, range.to, groups])
  const active = useMemo(() => withoutOnlyFor(filters, who), [filters, who])
  const shown = useMemo(() => base.filter(p => matches(p, active)), [base, active])
  const mapped = useMemo(() => shown.filter(p => p.geo), [shown])
  const places = useMemo(() => placeInfo.places.map(p => ({ ...p, geo: geo?.get(p.postcode) || null })), [placeInfo, geo])
  const areas = useMemo(() => buildAreas(mapped, level), [mapped, level])
  const dots = useMemo(() => (mode === 'dots' ? dotsFor(mapped) : []), [mapped, mode])
  const facts = useMemo(() => mapFacts({ shown, mapped, areas, places: showPlaces ? places : [], level, terms }), [shown, mapped, areas, places, showPlaces, level, terms])
  const nFilters = activeFilterCount(active)
  const ready = !!people && !!sess && !!geo
  const settled = ready && !periodLoading

  // Frame the map when what it is *about* changes -- the period, who, the
  // projects -- but not on every tick of a filter, so someone comparing the
  // girls' map with the boys' keeps their view.
  // In areas mode the frame is made of the bubbles, each counted once per
  // person in it, so the bubbles themselves are never cut off at an edge.
  const frame = useMemo(() => focusBounds([
    ...(mode === 'areas' ? areas.flatMap(a => Array(a.count).fill({ lat: a.lat, lng: a.lng })) : mapped.map(p => p.geo)),
    ...(showPlaces ? places.map(p => p.geo) : []),
  ]), [mode, areas, mapped, places, showPlaces])
  const frameRef = useRef(frame)
  frameRef.current = frame
  const fitKey = `${settled}|${who}|${range.from}|${range.to}|${projects.join(',')}|${groups.join(',')}`
  useEffect(() => {
    if (!settled) return
    setFocus({ bounds: frameRef.current?.bounds || null, token: fitKey })
  }, [fitKey, settled])

  const selArea = selected?.startsWith('area:') ? areas.find(a => `area:${a.key}` === selected) : null
  const selPlace = selected?.startsWith('place:') ? places.find(p => `place:${p.key}` === selected && p.geo) : null

  const zoomTo = (sel) => {
    if (sel?.startsWith('area:')) {
      const a = areas.find(x => `area:${x.key}` === sel)
      if (a) setFocus({ bounds: focusBounds(a.people.map(p => p.geo), { keep: 1 })?.bounds, maxZoom: 15, token: `${sel}|${Date.now()}` })
    } else if (sel?.startsWith('place:')) {
      const p = places.find(x => `place:${x.key}` === sel)
      if (p?.geo) setFocus({ bounds: [[p.geo.lat, p.geo.lng], [p.geo.lat, p.geo.lng]], token: `${sel}|${Date.now()}` })
    }
  }

  const whoLabel = WHO.find(w => w.key === who)?.label || ''
  const activeLabels = DIMENSIONS.filter(d => active[d.key]?.length).map(d => `${d.label}: ${active[d.key].map(v => d.options.find(o => o.value === v)?.label || v).join(', ')}`)
  const exportCsv = () => downloadCsv(
    csvFilename(`${org?.name || 'insights'} map`, range),
    toCsv(areasCsvBlocks({ areas, places: showPlaces ? places : [], level, total: mapped.length, terms, rangeLabel: range.label, whoLabel, filterLabels: [...filterLabels, ...activeLabels] })),
  )

  const mapHeight = isMobile ? 'max(340px, 58vh)' : 560
  const visibleAreas = allAreas ? areas : areas.slice(0, 10)
  const levelInfo = LEVELS.find(l => l.key === level)

  if (!range.valid) {
    return <div style={card({ padding: 20, marginTop: 14, fontSize: 13, color: 'var(--text3)' })}>Choose a start and end date to see the map.</div>
  }

  const panel = (
    <FilterPanel base={base} filters={active} setFilters={setFilters} who={who} detail={detail} setDetail={setDetail} terms={terms} isMobile={isMobile} />
  )

  return (
    <div style={{ marginTop: 14 }}>
      {error && (
        <div role="alert" style={card({ padding: 16, marginBottom: 12, borderColor: 'var(--danger-border)', background: 'var(--danger-bg)' })}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--danger-text)' }}>Couldn’t load the map</div>
          <div style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 3 }}>{error}</div>
          <button type="button" onClick={() => { setError(''); setAttempt(a => a + 1) }} style={{ ...btn('ghost', isMobile), marginTop: 10 }}>Try again</button>
        </div>
      )}

      {/* Who: the one choice that changes what the map is about. */}
      <div style={card({ padding: isMobile ? 12 : '12px 14px', display: 'flex', alignItems: isMobile ? 'stretch' : 'center', gap: 12, flexDirection: isMobile ? 'column' : 'row', marginBottom: 12 })}>
        {!isMobile && <span style={{ fontSize: 12, fontWeight: 850, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5 }}>Show</span>}
        <Segmented label={`Which ${terms.people} to show`} value={who} onChange={(v) => { setWho(v); setSelected(null) }} isMobile={isMobile} stretch={isMobile}
          options={WHO.map(w => ({ value: w.key, label: isMobile ? w.short : w.label, count: people ? whoCounts[w.key] : null }))} />
        {!isMobile && (
          <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button type="button" onClick={exportCsv} disabled={!areas.length} style={{ ...btn('ghost', false), minHeight: 34, opacity: areas.length ? 1 : 0.5 }}><Icon name="export" size={15} />Download areas</button>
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
            {people ? panel : <div style={{ height: 300, borderRadius: 12, background: 'var(--surface2)' }} />}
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
              onChange={(v) => { setMode(v); if (v === 'dots' && selected?.startsWith('area:')) setSelected(null) }}
              options={[{ value: 'areas', label: 'Areas' }, { value: 'dots', label: 'Dots' }]} />
            {mode === 'areas' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 750, color: 'var(--text3)' }}>
                {!isMobile && 'Group by'}
                <select value={level} onChange={e => { setLevel(e.target.value); setSelected(null) }} aria-label="Group areas by"
                  style={{ minHeight: isMobile ? 40 : 34, padding: '0 8px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit' }}>
                  {LEVELS.map(l => <option key={l.key} value={l.key}>{l.label}</option>)}
                </select>
              </label>
            )}
            <button type="button" aria-pressed={showPlaces} onClick={() => setShowPlaces(v => !v)} style={{ ...chipStyle(showPlaces, isMobile), minHeight: isMobile ? 40 : 34 }}>
              <MapPin size={14} />{isMobile ? 'Places' : `Where ${terms.sessions} ran`}
            </button>
            <button type="button" onClick={() => setFocus({ bounds: frame?.bounds || null, token: `reset|${Date.now()}` })} title="Fit the map to the people shown"
              style={{ ...btn('quiet', isMobile), marginLeft: 'auto', minHeight: isMobile ? 40 : 34, fontSize: 12.5 }}>
              <LocateFixed size={15} />{!isMobile && 'Reset view'}
            </button>
          </div>

          <div style={{ position: 'relative' }}>
            <Suspense fallback={<div style={{ height: mapHeight, borderRadius: 14, background: 'var(--surface2)' }} />}>
              <MapCanvas mode={mode} areas={areas} dots={dots} places={places} showPlaces={showPlaces}
                selected={selected} onSelect={setSelected} focus={focus} height={mapHeight}
                label={`Map of where ${mapped.length} ${terms.people} live`} />
            </Suspense>

            <div aria-live="polite" style={{ position: 'absolute', top: 10, left: 10, zIndex: 1000, display: 'flex', gap: 6, flexWrap: 'wrap', maxWidth: 'calc(100% - 20px)', pointerEvents: 'none' }}>
              <span style={{ padding: '6px 11px', borderRadius: 99, background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5, fontWeight: 800, boxShadow: '0 2px 8px rgba(15,23,42,0.18)' }}>
                {ready ? <>{mapped.length} {mapped.length === 1 ? terms.person : terms.people}{mode === 'areas' && areas.length ? ` · ${areas.length} ${levelInfo.noun}${areas.length === 1 ? '' : 's'}` : ''}</> : 'Loading the map…'}
              </span>
              {ready && shown.length > mapped.length && (
                <span style={{ padding: '6px 11px', borderRadius: 99, background: 'var(--warn-bg)', color: 'var(--warn-text)', fontSize: 12, fontWeight: 800, boxShadow: '0 2px 8px rgba(15,23,42,0.12)' }}>
                  {shown.length - mapped.length} not on the map
                </span>
              )}
            </div>

            {(periodLoading || (people && sess && !geo && !geoError)) && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 1001, display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--surface) 45%, transparent)', borderRadius: 14, pointerEvents: 'none' }}>
                <span style={{ padding: '8px 14px', borderRadius: 99, background: 'var(--surface)', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', boxShadow: '0 2px 10px rgba(15,23,42,0.18)' }}>
                  {periodLoading ? 'Loading the period…' : 'Finding postcodes on the map…'}
                </span>
              </div>
            )}

            {ready && !periodLoading && shown.length === 0 && (
              <div style={{ position: 'absolute', inset: 0, zIndex: 1001, display: 'grid', placeItems: 'center', padding: 16, pointerEvents: 'none' }}>
                <div style={card({ padding: 18, maxWidth: 360, textAlign: 'center', pointerEvents: 'auto', boxShadow: '0 12px 32px rgba(15,23,42,0.18)' })}>
                  <div style={{ fontSize: 14.5, fontWeight: 850, color: 'var(--text)' }}>
                    {base.length === 0 ? (who === 'came' ? `Nobody was signed in on a register in ${range.label.toLowerCase()}` : who === 'new' ? `No ${terms.people} were added in ${range.label.toLowerCase()}` : `No ${terms.people} on record yet`) : 'Nobody matches those filters'}
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                    {base.length > 0 && <button type="button" onClick={() => setFilters({})} style={btn('primary', isMobile)}>Clear filters</button>}
                    {base.length === 0 && who !== 'all' && <button type="button" onClick={() => setWho('all')} style={btn('primary', isMobile)}>Show everyone on record</button>}
                  </div>
                </div>
              </div>
            )}

            {!isMobile && (selArea || selPlace) && (
              <div style={{ position: 'absolute', left: 10, bottom: 10, zIndex: 1002 }}>
                <DetailCard area={selArea} place={selPlace} mapped={mapped} places={places} terms={terms} isMobile={false}
                  onZoom={() => zoomTo(selected)} onClose={() => setSelected(null)} />
              </div>
            )}
          </div>

          {geoError && (
            <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 12, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 700 }}>
              {geoError}
              <button type="button" onClick={() => setAttempt(a => a + 1)} style={{ ...btn('ghost', isMobile), minHeight: 32 }}>Try again</button>
            </div>
          )}

          {isMobile && (selArea || selPlace) && (
            <DetailCard area={selArea} place={selPlace} mapped={mapped} places={places} terms={terms} isMobile
              onZoom={() => zoomTo(selected)} onClose={() => setSelected(null)} />
          )}

          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', fontSize: 11.5, color: 'var(--text3)', fontWeight: 650, padding: '0 2px' }}>
            {mode === 'areas'
              ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: '50%', background: 'var(--org-solid, var(--org-ink))', border: '2px solid #fff', boxShadow: '0 0 0 1px var(--border)' }} />Number of {terms.people} living in each {levelInfo.noun}. Tap one to see who.</span>
              : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 10, height: 10, borderRadius: '50%', background: 'var(--org-solid, var(--org-ink))' }} />One dot for each {terms.person}, at their postcode.</span>}
            {showPlaces && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 12, height: 12, borderRadius: '50% 50% 50% 0', transform: 'rotate(-45deg)', background: '#0f172a', border: '2px solid #fff', boxShadow: '0 0 0 1px var(--border)' }} />Where you ran {terms.sessions}{placeInfo.unplaced ? ` (${placeInfo.unplaced} without a postcode not shown)` : ''}</span>}
          </div>
        </section>
      </div>

      {ready && facts.length > 0 && <>
        <SectionLabel>What the map shows</SectionLabel>
        <FactList facts={facts} isMobile={isMobile} />
      </>}

      {ready && areas.length > 0 && <>
        <SectionLabel right={isMobile
          ? <button type="button" onClick={exportCsv} style={{ ...btn('quiet', true), minHeight: 32, fontSize: 12.5 }}><Icon name="export" size={14} />Download</button>
          : <span style={{ fontSize: 12, color: 'var(--text3)', fontWeight: 650 }}>Click one to find it on the map</span>}>
          {`By ${levelInfo.noun}`}
        </SectionLabel>
        <div style={card({ padding: isMobile ? '6px 12px' : '6px 16px' })}>
          <div role="list">
            {visibleAreas.map((a, i) => {
              const on = selected === `area:${a.key}`
              return (
                <button key={a.key} role="listitem" type="button" onClick={() => { setMode('areas'); setSelected(`area:${a.key}`); zoomTo(`area:${a.key}`) }}
                  style={{ display: 'grid', gridTemplateColumns: isMobile ? '22px minmax(0,1fr) 44px' : '26px minmax(0,1.3fr) minmax(0,2fr) 56px 48px', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '6px 4px', border: 'none', borderTop: i ? '1px solid var(--border-soft)' : 'none', background: on ? 'var(--org-a05, var(--surface2))' : 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', borderRadius: on ? 10 : 0 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-faint)', fontVariantNumeric: 'tabular-nums' }}>{i + 1}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.label}</span>
                    {a.sub && a.sub !== a.label && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.sub}</span>}
                    {isMobile && <span style={{ display: 'block', height: 6, marginTop: 5, borderRadius: 3, background: 'var(--surface2)', overflow: 'hidden' }}><span style={{ display: 'block', width: `${Math.max(3, (a.count / areas[0].count) * 100)}%`, height: '100%', background: 'var(--org-ink)', borderRadius: 3 }} /></span>}
                  </span>
                  {!isMobile && <span style={{ height: 8, borderRadius: 4, background: 'var(--surface2)', overflow: 'hidden' }}><span style={{ display: 'block', width: `${Math.max(3, (a.count / areas[0].count) * 100)}%`, height: '100%', background: 'var(--org-ink)', borderRadius: 4 }} /></span>}
                  <span style={{ fontSize: 14, fontWeight: 850, color: 'var(--text)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{a.count}</span>
                  {!isMobile && <span style={{ fontSize: 12, fontWeight: 650, color: 'var(--text3)', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct(a.count, mapped.length)}%</span>}
                </button>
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

      <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 12, lineHeight: 1.55 }}>
        No names appear on this map. Postcodes are placed using postcodes.io (Office for National Statistics data); only the postcodes are sent, nothing else about anyone. Ages are worked out at the end of the period. Map © OpenStreetMap contributors.
      </div>

      {isMobile && sheet && (
        <FilterSheet count={shown.length} onClose={() => setSheet(false)} onClear={() => setFilters({})} canClear={nFilters > 0}>
          {panel}
        </FilterSheet>
      )}
    </div>
  )
}
