import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import RegisterHero from './RegisterHero'
import LiveRegister from './LiveRegister'

// A closed register on a page of its own, in the organisation's colours: the
// banner with its logo, the final attendance, corrections, export and the
// team (PastSessionRegister, which LiveRegister shows for a closed register
// once it has loaded everything). Past registers used to open in the dark
// window that runs a live session, over whatever page you were on.
//
// The banner is there from the first frame and stays underneath while the
// register loads, so the page never starts as a line of plain text. A
// register that turns out not to be closed (reopened since, or a link to one
// that is running) goes to the live register instead.
export default function PastRegisterPage({ sessionId, org, authUserId, userRole, backLabel = 'Back', onClose, onNavigate, onOpenLive }) {
  const isMobile = useIsMobile()
  const [result, setResult] = useState({ loading: true })
  const [retry, setRetry] = useState(0)
  const openLive = useRef(onOpenLive)
  openLive.current = onOpenLive

  useEffect(() => {
    let live = true
    setResult({ loading: true })
    Promise.all([
      supabase.from('sessions').select('*').eq('org_id', org.id).eq('id', sessionId).single(),
      supabase.from('session_reflections').select('id').eq('org_id', org.id).eq('session_id', sessionId).limit(1),
    ]).then(([s, r]) => {
      if (!live) return
      if (s.error || !s.data) { setResult({ error: true }); return }
      if (!s.data.closed_at && openLive.current) { openLive.current(sessionId); return }
      setResult({ session: s.data, hasReflection: !!r?.data?.length })
    }).catch(() => { if (live) setResult({ error: true }) })
    return () => { live = false }
  }, [org.id, sessionId, retry])

  // Going anywhere else from the register leaves its page first.
  const go = (tab, payload) => { onClose(); onNavigate?.(tab, payload) }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`${result.session?.title || 'Past'} register`} style={{
      position: 'fixed', inset: 0, zIndex: 10200, background: 'var(--surface2)', display: 'flex', flexDirection: 'column',
    }}>
      {/* Once the register is up it covers this banner; hidden from screen
          readers and the keyboard too, or Back would be there twice. */}
      <div aria-hidden={result.session ? true : undefined} inert={result.session ? true : undefined}>
        <RegisterHero org={org} mobile={isMobile} backLabel={backLabel} onBack={onClose} title={result.session?.title || 'Register'} />
      </div>
      {result.loading && <p role="status" style={{ margin: 0, padding: 40, textAlign: 'center', fontSize: 14, color: 'var(--text-faint)' }}>Opening register…</p>}
      {result.error && (
        <div role="alert" style={{ padding: '32px 16px', textAlign: 'center' }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>This register could not be opened.</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 6 }}>Check your connection and try again.</div>
          <button type="button" onClick={() => setRetry(n => n + 1)} style={{
            marginTop: 16, minHeight: 44, padding: '0 20px', borderRadius: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
            background: 'var(--org-solid, #0E7C86)', color: 'var(--org-on-solid, #fff)', fontSize: 14, fontWeight: 800,
          }}>Try again</button>
        </div>
      )}
      {result.session && (
        <LiveRegister key={sessionId} session={result.session} org={org} authUserId={authUserId} userRole={userRole}
          backLabel={backLabel} onClose={onClose} onNavigate={go} hasReflection={result.hasReflection}
          onReflect={onNavigate ? () => go('planner', { reflectSessionId: sessionId }) : undefined} />
      )}
    </div>,
    document.body
  )
}
