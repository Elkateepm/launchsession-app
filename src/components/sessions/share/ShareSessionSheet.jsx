import React, { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Copy, Download, MessageCircle, Pause, Play, Share2 } from 'lucide-react'
import { useTerms } from '../../../context/OrgContext'
import { useIsMobile } from '../../../hooks/useIsMobile'
import { orgBrand } from '../../shared/OrgPageHero'
import SessionSheet, { flowButton, flowInput } from '../SessionSheet'
import { initialOptions, scenes, sessionCard } from './sessionCard'
import { animationFile, LOOP_MS, paintCard, posterFile } from './cardCanvas'
import { sendToWhatsApp, whatsappLink, whatsappRoute } from './whatsappSend'

const button = {
  ...flowButton,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  fontFamily: 'inherit',
}
const label = { display: 'grid', gap: 6, fontSize: 13, fontWeight: 750 }
const hint = { color: 'var(--text3)', fontSize: 13, lineHeight: 1.5 }
// WhatsApp's own green, dark enough for white text.
const whatsappButton = { ...button, flex: 1, color: '#fff', background: '#0B7A5A', borderColor: '#0B7A5A' }
const active = { background: 'var(--org-a10)', color: 'var(--org-ink)', borderColor: 'var(--org-ink)' }

function useLogo(url) {
  const [loaded, setLoaded] = useState(null)
  useEffect(() => {
    if (!url) return
    const image = new Image()
    // Only use images that the browser permits in downloadable canvases.
    image.crossOrigin = 'anonymous'
    image.onload = () => setLoaded({ url, image })
    image.src = url
    return () => {
      image.onload = null
    }
  }, [url])
  return loaded?.url === url ? loaded?.image : null
}

function Preview({ model, animated }) {
  const canvas = useRef(null)
  const phase = useRef(0)
  const [playing, setPlaying] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let frame
    try {
      const draw = paintCard(canvas.current, model, 720)
      setFailed(false)
      if (!animated) return
      draw(phase.current)
      if (!playing) return
      const start = performance.now() - phase.current * LOOP_MS
      let last = -Infinity
      const tick = (now) => {
        if (now - last >= 1000 / 30) {
          phase.current = (Math.max(0, now - start) % LOOP_MS) / LOOP_MS
          draw(phase.current)
          last = now
        }
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    } catch {
      setFailed(true)
    }
    return () => cancelAnimationFrame(frame)
  }, [model, animated, playing])
  return (
    <div style={{ display: 'grid', justifyItems: 'center', gap: 10 }}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={model.card.message}
        hidden={failed}
        style={{
          width: '100%',
          maxWidth: 390,
          height: 'auto',
          borderRadius: 19,
          boxShadow: '0 12px 32px -12px #0F172A55',
        }}
      />
      {failed && <p style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{model.card.message}</p>}
      {animated && !failed && (
        <button
          type="button"
          style={{ ...button, background: 'transparent', border: 0 }}
          onClick={() => setPlaying((v) => !v)}
        >
          {playing ? <Pause size={15} /> : <Play size={15} />}
          {playing ? 'Pause preview' : 'Play preview'}
        </button>
      )}
    </div>
  )
}

// Prepare a file before the user taps Share. Mobile browsers require the share
// sheet to open during the tap, and a previous edit must never be sent instead.
function useExport(model, format) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(async () => {
      try {
        const file = format === 'gif' ? await animationFile(model, signal) : await posterFile(model)
        if (!signal.aborted) setResult({ model, format, file })
      } catch {
        if (!signal.aborted) setResult({ model, format, failed: true })
      }
    }, 300)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [model, format])
  return result?.model === model && result.format === format ? result : {}
}

function download(file) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.download = file.name
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export default function ShareSessionSheet({ org, session, phase, onClose }) {
  const terms = useTerms()
  const mobile = useIsMobile(800)
  const preview = useRef(null)
  const [options, setOptions] = useState(() => initialOptions(session, phase))
  const [format, setFormat] = useState('gif')
  const [feedback, setFeedback] = useState('')
  const [showText, setShowText] = useState(false)
  const logo = useLogo(org.logo_url || org.icon_url)
  const model = useMemo(
    () => ({
      card: sessionCard(org, session, phase, options, terms.Session),
      brand: orgBrand(org),
      logo,
    }),
    [org, session, phase, options, terms.Session, logo],
  )
  const { card, brand } = model
  const { file, failed } = useExport(model, format)
  // WhatsApp always gets the still picture, made ready before the tap.
  const { file: picture } = useExport(model, 'png')
  const whatsappWay = whatsappRoute(picture, card.message)
  const sendWhatsApp = async () => {
    const result = await sendToWhatsApp({ file: picture, text: card.message })
    setFeedback(
      result === 'pasted'
        ? `Picture copied. WhatsApp is open with the details typed: pick the chat, then paste the picture (${/Mac|iPhone|iPad/.test(navigator.platform || '') ? '⌘V' : 'Ctrl+V'}) and send.`
        : result === 'text'
          ? 'WhatsApp is open with the details. Download the card to attach the picture.'
          : result === 'shared'
            ? 'Sent to the share sheet.'
            : '',
    )
  }
  const canShare = !!file && !!navigator.share && !!navigator.canShare?.({ files: [file] })
  const change = (key, value) => {
    setOptions((prev) => ({ ...prev, [key]: value }))
    setFeedback('')
  }
  const share = async () => {
    try {
      await navigator.share({ files: [file], title: card.title })
    } catch (err) {
      if (err.name !== 'AbortError')
        setFeedback('Sharing was unavailable. Download the card and attach it to your message.')
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(card.message)
      setFeedback('Message copied.')
    } catch {
      setShowText(true)
      setFeedback('Select the message below and copy it.')
    }
  }
  const fields = [
    session.location && ['venue', 'Venue', session.location],
    session.meeting_point && ['meeting', 'Meeting point', session.meeting_point],
    session.age_range && ['ages', 'Age range', session.age_range],
    !['cancelled', 'completed'].includes(card.status) &&
      (session.packed_lunch || session.consent_required) && [
        'reminders',
        'Reminders',
        [session.packed_lunch && 'Packed lunch', session.consent_required && 'Consent'].filter(Boolean).join(' · '),
      ],
  ].filter(Boolean)
  return (
    <SessionSheet
      title={`Share ${terms.session}`}
      subtitle="Check the details before sharing. Changes here only affect this card."
      width={910}
      onClose={onClose}
      bodyStyle={{ padding: mobile ? 14 : 24 }}
      footer={
        <>
          <div role="status" style={{ ...hint, marginBottom: 8, textAlign: 'center' }}>
            {feedback ||
              (failed
                ? 'Could not make this file. Try the other format or copy the message.'
                : !file
                  ? `Preparing ${format.toUpperCase()}…`
                  : canShare
                    ? 'Ready to share or download.'
                    : 'Download the card to attach it to a message or post.')}
          </div>
          <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={!picture}
              style={{ ...whatsappButton, opacity: picture ? 1 : 0.55, cursor: picture ? 'pointer' : 'default' }}
              onClick={sendWhatsApp}
              title={whatsappWay === 'share' ? 'Opens the share sheet: pick WhatsApp' : 'Copies the picture and opens WhatsApp with the details'}
            >
              <MessageCircle size={18} />
              Send on WhatsApp
            </button>
            {canShare && (
              <button type="button" style={{ ...button, flex: 1 }} onClick={share}>
                <Share2 size={18} />
                Share {format.toUpperCase()}
              </button>
            )}
            <button
              type="button"
              disabled={!file}
              style={{
                ...button,
                flex: canShare ? undefined : 1,
                opacity: file ? 1 : 0.55,
                cursor: file ? 'pointer' : 'default',
              }}
              onClick={() => download(file)}
            >
              <Download size={18} />
              Download {format.toUpperCase()}
            </button>
          </div>
        </>
      }
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: mobile ? 'minmax(0,1fr)' : 'minmax(0,1.1fr) minmax(0,1fr)',
          gap: mobile ? 18 : 26,
          alignItems: 'start',
        }}
      >
        <div
          ref={preview}
          tabIndex={-1}
          style={{
            position: mobile ? 'static' : 'sticky',
            top: 0,
            padding: mobile ? 12 : 18,
            borderRadius: 20,
            background: 'var(--surface3)',
          }}
        >
          <Preview model={model} animated={format === 'gif'} />
        </div>
        <div style={{ display: 'grid', gap: 16, minWidth: 0 }}>
          <div
            role="group"
            aria-label="Card format"
            style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}
          >
            {[
              ['gif', 'Animated GIF'],
              ['png', 'Still image · PNG'],
            ].map(([key, text]) => (
              <button
                key={key}
                type="button"
                aria-pressed={format === key}
                onClick={() => {
                  setFormat(key)
                  setFeedback('')
                }}
                style={{ ...button, padding: '9px 5px', ...(format === key ? active : {}) }}
              >
                {text}
              </button>
            ))}
          </div>
          <label style={label}>
            Card title
            <input
              style={flowInput}
              value={options.title}
              maxLength={110}
              placeholder={terms.Session}
              onChange={(e) => change('title', e.target.value)}
            />
          </label>
          <label style={label}>
            Artwork
            <select style={flowInput} value={options.scene} onChange={(e) => change('scene', e.target.value)}>
              {Object.entries(scenes).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <label style={label}>
            Message on the card (optional)
            <textarea
              rows={2}
              maxLength={160}
              value={options.note}
              placeholder="What to bring, how to book or a short update"
              onChange={(e) => change('note', e.target.value)}
              style={{ ...flowInput, resize: 'vertical' }}
            />
          </label>
          {!!fields.length && (
            <div role="group" aria-label="Details to include">
              <h3 style={{ fontSize: 15, marginBottom: 5 }}>Include on the card</h3>
              {fields.map(([key, text, value]) => (
                <label
                  key={key}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    minHeight: 48,
                    gap: 12,
                    cursor: 'pointer',
                    padding: '7px 0',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <input
                    type="checkbox"
                    aria-label={text}
                    checked={options[key]}
                    onChange={(e) => change(key, e.target.checked)}
                    style={{ width: 20, height: 20, flexShrink: 0, accentColor: brand.ink }}
                  />
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: 14 }}>
                    <strong>{text}</strong>
                    <span style={{ ...hint, display: 'block' }}>{value}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          <p style={hint}>
            Registers, staff lists and internal notes stay private. Check the title, location and message for anything
            personal.
          </p>
          {mobile && (
            <button
              type="button"
              style={button}
              onClick={() => {
                preview.current.focus({ preventScroll: true })
                preview.current.scrollIntoView({ block: 'start' })
              }}
            >
              <ArrowUp size={16} />
              Review card
            </button>
          )}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
            <h3 style={{ fontSize: 15, marginBottom: 9 }}>Share as text</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" style={button} onClick={copy}>
                <Copy size={16} />
                Copy message
              </button>
              <a
                style={{ ...button, textDecoration: 'none' }}
                href={whatsappLink(card.message)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MessageCircle size={17} />
                WhatsApp text only
              </a>
            </div>
            <button
              type="button"
              aria-expanded={showText}
              style={{ ...button, padding: 0, border: 0, color: 'var(--org-ink)' }}
              onClick={() => setShowText((v) => !v)}
            >
              {showText ? 'Hide message' : 'Preview message'}
            </button>
            {showText && (
              <textarea
                readOnly
                aria-label="Message to share"
                rows={8}
                value={card.message}
                style={flowInput}
                onFocus={(e) => e.target.select()}
              />
            )}
          </div>
        </div>
      </div>
    </SessionSheet>
  )
}
