import { paintCard } from './cardCanvas'
import { initialOptions, scenes, sessionCard } from './sessionCard'

// jsdom has no drawing surface. Exercise the real layout and artwork code,
// recording the text sent to the canvas on the first and subsequent frames.
function surface() {
  const text = []
  const context = {
    measureText: (value) => ({ width: value.length * 15 }),
    fillText: (value, x, y) => text.push({ value, y }),
    createLinearGradient: () => ({ addColorStop() {} }),
  }
  for (const method of 'beginPath closePath moveTo lineTo rect roundRect arc ellipse clip fill fillRect stroke scale translate rotate save restore'.split(
    ' ',
  )) {
    context[method] = () => {}
  }
  return { canvas: { getContext: () => context }, text }
}

const originalPath = global.Path2D
beforeAll(() => {
  global.Path2D = class {}
})
afterAll(() => {
  if (originalPath) global.Path2D = originalPath
  else delete global.Path2D
})

test.each(Object.keys(scenes))('%s draws the chosen details once and animates only the header', (scene) => {
  const { canvas, text } = surface()
  const session = {
    title: 'Club day',
    session_date: '2026-12-08',
    location: 'Hidden venue',
    internal_notes: 'Private',
  }
  const card = sessionCard(
    { name: 'Riverside' },
    session,
    'upcoming',
    {
      ...initialOptions(session, 'upcoming'),
      scene,
      venue: false,
      note: 'Bring water',
    },
    'Session',
  )
  const brand = { primary: '#1763A0', secondary: '#146191', ink: '#153E62', base: '#113355' }
  const draw = paintCard(canvas, { card, brand }, 576)
  expect(canvas.width).toBe(576)
  expect(canvas.height).toBeGreaterThanOrEqual(720)
  draw(0.5)
  const labels = text.map((item) => item.value)
  expect(labels).toEqual(expect.arrayContaining(['Riverside', 'Tuesday, 8 December 2026', 'Bring water']))
  expect(labels.filter((value) => value === 'Club day')).toHaveLength(1)
  expect(labels.filter((value) => value === 'Riverside')).toHaveLength(2)
  expect(labels.join(' ')).not.toMatch(/Hidden venue|Private/)
})
