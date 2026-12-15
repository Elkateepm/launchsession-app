import { lighten } from '../../../lib/brandColors'
import { box, drawScene } from './cardArt'

const WIDTH = 720
const ART_HEIGHT = 360
export const LOOP_MS = 3200
const font = (weight, size) => `${weight} ${size}px "Inter", Arial, sans-serif`
const ink = '#122038'
const icons = {
  date: 'M4 5H20V21H4ZM4 10H20M8 3V7M16 3V7M8 14H10M14 14H16M8 17H10',
  clock: 'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 6V12L16 14',
  pin: 'M19 10Q19 16 12 22Q5 16 5 10A7 7 0 1 1 19 10M14.5 10A2.5 2.5 0 1 1 9.5 10A2.5 2.5 0 1 1 14.5 10',
  people: 'M15 8A4 4 0 1 1 7 8A4 4 0 1 1 15 8M3 21V19Q3 14 11 14T19 19V21',
}

function lines(c, text, width) {
  const result = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? line + ' ' + word : word
    if (c.measureText(next).width <= width) {
      line = next
      continue
    }
    if (line) result.push(line)
    line = ''
    for (const char of word) {
      if (c.measureText(line + char).width > width) {
        result.push(line)
        line = ''
      }
      line += char
    }
  }
  if (line) result.push(line)
  return result
}

function layout(c, card) {
  let titleSize = 58,
    title
  do {
    c.font = font(850, titleSize)
    title = lines(c, card.title, 624)
    if (title.length <= 2 || titleSize <= 36) break
    titleSize -= 4
  } while (true)
  c.font = font(700, 30)
  const facts = card.rows.map(([icon, label, value]) => ({ icon, label, text: lines(c, value, 542) }))
  c.font = font(600, 25)
  const notes = [...card.reminders, card.note].filter(Boolean).flatMap((t) => lines(c, t, 576))
  const content =
    title.length * (titleSize + 7) +
    22 +
    facts.reduce((sum, row) => sum + 54 + 35 * row.text.length, 0) +
    (notes.length ? 34 + notes.length * 34 : 0)
  // Keep the familiar portrait shape for short notices. Grow for long venues,
  // multi-day trips and reminders so no details are cut off in either download.
  const height = Math.max(900, ART_HEIGHT + 38 + content + 84)
  return {
    title,
    titleSize,
    facts,
    notes,
    height,
    gap: Math.min(24, (height - ART_HEIGHT - 122 - content) / facts.length),
  }
}

function heading(c, { card, brand, logo }, phase) {
  c.save()
  c.beginPath()
  c.rect(0, 0, WIDTH, ART_HEIGHT)
  c.clip()
  drawScene(c, card, brand, phase)
  const label = card.label.toUpperCase()
  c.font = font(800, 19)
  const badge = Math.min(286, c.measureText(label).width + 42)
  const warning = ['draft', 'cancelled'].includes(card.status)
  box(c, WIDTH - 36 - badge, 33, badge, 42, 21, warning ? '#FFE39C' : '#FFFFFF26')
  c.fillStyle = warning ? ink : '#FFFFFF'
  c.textAlign = 'center'
  c.fillText(label, WIDTH - 36 - badge / 2, 61, badge - 24)
  box(c, 34, 22, 64, 64, 16, '#FFFFFF')
  if (logo) {
    const scale = 52 / Math.max(logo.naturalWidth, logo.naturalHeight)
    const w = logo.naturalWidth * scale,
      h = logo.naturalHeight * scale
    c.drawImage(logo, 66 - w / 2, 54 - h / 2, w, h)
  } else {
    c.font = font(800, 24)
    c.fillStyle = brand.ink
    c.fillText(
      card.name
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => s[0])
        .join('')
        .toUpperCase(),
      66,
      63,
      48,
    )
  }
  c.textAlign = 'left'
  c.fillStyle = '#FFFFFF'
  const available = WIDTH - 172 - badge
  c.font = font(750, 26)
  if (c.measureText(card.name).width <= available) c.fillText(card.name, 114, 63)
  else {
    c.font = font(750, 20)
    const name = lines(c, card.name, available)
    c.fillText(name[0], 114, 49, available)
    c.fillText(name.slice(1).join(' '), 114, 73, available)
  }
  c.restore()
}

function details(c, { card, brand }, plan) {
  const { height, titleSize, facts, notes, gap } = plan
  const tint = lighten(brand.primary, 0.9)
  box(c, 0, ART_HEIGHT, WIDTH, height - ART_HEIGHT, 0, '#FFFFFF')
  let y = ART_HEIGHT + 38
  c.textAlign = 'left'
  c.fillStyle = ink
  c.font = font(850, titleSize)
  for (const line of plan.title) {
    c.fillText(line, 48, y + titleSize * 0.82)
    y += titleSize + 7
  }
  y += 22
  for (const row of facts) {
    box(c, 48, y, 58, 58, 18, tint)
    c.save()
    c.translate(61, y + 13)
    c.scale(32 / 24, 32 / 24)
    c.strokeStyle = brand.ink
    c.lineWidth = 2
    c.lineJoin = 'round'
    c.lineCap = 'round'
    c.stroke(new Path2D(icons[row.icon]))
    c.restore()
    c.fillStyle = brand.ink
    c.font = font(800, 18)
    c.fillText(row.label.toUpperCase(), 130, y + 16)
    c.fillStyle = ink
    c.font = font(700, 30)
    y += 29
    for (const line of row.text) {
      c.fillText(line, 130, y + 24)
      y += 35
    }
    y += 25 + gap
  }
  if (notes.length) {
    box(c, 48, y, 624, 34 + notes.length * 34, 18, tint)
    c.fillStyle = brand.base
    c.font = font(600, 25)
    for (const line of notes) {
      c.fillText(line, 72, y + 42)
      y += 34
    }
  }
  c.font = font(600, 19)
  c.fillStyle = '#53647B'
  c.fillText('Shared with LaunchSession', 48, height - 32)
  box(c, 0, height - 9, 480, 9, 0, brand.primary)
  box(c, 480, height - 9, 240, 9, 0, brand.secondary)
}

// Only the illustration moves. Leave the text untouched between frames, including
// in the GIF, where disposal mode 1 retains the bottom of the first full frame.
export function paintCard(canvas, model, width) {
  const c = canvas.getContext('2d', { willReadFrequently: true })
  if (!c) throw new Error('Canvas unavailable')
  const plan = layout(c, model.card)
  const scale = width / WIDTH
  canvas.width = width
  canvas.height = Math.ceil(plan.height * scale)
  c.scale(scale, scale)
  c.fillStyle = '#fff'
  c.fillRect(0, 0, WIDTH, canvas.height / scale)
  details(c, model, plan)
  const frame = (phase) => heading(c, model, phase)
  frame(0)
  return frame
}

export async function posterFile(model) {
  const canvas = document.createElement('canvas')
  paintCard(canvas, model, 1080)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG unavailable')
  return new File([blob], model.card.file + '.png', { type: 'image/png' })
}

export async function animationFile(model, signal) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const canvas = document.createElement('canvas')
  const frame = paintCard(canvas, model, 576)
  const c = canvas.getContext('2d')
  const gif = GIFEncoder()
  const frames = 40
  let palette
  for (let i = 0; i < frames; i++) {
    if (signal.aborted) return null
    if (i) frame(i / frames)
    const h = i ? (ART_HEIGHT * canvas.width) / WIDTH : canvas.height
    const pixels = c.getImageData(0, 0, canvas.width, h).data
    if (!i) palette = quantize(pixels, 256)
    gif.writeFrame(applyPalette(pixels, palette), canvas.width, h, {
      palette: i ? undefined : palette,
      delay: LOOP_MS / frames,
      repeat: 0,
      dispose: 1,
    })
    // Yield between frames so typing, scrolling and closing still work on phones.
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  gif.finish()
  return new File([gif.bytes()], model.card.file + '.gif', { type: 'image/gif' })
}
