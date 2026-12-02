// A still picture of the map: OpenStreetMap tiles with the area bubbles and
// session places drawn on top, as a PNG.
//
// For the places a live map cannot go -- a printed or PDF report, a picture
// to paste into a funding bid. Always areas, never one dot per person: an
// image is made to be shared, and a dot at someone's postcode is not.
//
// The maths is Web Mercator at 256px tiles, the scheme OpenStreetMap's tiles
// use. Drawing needs a browser canvas; the pure parts are tested on their own.

const TILE = 256
const TILE_URL = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`
const ATTRIBUTION = '© OpenStreetMap contributors'

/** World pixel position of a point at a zoom level. */
export function project(lat, lng, zoom) {
  const size = TILE * 2 ** zoom
  const s = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999)
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size,
  }
}

/** The closest whole zoom at which the bounds fit inside width x height. */
export function fitZoom(bounds, width, height, { min = 5, max = 15 } = {}) {
  const [[s, w], [n, e]] = bounds
  for (let z = max; z >= min; z--) {
    const a = project(n, w, z)
    const b = project(s, e, z)
    if (b.x - a.x <= width && b.y - a.y <= height) return z
  }
  return min
}

/** Bubble radius in CSS pixels: area, not radius, grows with the count. */
export const bubbleRadius = (count, max) => Math.round(12 + 18 * Math.sqrt(count / Math.max(1, max)))

/**
 * Where everything sits in the picture. Pure, so the layout is testable
 * without a canvas.
 */
export function layoutStaticMap({ width, height, bounds, padding = 36, areas = [], places = [] }) {
  const zoom = fitZoom(bounds, width - padding * 2, height - padding * 2)
  const [[s, w], [n, e]] = bounds
  const c1 = project(n, w, zoom)
  const c2 = project(s, e, zoom)
  const origin = { x: (c1.x + c2.x) / 2 - width / 2, y: (c1.y + c2.y) / 2 - height / 2 }
  const at = (lat, lng) => { const p = project(lat, lng, zoom); return { x: p.x - origin.x, y: p.y - origin.y } }
  const max = Math.max(1, ...areas.map(a => a.count))
  const count = 2 ** zoom
  const tiles = []
  for (let x = Math.floor(origin.x / TILE); x <= Math.floor((origin.x + width) / TILE); x++) {
    for (let y = Math.floor(origin.y / TILE); y <= Math.floor((origin.y + height) / TILE); y++) {
      if (y < 0 || y >= count) continue
      tiles.push({ url: TILE_URL(zoom, ((x % count) + count) % count, y), dx: x * TILE - origin.x, dy: y * TILE - origin.y })
    }
  }
  return {
    zoom,
    tiles,
    // Biggest first, so small bubbles land on top and stay readable.
    bubbles: areas.map(a => ({ ...at(a.lat, a.lng), r: bubbleRadius(a.count, max), count: a.count, hl: a.hl, label: a.label }))
      .sort((a, b) => b.r - a.r),
    pins: places.filter(p => p.geo).map(p => ({ ...at(p.geo.lat, p.geo.lng), name: p.name })),
  }
}

function loadTile(url) {
  return new Promise(resolve => {
    const img = new Image()
    // Without this the canvas is "tainted" and cannot be saved; OpenStreetMap
    // serves its tiles with Access-Control-Allow-Origin: *.
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

/**
 * Draw the map and resolve to a PNG data URL (or null where there is no
 * canvas). `scale` draws at that many device pixels per CSS pixel for sharp
 * print; tiles are drawn at their own zoom and scaled, so map labels stay a
 * readable size rather than shrinking.
 */
export async function renderStaticMap({ width, height, scale = 2, bounds, areas = [], places = [], colors = {}, highlightLabel = null, caption = null }) {
  if (typeof document === 'undefined' || !bounds) return null
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  let ctx = null
  try { ctx = canvas.getContext('2d') } catch { ctx = null }
  if (!ctx) return null
  const brand = colors.brand || '#3730a3'
  const onBrand = colors.onBrand || '#ffffff'
  const rest = colors.rest || '#cbd5e1'
  const layout = layoutStaticMap({ width, height, bounds, areas, places })

  ctx.scale(scale, scale)
  ctx.fillStyle = '#e8eef2'
  ctx.fillRect(0, 0, width, height)
  const images = await Promise.all(layout.tiles.map(t => loadTile(t.url)))
  images.forEach((img, i) => { if (img) ctx.drawImage(img, layout.tiles[i].dx, layout.tiles[i].dy, TILE, TILE) })
  // A light wash so the bubbles, not the streets, are what the eye finds.
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(0, 0, width, height)

  layout.pins.forEach(p => {
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(-9, -12, -9, -22, 0, -22)
    ctx.bezierCurveTo(9, -22, 9, -12, 0, 0)
    ctx.fillStyle = '#0f172a'
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.arc(0, -15, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill()
    ctx.restore()
  })

  layout.bubbles.forEach(b => {
    ctx.save()
    ctx.shadowColor = 'rgba(15,23,42,0.35)'
    ctx.shadowBlur = 6
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fillStyle = highlightLabel ? rest : brand
    ctx.fill()
    ctx.restore()
    if (highlightLabel && b.hl > 0) {
      ctx.beginPath()
      ctx.moveTo(b.x, b.y)
      ctx.arc(b.x, b.y, b.r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * b.hl) / b.count)
      ctx.closePath()
      ctx.fillStyle = brand
      ctx.fill()
    }
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke()
    ctx.font = `800 ${b.r > 22 ? 14 : 12}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // A dark edge on white figures reads on the brand colour and the grey.
    ctx.lineWidth = 3
    ctx.strokeStyle = highlightLabel ? 'rgba(15,23,42,0.75)' : 'rgba(0,0,0,0)'
    ctx.strokeText(String(b.count), b.x, b.y + 0.5)
    ctx.fillStyle = highlightLabel ? '#ffffff' : onBrand
    ctx.fillText(String(b.count), b.x, b.y + 0.5)
  })

  // A picture travels without the page around it, so it says what it shows.
  if (caption) {
    ctx.font = '700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
    const lines = [caption, highlightLabel ? `Darker share of each circle: ${highlightLabel}` : null].filter(Boolean)
    const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 20
    ctx.fillStyle = 'rgba(255,255,255,0.92)'
    ctx.fillRect(10, 10, w, 12 + lines.length * 18)
    ctx.fillStyle = '#0f172a'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    lines.forEach((l, i) => { ctx.font = `${i ? 600 : 700} ${i ? 12 : 13}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`; ctx.fillText(l, 20, 17 + i * 18) })
  }

  ctx.font = '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'
  const tw = ctx.measureText(ATTRIBUTION).width
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.fillRect(width - tw - 12, height - 18, tw + 12, 18)
  ctx.fillStyle = '#334155'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText(ATTRIBUTION, width - 6, height - 9)

  try { return canvas.toDataURL('image/png') } catch { return null }
}

/** The organisation's colours as the live page has them, for drawing. */
export function readBrandColors(el) {
  if (typeof window === 'undefined' || !el) return {}
  const css = window.getComputedStyle(el)
  return {
    brand: css.getPropertyValue('--org-solid').trim() || undefined,
    onBrand: css.getPropertyValue('--org-on-solid').trim() || undefined,
  }
}
