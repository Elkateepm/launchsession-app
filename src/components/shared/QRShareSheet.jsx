import React, { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { QrCode } from 'lucide-react'
import { motion, useDragControls } from 'framer-motion'
import { useTerms } from '../../context/OrgContext'
import { useIsMobile } from '../../hooks/useIsMobile'
import { AUDIENCES, audienceCopy, audiencePalette, drawSignupPoster, loadLogoImage, orgBrand, posterFilename, signupUrls } from './signupQr'

// Loads the qrcodejs CDN script once and resolves when window.QRCode is ready.
let qrLoadPromise = null
export function loadQRLib() {
  if (window.QRCode) return Promise.resolve()
  if (qrLoadPromise) return qrLoadPromise
  qrLoadPromise = new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'
    script.onload = () => resolve()
    document.head.appendChild(script)
  })
  return qrLoadPromise
}

// Also used by the Share sheet for public report forms (incidents/ReportShareSheet).
export function QRCard({ icon, title, subtitle, url, primary, size = 220 }) {
  const qrRef = useRef(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadQRLib().then(() => {
      if (cancelled || !qrRef.current) return
      qrRef.current.innerHTML = ''
      // eslint-disable-next-line no-new
      new window.QRCode(qrRef.current, { text: url, width: size, height: size, colorDark: '#0f172a', colorLight: '#ffffff' })
      // qrcodejs draws a canvas and an <img> with no alt text, so a screen
      // reader announced nothing, or the image data. Name the image; the
      // canvas is the same picture again.
      qrRef.current.querySelectorAll('img').forEach(img => { img.alt = `QR code for ${title || url}` })
      qrRef.current.querySelectorAll('canvas').forEach(canvas => canvas.setAttribute('aria-hidden', 'true'))
    })
    return () => { cancelled = true }
  }, [url, title, size])

  const copyLink = () => {
    navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const share = () => {
    if (navigator.share) navigator.share({ title, url }).catch(() => {})
    else copyLink()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: `linear-gradient(135deg, ${primary}, var(--org-a85))`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 19, marginBottom: 10, boxShadow: `0 3px 10px -4px var(--org-a60)` }}>
        {icon}
      </div>
      <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', textAlign: 'center' }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'center', marginBottom: 16 }}>{subtitle}</div>
      <div ref={qrRef} style={{ padding: 12, background: 'var(--surface)', borderRadius: 14, border: '1px solid var(--border-soft)', marginBottom: 16 }} />
      <div style={{ display: 'flex', gap: 8, width: '100%', maxWidth: 260 }}>
        <button onClick={copyLink} style={{ flex: 1, minHeight: 44, padding: '10px 8px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
          {copied ? '✓ Copied' : 'Copy link'}
        </button>
        <button onClick={share} style={{ flex: 1, minHeight: 44, padding: '10px 8px', borderRadius: 10, border: 'none', background: primary, color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
          Share
        </button>
      </div>
    </div>
  )
}

// Renders one QR code at a fixed size. The canvas qrcodejs draws is kept
// reachable (via onCanvas) so the poster download can reuse the exact code
// on screen instead of generating a second one that could disagree.
function SignupQRCode({ url, alt, size = 232, onCanvas }) {
  const qrRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    loadQRLib().then(() => {
      if (cancelled || !qrRef.current) return
      qrRef.current.innerHTML = ''
      // eslint-disable-next-line no-new
      new window.QRCode(qrRef.current, { text: url, width: size, height: size, colorDark: '#0f172a', colorLight: '#ffffff' })
      qrRef.current.querySelectorAll('img').forEach(img => { img.alt = alt })
      const canvas = qrRef.current.querySelector('canvas')
      if (canvas) { canvas.setAttribute('aria-hidden', 'true'); onCanvas?.(canvas) }
    })
    return () => { cancelled = true }
  }, [url, alt, size]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={qrRef} style={{ width: size, height: size, margin: '0 auto' }} />
}

// Keep the sheet local to its trigger so the underlying register stays mounted.
export function SignupQrButton({ org, style, compact = false }) {
  const [openFor, setOpenFor] = useState(null)
  const trigger = useRef(null)
  if (!org?.slug) return null
  const open = openFor === org.slug
  const close = () => {
    setOpenFor(null)
    trigger.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <button ref={trigger} type="button" aria-label="Sign-up QR code" aria-haspopup="dialog" aria-expanded={open}
        title="Show the organisation’s sign-up QR code" onClick={() => setOpenFor(org.slug)}
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: 'inherit',
          fontWeight: 800, fontSize: 13, whiteSpace: 'nowrap', cursor: 'pointer', minHeight: 44, minWidth: 44,
          ...style, ...(compact ? { flexDirection: 'column', fontSize: 11, gap: 2, padding: '4px 6px' } : {}) }}>
        <QrCode size={compact ? 16 : 18} aria-hidden="true" /> Sign-up QR
      </button>
      {open && <QRShareSheet org={org} onClose={close} />}
    </>
  )
}

// Bottom sheet presenting the org's public sign-up QR codes (young-person
// registration, adult participant registration and volunteer application)
// one at a time — showing more than one risks a scanner picking up the
// wrong code. The audience is the colour: sky blue for registering a young
// person, violet for an adult participant, amber for volunteering, applied
// across the whole sheet so the code showing is recognisable from across a
// hall. The QR sits inside a poster card carrying the org's name, the
// audience banner, a plain-English headline and the web address, so a print
// or screenshot still says whose code it is and who it is for. Reused from
// Home, live registers, Volunteers and the dashboard action menu.
export default function QRShareSheet({ org, onClose, initial = 'child' }) {
  const isMobile = useIsMobile()
  const dragControls = useDragControls()
  const terms = useTerms()
  const brand = orgBrand(org)
  const [which, setWhich] = useState(AUDIENCES.includes(initial) ? initial : 'child')
  const [copied, setCopied] = useState(false)
  const [posterState, setPosterState] = useState('idle') // idle | making | done | failed
  const qrCanvasRef = useRef(null)
  const urls = signupUrls(window.location.origin, brand.slug)
  const url = urls[which]
  const copy = audienceCopy(which, brand.name, terms)
  const palette = audiencePalette(which)

  const pick = (key) => { setWhich(key); setCopied(false); setPosterState('idle'); qrCanvasRef.current = null }

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(url) } catch { /* clipboard can be unavailable; still show the state change attempt below */ }
    setCopied(true)
    setTimeout(() => setCopied(false), 2200)
  }

  const share = () => {
    if (navigator.share) navigator.share({ title: copy.shareTitle, url }).catch(() => {})
    else copyLink()
  }

  const downloadPoster = async () => {
    setPosterState('making')
    try {
      const logoImage = await loadLogoImage(brand.logo)
      const canvas = document.createElement('canvas')
      drawSignupPoster(canvas, { brand, copy, palette, url, qrCanvas: qrCanvasRef.current, logoImage })
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('poster render failed')
      const href = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = href
      a.download = posterFilename(brand.slug, which)
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(href), 4000)
      setPosterState('done')
      setTimeout(() => setPosterState('idle'), 3000)
    } catch {
      setPosterState('failed')
    }
  }

  const stepLabel = (n, text) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
      <span style={{ width: 22, height: 22, borderRadius: '50%', background: palette.base, color: palette.onBase, fontSize: 12, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{n}</span>
      <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{text}</span>
    </div>
  )

  return createPortal(
    <div onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 10700, display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }}>
      <motion.div
        role="dialog" aria-modal="true" aria-label="Sign-up QR code"
        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
        onClick={e => e.stopPropagation()}
        drag={isMobile ? 'y' : false}
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 400 }}
        dragElastic={{ top: 0.05, bottom: 0.6 }}
        onDragEnd={(e, info) => { if (info.offset.y > 90 || info.velocity.y > 500) onClose() }}
        initial={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.96 }}
        animate={isMobile ? { y: 0 } : { opacity: 1, scale: 1 }}
        transition={{ type: 'spring', damping: 30, stiffness: 300 }}
        style={{ background: 'var(--surface)', borderRadius: isMobile ? '24px 24px 0 0' : 22, width: '100%', maxWidth: isMobile ? '100%' : 440, maxHeight: isMobile ? '92vh' : '90vh', overflowY: 'auto', boxSizing: 'border-box', boxShadow: '0 32px 80px rgba(0,0,0,0.35)' }}
      >
        {isMobile && (
          <div onPointerDown={e => dragControls.start(e)} style={{ display: 'flex', justifyContent: 'center', paddingTop: 12, paddingBottom: 4, cursor: 'grab', touchAction: 'none' }}>
            <div style={{ width: 40, height: 4, borderRadius: 99, background: 'rgba(0,0,0,0.12)' }} />
          </div>
        )}

        {/* Branded header — the organisation's own identity frames the sheet */}
        <div style={{ background: `linear-gradient(135deg, ${brand.primary} 0%, ${brand.secondary} 100%)`, color: '#fff', padding: '18px 20px 16px', display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          {brand.logo
            ? <img src={brand.logo} alt="" style={{ width: 48, height: 48, borderRadius: 12, objectFit: 'contain', background: '#fff', padding: 5, boxSizing: 'border-box', flexShrink: 0 }} />
            : <div aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 12, background: 'rgba(255,255,255,0.18)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 900, flexShrink: 0 }}>{brand.initial}</div>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: '0.14em', textTransform: 'uppercase', opacity: 0.85 }}>{brand.name}</div>
            <div style={{ fontSize: 18, fontWeight: 900, marginTop: 1 }}>Sign-up QR code</div>
            <div style={{ fontSize: 12.5, opacity: 0.88, lineHeight: 1.4, marginTop: 2 }}>Show this to the person signing up — they scan it and register on their own phone.</div>
          </div>
          <button type="button" autoFocus onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, minWidth: 44, borderRadius: '50%', background: 'rgba(255,255,255,0.18)', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 17, flexShrink: 0 }}>×</button>
        </div>

        <div style={{ padding: isMobile ? '16px 12px 22px' : '18px 20px 22px' }}>
          {stepLabel(1, 'Who is signing up?')}
          <div role="group" aria-label="Choose who is signing up" style={{ display: 'flex', gap: isMobile ? 6 : 10, marginBottom: 20 }}>
            {AUDIENCES.map(key => {
              const c = audienceCopy(key, brand.name, terms)
              const p = audiencePalette(key)
              const selected = which === key
              return (
                <button key={key} onClick={() => pick(key)} aria-pressed={selected}
                  style={{ flex: 1, minWidth: 0, minHeight: 92, position: 'relative', textAlign: 'left', padding: isMobile ? '10px 7px' : '12px 10px 10px', overflowWrap: 'anywhere', borderRadius: 14, cursor: 'pointer', fontFamily: 'inherit', border: `2px solid ${selected ? p.base : 'var(--border)'}`, background: selected ? p.base : 'var(--surface)', color: selected ? p.onBase : 'var(--text)', transition: 'background 0.2s, border-color 0.2s' }}>
                  {selected && <span aria-hidden="true" style={{ float: 'right', marginLeft: 3, width: 16, height: 16, borderRadius: '50%', background: '#fff', color: p.base, fontSize: 11, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✓</span>}
                  <span style={{ display: 'block', fontSize: isMobile ? 13 : 13.5, fontWeight: 900, lineHeight: 1.25 }}>{c.cardTitle}</span>
                  <span style={{ display: 'block', fontSize: 11.5, lineHeight: 1.35, marginTop: 2, color: selected ? p.onBase : 'var(--text-faint)', opacity: selected ? 0.9 : 1 }}>{c.cardSub}</span>
                </button>
              )
            })}
          </div>

          {stepLabel(2, 'Show them this code')}

          {/* Poster card — identity inside the card so prints and screenshots
              still say whose code this is and who it is for. */}
          <div aria-live="polite" style={{ border: `3px solid ${palette.base}`, borderRadius: 18, overflow: 'hidden', marginBottom: 12, transition: 'border-color 0.2s' }}>
            <div style={{ background: palette.base, color: palette.onBase, padding: '10px 14px' }}>
              <span>
                <span style={{ display: 'block', fontSize: 10, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', opacity: 0.9 }}>{brand.name}</span>
                <span style={{ display: 'block', fontSize: 17, fontWeight: 900, letterSpacing: '0.02em', textTransform: 'uppercase' }}>{copy.banner}</span>
              </span>
            </div>
            <div style={{ padding: '16px 16px 12px', textAlign: 'center', background: '#fff' }}>
              <div style={{ fontSize: 20, fontWeight: 900, color: '#0f172a' }}>{copy.headline}</div>
              <div style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.45, margin: '4px auto 12px', maxWidth: 300 }}>{copy.subcopy}</div>
              <div style={{ display: 'inline-block', padding: 10, border: '1px solid #e2e8f0', borderRadius: 12 }}>
                <SignupQRCode url={url} alt={copy.qrAlt} onCanvas={c => { qrCanvasRef.current = c }} />
              </div>
              <div style={{ fontSize: 12, fontWeight: 700, color: palette.ink, marginTop: 10 }}>Point your phone camera at the code</div>
            </div>
            <div style={{ background: palette.soft, padding: '9px 14px', textAlign: 'center' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: palette.ink, wordBreak: 'break-all' }}>{url.replace(/^https?:\/\//, '')}</div>
              {brand.slogan && <div style={{ fontSize: 11, color: '#475569', marginTop: 1 }}>{brand.slogan}</div>}
            </div>
          </div>

          {/* Confirmation — reassures staff they are showing the right code */}
          <div style={{ display: 'flex', gap: 9, alignItems: 'flex-start', background: palette.soft, borderRadius: 12, padding: '10px 12px', marginBottom: 14 }}>
            <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: '50%', background: palette.base, color: palette.onBase, fontSize: 12, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>✓</span>
            <span style={{ fontSize: 12.5, lineHeight: 1.45, color: 'var(--text2)' }}>
              <strong>{copy.confirm}</strong> <span style={{ color: 'var(--text-faint)' }}>{copy.confirmNot}</span>
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button onClick={copyLink} style={{ flex: 1, minHeight: 44, padding: '10px 8px', borderRadius: 11, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              {copied ? '✓ Copied' : copy.copyLabel}
            </button>
            <button onClick={share} style={{ flex: 1, minHeight: 44, padding: '10px 8px', borderRadius: 11, border: 'none', background: palette.base, color: palette.onBase, fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              Share
            </button>
          </div>
          <button onClick={downloadPoster} disabled={posterState === 'making'}
            style={{ width: '100%', minHeight: 52, padding: '10px 12px', borderRadius: 11, border: 'none', background: 'var(--text)', color: 'var(--surface)', cursor: posterState === 'making' ? 'wait' : 'pointer', fontFamily: 'inherit' }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800 }}>
              {posterState === 'making' ? 'Making your poster…' : posterState === 'done' ? '✓ Poster downloaded' : 'Download printable poster'}
            </span>
            <span style={{ display: 'block', fontSize: 11, opacity: 0.75, marginTop: 1 }}>A4-ready PNG — banner, headline and link built in</span>
          </button>
          {posterState === 'failed' && (
            <div role="alert" style={{ fontSize: 12, color: 'var(--danger-text, #b91c1c)', marginTop: 8, textAlign: 'center' }}>
              The poster couldn't be made on this device — the code above still works to scan or screenshot.
            </div>
          )}
          <div style={{ textAlign: 'center', fontSize: 10.5, color: 'var(--text-faint)', marginTop: 14 }}>Powered by LaunchSession</div>
        </div>
      </motion.div>
    </div>,
    document.body
  )
}
