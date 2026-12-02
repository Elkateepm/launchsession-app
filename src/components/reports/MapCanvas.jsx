import React, { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// The map surface for Insights' map: OpenStreetMap tiles, area bubbles or
// dots, and pins where sessions ran. Loaded on its own (React.lazy) so
// Leaflet only reaches the phones of people who open the map.
//
// Leaflet owns this DOM node; React only hands it data. Markers are redrawn
// whole when the data changes -- a few hundred at most, so there is nothing
// to gain from diffing them.

const STYLE_ID = 'ls-people-map-style'
const CSS = `
.lsmap { font-family: inherit; background: #e8eef2; }
.lsmap .leaflet-div-icon, .lsmap .lsmap-icon { background: transparent; border: none; }
.lsmap .leaflet-control-attribution { font-size: 10px; }
.lsmap .leaflet-bar a { width: 34px; height: 34px; line-height: 34px; font-size: 18px; }
.lsmap-bubble { box-sizing: border-box; width: 100%; height: 100%; display: grid; place-items: center; border-radius: 50%;
  background: var(--org-solid, #3730a3); color: var(--org-on-solid, #fff); font-weight: 850; font-size: 12px; letter-spacing: -0.2px;
  border: 2px solid #fff; box-shadow: 0 2px 8px rgba(15,23,42,.35); opacity: .9; cursor: pointer; transition: transform .12s, opacity .12s; }
.lsmap-bubble:hover { transform: scale(1.07); opacity: 1; }
.lsmap-bubble.on { opacity: 1; box-shadow: 0 0 0 3px var(--org-solid, #3730a3), 0 4px 16px rgba(15,23,42,.45); }
.lsmap-pin { width: 26px; height: 26px; border-radius: 50% 50% 50% 0; transform: rotate(-45deg); background: #0f172a;
  border: 2px solid #fff; box-shadow: 0 2px 8px rgba(15,23,42,.4); display: grid; place-items: center; cursor: pointer; }
.lsmap-pin.on { background: #b45309; }
.lsmap-pin span { width: 8px; height: 8px; border-radius: 50%; background: #fff; }
.lsmap .leaflet-marker-icon:focus-visible { outline: 3px solid var(--org-ink, #3730a3); outline-offset: 3px; border-radius: 50%; }
.lsmap:focus { outline: none; }
.lsmap:focus-visible { outline: 3px solid var(--org-ink, #3730a3); outline-offset: 2px; }
.lsmap-bubble.hl { color: #fff; text-shadow: 0 0 3px rgba(15,23,42,.9), 0 0 1px rgba(15,23,42,.9); }
[data-theme="dark"] .lsmap .leaflet-tile-pane { filter: brightness(.8) contrast(1.06) saturate(.85); }
`

function ensureStyle() {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return
  const el = document.createElement('style')
  el.id = STYLE_ID
  el.textContent = CSS
  document.head.appendChild(el)
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const UK = { center: [54.6, -3.2], zoom: 6 }

export default function MapCanvas({ mode, areas, dots, places, showPlaces, highlight = false, selected, onSelect, onView, focus, height, label }) {
  const el = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const pick = useRef(onSelect)
  pick.current = onSelect
  const seen = useRef(onView)
  seen.current = onView

  useEffect(() => {
    ensureStyle()
    const m = L.map(el.current, {
      zoomControl: false,
      // The map sits in a scrolling page: the wheel scrolls the page until
      // someone clicks into the map, so passing over it never hijacks the page.
      scrollWheelZoom: false,
      // Whole zoom levels: half steps fit a little tighter but leave hairline
      // seams between tiles in Safari and Chrome.
      zoomSnap: 1,
      attributionControl: true,
    })
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(m)
    m.attributionControl.setPrefix(false)
    m.setView(UK.center, UK.zoom)
    m.on('click', () => { m.scrollWheelZoom.enable(); pick.current?.(null) })
    m.on('mouseout', () => m.scrollWheelZoom.disable())
    layer.current = L.layerGroup().addTo(m)
    map.current = m
    // What is on screen, so "Save image" can picture exactly that.
    m.on('moveend', () => {
      const b = m.getBounds()
      seen.current?.([[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]])
    })
    // The panel beside the map opens and closes, and phones rotate: Leaflet
    // must be told its box changed or it draws tiles for the old size.
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => m.invalidateSize()) : null
    ro?.observe(el.current)
    return () => { ro?.disconnect(); m.remove(); map.current = null }
  }, [])

  useEffect(() => {
    const m = map.current
    const g = layer.current
    if (!m || !g) return
    g.clearLayers()

    if (mode === 'dots') {
      // Canvas, not SVG: hundreds of dots stay smooth on an older phone. The
      // tolerance makes a small dot easy to hit with a finger.
      const renderer = L.canvas({ padding: 0.3, tolerance: 8 })
      const fill = getComputedStyle(el.current).getPropertyValue('--org-solid').trim() || '#3730a3'
      // With a highlight, everyone else is grey and drawn first, so the
      // highlighted dots sit on top.
      const ordered = [...dots].sort((a, b) => (highlight ? Number(a.hl) - Number(b.hl) : 0) || Number(selected === `person:${a.id}`) - Number(selected === `person:${b.id}`))
      ordered.forEach(d => {
        const on = selected === `person:${d.id}`
        const dot = L.circleMarker([d.lat, d.lng], {
          renderer, radius: on ? 9 : 6, weight: on ? 3 : 1.5, color: on ? '#0f172a' : '#ffffff',
          fillColor: highlight && !d.hl ? '#94a3b8' : fill, fillOpacity: on ? 1 : highlight && !d.hl ? 0.55 : 0.82,
        })
        dot.on('click', (e) => { L.DomEvent.stopPropagation(e); pick.current?.(`person:${d.id}`) })
        if (d.name) dot.bindTooltip(escapeHtml(d.name), { direction: 'top', offset: [0, -6] })
        dot.addTo(g)
      })
    } else {
      const max = Math.max(1, ...areas.map(a => a.count))
      areas.forEach(a => {
        const size = Math.round(26 + 34 * Math.sqrt(a.count / max))
        const on = selected === `area:${a.key}`
        // The highlighted share as a wedge in the brand colour on grey, read
        // clockwise from twelve o'clock like a clock face.
        const share = highlight ? Math.round(((a.hl || 0) / a.count) * 1000) / 10 : null
        const fill = share == null ? '' : `background:conic-gradient(var(--org-solid, #3730a3) 0 ${share}%, #cbd5e1 ${share}% 100%);`
        const marker = L.marker([a.lat, a.lng], {
          icon: L.divIcon({
            className: 'lsmap-icon',
            html: `<div class="lsmap-bubble${on ? ' on' : ''}${share == null ? '' : ' hl'}" style="${fill}font-size:${size > 44 ? 14 : 12}px">${a.count}</div>`,
            iconSize: [size, size],
          }),
          title: share == null ? `${a.label}: ${a.count}` : `${a.label}: ${a.count}, ${a.hl || 0} highlighted (${Math.round(share)}%)`,
          keyboard: true,
          // Small areas draw over big ones, so a small one beside a big one stays clickable.
          zIndexOffset: (on ? 10000 : 0) + (1000 - Math.min(999, a.count)),
        })
        marker.on('click', (e) => { L.DomEvent.stopPropagation(e); pick.current?.(`area:${a.key}`) })
        marker.bindTooltip(escapeHtml(a.sub && a.sub !== a.label ? `${a.label}, ${a.sub}` : a.label), { direction: 'top', offset: [0, -size / 2] })
        marker.addTo(g)
      })
    }

    if (showPlaces) {
      places.filter(p => p.geo).forEach(p => {
        const on = selected === `place:${p.key}`
        const marker = L.marker([p.geo.lat, p.geo.lng], {
          icon: L.divIcon({ className: 'lsmap-icon', html: `<div class="lsmap-pin${on ? ' on' : ''}"><span></span></div>`, iconSize: [26, 26], iconAnchor: [13, 32] }),
          title: p.name,
          keyboard: true,
          zIndexOffset: 20000,
        })
        marker.on('click', (e) => { L.DomEvent.stopPropagation(e); pick.current?.(`place:${p.key}`) })
        marker.bindTooltip(escapeHtml(p.name), { direction: 'top', offset: [0, -30] })
        marker.addTo(g)
      })
    }
  }, [mode, areas, dots, places, showPlaces, selected, highlight])

  useEffect(() => {
    const m = map.current
    if (!m || !focus) return
    if (focus.bounds) {
      const [[s, w], [n, e]] = focus.bounds
      // A single postcode has no size: give it a sensible neighbourhood zoom.
      if (s === n && w === e) m.setView([s, w], 14)
      // Extra room at the top for the count labels laid over the map.
      else m.fitBounds(focus.bounds, { paddingTopLeft: [36, 84], paddingBottomRight: [36, 36], maxZoom: focus.maxZoom || 14 })
    } else {
      m.setView(UK.center, UK.zoom)
    }
  }, [focus])

  return <div ref={el} className="lsmap" role="region" aria-label={label || 'Map'} style={{ width: '100%', height, borderRadius: 14, overflow: 'hidden', zIndex: 0, position: 'relative' }} />
}
