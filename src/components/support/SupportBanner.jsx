import React, { useEffect, useRef, useState } from 'react'
import { endSupport, leaveSupport, logSupportView, untilLabel, timeLeft, supportError } from '../../lib/supportAccess'
import SupportRequestCard from './SupportRequestCard'

const strip = { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 16px', fontSize: 13.5, lineHeight: 1.5 }
const stripBtn = { minHeight: 44, minWidth: 44, padding: '8px 16px', borderRadius: 10, fontSize: 13.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }

function goHome(slug) {
  try { if (slug) localStorage.setItem('launchsession_org_slug', slug) } catch (e) { /* storage may be blocked */ }
  window.location.replace(window.location.origin + (slug ? '/dashboard?org=' + encodeURIComponent(slug) : '/'))
}

// Shown at the top of every page while LaunchSession support has access.
//  * To LaunchSession support switched in: where they are, when it ends, Leave.
//  * To the organisation's owners and admins: that support can get in (or is
//    in), until when, and End access. A request still waiting is a card on
//    Home and a one-line prompt elsewhere.
export default function SupportBanner({ access, refresh, tab, pageName, onReview }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [, tick] = useState(0)
  const inside = access?.inside || null
  const open = access?.can_decide ? access.open : null
  const homeSlug = useRef(null)
  const wasInside = useRef(false)

  // Keep "x min left" honest between polls.
  useEffect(() => {
    if (!inside && open?.status !== 'approved') return undefined
    const t = setInterval(() => tick(n => n + 1), 30000)
    return () => clearInterval(t)
  }, [inside, open?.status])

  // Support's page views go in the organisation's log.
  useEffect(() => { if (inside && pageName) logSupportView(pageName) }, [inside, pageName])

  // Access ended under us (expired, or the organisation ended it): go home.
  useEffect(() => {
    if (inside) { wasInside.current = true; homeSlug.current = inside.home_org_slug || homeSlug.current; return }
    if (wasInside.current && access) { wasInside.current = false; goHome(homeSlug.current) }
  }, [inside, access])

  if (inside) {
    const leave = async () => {
      setBusy(true); setError('')
      try { await leaveSupport(); wasInside.current = false; goHome(inside.home_org_slug) }
      catch (e) { setError(supportError(e)); setBusy(false) }
    }
    return (
      <div role="status" style={{ ...strip, background: '#1F1147', color: '#fff' }}>
        <span aria-hidden="true" style={{ fontSize: 18 }}>🛟</span>
        <span style={{ flex: '1 1 240px', minWidth: 0 }}>
          <strong>LaunchSession support</strong> in {inside.org_name || 'this organisation'} as an admin · ends {untilLabel(inside.expires_at)} ({timeLeft(inside.expires_at)}). Everything you open or change is shown to them.
          {error && <span role="alert" style={{ display: 'block', color: '#FFC9C9', fontWeight: 700 }}>{error}</span>}
        </span>
        <button type="button" onClick={leave} disabled={busy} style={{ ...stripBtn, border: '1.5px solid rgba(255,255,255,0.5)', background: 'transparent', color: '#fff' }}>
          {busy ? 'Leaving…' : 'Leave'}
        </button>
      </div>
    )
  }

  if (!open) return null

  if (open.status === 'pending') {
    if (tab === 'home') return <div style={{ padding: '14px 16px 0' }}><SupportRequestCard open={open} onChanged={refresh} compact /></div>
    if (tab === 'settings') return null
    return (
      <div role="status" style={{ ...strip, background: 'var(--warn-bg, #FFF5E0)', color: 'var(--text)', borderBottom: '1px solid var(--warn-border, #F5C26B)' }}>
        <span aria-hidden="true" style={{ fontSize: 18 }}>🛟</span>
        <span style={{ flex: '1 1 240px', minWidth: 0 }}><strong>LaunchSession support</strong> is asking to open your account.</span>
        <button type="button" onClick={onReview} style={{ ...stripBtn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }}>Review</button>
      </div>
    )
  }

  const end = async () => {
    if (!window.confirm('End LaunchSession support access now? They will be taken out of your account straight away.')) return
    setBusy(true); setError('')
    try { await endSupport(open.id); await refresh() } catch (e) { setError(supportError(e)) }
    setBusy(false)
  }
  return (
    <div role="status" style={{ ...strip, background: 'var(--warn-bg, #FFF5E0)', color: 'var(--text)', borderBottom: '1px solid var(--warn-border, #F5C26B)' }}>
      <span aria-hidden="true" style={{ fontSize: 18 }}>🛟</span>
      <span style={{ flex: '1 1 240px', minWidth: 0 }}>
        <strong>{open.inside ? 'LaunchSession support is in your account' : 'LaunchSession support can open your account'}</strong> until {untilLabel(open.expires_at)} ({timeLeft(open.expires_at)}).
        {error && <span role="alert" style={{ display: 'block', color: 'var(--danger-text, #B42318)', fontWeight: 700 }}>{error}</span>}
      </span>
      {onReview && tab !== 'settings' && <button type="button" onClick={onReview} style={{ ...stripBtn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>See activity</button>}
      <button type="button" onClick={end} disabled={busy} style={{ ...stripBtn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }}>
        {busy ? 'Ending…' : 'End access'}
      </button>
    </div>
  )
}
