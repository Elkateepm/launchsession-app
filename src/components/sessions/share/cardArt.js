// A single loop, drawn at the same phase in the preview, poster and GIF.
// Coordinates are in a 720 × 360 illustration. The top 90px holds the organisation.
import { darken, lighten } from '../../../lib/brandColors'

const turn = Math.PI * 2
const ink = '#14253C'
const gold = '#FFD45A'
const white = '#FFFFFF'
const mint = '#65E4B6'

export function box(c, x, y, w, h, r, colour) {
  c.fillStyle = colour
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fill()
}
function oval(c, x, y, rx, ry, colour) {
  c.fillStyle = colour
  c.beginPath()
  c.ellipse(x, y, rx, ry, 0, 0, turn)
  c.fill()
}
function poly(c, points, colour) {
  c.beginPath()
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
  c.closePath()
  c.fillStyle = colour
  c.fill()
}
function stroke(c, path, colour, width) {
  c.strokeStyle = colour
  c.lineWidth = width
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.stroke(new Path2D(path))
}
function star(c, x, y, r, colour) {
  poly(
    c,
    [
      [x, y - r],
      [x + r * 0.24, y - r * 0.24],
      [x + r, y],
      [x + r * 0.24, y + r * 0.24],
      [x, y + r],
      [x - r * 0.24, y + r * 0.24],
      [x - r, y],
      [x - r * 0.24, y - r * 0.24],
    ],
    colour,
  )
}
function hills(c, brand, shift = 0) {
  oval(c, 90 + shift, 367, 380, 154, lighten(brand.primary, 0.28))
  oval(c, 640 + shift, 385, 390, 181, brand.primary)
  oval(c, 480 - shift, 436, 650, 172, '#229A79')
  oval(c, 10, 430, 540, 135, '#52C88D')
}

function football(c) {
  const point = (i, r) => [r * Math.sin((turn * i) / 5), -r * Math.cos((turn * i) / 5)]
  oval(c, 0, 0, 64, 64, white)
  c.beginPath()
  c.arc(0, 0, 64, 0, turn)
  c.clip()
  for (let i = 0; i < 5; i++) {
    const [x, y] = point(i, 23),
      [u, v] = point(i, 52)
    stroke(c, `M${x} ${y}L${u} ${v}`, '#70859D', 2)
    poly(c, [point(i, 44), point(i - 0.29, 56), point(i - 0.23, 78), point(i + 0.23, 78), point(i + 0.29, 56)], ink)
  }
  poly(
    c,
    [0, 1, 2, 3, 4].map((i) => point(i, 24)),
    ink,
  )
}
function sport(c, brand, phase, basket) {
  const a = phase * turn
  if (basket) {
    box(c, 0, 270, 720, 100, 0, '#E99453')
    for (let x = -50; x < 800; x += 68) stroke(c, `M${x} 270l-40 95`, '#D47B45', 2)
    stroke(c, 'M0 322H720M585 286V152', white, 6)
    box(c, 517, 102, 124, 84, 9, '#EEF7FF')
    box(c, 554, 134, 51, 39, 2, '#EE7344')
    box(c, 559, 139, 41, 29, 0, white)
    stroke(c, 'M539 171l17 49h47l17-49M550 177l44 42m15-42-44 42', white, 4)
    box(c, 529, 166, 101, 10, 5, '#FF5B38')
  } else {
    hills(c, brand)
    stroke(c, 'M0 318H720M442 276h198l49 42H422Z', '#C1F7CD', 3)
    for (let x = 470; x < 640; x += 15) stroke(c, `M${x} 176v98`, '#FFFFFF66', 2)
    for (let y = 183; y < 275; y += 13) stroke(c, `M462 ${y}h178`, '#FFFFFF66', 2)
    stroke(c, 'M462 277V169H640V277M640 169l36 108h-36', white, 7)
    stroke(c, 'M111 294v-97', white, 4)
    poly(
      c,
      [
        [113, 197],
        [165, 211],
        [113, 227],
      ],
      gold,
    )
  }
  const f = (phase * 2 + 0.5) % 1
  const height = 4 * f * (1 - f)
  const x = 304 + 58 * Math.sin(a)
  oval(c, x, 305, 66 - 24 * height, 9, '#10203540')
  c.save()
  c.translate(x, 241 - height * 72)
  c.rotate(a)
  if (basket) {
    oval(c, 0, 0, 64, 64, '#FF923D')
    c.beginPath()
    c.arc(0, 0, 64, 0, turn)
    c.clip()
    stroke(c, 'M-65 0H65M0 -65V65M-43 -50Q-6 0 -43 50M43 -50Q6 0 43 50', ink, 6)
  } else football(c)
  const shade = c.createLinearGradient(-35, -55, 42, 53)
  shade.addColorStop(0, '#FFFFFF22')
  shade.addColorStop(0.5, '#FFFFFF00')
  shade.addColorStop(1, '#11244955')
  oval(c, 0, 0, 64, 64, shade)
  c.restore()
}

function kitchen(c, a, brand) {
  box(c, 0, 275, 720, 90, 0, lighten(brand.primary, 0.72))
  for (let x = 0; x < 720; x += 64) {
    box(c, x, 275, 32, 32, 0, '#FFFFFF60')
    box(c, x + 32, 307, 32, 32, 0, '#FFFFFF60')
  }
  oval(c, 361, 310, 157, 13, '#14253C32')
  for (let i = 0; i < 3; i++) {
    const f = ((a / turn) * 2 + i / 3) % 1
    c.save()
    c.globalAlpha = Math.sin(f * Math.PI) * 0.7
    c.translate(315 + i * 45, 227 - f * 79)
    stroke(c, 'M0 0Q-18 -14 0 -28T0 -56', white, 6)
    c.restore()
  }
  // A spoon stirs while the ingredients bob above the pan.
  c.save()
  c.translate(400 + 17 * Math.sin(a * 2), 242)
  c.rotate(0.6 + 0.15 * Math.sin(a * 2))
  box(c, -8, -119, 16, 134, 8, '#E5A04E')
  oval(c, 0, -112, 18, 28, '#FFD182')
  c.restore()
  box(c, 214, 227, 292, 26, 12, ink)
  box(c, 250, 208, 220, 100, [9, 9, 52, 52], '#F45D46')
  box(c, 250, 208, 177, 93, [9, 9, 48, 48], '#FF8851')
  box(c, 241, 205, 238, 17, 8, gold)
  stroke(c, 'M274 239q0 38 26 41', '#FFE6B6', 8)
  c.save()
  c.translate(165, 199 + 14 * Math.sin(a))
  c.rotate(-0.45 + 0.13 * Math.cos(a))
  poly(
    c,
    [
      [-20, -25],
      [20, -25],
      [0, 45],
    ],
    '#FF9C30',
  )
  stroke(c, 'M0 -26v-30M0 -26l-21-19M0 -26l19-20', mint, 10)
  c.restore()
  const y = 205 + 15 * Math.cos(a)
  oval(c, 565, y, 32, 29, '#FF534E')
  stroke(c, `M565 ${y - 21}l-19 -8m19 8 19 -8m-19 8v-18`, mint, 7)
  for (let i = 0; i < 6; i++) oval(c, 225 + i * 53, 146 + 22 * Math.sin(a * 2 + i), 8, 8, i % 2 ? mint : gold)
}

function studio(c, a, music) {
  const colours = [gold, '#FF7864', mint, '#A99CFF', '#7ADAFF']
  if (music) {
    for (let i = 0; i < 27; i++) {
      const h = 15 + 70 * (0.5 + 0.5 * Math.sin(a * 4 + i * 1.7))
      box(c, 92 + i * 20, 306 - h, 11, h, 5, colours[i % 5])
    }
    for (let i = 0; i < 3; i++) {
      c.save()
      c.translate(202 + i * 148, 170 + 16 * Math.sin(a + i * 2))
      c.rotate(0.15 * Math.cos(a + i))
      stroke(c, 'M-26 25v-56l61-14v55M-26 -16l61-14', white, 11)
      oval(c, -39, 26, 19, 15, white)
      oval(c, 22, 12, 19, 15, white)
      c.restore()
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const y = 142 + i * 34
      const x = 415 + 62 * Math.sin(a + i * 0.65)
      stroke(c, `M196 ${y + 7}Q312 ${y - 16} ${x} ${y}`, colours[i], 30)
      oval(c, 130 + i * 9, y + 12 * Math.sin(a + i), 5 + i, 5 + i, colours[i])
    }
    c.save()
    c.translate(458 + 62 * Math.sin(a), 205 + 66 * Math.sin(2 * a))
    c.rotate(0.69 + 0.12 * Math.sin(a))
    box(c, -13, -152, 26, 119, 13, gold)
    box(c, -18, -54, 36, 34, 5, white)
    poly(
      c,
      [
        [-18, -20],
        [18, -20],
        [23, 16],
        [-24, 35],
      ],
      '#FF7864',
    )
    c.restore()
  }
}

function journey(c, brand, a) {
  hills(c, brand, 22 * Math.sin(a))
  box(c, 0, 278, 720, 82, 0, ink)
  for (let x = -120; x < 720; x += 120) box(c, x - (120 * a) / turn + 120, 315, 60, 5, 2, white)
  c.save()
  c.translate(360 + 34 * Math.sin(a), 215 + 3 * Math.sin(4 * a))
  box(c, -136, -77, 272, 145, [26, 42, 14, 14], gold)
  box(c, -136, 27, 272, 16, 0, '#F17A42')
  for (let i = 0; i < 4; i++) box(c, -119 + i * 63, -57, 54, 56, 8, '#31597B')
  box(c, 110, 44, 21, 12, 5, white)
  for (const x of [-83, 83]) {
    oval(c, x, 64, 28, 28, ink)
    oval(c, x, 64, 14, 14, white)
    stroke(c, `M${x} 64l${10 * Math.cos(4 * a)} ${10 * Math.sin(4 * a)}`, ink, 4)
  }
  c.restore()
}

export function drawScene(c, card, brand, phase) {
  const a = turn * phase
  const bg = c.createLinearGradient(0, 0, 720, 360)
  bg.addColorStop(0, darken(brand.base, 0.22))
  bg.addColorStop(1, brand.ink)
  box(c, 0, 0, 720, 360, 0, bg)
  oval(c, 365, 370, 310, 270, '#FFFFFF0A')
  oval(c, 365, 370, 225, 215, '#FFFFFF0B')
  if (['football', 'basketball'].includes(card.scene)) sport(c, brand, phase, card.scene === 'basketball')
  else if (card.scene === 'cooking') kitchen(c, a, brand)
  else if (card.scene === 'music' || card.scene === 'art') studio(c, a, card.scene === 'music')
  else if (card.scene === 'trip') journey(c, brand, a)
  else {
    c.save()
    c.translate(360, 210 + 9 * Math.sin(a))
    c.rotate(-0.08 + 0.07 * Math.sin(a))
    box(c, -98, -88, 196, 178, 20, white)
    box(c, -98, -88, 196, 52, [20, 20, 0, 0], gold)
    for (const x of [-54, 54]) box(c, x, -107, 15, 42, 7, ink)
    c.fillStyle = brand.base
    c.font = '900 96px Arial, sans-serif'
    c.textAlign = 'center'
    c.fillText(card.day, 0, 62)
    c.restore()
  }
  ;[
    [85, 145],
    [625, 116],
    [196, 102],
    [517, 116],
    [57, 228],
    [663, 196],
  ].forEach(([x, y], i) => {
    star(c, x, y + 5 * Math.sin(a + i), 8 + 5 * Math.sin(a * 2 + i), i % 2 ? white : gold)
  })
}
