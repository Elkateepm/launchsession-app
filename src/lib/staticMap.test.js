import { bubbleRadius, fitZoom, layoutStaticMap, project } from './staticMap'

test('Web Mercator puts the meridian and equator in the middle of the world', () => {
  expect(project(0, 0, 0)).toEqual({ x: 128, y: 128 })
  const p = project(55.95, -3.19, 12)
  // Edinburgh at zoom 12 sits in tile x 2011, y 1276.
  expect(Math.floor(p.x / 256)).toBe(2011)
  expect(Math.floor(p.y / 256)).toBe(1276)
})

test('the zoom is the closest that fits the bounds', () => {
  const city = [[55.90, -3.30], [55.99, -3.05]]
  const z = fitZoom(city, 640, 360)
  const a = project(55.99, -3.30, z)
  const b = project(55.90, -3.05, z)
  expect(b.x - a.x).toBeLessThanOrEqual(640)
  const a1 = project(55.99, -3.30, z + 1)
  const b1 = project(55.90, -3.05, z + 1)
  expect(b1.x - a1.x > 640 || b1.y - a1.y > 360).toBe(true)
  expect(fitZoom([[50, -6], [59, 2]], 600, 400)).toBe(5) // never below the floor
})

test('layout: tiles cover the picture, bubbles sit inside it, biggest drawn first', () => {
  const areas = [
    { label: 'A', count: 2, lat: 55.93, lng: -3.13 },
    { label: 'B', count: 30, lat: 55.96, lng: -3.17 },
  ]
  const places = [{ name: 'Hub', geo: { lat: 55.94, lng: -3.15 } }, { name: 'Nowhere', geo: null }]
  const l = layoutStaticMap({ width: 700, height: 420, bounds: [[55.93, -3.17], [55.96, -3.13]], areas, places })
  expect(l.tiles.length).toBeGreaterThan(0)
  l.tiles.forEach(t => expect(t.url).toMatch(new RegExp(`^https://tile\\.openstreetmap\\.org/${l.zoom}/\\d+/\\d+\\.png$`)))
  const minX = Math.min(...l.tiles.map(t => t.dx))
  const maxX = Math.max(...l.tiles.map(t => t.dx + 256))
  expect(minX).toBeLessThanOrEqual(0)
  expect(maxX).toBeGreaterThanOrEqual(700)
  expect(l.bubbles.map(b => b.label)).toEqual(['B', 'A'])
  l.bubbles.forEach(b => {
    expect(b.x).toBeGreaterThan(0); expect(b.x).toBeLessThan(700)
    expect(b.y).toBeGreaterThan(0); expect(b.y).toBeLessThan(420)
  })
  expect(l.pins).toHaveLength(1)
  expect(bubbleRadius(30, 30)).toBe(30)
  expect(bubbleRadius(1, 30)).toBeLessThan(18)
})
