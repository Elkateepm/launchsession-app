import React, { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { pickerGroups, venueCount, signedInTotal } from './bottomBarModel'
import { SearchIcon, CheckIcon, ChevronRightIcon } from './icons'

const hhmm = t => (t ? String(t).slice(0, 5) : '')

// Choosing which session an action writes to, when more than one is live.
//
// The friction is deliberate: an injury, a register or a family message
// filed against the wrong session is worse than one extra tap. Your
// sessions come first and the likely one is marked, but nothing is
// written until a row is tapped — the default is never silent. At ten
// live the list groups by venue and gains a search box, so it stays a
// glance rather than a wall of names.
export default function SessionPicker({
  title, sessions = [], defaultId = null, onPick, onBack,
  allowGeneral = false, generalLabel = 'Not in a session — general / drop-in',
  terms = {},
}) {
  const [query, setQuery] = useState('')
  const reduced = useReducedMotion()
  const groups = pickerGroups(sessions, query)
  const venues = venueCount(sessions)

  const row = (s) => {
    const isDefault = s.id === defaultId
    const tags = [
      s.mine && 'Your session',
      s.lastOpened && 'Last opened',
      !s.registerTaken && 'No register yet',
    ].filter(Boolean)
    return (
      <motion.button
        key={s.id}
        onClick={() => onPick(s)}
        aria-label={`${s.title || 'Untitled session'}${tags.length ? ` — ${tags.join(', ')}` : ''}`}
        whileTap={reduced ? undefined : { scale: 0.98 }}
        style={{
          display: 'flex', alignItems: 'center', gap: 11, width: '100%', minHeight: 56,
          padding: '10px 13px', textAlign: 'left', borderRadius: 14, cursor: 'pointer',
          fontFamily: 'inherit', WebkitTapHighlightColor: 'transparent',
          border: `1px solid ${isDefault ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.08)'}`,
          background: isDefault ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.04)',
        }}
      >
        <span aria-hidden="true" style={{
          width: 8, height: 8, borderRadius: 99, background: '#22C55E', flexShrink: 0,
          boxShadow: '0 0 0 3px rgba(34,197,94,0.22)',
        }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{
            display: 'block', fontSize: 14.5, fontWeight: 800, color: '#fff', lineHeight: 1.25,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>
            {s.title || `Untitled ${terms.session || 'session'}`}
          </span>
          <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.66)', marginTop: 2 }}>
            {[
              s.start_time && `${hhmm(s.start_time)}${s.end_time ? `–${hhmm(s.end_time)}` : ''}`,
              s.venueName || s.location,
              s.total ? `${s.signedIn || 0} of ${s.total} signed in` : `${s.signedIn || 0} signed in`,
            ].filter(Boolean).join(' · ')}
          </span>
          {tags.length > 0 && (
            <span style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>
              {tags.map(tag => (
                <span key={tag} style={{
                  fontSize: 10, fontWeight: 900, letterSpacing: 0.3, textTransform: 'uppercase',
                  padding: '2px 7px', borderRadius: 99,
                  background: tag === 'No register yet' ? 'rgba(217,119,6,0.28)' : 'rgba(255,255,255,0.14)',
                  color: tag === 'No register yet' ? '#FCD34D' : 'rgba(255,255,255,0.88)',
                }}>
                  {tag}
                </span>
              ))}
            </span>
          )}
        </span>
        {isDefault
          ? <span aria-hidden="true" style={{
              width: 24, height: 24, borderRadius: '50%', flexShrink: 0,
              background: 'var(--org-solid, #33475c)', color: '#fff',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}><CheckIcon width={14} height={14} strokeWidth={2.6} /></span>
          : <ChevronRightIcon width={16} height={16} style={{ color: 'rgba(255,255,255,0.3)', flexShrink: 0 }} />}
      </motion.button>
    )
  }

  return (
    <div role="group" aria-label={title}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 4px' }}>
        <button
          onClick={onBack}
          aria-label="Back to quick actions"
          style={{
            minWidth: 44, minHeight: 44, marginLeft: -10, border: 'none', background: 'transparent',
            color: 'rgba(255,255,255,0.85)', cursor: 'pointer', fontFamily: 'inherit',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <ChevronRightIcon width={20} height={20} style={{ transform: 'rotate(180deg)' }} />
        </button>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: '#fff', lineHeight: 1.25 }}>{title}</div>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.66)', marginTop: 2 }}>
            {sessions.length} live · {signedInTotal(sessions)} signed in · {venues} venue{venues === 1 ? '' : 's'}. Nothing is written until you pick.
          </div>
        </div>
      </div>

      {sessions.length > 3 && (
        <div style={{ position: 'relative', marginTop: 12 }}>
          <span aria-hidden="true" style={{
            position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)',
            color: 'rgba(255,255,255,0.5)', display: 'flex',
          }}>
            <SearchIcon width={17} height={17} />
          </span>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={`Search ${terms.sessions || 'sessions'} or venues`}
            aria-label={`Search ${terms.sessions || 'sessions'} or venues`}
            style={{
              width: '100%', boxSizing: 'border-box', minHeight: 46,
              padding: '11px 12px 11px 38px', borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)',
              color: '#fff', fontSize: 16, fontFamily: 'inherit', outline: 'none',
            }}
          />
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 12 }}>
        {groups.length === 0 && (
          <div style={{ padding: '18px 12px', fontSize: 13, fontWeight: 600, color: 'rgba(255,255,255,0.66)', textAlign: 'center' }}>
            No {terms.session || 'session'} matches “{query}”.
          </div>
        )}
        {groups.map(group => (
          <React.Fragment key={group.label}>
            <div style={{
              fontSize: 11, fontWeight: 800, letterSpacing: 0.9, textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.55)', padding: '6px 4px 0',
            }}>
              {group.label}
            </div>
            {group.items.map(row)}
          </React.Fragment>
        ))}

        {allowGeneral && (
          <motion.button
            onClick={() => onPick(null)}
            whileTap={reduced ? undefined : { scale: 0.98 }}
            style={{
              display: 'flex', alignItems: 'center', gap: 11, width: '100%', minHeight: 52,
              padding: '10px 13px', textAlign: 'left', borderRadius: 14, cursor: 'pointer',
              fontFamily: 'inherit', marginTop: 6,
              border: '1px dashed rgba(255,255,255,0.24)', background: 'transparent',
              color: 'rgba(255,255,255,0.85)', fontSize: 13.5, fontWeight: 800,
            }}
          >
            {generalLabel}
          </motion.button>
        )}
      </div>
    </div>
  )
}
