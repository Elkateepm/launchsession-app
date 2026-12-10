import React from 'react'
import { ArrowRight, Clock3, MapPin, Star } from 'lucide-react'
import { useIsMobile } from '../../hooks/useIsMobile'

const button = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
  minHeight: 44, padding: '0 13px', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
  fontSize: 13, fontWeight: 800, color: 'var(--text2)', background: 'var(--surface)', border: '1px solid var(--border)',
}
const icon = { size: 17, 'aria-hidden': true }

// Home's card for a register left open past its end. Like the other session
// cards on Home it tells you how things stand and offers only the register
// and the Quick review; everything else is done on the session's own card on
// the Sessions page (onManage).
export default function OverrunRow({ session, stats, staffCount = 0, end, onOpen, onQuickReview, onManage }) {
  const mobile = useIsMobile()
  const mins = Math.max(0, Math.floor((Date.now() - end) / 60000))
  const elapsed = mins >= 60 ? Math.floor(mins / 60) + 'h ' + mins % 60 + 'm' : mins + 'm'
  const attended = stats.signedIn + stats.signedOut
  const empty = !attended && !stats.expected && !stats.absent
  // A walk-in has no expected list, so "Absent" is always 0 and means
  // nothing — show how many staff are on the session instead.
  const counts = session.allow_walk_ins
    ? [[attended, 'Attended'], [staffCount, 'Staff'], [stats.expected, 'Unmarked']]
    : [[attended, 'Attended'], [stats.absent, 'Absent'], [stats.expected, 'Unmarked']]
  const time = [session.start_time, session.end_time].filter(Boolean).map(t => t.slice(0, 5)).join('–')
  return (
    <article aria-label={session.title + ' open register'} style={{
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: mobile ? 12 : 20, padding: mobile ? 14 : '16px 20px',
      border: '1px solid var(--border)', borderLeft: '4px solid ' + (stats.signedIn ? '#DC5353' : '#E6A02F'),
      borderRadius: 16, background: 'var(--surface)', color: 'var(--text)', boxShadow: '0 3px 10px rgba(15,23,42,.04)',
    }}>
      <div style={{ flex: '1 1 245px', minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 750, color: 'var(--warn-text)' }}>
          <Clock3 {...icon} /> Register still open · {mins ? elapsed + ' past scheduled end' : 'Due to finish now'}
        </div>
        <h3 style={{ margin: '5px 0 4px', fontSize: 17, fontWeight: 850, lineHeight: 1.28, overflowWrap: 'anywhere' }}>{session.title}</h3>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, color: 'var(--text3)' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{time}</span>
          {session.location && <span title={session.location} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><MapPin size={14} aria-hidden style={{ verticalAlign: 'middle' }} /> {session.location}</span>}
        </div>
      </div>
      <div style={{ flex: mobile ? '1 0 100%' : '0 1 auto', minWidth: 0, fontSize: 13, fontWeight: 650, color: 'var(--text2)' }}>
        {empty ? 'No names on the register yet' : <>
          <div style={{ display: 'flex', gap: 20 }}>
            {counts.map(([n, label]) => (
              <div key={label}><strong style={{ display: 'block', fontSize: 19, color: 'var(--text)' }}>{n}</strong>{label}</div>
            ))}
          </div>
          {!!stats.signedIn && <div style={{ marginTop: 5, fontWeight: 800, color: 'var(--danger-text)' }}>{stats.signedIn} still signed in</div>}
        </>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, width: mobile ? '100%' : undefined, marginLeft: 'auto' }}>
        <button type="button" onClick={onOpen} style={{ ...button, flex: mobile ? '1 1 40%' : undefined, background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', border: 'none' }}>Open register</button>
        {onQuickReview && <button type="button" onClick={onQuickReview} title="Show a QR code for a short survey about this session" style={{ ...button, flex: mobile ? '1 1 40%' : undefined }}><Star {...icon} /> Quick review</button>}
        {onManage && <button type="button" onClick={onManage} aria-label={`Manage ${session.title} in Sessions`} style={{ ...button, flex: mobile ? '1 1 100%' : undefined }}>Manage in Sessions <ArrowRight {...icon} /></button>}
      </div>
    </article>
  )
}
