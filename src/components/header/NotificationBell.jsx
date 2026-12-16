import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { actionUrl, buildNotificationView, sessionIdsToCheck } from '../../lib/notificationCentre'

// The header's bell, on every page (it lived on Home alone until the header
// went app-wide).

const NOTIF_ICONS = {
  safeguarding: '🛡️', sessions: '📅', registers: '📋', volunteers: '🤝', forms: '📝',
  consents: '✅', medical: '⚕️', resources: '🧰', reflections: '💭', messaging: '💬',
  security: '🔒', reports: '📊',
}

// Colour identity per category so the list scans at a glance — safeguarding
// and security read as urgent/red, everything else gets a calm, distinct hue.
const NOTIF_COLORS = {
  safeguarding: '#DC2626', security: '#DC2626', medical: '#DC2626',
  registers: '#2563EB', sessions: '#7C3AED', volunteers: '#0D9488',
  forms: '#D97706', consents: '#16A34A', resources: '#0891B2',
  reflections: '#9333EA', messaging: '#2563EB', reports: '#4B5563',
}
function notifColor(n, fallback) {
  if (n.priority === 'critical') return '#DC2626'
  return NOTIF_COLORS[n.category] || fallback
}


// Real, unified notification centre backed by the `notifications` table —
// every category the app writes to (safeguarding, sessions, registers,
// forms, medical, resources, reflections, messaging, ...) shows up here,
// rather than two hand-picked counts that only covered safeguarding and
// reflections.
export default function NotificationBell({ userId, orgId, primary, onNavigate, onDeepLink }) {
  const [open, setOpen] = React.useState(false)
  const [items, setItems] = React.useState([])
  const [filter, setFilter] = React.useState('all') // 'all' | 'unread'
  const ref = React.useRef(null)
  const isMobile = useIsMobile()

  // What the rows are about, read live: a stored "starting soon" or
  // "register still open" is only true until the session moves on.
  const [live, setLive] = React.useState(null)

  const load = React.useCallback(async () => {
    if (!userId) return
    const { data } = await supabase.from('notifications').select('*').eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(60)
    const rows = data || []
    setItems(rows)
    const ids = sessionIdsToCheck(rows)
    if (ids.length === 0) { setLive({ sessions: new Map(), reflected: new Set() }); return }
    try {
      const [{ data: sessions, error }, { data: refl }] = await Promise.all([
        supabase.from('sessions').select('id, session_date, start_time, end_time, closed_at, cancelled_at, reflection_required, reflection_marked_done_at').in('id', ids),
        supabase.from('session_reflections').select('session_id').in('session_id', ids),
      ])
      // On a failed read, judge nothing stale rather than hide live alerts.
      if (error) { setLive(null); return }
      setLive({ sessions: new Map((sessions || []).map(x => [x.id, x])), reflected: new Set((refl || []).map(r => r.session_id)) })
    } catch { setLive(null) }
  }, [userId])

  React.useEffect(() => {
    load()
    const id = setInterval(load, 60000) // polling, not realtime — safe on iOS WebKit
    return () => clearInterval(id)
  }, [load])

  React.useEffect(() => {
    if (!open) return
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    const onEsc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onEsc)
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', onEsc) }
  }, [open])

  const view = React.useMemo(() => buildNotificationView(items, live, { filter }), [items, live, filter])
  const total = view.badge

  // Alerts whose moment has passed (session started, register closed,
  // reflection written) are dismissed for good, so they don't come back
  // on the next poll or on another device.
  const staleKey = view.staleRowIds.join(',')
  React.useEffect(() => {
    if (!staleKey) return
    const ids = staleKey.split(',')
    const now = new Date().toISOString()
    setItems(prev => prev.map(x => ids.includes(x.id) && !x.read_at ? { ...x, read_at: now } : x))
    supabase.from('notifications').update({ read_at: now }).in('id', ids).then(() => {})
  }, [staleKey])

  const openItem = async (n) => {
    // A row may stand for several identical notifications — read them all.
    const ids = (n.rows || [n]).filter(x => !x.read_at).map(x => x.id)
    if (ids.length) {
      const now = new Date().toISOString()
      setItems(prev => prev.map(x => ids.includes(x.id) ? { ...x, read_at: now } : x))
      supabase.from('notifications').update({ read_at: now }).in('id', ids).then(() => {})
    }
    setOpen(false)
    const url = actionUrl(n)
    if (url) {
      // The full stored url goes through Dashboard's deep-link applier, so
      // a bell click opens the same record a push tap would (session
      // register, thread, requests) instead of just the tab. The parse
      // below is only a fallback for a caller without the applier.
      if (onDeepLink) { onDeepLink(url); return }
      try {
        const params = new URLSearchParams(url.split('?')[1] || '')
        const tab = params.get('tab')
        const sub = params.get('sub')
        const session = params.get('session')
        if (tab === 'planner' && sub === 'reflect' && session) onNavigate('planner', { reflectSessionId: session })
        else if (tab) onNavigate(tab, sub === 'requests' ? { openRegistrationRequests: true } : undefined)
      } catch {}
    }
  }

  const markAllRead = () => {
    const ids = items.filter(n => !n.read_at).map(n => n.id)
    if (ids.length === 0) return
    const now = new Date().toISOString()
    setItems(prev => prev.map(x => x.read_at ? x : { ...x, read_at: now }))
    supabase.from('notifications').update({ read_at: now }).in('id', ids).then(() => {})
  }

  // The bell sits near the right edge of a header that now lives inside the
  // scroll container, so anchoring a near-full-width panel to it left the
  // content clipped off the left of the screen. On mobile, stop anchoring
  // altogether: a fixed bottom sheet is the native pattern here and cannot be
  // clipped by an ancestor's positioning or overflow. Desktop keeps the
  // dropdown, which has room to sit under the bell.
  const panelStyle = isMobile
    ? {
        position: 'fixed', left: 0, right: 0, bottom: 0, top: 'auto', width: 'auto',
        maxHeight: '85dvh', borderRadius: '24px 24px 0 0',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }
    : { position: 'absolute', top: '120%', right: 0, width: 372, maxHeight: 480, borderRadius: 20 }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ position: 'relative', width: 44, height: 44, borderRadius: 12, border: `1.5px solid var(--org-a10)`, background: open ? primary + '10' : 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, transition: 'all 0.2s', boxShadow: open ? `0 1px 0 rgba(255,255,255,0.7) inset, 0 4px 12px -4px var(--org-a20)` : `0 1px 0 rgba(255,255,255,0.7) inset, 0 2px 6px -3px var(--org-a10)` }}
        onMouseEnter={e => { if (!open) { e.currentTarget.style.borderColor = primary + '50'; e.currentTarget.style.boxShadow = `0 1px 0 rgba(255,255,255,0.7) inset, 0 6px 16px -6px var(--org-a20)` } }}
        onMouseLeave={e => { if (!open) { e.currentTarget.style.borderColor = primary + '22'; e.currentTarget.style.boxShadow = `0 1px 0 rgba(255,255,255,0.7) inset, 0 2px 6px -3px var(--org-a10)` } }}
        aria-label="Notifications"
      >
        🔔
        {total > 0 && (
          <span style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, background: '#DC2626', color: '#fff', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', border: '2px solid #fff' }}>
            {total > 9 ? '9+' : total}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            {isMobile && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
                onClick={() => setOpen(false)}
                style={{ position: 'fixed', inset: 0, background: 'rgba(15,20,35,0.42)', zIndex: 199 }}
              />
            )}
            <motion.div
              initial={isMobile ? { y: '100%' } : { opacity: 0, y: -8, scale: 0.98 }}
              animate={isMobile ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }}
              exit={isMobile ? { y: '100%' } : { opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: isMobile ? 0.26 : 0.16, ease: [0.4, 0, 0.2, 1] }}
              style={{ ...panelStyle, display: 'flex', flexDirection: 'column', background: 'var(--surface)', boxShadow: '0 1px 0 rgba(255,255,255,0.6) inset, 0 20px 50px -12px rgba(15,23,42,0.28), 0 0 0 1px rgba(15,23,42,0.06)', zIndex: 200, overflow: 'hidden' }}>

              {isMobile && (
                <div style={{ padding: '10px 0 2px', flexShrink: 0 }}>
                  <div style={{ width: 40, height: 4.5, borderRadius: 99, background: 'var(--surface3)', margin: '0 auto' }} />
                </div>
              )}

              {/* Header */}
              <div style={{ padding: isMobile ? '12px 16px 12px' : '16px 18px 12px', borderBottom: '1px solid var(--border-soft)', flexShrink: 0, background: 'linear-gradient(180deg, var(--surface2) 0%, var(--surface) 100%)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: isMobile ? 19 : 15, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.3 }}>Notifications</span>
                    {total > 0 && (
                      <span style={{ fontSize: isMobile ? 12 : 10.5, fontWeight: 800, color: 'var(--org-ink)', background: primary + '14', borderRadius: 99, padding: isMobile ? '3px 9px' : '2px 8px' }}>{total} to act on</span>
                    )}
                  </div>
                  <button onClick={() => setOpen(false)} style={{ width: isMobile ? 34 : 26, height: isMobile ? 34 : 26, borderRadius: isMobile ? 11 : 8, border: 'none', background: 'var(--surface-hover)', color: 'var(--text3)', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }} aria-label="Close"><Icon name="✕" /></button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 4, background: 'var(--surface-hover)', borderRadius: 10, padding: 3 }}>
                    {[{ key: 'all', label: 'All' }, { key: 'unread', label: `Unread${view.unreadSubjects ? ` (${view.unreadSubjects})` : ''}` }].map(f => (
                      <button key={f.key} onClick={() => setFilter(f.key)}
                        style={{ padding: isMobile ? '8px 15px' : '5px 11px', borderRadius: isMobile ? 9 : 7, border: 'none', background: filter === f.key ? 'var(--surface)' : 'transparent', color: filter === f.key ? 'var(--text)' : 'var(--text3)', fontSize: isMobile ? 13 : 11, fontWeight: 700, cursor: 'pointer', boxShadow: filter === f.key ? '0 1px 3px rgba(15,23,42,0.12)' : 'none', transition: 'all 0.15s' }}>
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {view.unreadSubjects > 0 && <button onClick={markAllRead} style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: isMobile ? 13.5 : 11.5, fontWeight: 700, cursor: 'pointer', padding: isMobile ? '8px 4px' : '4px 2px', whiteSpace: 'nowrap' }}>Mark all read</button>}
                </div>
              </div>

              {/* List */}
              <div style={{ overflowY: 'auto', flex: 1 }}>
                {view.needsYou.length === 0 && view.days.length === 0 ? (
                  <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                    <div style={{ width: 52, height: 52, borderRadius: 16, background: primary + '12', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, margin: '0 auto 12px' }}>{filter === 'unread' ? '🎉' : '🔔'}</div>
                    <div style={{ fontSize: isMobile ? 16 : 13, fontWeight: 700, color: 'var(--text2)' }}>{filter === 'unread' ? "You're all caught up" : 'No notifications yet'}</div>
                    <div style={{ fontSize: isMobile ? 13.5 : 11.5, color: 'var(--text-faint)', marginTop: 4 }}>{filter === 'unread' ? 'New updates will show up here.' : "We'll let you know when something needs attention."}</div>
                  </div>
                ) : (
                  <div style={{ padding: isMobile ? '4px 10px calc(18px + env(safe-area-inset-bottom))' : '4px 8px 10px' }}>
                    {[...(view.needsYou.length ? [{ label: 'Needs you', items: view.needsYou }] : []), ...view.days].map(group => (
                      <div key={group.label}>
                        <div style={{ fontSize: isMobile ? 11.5 : 10.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.6, padding: isMobile ? '14px 8px 7px' : '12px 8px 6px' }}>{group.label}</div>
                        {group.items.map(n => {
                          const color = notifColor(n, primary)
                          const isCritical = n.priority === 'critical'
                          const repeats = n.repeats || 1
                          return (
                            <button key={n.key} onClick={() => openItem(n)}
                              style={{ width: '100%', position: 'relative', display: 'flex', alignItems: 'flex-start', gap: isMobile ? 12 : 11, padding: isMobile ? '14px 12px 14px 16px' : '11px 10px 11px 14px', marginBottom: isMobile ? 6 : 2, border: 'none', background: !n.unread ? 'transparent' : color + '0A', cursor: 'pointer', textAlign: 'left', borderRadius: isMobile ? 16 : 12, transition: 'background 0.12s' }}
                              onMouseEnter={e => e.currentTarget.style.background = isCritical ? 'var(--danger-bg)' : color + '14'}
                              onMouseLeave={e => e.currentTarget.style.background = !n.unread ? 'transparent' : color + '0A'}>
                              {n.unread && <span style={{ position: 'absolute', left: 3, top: 12, bottom: 12, width: 3, borderRadius: 2, background: color }} />}
                              <div style={{ position: 'relative', width: isMobile ? 40 : 34, height: isMobile ? 40 : 34, borderRadius: isMobile ? 13 : 10, background: color + '18', border: `1px solid ${withAlpha(color, '2A')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: isMobile ? 18 : 15, flexShrink: 0 }}>
                                {NOTIF_ICONS[n.category] || '🔔'}
                                {repeats > 1 && (
                                  <span style={{ position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 99, background: color, color: '#fff', fontSize: 10.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff' }}>{repeats}</span>
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                                  <div style={{ fontSize: isMobile ? 15 : 12.5, fontWeight: !n.unread ? 600 : 800, color: 'var(--text)', lineHeight: 1.3 }}>{n.title}</div>
                                  <div style={{ fontSize: isMobile ? 11.5 : 10, color: '#A1A9B8', fontWeight: 600, flexShrink: 0 }}>{timeAgo(n.created_at)}</div>
                                </div>
                                <div style={{ fontSize: isMobile ? 13.5 : 11.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.42, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</div>
                                {repeats > 1 && (
                                  <div style={{ fontSize: isMobile ? 12 : 10.5, color: color, fontWeight: 700, marginTop: 4 }}>{repeats} times</div>
                                )}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    ))}
                    {view.tidied > 0 && (
                      <div style={{ fontSize: isMobile ? 12 : 10.5, color: 'var(--text-faint)', textAlign: 'center', padding: '12px 8px 4px' }}>
                        {view.tidied === 1 ? '1 out-of-date alert' : `${view.tidied} out-of-date alerts`} tidied away
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

function timeAgo(iso) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24); if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}
