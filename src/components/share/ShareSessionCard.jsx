import React, { useMemo, useState } from 'react'
import { displayTitle } from '../../lib/sessionForm'
import Icon from '../../lib/icons'
import { orgBrand } from '../shared/OrgPageHero'
import { Toggle, cardBlob, downloadBlob, rgba, roundRect, shade, slug, wrapText } from '../hub/ShareTodayCard'
import { buildSessionMessage, countdown, defaultGreeting, expectedLine, leadLine, longDay, shortDay, whenOf } from '../../lib/shareSession'
import { AuroraHeader, CountdownChip, ShareKeyframes, rise, useConfetti, useNow, useReducedMotion } from './shareVisuals'

// ─── SHARE SESSION CARD ──────────────────────────────────────────────────────
// One session as a ticket: the brand header with its countdown, a torn
// perforation, then the stub with the date, time, venue, who's leading and
// how many are coming. Underneath, the same controls and sharing as Share
// today (friendly line, toggles, tone; Share…, Copy, WhatsApp, Save image),
// so both cards feel like one feature. Everything comes from the session row
// and the people already loaded on the Sessions page; nothing is fetched.

const MONTH = iso => (iso ? new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)).toUpperCase() : '')
const DAY = iso => (iso ? String(+iso.slice(8, 10)) : '–')
const WEEKDAY = iso => (iso ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`)).toUpperCase() : '')

/** The card image: a 760px-wide ticket drawn with canvas 2D. */
export function drawSessionCard(ctx, { org, session, staffNames, expected, terms, greeting, showStaff, showNumbers, showVenue, countdownLabel }) {
  const W = 760, PAD = 36
  const brand = orgBrand(org)
  const font = (weight, size) => `${weight} ${size}px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`

  ctx.font = font(900, 42)
  const titleLines = wrapText(ctx, displayTitle(session), W - PAD * 2).slice(0, 3)
  ctx.font = font(600, 25)
  const greetingLines = greeting ? wrapText(ctx, greeting, W - PAD * 2).slice(0, 3) : []
  const headerH = 150 + titleLines.length * 48 + greetingLines.length * 33 + (greetingLines.length ? 14 : 0)
  const meta = [
    showVenue && session.location ? `📍 ${session.location}` : '',
    showStaff ? leadLine(staffNames) : '',
    showNumbers ? expectedLine(session, expected, terms) : '',
    session.meeting_point ? `Meet at ${session.meeting_point}` : '',
  ].filter(Boolean)
  const stubH = Math.max(150, 100 + meta.length * 36)
  const H = headerH + stubH + 70

  ctx.fillStyle = '#f4f6fb'
  ctx.fillRect(0, 0, W, H)

  // Header
  const grad = ctx.createLinearGradient(0, 0, W, headerH)
  grad.addColorStop(0, brand.base)
  grad.addColorStop(1, shade(brand.base, 0.55))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, W, headerH)
  // The glows stay inside the header.
  ctx.save()
  ctx.beginPath(); ctx.rect(0, 0, W, headerH); ctx.clip()
  ctx.fillStyle = rgba(brand.secondary, 0.35)
  ctx.beginPath(); ctx.arc(W - 60, 20, 150, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = rgba(brand.primary, 0.3)
  ctx.beginPath(); ctx.arc(40, headerH + 10, 110, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
  ctx.fillStyle = 'rgba(255,255,255,0.85)'
  ctx.font = font(800, 20)
  ctx.fillText(String(org?.name || '').toUpperCase(), PAD, 50)

  // Countdown pill
  if (countdownLabel) {
    ctx.font = font(800, 20)
    const w = ctx.measureText(countdownLabel).width + 30
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    roundRect(ctx, W - PAD - w, 24, w, 38, 19); ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(countdownLabel, W - PAD - w + 15, 50)
  }

  ctx.fillStyle = '#ffffff'
  ctx.font = font(900, 42)
  titleLines.forEach((l, i) => ctx.fillText(l, PAD, 110 + i * 48))
  let y = 110 + titleLines.length * 48
  ctx.font = font(650, 25)
  ctx.fillStyle = 'rgba(255,255,255,0.92)'
  ctx.fillText([longDay(session.session_date), whenOf(session)].filter(Boolean).join(' · '), PAD, y)
  y += 14
  ctx.font = font(600, 25)
  greetingLines.forEach((l, i) => ctx.fillText(l, PAD, y + 34 + i * 33))

  // Stripe
  const stripe = ctx.createLinearGradient(0, 0, W, 0)
  stripe.addColorStop(0, brand.primary); stripe.addColorStop(0.5, brand.secondary); stripe.addColorStop(1, brand.accent)
  ctx.fillStyle = stripe
  ctx.fillRect(0, headerH - 6, W, 6)

  // Stub
  const top = headerH + 22
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, PAD - 12, top, W - (PAD - 12) * 2, stubH, 22); ctx.fill()
  ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 1.5; ctx.stroke()
  // Perforation
  ctx.setLineDash([8, 8]); ctx.strokeStyle = '#cbd5e1'
  ctx.beginPath(); ctx.moveTo(PAD + 120, top + 20); ctx.lineTo(PAD + 120, top + stubH - 20); ctx.stroke()
  ctx.setLineDash([])
  // Date tile
  ctx.fillStyle = rgba(brand.primary, 0.12)
  roundRect(ctx, PAD + 8, top + 22, 92, 110, 16); ctx.fill()
  ctx.textAlign = 'center'
  ctx.fillStyle = shade(brand.ink, 0.9)
  ctx.font = font(800, 18); ctx.fillText(WEEKDAY(session.session_date), PAD + 54, top + 52)
  ctx.font = font(900, 44); ctx.fillText(DAY(session.session_date), PAD + 54, top + 98)
  ctx.font = font(800, 18); ctx.fillText(MONTH(session.session_date), PAD + 54, top + 122)
  ctx.textAlign = 'left'
  // Details
  const x = PAD + 144
  ctx.fillStyle = '#0f172a'
  ctx.font = font(900, 34)
  ctx.fillText(whenOf(session) || 'Time to be confirmed', x, top + 62)
  ctx.font = font(600, 22)
  ctx.fillStyle = '#475569'
  meta.forEach((m, i) => ctx.fillText(wrapText(ctx, m, W - x - PAD - 10)[0], x, top + 104 + i * 36))

  ctx.fillStyle = '#94a3b8'
  ctx.font = font(600, 19)
  ctx.fillText(`Shared from LaunchSession · ${shortDay(session.session_date)}`, PAD, H - 28)
  return { width: W, height: H }
}

const actionBtn = {
  minHeight: 48, borderRadius: 12, fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', boxSizing: 'border-box',
}
const quietBtn = { ...actionBtn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }

function Notch({ side }) {
  return <span aria-hidden="true" style={{ position: 'absolute', top: -11, [side]: -11, width: 22, height: 22, borderRadius: '50%', background: 'var(--surface)', border: '1px solid var(--border)' }} />
}

export default function ShareSessionCard({ org, terms, session, staffNames = [], expected = 0, isMobile }) {
  const reduced = useReducedMotion()
  const now = useNow()
  const { burst, layer } = useConfetti(org, reduced)
  const [greeting, setGreeting] = useState(() => defaultGreeting(session))
  const [showStaff, setShowStaff] = useState(true)
  const [showNumbers, setShowNumbers] = useState(true)
  const [showVenue, setShowVenue] = useState(true)
  const [tone, setTone] = useState('friendly')
  const [copied, setCopied] = useState(false)
  const [imageError, setImageError] = useState(false)
  const [showText, setShowText] = useState(false)

  const cd = countdown(session, now)
  const message = useMemo(
    () => buildSessionMessage({ org, terms, session, staffNames, expected, greeting, tone, showStaff, showNumbers, showVenue, now }),
    [org, terms, session, staffNames, expected, greeting, tone, showStaff, showNumbers, showVenue, now],
  )
  const model = { org, session, staffNames, expected, terms, greeting: greeting.trim(), showStaff, showNumbers, showVenue, countdownLabel: cd.label }
  const fileName = `${slug(displayTitle(session))}-${session.session_date || 'date'}.png`

  const copyMessage = async () => {
    try { await navigator.clipboard.writeText(message); setCopied(true); burst(); setTimeout(() => setCopied(false), 2000) }
    catch (e) { window.prompt('Copy this message:', message) }
  }

  // The share sheet takes the card image too where the phone allows it, so
  // it lands in WhatsApp or Instagram as a picture with the words under it.
  const nativeShare = async () => {
    let files
    try {
      const blob = await cardBlob(drawSessionCard, model)
      const file = new File([blob], fileName, { type: 'image/png' })
      if (navigator.canShare && navigator.canShare({ files: [file] })) files = [file]
    } catch (e) { /* no canvas: share the words alone */ }
    try { await navigator.share({ title: displayTitle(session), text: message, ...(files ? { files } : {}) }); burst() }
    catch (e) { /* cancelled */ }
  }

  const saveImage = async () => {
    setImageError(false)
    try { downloadBlob(await cardBlob(drawSessionCard, model), fileName); burst() } catch (e) { setImageError(true) }
  }

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(message)}`
  const lead = showStaff ? leadLine(staffNames) : ''
  const numbers = showNumbers ? expectedLine(session, expected, terms) : ''
  const extras = [
    session.meeting_point ? { icon: '📌', text: `Meet at ${session.meeting_point}` } : null,
    session.packed_lunch ? { icon: '🥪', text: 'Packed lunch' } : null,
  ].filter(Boolean)

  return (
    <div>
      <ShareKeyframes />
      <div style={{ position: 'relative', perspective: 900, margin: '4px 0 16px' }}>
        {layer}
        <div data-share-card="" style={{ borderRadius: 22, border: '1px solid var(--border)', background: 'var(--surface)', boxShadow: '0 18px 40px rgba(15,23,42,0.14)', minWidth: 0, overflow: 'hidden', ...(reduced ? {} : { animation: 'lsShareRise .65s cubic-bezier(.2,.8,.2,1) both' }) }}>
          <AuroraHeader org={org} reduced={reduced}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11.5, fontWeight: 850, letterSpacing: 1.2, textTransform: 'uppercase', opacity: 0.88 }}>{org?.name}</span>
              <span style={{ background: '#fff', borderRadius: 99 }}><CountdownChip countdown={cd} reduced={reduced} size="sm" /></span>
            </div>
            <div style={{ fontSize: isMobile ? 23 : 26, fontWeight: 900, lineHeight: 1.15, marginTop: 10, letterSpacing: '-.3px', overflowWrap: 'anywhere', ...rise(reduced, 0) }}>{displayTitle(session)}</div>
            <div style={{ fontSize: 14, fontWeight: 650, opacity: 0.92, marginTop: 4, ...rise(reduced, 1) }}>{[longDay(session.session_date) || 'Date to be confirmed', whenOf(session)].filter(Boolean).join(' · ')}</div>
            {greeting.trim() && <div style={{ fontSize: 14.5, fontWeight: 650, marginTop: 12, lineHeight: 1.45, ...rise(reduced, 2) }}>{greeting}</div>}
          </AuroraHeader>

          {/* The torn edge between header and stub */}
          <div style={{ position: 'relative', height: 0, borderTop: '2px dashed var(--border)', margin: '0 16px' }}>
            <Notch side="left" /><Notch side="right" />
          </div>

          <div style={{ display: 'flex', gap: 14, padding: '18px 16px 14px', alignItems: 'stretch' }}>
            <div style={{ width: 70, flexShrink: 0, borderRadius: 16, background: 'var(--org-a10)', border: '1px solid var(--org-a20)', color: 'var(--org-ink)', textAlign: 'center', padding: '9px 0', boxSizing: 'border-box', ...rise(reduced, 2) }}>
              <div style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: 1 }}>{WEEKDAY(session.session_date)}</div>
              <div style={{ fontSize: 30, fontWeight: 900, lineHeight: 1.05, color: 'var(--text)' }}>{DAY(session.session_date)}</div>
              <div style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: 1 }}>{MONTH(session.session_date)}</div>
            </div>
            <div style={{ flex: 1, minWidth: 0, borderLeft: '2px dashed var(--border)', paddingLeft: 14, display: 'grid', gap: 5, alignContent: 'start' }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text)', ...rise(reduced, 3) }}>{whenOf(session) || 'Time to be confirmed'}</div>
              {[
                showVenue && session.location ? { icon: 'location', text: session.location } : null,
                lead ? { icon: 'team', text: lead } : null,
                numbers ? { icon: 'children', text: numbers } : null,
              ].filter(Boolean).map((m, i) => (
                <span key={m.icon} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 650, color: 'var(--text2)', overflowWrap: 'anywhere', ...rise(reduced, 4 + i) }}>
                  <Icon name={m.icon} size={14} /> {m.text}
                </span>
              ))}
              {extras.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {extras.map(e => <span key={e.text} style={{ fontSize: 12, fontWeight: 750, color: 'var(--org-ink)', background: 'var(--org-a10)', borderRadius: 99, padding: '4px 10px' }}>{e.icon} {e.text}</span>)}
                </div>
              )}
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', textAlign: 'center', padding: '0 0 12px' }}>Shared from LaunchSession · {shortDay(session.session_date)}</div>
        </div>
      </div>

      <label style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', marginBottom: 5 }} htmlFor="share-session-greeting">Friendly line</label>
      <input
        id="share-session-greeting" type="text" value={greeting} maxLength={90}
        onChange={e => setGreeting(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', minHeight: 46, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16, padding: '10px 12px', fontFamily: 'inherit', marginBottom: 8 }}
      />
      <Toggle label="Who's leading" checked={showStaff} onChange={setShowStaff} />
      <Toggle label="Expected numbers" checked={showNumbers} onChange={setShowNumbers} />
      <Toggle label="Venue" checked={showVenue} onChange={setShowVenue} />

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

      {canNativeShare && (
        <button type="button" onClick={nativeShare} style={{ ...actionBtn, width: '100%', border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', marginBottom: 8 }}>
          <Icon name="messaging" size={17} /> Share card…
        </button>
      )}
      <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" onClick={() => burst()}
          style={{ ...actionBtn, flex: 1, border: 'none', background: '#25D366', color: '#073b1d' }}>
          <Icon name="messaging" size={17} /> WhatsApp
        </a>
        <button type="button" onClick={copyMessage} style={{ ...quietBtn, flex: 1 }}>
          {copied ? 'Copied ✓' : 'Copy message'}
        </button>
      </div>
      <button type="button" onClick={saveImage} style={{ ...quietBtn, width: '100%', marginBottom: 8 }}>
        <Icon name="export" size={17} /> Save card image
      </button>
      {imageError && (
        <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '8px 11px', marginBottom: 8 }}>
          Couldn't create the image here — copy the message instead.
        </div>
      )}
      <button
        type="button" onClick={() => setShowText(v => !v)} aria-expanded={showText}
        style={{ width: '100%', minHeight: 44, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 750, color: 'var(--org-ink)', marginTop: 2 }}
      >
        {showText ? 'Hide message text' : 'Preview message text'}
      </button>
      {showText && (
        <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 12, padding: '12px 14px', margin: '0 0 4px' }}>{message}</pre>
      )}
    </div>
  )
}
