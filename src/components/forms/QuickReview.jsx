import React, { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { QRCard, loadQRLib } from '../shared/QRShareSheet'
import OverlayPortal from '../shared/OverlayPortal'
import { FormSheet, BTN, BTN_BRAND } from './FormsLibrary'
import { sessionFormLink, sessionDay } from './sessionFeedback'
import { QUICK_PURPOSE, QUICK_TEMPLATE, quickReviewForm, quickReviewRow } from './reviewRules'

// Quick review: a QR code for the end of a session. Everyone who was there
// scans it and answers three taps on their phone. The link carries the
// session, so each reply is stored against it and counts in Forms → Reviews.
//
// One form serves every session. The first time anyone opens this it is made
// from QUICK_TEMPLATE (an admin can edit its questions later in Forms); after
// that it is found again by its purpose, not its name.

async function findOrMakeForm({ orgId, userId }) {
  const { data, error } = await supabase.from('org_forms').select('*').eq('org_id', orgId).eq('purpose', QUICK_PURPOSE)
  if (error) throw new Error('Forms could not be read.')
  const found = quickReviewForm(data || [])
  if (found) return found
  const { data: made, error: e } = await supabase.from('org_forms').insert(quickReviewRow({ orgId, userId })).select().single()
  if (e || !made) throw new Error('The Quick review form has not been set up yet. Ask an admin to open this once to set it up.')
  return made
}

// The public form only keeps the session on a reply when the form was sent
// for that session, so this records it. Re-showing the code on the day moves
// the date forward, which is what marks the session as asked.
async function linkToSession({ orgId, sessionId, formId }) {
  const { data: rows } = await supabase.from('session_forms').select('created_at').eq('org_id', orgId).eq('session_id', sessionId).eq('form_id', formId).limit(1)
  const now = new Date().toISOString()
  const { error } = rows?.length
    ? await supabase.from('session_forms').update({ created_at: now }).eq('org_id', orgId).eq('session_id', sessionId).eq('form_id', formId)
    : await supabase.from('session_forms').insert({ org_id: orgId, session_id: sessionId, form_id: formId })
  if (error) throw new Error('This session could not be linked to the Quick review. You may need edit access to Forms.')
}

// The Quick review link for a session, for sharing outside the QR sheet:
// the same form the sheet finds or makes, linked to this session, which is
// what marks the session as asked. Home's post-session review copies it.
export async function getQuickReviewLink({ org, session, userId }) {
  const form = await findOrMakeForm({ orgId: org.id, userId })
  await linkToSession({ orgId: org.id, sessionId: session.id, formId: form.id })
  return sessionFormLink(window.location.origin, org, form, session)
}

// The code alone, large, for a projector or a phone held up to a room.
function BigQR({ url, size }) {
  const ref = React.useRef(null)
  useEffect(() => {
    let off = false
    loadQRLib().then(() => {
      if (off || !ref.current) return
      ref.current.innerHTML = ''
      // eslint-disable-next-line no-new
      new window.QRCode(ref.current, { text: url, width: size, height: size, colorDark: '#0f172a', colorLight: '#ffffff' })
      ref.current.querySelectorAll('img').forEach(img => { img.alt = 'QR code for the Quick review' })
      ref.current.querySelectorAll('canvas').forEach(c => c.setAttribute('aria-hidden', 'true'))
    })
    return () => { off = true }
  }, [url, size])
  return <div ref={ref} style={{ background: '#fff', padding: 18, borderRadius: 24, lineHeight: 0 }} />
}

/** Replies to the Quick review for this session so far, refreshed while open. */
function useLiveCount({ orgId, sessionId, formId }) {
  const [n, setN] = useState(null)
  useEffect(() => {
    if (!formId) return undefined
    let stop = false
    const read = async () => {
      const { count } = await supabase.from('form_submissions').select('id', { count: 'exact', head: true })
        .eq('org_id', orgId).eq('session_id', sessionId).eq('form_id', formId)
      if (!stop && typeof count === 'number') setN(count)
    }
    read()
    const timer = setInterval(read, 8000)
    return () => { stop = true; clearInterval(timer) }
  }, [orgId, sessionId, formId])
  return n
}

export default function QuickReviewSheet({ org, session, userId, onClose, onOpenReviews }) {
  const isMobile = useIsMobile()
  const [form, setForm] = useState(null)
  const [error, setError] = useState('')
  const [big, setBig] = useState(false)
  const count = useLiveCount({ orgId: org?.id, sessionId: session?.id, formId: form?.id })

  const start = useCallback(async () => {
    setError('')
    try {
      const f = await findOrMakeForm({ orgId: org.id, userId })
      await linkToSession({ orgId: org.id, sessionId: session.id, formId: f.id })
      setForm(f)
    } catch (e) { setError(e.message) }
  }, [org.id, session.id, userId])
  useEffect(() => { start() }, [start])

  const url = form ? sessionFormLink(window.location.origin, org, form, session) : ''
  const questions = (form?.fields || QUICK_TEMPLATE.fields).length

  return (
    <FormSheet title="Quick review" subtitle={`${session.title} · ${sessionDay(session)}`} onClose={onClose} maxWidth={440}>
      {error ? (
        <div role="alert" style={{ padding: 14, borderRadius: 12, background: 'var(--warn-bg)', color: 'var(--warn-text)', fontSize: 13.5, fontWeight: 700, lineHeight: 1.5 }}>
          {error}
          <div style={{ marginTop: 10 }}><button type="button" onClick={start} style={BTN}>Try again</button></div>
        </div>
      ) : !form ? (
        <div role="status" style={{ padding: 40, textAlign: 'center', color: 'var(--text3)' }}>Getting the code ready…</div>
      ) : (
        <>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text2, var(--text3))', lineHeight: 1.5 }}>
            Hold it up at the end. People scan it and answer {questions} quick questions on their phone. Every reply counts towards this session's review.
          </p>
          <QRCard icon={<Icon name="⭐" />} title="How was today?" subtitle="Scan to tell us · no sign-in" url={url} primary="var(--org-solid)" />
          <div aria-live="polite" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, margin: '16px 0 4px' }}>
            <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 99, background: '#16A34A', boxShadow: '0 0 0 4px rgba(22,163,74,0.18)' }} />
            <AnimatePresence mode="popLayout">
              <motion.span key={count ?? 'x'} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }}
                style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>
                {count == null ? 'Waiting for replies' : `${count} ${count === 1 ? 'reply' : 'replies'} so far`}
              </motion.span>
            </AnimatePresence>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: onOpenReviews ? '1fr 1fr' : '1fr', gap: 8, marginTop: 14 }}>
            <button type="button" onClick={() => setBig(true)} style={BTN_BRAND}><Icon name="📱" /> Show it big</button>
            {onOpenReviews && <button type="button" onClick={() => { onClose(); onOpenReviews(session) }} style={BTN}><Icon name="📊" /> See the review</button>}
          </div>
        </>
      )}

      {big && form && (
        <OverlayPortal>
        <motion.div role="dialog" aria-modal="true" aria-label="Quick review code, full screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          onClick={() => setBig(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 10800, background: 'var(--org-solid)', color: 'var(--org-on-solid)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24, textAlign: 'center', cursor: 'zoom-out' }}>
          <div style={{ fontSize: isMobile ? 30 : 46, fontWeight: 900, letterSpacing: -1 }}>How was today?</div>
          <div style={{ fontSize: isMobile ? 15 : 19, fontWeight: 700, opacity: 0.9 }}>Scan with your phone camera · {questions} quick taps</div>
          <BigQR url={url} size={isMobile ? 260 : 380} />
          <div style={{ fontSize: 16, fontWeight: 800 }}>{count == null ? '' : `${count} ${count === 1 ? 'reply' : 'replies'} so far`} · tap to close</div>
        </motion.div>
        </OverlayPortal>
      )}
    </FormSheet>
  )
}
