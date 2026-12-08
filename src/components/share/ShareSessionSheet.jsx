import React, { useMemo, useState } from 'react'
import SessionSheet from '../sessions/SessionSheet'
import ShareTodayCard from '../hub/ShareTodayCard'
import ShareSessionCard from './ShareSessionCard'
import SessionReminderPanel from './SessionReminderPanel'
import { isSessionToday } from '../../lib/shareSession'
import { londonDate } from '../../lib/sessionPhase'
import { useIsMobile } from '../../hooks/useIsMobile'

// ─── SHARE SESSION ───────────────────────────────────────────────────────────
// Opened from a session card (••• → Share) or its details. Two tabs: Share,
// the ticket card with WhatsApp, the share sheet, copy and save; and Email
// reminder, for people who can send newsletters.
//
// On the day of the session the card hands over to Share today: the same
// card Home shows, with this session picked out among today's others, so on
// the day there is one card to send. "Just this one" stays a tap away.

const tabBtn = on => ({
  flex: 1, minHeight: 44, borderRadius: 11, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 850,
  background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text3)', boxShadow: on ? '0 2px 8px rgba(15,23,42,0.1)' : 'none',
})

export function Tabs({ value, onChange, items, label }) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 14, background: 'var(--surface2)', border: '1px solid var(--border)', marginBottom: 14 }}>
      {items.map(([key, text]) => (
        <button key={key} type="button" role="tab" aria-selected={value === key} onClick={() => onChange(key)} style={tabBtn(value === key)}>{text}</button>
      ))}
    </div>
  )
}

export default function ShareSessionSheet({ org, terms, session, staffNames = [], expected = 0, todaySessions = [], todayStaff = {}, todayBooked = {}, canEmail, userId, initialTab = 'share', onClose }) {
  const isMobile = useIsMobile()
  const today = isSessionToday(session)
  const [tab, setTab] = useState(canEmail ? initialTab : 'share')
  const [scope, setScope] = useState(today ? 'today' : 'one')
  const shareToday = useMemo(() => (today ? todaySessions : []), [today, todaySessions])

  return (
    <SessionSheet title={`Share ${terms?.session || 'session'}`} width={520}
      subtitle={today ? `It's on today, so it joins today's card — or share it on its own.` : 'A card to send on WhatsApp or anywhere else, and email reminders for the people coming.'}
      onClose={onClose}>
      {canEmail && <Tabs label="Share or remind" value={tab} onChange={setTab} items={[['share', 'Share'], ['email', 'Email reminder']]} />}
      {tab === 'share' && today && shareToday.length > 0 && (
        <Tabs label="What to share" value={scope} onChange={setScope} items={[['today', shareToday.length > 1 ? `All of today · ${shareToday.length}` : "Today's card"], ['one', `Just this ${terms?.session || 'session'}`]]} />
      )}
      {tab === 'share' && (today && scope === 'today' && shareToday.length > 0
        ? <ShareTodayCard org={org} terms={terms} today={londonDate()} sessions={shareToday} sessionStaffList={todayStaff} signedInBySession={{}} bookedBySession={todayBooked} isMobile={isMobile} highlightId={session.id} />
        : <ShareSessionCard org={org} terms={terms} session={session} staffNames={staffNames} expected={expected} isMobile={isMobile} />)}
      {tab === 'email' && canEmail && <SessionReminderPanel org={org} terms={terms} session={session} staffNames={staffNames} userId={userId} />}
    </SessionSheet>
  )
}
