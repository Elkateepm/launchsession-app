import React, { useMemo, useState } from 'react'
import { displayTitle } from '../../lib/sessionForm'
import { sessionPhase } from '../../lib/sessionPhase'
import Icon from '../../lib/icons'
import { countdown } from '../../lib/shareSession'
import { AuroraHeader, CountdownChip, ShareKeyframes, rise, useConfetti, useNow, useReducedMotion } from '../share/shareVisuals'

// ─── SHARE TODAY CARD ────────────────────────────────────────────────────────
// The share dialog used to be a plain text box. It is now a friendly card
// written from today's real sessions — times, venues, who's leading, how
// many are expected, and whether a session is live — with the sharing to
// match: copy the message, send it on WhatsApp, save the card as an image,
// or open the existing report link & QR flow. Everything on the card comes
// from data the Home screen already holds; nothing new is fetched and no
// register link is invented (there is no /registers/today route).

const timeOf = s => (s.start_time || '').slice(0, 5)
const endOf = s => (s.end_time || '').slice(0, 5)
const whenOf = s => `${timeOf(s)}${endOf(s) ? `–${endOf(s)}` : ''}`

const longDate = iso => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '')
const shortDate = iso => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '')

const firstName = name => String(name || '').trim().split(/\s+/)[0] || ''

// "Led by Sarah", "Led by Sarah & Tom", "Led by Sarah + 2" — first names
// only, because this card is meant to be shared beyond the team.
export function staffLine(staff) {
  const names = (staff || []).map(p => firstName(p.name)).filter(Boolean)
  if (!names.length) return ''
  if (names.length === 1) return `Led by ${names[0]}`
  if (names.length === 2) return `Led by ${names[0]} & ${names[1]}`
  return `Led by ${names[0]} + ${names.length - 1}`
}

// What the numbers line says. A live session reports who's in; a booked
// session reports who's expected; a walk-in with no list says so plainly
// instead of claiming "0 expected".
// `booked` is the register count when the caller has it: sessions carry no
// child_ids column, so without it every session read as walk-ins.
export function numbersLine(session, signedIn, phase, booked) {
  if (phase === 'live') return signedIn > 0 ? `${signedIn} signed in so far` : 'On now'
  if (phase === 'completed') return signedIn > 0 ? `${signedIn} came along` : ''
  const expected = Number.isFinite(booked) ? booked : Array.isArray(session.child_ids) ? session.child_ids.length : 0
  if (expected > 0) return `${expected} expected`
  if (session.allow_walk_ins) return 'Walk-ins welcome'
  return ''
}

export function phaseChip(phase) {
  if (phase === 'live') return { label: 'Live now', bg: 'var(--ok-bg, #dcfce7)', color: 'var(--ok-text, #166534)', border: 'var(--ok-border, #86efac)' }
  if (phase === 'completed') return { label: 'Finished', bg: 'var(--surface2)', color: 'var(--text3)', border: 'var(--border)' }
  return { label: 'Upcoming', bg: 'var(--org-a10)', color: 'var(--org-ink)', border: 'var(--org-border)' }
}

// One row per shareable session, in start-time order. Cancelled and draft
// sessions are left out — sharing them as "on today" would mislead.
export function shareRows(sessions, sessionStaffList, signedInBySession, now = new Date(), bookedBySession = null) {
  return (sessions || [])
    .filter(s => s && !s.cancelled_at && s.status !== 'cancelled' && s.status !== 'draft')
    .slice()
    .sort((a, b) => String(a.start_time || '').localeCompare(String(b.start_time || '')))
    .map(s => ({
      session: s,
      staff: sessionStaffList?.[s.id] || [],
      signedIn: signedInBySession?.[s.id] || 0,
      booked: bookedBySession ? bookedBySession[s.id] || 0 : undefined,
      phase: sessionPhase(s, now),
    }))
}

export function buildShareMessage({ org, terms, today, rows, greeting, tone, showStaff, showNumbers, showVenues }) {
  const noun = (terms?.Sessions || 'Sessions').toLowerCase()
  const orgName = org?.name || ''
  if (tone === 'short') {
    const lines = rows.map(({ session: s }) => `• ${whenOf(s)} ${displayTitle(s)}${showVenues && s.location ? ` — ${s.location}` : ''}`)
    return `Hi everyone — today's ${noun} at ${orgName} (${shortDate(today)}):\n${lines.join('\n')}`
  }
  const blocks = rows.map(({ session: s, staff, signedIn, phase, booked }) => {
    const head = `• ${whenOf(s)} ${displayTitle(s)}${showVenues && s.location ? ` — ${s.location}` : ''}`
    const meta = [
      showStaff ? staffLine(staff) : '',
      showNumbers ? numbersLine(s, signedIn, phase, booked) : '',
    ].filter(Boolean).join(' · ')
    return meta ? `${head}\n  ${meta}` : head
  })
  const signOff = String(greeting || '').trim()
  return `Hi everyone — today's ${noun} at ${orgName} (${shortDate(today)}):\n${blocks.join('\n')}${signOff ? `\n\n${signOff}` : ''}`
}

// ─── Card image ──────────────────────────────────────────────────────────────
// Drawn with canvas 2D rather than screenshotting the DOM: no new
// dependency, and the image is exactly what the card says (org colour,
// greeting, toggles) at a size that posts well to WhatsApp and socials.

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim())
  if (!m) return { r: 37, g: 99, b: 235 }
  const n = parseInt(m[1], 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}
export const shade = (hex, f) => {
  const { r, g, b } = hexToRgb(hex)
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`
}
export const rgba = (hex, a) => {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r},${g},${b},${a})`
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width > maxWidth && line) { lines.push(line); line = w } else line = next
  }
  if (line) lines.push(line)
  return lines.length ? lines : ['']
}

export function drawShareCard(ctx, { org, today, rows, greeting, showStaff, showNumbers, showVenues }) {
  const W = 760
  const PAD = 36
  const primary = org?.primary_color || '#2563eb'
  const font = (weight, size) => `${weight} ${size}px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`

  // Measure first so the canvas is exactly tall enough.
  ctx.font = font(800, 30)
  const greetingLines = wrapText(ctx, greeting, W - PAD * 2)
  const headerH = 196 + greetingLines.length * 34
  const rowH = 118
  const H = headerH + rows.length * (rowH + 14) + 84

  // Background
  ctx.fillStyle = '#f4f6fb'
  ctx.fillRect(0, 0, W, H)

  // Header
  const grad = ctx.createLinearGradient(0, 0, W, headerH)
  grad.addColorStop(0, primary)
  grad.addColorStop(1, shade(primary, 0.62))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, headerH)
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  ctx.beginPath(); ctx.arc(W - 70, 40, 110, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.arc(W - 190, headerH - 10, 70, 0, Math.PI * 2); ctx.fill()

  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = font(700, 20)
  ctx.fillText(String(org?.name || '').toUpperCase(), PAD, 52)
  ctx.fillStyle = '#ffffff'
  ctx.font = font(900, 40)
  ctx.fillText(`Today at ${org?.name || ''}`, PAD, 100)
  ctx.font = font(600, 24)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fillText(longDate(today), PAD, 138)
  ctx.font = font(600, 26)
  greetingLines.forEach((line, i) => ctx.fillText(line, PAD, 182 + i * 34))

  // Sessions
  let y = headerH + 20
  for (const { session: s, staff, signedIn, phase, booked } of rows) {
    ctx.fillStyle = '#ffffff'
    roundRect(ctx, PAD, y, W - PAD * 2, rowH, 18)
    ctx.fill()
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Time pill
    ctx.font = font(800, 21)
    const pillText = whenOf(s)
    const pillW = ctx.measureText(pillText).width + 28
    ctx.fillStyle = rgba(primary, 0.12)
    roundRect(ctx, PAD + 18, y + 16, pillW, 36, 18)
    ctx.fill()
    ctx.fillStyle = shade(primary, 0.8)
    ctx.fillText(pillText, PAD + 32, y + 41)

    // Status chip
    const chip = phaseChip(phase)
    ctx.font = font(800, 18)
    const chipW = ctx.measureText(chip.label).width + 26
    ctx.fillStyle = phase === 'live' ? '#dcfce7' : phase === 'completed' ? '#eef2f7' : rgba(primary, 0.12)
    roundRect(ctx, W - PAD - 18 - chipW, y + 17, chipW, 34, 17)
    ctx.fill()
    ctx.fillStyle = phase === 'live' ? '#166534' : phase === 'completed' ? '#64748b' : shade(primary, 0.8)
    ctx.fillText(chip.label, W - PAD - 18 - chipW + 13, y + 40)

    ctx.fillStyle = '#0f172a'
    ctx.font = font(800, 27)
    const titleLines = wrapText(ctx, displayTitle(s), W - PAD * 2 - 36)
    ctx.fillText(titleLines[0], PAD + 18, y + 84)

    const meta = [
      showVenues && s.location ? s.location : '',
      showStaff ? staffLine(staff) : '',
      showNumbers ? numbersLine(s, signedIn, phase, booked) : '',
    ].filter(Boolean).join('  ·  ')
    if (meta) {
      ctx.fillStyle = '#64748b'
      ctx.font = font(600, 20)
      ctx.fillText(wrapText(ctx, meta, W - PAD * 2 - 36)[0], PAD + 18, y + 108)
    }
    y += rowH + 14
  }

  ctx.fillStyle = '#94a3b8'
  ctx.font = font(600, 19)
  ctx.fillText(`Shared from LaunchSession · ${shortDate(today)}`, PAD, H - 30)
  return { width: W, height: H }
}

// Any card drawer -> a PNG blob. Shared with the Share session card.
export async function cardBlob(draw, model) {
  const probe = document.createElement('canvas').getContext('2d')
  if (!probe) throw new Error('no canvas')
  // First pass on a scratch canvas to learn the height, then draw for real.
  const scratch = document.createElement('canvas')
  scratch.width = 760; scratch.height = 4000
  const { height } = draw(scratch.getContext('2d'), model)
  const canvas = document.createElement('canvas')
  const scale = 2
  canvas.width = 760 * scale
  canvas.height = height * scale
  const ctx = canvas.getContext('2d')
  ctx.scale(scale, scale)
  draw(ctx, model)
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('no blob')
  return blob
}

export const slug = v => String(v || 'launchsession').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

async function downloadCardImage(model) {
  downloadBlob(await cardBlob(drawShareCard, model), `today-at-${slug(model.org?.name)}.png`)
}

// ─── Dialog content ──────────────────────────────────────────────────────────

const toggleRow = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 44, padding: '4px 2px' }
const toggleLabel = { fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }

export function Toggle({ label, checked, onChange }) {
  return (
    <div style={toggleRow}>
      <span style={toggleLabel}>{label}</span>
      <button
        type="button" role="switch" aria-checked={checked} aria-label={label}
        onClick={() => onChange(!checked)}
        style={{
          width: 52, height: 32, borderRadius: 99, border: 'none', cursor: 'pointer', flexShrink: 0,
          background: checked ? 'var(--org-primary)' : 'var(--border)', position: 'relative', transition: 'background 0.15s',
        }}
      >
        <span style={{
          position: 'absolute', top: 3, left: checked ? 23 : 3, width: 26, height: 26, borderRadius: '50%',
          background: '#fff', boxShadow: '0 1px 4px rgba(0,0,0,0.25)', transition: 'left 0.15s',
        }} />
      </button>
    </div>
  )
}

export default function ShareTodayCard({ org, terms, today, sessions, sessionStaffList, signedInBySession, bookedBySession, onReportShare, isMobile, highlightId }) {
  const reduced = useReducedMotion()
  const now = useNow()
  const { burst, layer } = useConfetti(org, reduced)
  const [greeting, setGreeting] = useState("Here's what's on today — see you there!")
  const [showStaff, setShowStaff] = useState(true)
  const [showNumbers, setShowNumbers] = useState(true)
  const [showVenues, setShowVenues] = useState(true)
  const [tone, setTone] = useState('friendly')
  const [copied, setCopied] = useState(false)
  const [imageError, setImageError] = useState(false)
  const [showText, setShowText] = useState(false)

  const rows = useMemo(
    () => shareRows(sessions, sessionStaffList, signedInBySession, undefined, bookedBySession),
    [sessions, sessionStaffList, signedInBySession, bookedBySession],
  )
  const model = { org, today, rows, greeting, showStaff, showNumbers, showVenues }
  const message = useMemo(
    () => buildShareMessage({ org, terms, today, rows, greeting, tone, showStaff, showNumbers, showVenues }),
    [org, terms, today, rows, greeting, tone, showStaff, showNumbers, showVenues],
  )

  const copyMessage = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); burst(); setTimeout(() => setCopied(false), 2000) }
    catch (e) { window.prompt('Copy this message:', message) }
  }

  const nativeShare = async () => {
    try { await navigator.share({ title: `Today at ${org?.name || ''}`, text: message }); burst() }
    catch (e) { /* user cancelled the share sheet */ }
  }

  const saveImage = async () => {
    setImageError(false)
    try { await downloadCardImage(model); burst() } catch (e) { setImageError(true) }
  }

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(message)}`

  const actionBtn = {
    minHeight: 48, borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', boxSizing: 'border-box',
  }

  return (
    <div>
      {/* The card */}
      <ShareKeyframes />
      <div style={{ position: 'relative', perspective: 900, margin: '10px 0 14px' }}>
      {layer}
      <div style={{ borderRadius: 20, overflow: 'hidden', border: '1px solid var(--border)', boxShadow: '0 16px 36px rgba(15,23,42,0.12)', minWidth: 0, ...(reduced ? {} : { animation: 'lsShareRise .6s cubic-bezier(.2,.8,.2,1) both' }) }}>
        <AuroraHeader org={org} reduced={reduced} compact>
          <div style={{ fontSize: 11.5, fontWeight: 850, letterSpacing: 1.2, textTransform: 'uppercase', opacity: 0.85 }}>{org?.name}</div>
          <div style={{ fontSize: 21, fontWeight: 900, lineHeight: 1.2, marginTop: 3 }}>Today at {org?.name}</div>
          <div style={{ fontSize: 13.5, fontWeight: 650, opacity: 0.92, marginTop: 2 }}>{longDate(today)}</div>
          {greeting.trim() && <div style={{ fontSize: 14, fontWeight: 650, marginTop: 10, lineHeight: 1.45 }}>{greeting}</div>}
        </AuroraHeader>

        <div style={{ background: 'var(--surface2)', padding: 12, display: 'grid', gap: 10 }}>
          {rows.map(({ session: s, staff, signedIn, phase, booked }, i) => {
            const meta = [
              showVenues && s.location ? { icon: 'location', text: s.location } : null,
              showStaff && staffLine(staff) ? { icon: 'team', text: staffLine(staff) } : null,
              showNumbers && numbersLine(s, signedIn, phase, booked) ? { icon: 'children', text: numbersLine(s, signedIn, phase, booked) } : null,
            ].filter(Boolean)
            const focus = highlightId && s.id === highlightId
            return (
              <div key={s.id} aria-current={focus ? 'true' : undefined} style={{ background: 'var(--surface)', border: focus ? '2px solid var(--org-primary)' : '1px solid var(--border)', boxShadow: focus ? '0 6px 18px var(--org-a10)' : 'none', borderRadius: 14, padding: '12px 14px', minWidth: 0, ...rise(reduced, i) }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12.5, fontWeight: 850, color: 'var(--org-ink)', background: 'var(--org-a10)', borderRadius: 99, padding: '4px 11px', whiteSpace: 'nowrap' }}>{whenOf(s)}</span>
                  <CountdownChip countdown={countdown(s, now)} reduced={reduced} size="sm" />
                </div>
                <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)', lineHeight: 1.3, marginTop: 8 }}>{displayTitle(s)}</div>
                {meta.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 5 }}>
                    {meta.map(m => (
                      <span key={m.icon} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 650, color: 'var(--text3)' }}>
                        <Icon name={m.icon} size={14} /> {m.text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
          <div style={{ fontSize: 11.5, color: 'var(--text3)', textAlign: 'center', padding: '2px 0 4px' }}>
            Shared from LaunchSession · {shortDate(today)}
          </div>
        </div>
      </div>
      </div>

      {/* Make it yours */}
      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', marginBottom: 5 }} htmlFor="share-greeting">Friendly line</label>
      <input
        id="share-greeting" type="text" value={greeting} maxLength={90}
        onChange={e => setGreeting(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', minHeight: 46, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, padding: '10px 12px', fontFamily: 'inherit', marginBottom: 8 }}
      />
      <Toggle label="Staff names" checked={showStaff} onChange={setShowStaff} />
      <Toggle label="Expected numbers" checked={showNumbers} onChange={setShowNumbers} />
      <Toggle label="Venues" checked={showVenues} onChange={setShowVenues} />

      <div style={{ display: 'flex', gap: 8, margin: '10px 0 14px' }} role="group" aria-label="Message style">
        {[['friendly', 'Friendly'], ['short', 'Short']].map(([value, label]) => (
          <button
            key={value} type="button" aria-pressed={tone === value} onClick={() => setTone(value)}
            style={{
              flex: 1, minHeight: 44, borderRadius: 12, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800,
              border: tone === value ? '2px solid var(--org-primary)' : '1.5px solid var(--border)',
              background: tone === value ? 'var(--org-a10)' : 'var(--surface)', color: tone === value ? 'var(--org-ink)' : 'var(--text2)',
            }}
          >{label}</button>
        ))}
      </div>

      {/* Sharing */}
      {canNativeShare && (
        <button type="button" onClick={nativeShare} style={{ ...actionBtn, width: '100%', border: 'none', background: 'var(--org-primary)', color: 'var(--org-on-primary, #fff)', marginBottom: 8 }}>
          <Icon name="messaging" size={17} /> Share…
        </button>
      )}
      <button
        type="button" onClick={copyMessage}
        style={{ ...actionBtn, width: '100%', border: canNativeShare ? '1.5px solid var(--border)' : 'none', background: canNativeShare ? 'var(--surface)' : 'var(--org-primary)', color: canNativeShare ? 'var(--text2)' : 'var(--org-on-primary, #fff)', marginBottom: 8 }}
      >
        {copied ? 'Copied ✓' : 'Copy message'}
      </button>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" style={{ ...actionBtn, flex: 1, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>
          <Icon name="messaging" size={17} /> WhatsApp
        </a>
        <button type="button" onClick={saveImage} style={{ ...actionBtn, flex: 1, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>
          <Icon name="export" size={17} /> Save card image
        </button>
      </div>
      {imageError && (
        <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '8px 11px', marginBottom: 8 }}>
          Couldn't create the image here — copy the message instead.
        </div>
      )}
      {onReportShare && <button type="button" onClick={onReportShare} style={{ ...actionBtn, width: '100%', border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontWeight: 700 }}>
        Report link &amp; QR code
      </button>}

      <button
        type="button" onClick={() => setShowText(v => !v)} aria-expanded={showText}
        style={{ width: '100%', minHeight: 44, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 750, color: 'var(--org-ink)', marginTop: 6 }}
      >
        {showText ? 'Hide message text' : 'Preview message text'}
      </button>
      {showText && (
        <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', margin: '0 0 4px' }}>{message}</pre>
      )}
    </div>
  )
}
