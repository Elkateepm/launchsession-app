import React, { useEffect, useRef, useState } from 'react'
import Icon from '../../lib/icons'
import Orbit from '../orbit/Orbit'
import { withAlpha } from '../../lib/withAlpha'
import { filterReviewItems, reviewAgeDays, reviewBucket, reviewAgeText, reviewCounts, groupReviewItems, catchUpQueue, snoozeOptions, snoozeLabel, CLOSE_OUT_REASONS } from './postSessionReview'
import { displayTitle } from '../../lib/sessionForm'
import { getQuickReviewLink } from '../forms/QuickReview'
import { KINDS, sessionTypeMeta, timeRange } from '../../lib/calendarItems'
import { londonNow } from '../../lib/sessionPhase'
import { orgBrand } from '../shared/OrgPageHero'
import { RiskRow, useSessionRisk } from '../riskassessments/SessionRiskRow'
import { useCountUp } from './HubHomeSections'
import { nextSession, countdownParts } from './homeWidgetData'
import BirthdayEmailSheet, { useBirthdaySends, recordBirthdayWhatsApp } from './BirthdayEmailSheet'
import { birthdayRecipientOptions, birthdaySendStates, birthdayWhatsApp, whatsAppUrl, londonToday } from '../../lib/birthdayEmail'
import { useInViewOnce, usePrefersReducedMotion } from './MobileHomeNav'

// Home's widgets: the week at a glance, the next session counting down, the
// birthdays coming up, what is worth planning for, and how many people came.
// Each one is a way into the page that deals with it. Colour comes from what
// a thing is (the calendar's kind colours, the organisation's own brand for
// the session card), and motion is the CSS in hubHomeKeyframes, all of which
// stops under prefers-reduced-motion.

const fmt = (iso, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(new Date(`${iso}T00:00:00Z`))
const card = { background: 'var(--surface, #fff)', border: '1px solid var(--border, #E6EAF4)', borderRadius: 20, padding: 18, minWidth: 0, boxShadow: '0 1px 2px rgba(20,26,46,.04), 0 8px 24px -14px rgba(20,26,46,.2)', position: 'relative', overflow: 'hidden' }
const heading = { margin: 0, fontSize: 16, fontWeight: 850, color: 'var(--text)', letterSpacing: -0.2, fontFamily: 'var(--font-display, inherit)' }
const linkBtn = { minHeight: 44, padding: '0 4px', border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }

function WidgetBadge({ icon, from, to }) {
  return <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', fontSize: 17, color: '#fff', background: `linear-gradient(135deg, ${from}, ${to})`, boxShadow: `0 6px 14px -6px ${withAlpha(to, '99')}`, flexShrink: 0 }}><Icon name={icon} /></span>
}

// ── This week ────────────────────────────────────────────────────────────────
export function WeekStrip({ days, terms, onPick, isMobile }) {
  const total = days.reduce((n, d) => n + d.count, 0)
  return (
    // Tighter on a phone so seven days still get 44px-wide tap targets.
    <section aria-label="This week" style={{ ...card, padding: isMobile ? 14 : card.padding }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
        <WidgetBadge icon="calendar" from="var(--org-primary, #1B9AAA)" to="#4F46E5" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>This week</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{total ? `${total} ${total === 1 ? terms.session : terms.sessions} · tap a day to open it` : `Nothing planned yet · tap a day to plan`}</div>
        </div>
      </div>
      <div role="list" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: isMobile ? 2 : 10, margin: isMobile ? '0 -4px' : 0 }}>
        {days.map((d, i) => (
          <button key={d.iso} role="listitem" type="button" onClick={() => onPick(d.iso)}
            className={`ls-rise ls-day${d.isToday ? ' ls-today-pulse' : ''}`}
            aria-label={`${fmt(d.iso, { weekday: 'long', day: 'numeric', month: 'long' })}: ${d.count ? `${d.count} ${d.count === 1 ? terms.session : terms.sessions}` : 'nothing planned'}${d.holiday ? `, ${d.holiday}` : ''}`}
            style={{
              animationDelay: `${120 + i * 50}ms`,
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, minHeight: isMobile ? 74 : 92, padding: isMobile ? '8px 2px' : '12px 4px',
              borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit', minWidth: 0, position: 'relative',
              border: d.isToday ? 'none' : '1px solid var(--border)',
              background: d.isToday ? 'linear-gradient(160deg, var(--org-solid, var(--org-primary)), #4F46E5)' : d.isPast ? 'var(--surface2)' : d.count ? 'var(--org-a05)' : 'var(--surface)',
              color: d.isToday ? '#fff' : d.isPast ? 'var(--text3)' : 'var(--text)',
              transition: 'transform .18s ease, box-shadow .18s ease',
            }}>
            <span style={{ fontSize: 10.5, fontWeight: 850, letterSpacing: .6, textTransform: 'uppercase', opacity: d.isToday ? .9 : 1 }}>{isMobile ? d.dow[0] : d.dow}</span>
            <span style={{ fontSize: isMobile ? 18 : 22, fontWeight: 900, lineHeight: 1.05, fontVariantNumeric: 'tabular-nums' }}>{d.day}</span>
            <span aria-hidden="true" style={{ display: 'flex', gap: 3, height: 7, alignItems: 'center' }}>
              {d.kinds.slice(0, 3).map((k, j) => <span key={j} style={{ width: 7, height: 7, borderRadius: '50%', background: d.isToday ? '#fff' : KINDS[k]?.color || 'var(--org-primary)' }} />)}
              {d.count > 3 && <span style={{ fontSize: 9.5, fontWeight: 900 }}>+</span>}
            </span>
            {d.holiday && <span aria-hidden="true" title={d.holiday} style={{ position: 'absolute', top: 6, right: 6, width: 7, height: 7, borderRadius: '50%', background: d.isToday ? '#FDE68A' : '#F59E0B' }} />}
          </button>
        ))}
      </div>
    </section>
  )
}

// ── Next up ──────────────────────────────────────────────────────────────────
function useLondonClock() {
  const [now, setNow] = useState(() => londonNow().slice(0, 16))
  useEffect(() => {
    const t = setInterval(() => setNow(londonNow().slice(0, 16)), 30000)
    return () => clearInterval(t)
  }, [])
  return now
}

export function NextUpCard({ org, sessions, attendance, terms, after, canPlan, hasRegisters, onViewPlan, onOpenRegister, onPlan, onAttachRisk }) {
  const now = useLondonClock()
  const next = nextSession(sessions, now, { after })
  const brand = orgBrand(org)
  const [risk] = useSessionRisk(next?.session?.id, org?.id)
  const shell = { ...card, border: 'none', background: brand.hero, color: '#fff', padding: 20 }
  const rings = (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', width: 220, height: 220, right: -70, top: -110, borderRadius: '50%', border: `2px solid ${withAlpha(brand.secondary, '88')}` }} />
      <div style={{ position: 'absolute', width: 160, height: 160, right: 40, bottom: -120, borderRadius: '50%', border: `2px solid ${withAlpha(brand.accent, '88')}` }} />
    </div>
  )
  if (!next) {
    return (
      <section aria-label="Next up" style={shell}>
        {rings}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="ls-float" aria-hidden="true" style={{ fontSize: 34, width: 56, height: 56, display: 'grid', placeItems: 'center', borderRadius: 16, background: 'rgba(255,255,255,0.12)' }}><Icon name="🚀" /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 850, letterSpacing: 1.2, textTransform: 'uppercase', color: 'rgba(255,255,255,0.8)' }}>Next up</div>
            <div style={{ fontSize: 18, fontWeight: 900, marginTop: 3 }}>Nothing booked yet</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 2 }}>Plan the next {terms.session} and it counts down here.</div>
          </div>
        </div>
        {canPlan && <button type="button" onClick={() => onPlan()} style={{ position: 'relative', marginTop: 16, width: '100%', minHeight: 46, borderRadius: 12, border: 'none', background: '#fff', color: brand.ink, fontSize: 14, fontWeight: 850, cursor: 'pointer', fontFamily: 'inherit' }}>Plan a {terms.session} →</button>}
      </section>
    )
  }
  const s = next.session
  const meta = sessionTypeMeta(s.session_type)
  const booked = (attendance || []).filter(a => a.session_id === s.id).length
  const soon = next.minutes <= 60
  const parts = countdownParts(next.minutes)
  return (
    <section aria-label="Next up" style={shell}>
      {rings}
      <div style={{ position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 850, letterSpacing: 1.2, textTransform: 'uppercase', color: 'rgba(255,255,255,0.85)' }}>Next up</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 800, padding: '4px 10px', borderRadius: 99, background: 'rgba(255,255,255,0.14)' }}><Icon name={meta.icon} />{meta.label}</span>
        </div>
        <div style={{ fontSize: 19, fontWeight: 900, marginTop: 8, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{s.title}</div>
        <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 3 }}>{fmt(s.session_date, { weekday: 'long', day: 'numeric', month: 'short' })}{s.start_time ? ` · ${timeRange(s.start_time, s.end_time)}` : ''}{s.location ? ` · ${s.location.split(',')[0]}` : ''}</div>

        <div aria-label={`Starts in ${parts.map(([n, u]) => `${n} ${u}`).join(' ')}`} style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          {parts.map(([n, unit]) => (
            <div key={unit} style={{ flex: '0 0 auto', minWidth: 76, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.12)', border: '1px solid rgba(255,255,255,0.18)', textAlign: 'center' }}>
              <span key={n} className="ls-tick" style={{ fontSize: 28, fontWeight: 900, lineHeight: 1, fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-display, inherit)' }}>{n}</span>
              <div style={{ fontSize: 11, fontWeight: 750, color: 'rgba(255,255,255,0.85)', marginTop: 3 }}>{unit}</div>
            </div>
          ))}
          <div style={{ flex: 1, minWidth: 0, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.08)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
            <span style={{ fontSize: 22, fontWeight: 900, lineHeight: 1 }}>{booked}</span>
            <span style={{ fontSize: 11, fontWeight: 750, color: 'rgba(255,255,255,0.85)', marginTop: 3 }}>{terms.people} booked</span>
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <RiskRow assessment={risk} required={s.risk_assessment_required !== false} compact onOpen={() => onViewPlan(s)} onAttach={onAttachRisk ? () => onAttachRisk(s) : null} />
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button type="button" onClick={() => onViewPlan(s)} style={{ flex: 1, minHeight: 46, borderRadius: 12, border: '1px solid rgba(255,255,255,0.35)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>View plan</button>
          {hasRegisters && soon && <button type="button" onClick={() => onOpenRegister(s)} style={{ flex: 1.4, minHeight: 46, borderRadius: 12, border: 'none', background: '#fff', color: brand.ink, fontSize: 14, fontWeight: 850, cursor: 'pointer', fontFamily: 'inherit' }}>Open register →</button>}
        </div>
      </div>
    </section>
  )
}

// ── Birthdays ────────────────────────────────────────────────────────────────
const AVATAR_HUES = ['#EC4899', '#F97316', '#8B5CF6', '#06B6D4', '#10B981', '#F59E0B']

// canEmail: staff, managers, admins and owners can wish each birthday from
// here (the server checks again). The parent or carer is the default
// recipient; a young person turning 13 or older with their own contact
// details on file can also be wished directly. Email and WhatsApp are
// independent per recipient — either may be used, or both — and every
// claim is made server-side, so two members of staff can never send the
// same message twice. A WhatsApp row reads "WhatsApp opened", not "Sent":
// the tap opens the chat with the message typed, and only the staff
// member's own send inside WhatsApp delivers it.
export function BirthdaysCard({ items, terms, onOpen, org, canEmail = false, senderName }) {
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState(null)
  const [waError, setWaError] = useState('')
  const [recipientByChild, setRecipientByChild] = useState({})
  const shown = showAll ? items : items.slice(0, 4)
  const [sends, markSent] = useBirthdaySends(canEmail ? items.map(b => b.person.id).filter(Boolean) : [])
  if (!items.length) return null

  const openWhatsApp = (b, option) => {
    const url = whatsAppUrl(option.phone, birthdayWhatsApp({ child: b.person, orgName: org?.name, today: londonToday(), recipient: option.recipient }))
    if (!url) return
    // Open inside the tap: a window.open after an await is a popup to the
    // browser. The record runs behind it, optimistic, and unmarks itself
    // if the server did not store it.
    window.open(url, '_blank', 'noopener')
    const year = b.date.slice(0, 4)
    setWaError('')
    markSent(b.person.id, year, { channel: 'whatsapp', recipient: option.recipient, status: 'shared', sent_by_name: senderName || null })
    recordBirthdayWhatsApp(b.person.id, option.recipient)
      .then(row => markSent(b.person.id, year, row))
      .catch(err => { markSent(b.person.id, year, null, option.recipient, 'whatsapp'); setWaError(err?.message || 'The WhatsApp wish could not be recorded. The chat is open — the button is back so you can record it.') })
  }

  const statePill = (row, channel, isToday) => (
    <span role="status" title={channel === 'whatsapp'
        ? (row.sent_by_name ? `WhatsApp opened by ${row.sent_by_name}` : 'Birthday WhatsApp opened')
        : (row.sent_by_name ? `Emailed by ${row.sent_by_name}` : 'Birthday email sent')}
      style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', borderRadius: 12, fontSize: 13, fontWeight: 800, color: isToday ? '#047857' : 'var(--ok-text, #047857)', background: isToday ? '#ECFDF5' : 'var(--ok-bg, #ECFDF5)' }}>
      {channel === 'whatsapp' ? '✓ WhatsApp opened' : row.status === 'sending' ? 'Sending' : '✓ Emailed'}
    </span>
  )

  return (
    <section aria-label="Birthdays this week" style={card}>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 5, background: 'linear-gradient(90deg, #EC4899, #F97316, #FACC15)' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span className="ls-wiggle" aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', fontSize: 19, background: 'linear-gradient(135deg, #FCE7F3, #FFEDD5)', flexShrink: 0 }}>🎂</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>Birthdays this week</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{items.length} coming up. {canEmail ? 'Send a birthday message from you all.' : 'A card or a cheer goes a long way.'}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {shown.map((b, i) => {
          const hue = AVATAR_HUES[i % AVATAR_HUES.length]
          const name = [b.person.first_name, b.person.last_name].filter(Boolean).join(' ')
          const year = b.date.slice(0, 4)
          const options = canEmail && b.person.id ? birthdayRecipientOptions(b.person, londonToday()) : []
          const directOption = options.find(o => o.recipient === 'young_person')
          const parentOption = options.find(o => o.recipient === 'parent')
          const chosen = recipientByChild[b.person.id]
          const selected = options.find(o => o.recipient === chosen)
            || (parentOption?.available ? parentOption : directOption || parentOption)
          const states = birthdaySendStates(sends, b.person.id, year)
          const selectedStates = selected ? states[selected.recipient] : { email: null, whatsapp: null }
          const anyContact = options.some(o => o.available)
          const actionBtn = { minHeight: 44, padding: '0 14px', borderRadius: 12, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
          const recipientBtn = (active) => ({
            minHeight: 44, padding: '0 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit',
            border: active ? 'none' : '1px solid var(--border)',
            background: active ? 'var(--org-solid, var(--org-primary))' : 'var(--surface)',
            color: active ? 'var(--org-on-solid, #fff)' : 'var(--text2)',
          })
          return (
            <div key={`${b.person.id || name}-${b.date}`} className="ls-rise" style={{ animationDelay: `${150 + i * 60}ms`, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '8px 10px', borderRadius: 14, background: b.isToday ? 'linear-gradient(90deg, #FDF2F8, #FFF7ED)' : 'var(--surface2)' }}>
              <span style={{ flex: '1 1 170px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 900, color: '#fff', background: hue, boxShadow: `0 0 0 3px ${withAlpha(hue, '33')}`, flexShrink: 0 }}>{(b.person.first_name || '?')[0]}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: b.isToday ? '#111827' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  <span style={{ display: 'block', fontSize: 12, color: b.isToday ? '#9D174D' : 'var(--text3)', fontWeight: b.isToday ? 800 : 500 }}>{b.isToday ? `Turns ${b.age} today 🎉` : `Turns ${b.age} on ${fmt(b.date, { weekday: 'long' })}`}</span>
                </span>
              </span>
              {canEmail && (anyContact && selected ? (
                <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8, flex: '1 1 240px', minWidth: 0 }}>
                  {directOption && (
                    <span role="group" aria-label={`Who to send ${b.person.first_name || 'this'} birthday message to`} style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}>
                      {options.map(o => (
                        <button key={o.recipient} type="button" aria-pressed={selected.recipient === o.recipient}
                          onClick={() => setRecipientByChild(s => ({ ...s, [b.person.id]: o.recipient }))}
                          style={recipientBtn(selected.recipient === o.recipient)}>
                          {o.label}
                        </button>
                      ))}
                    </span>
                  )}
                  <span style={{ display: 'inline-flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 8 }}>
                    {selectedStates.email
                      ? statePill(selectedStates.email, 'email', b.isToday)
                      : selected.email && (
                        <button type="button" onClick={() => setOpen({ item: b, recipient: selected.recipient })}
                          aria-label={`Send ${b.person.first_name || 'them'} a birthday email${selected.recipient === 'young_person' ? ' directly' : ''}`}
                          style={{ ...actionBtn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }}>
                          {selected.whatsapp && !selectedStates.whatsapp ? '🎉 Email' : '🎉 Send birthday email'}
                        </button>
                      )}
                    {selectedStates.whatsapp
                      ? statePill(selectedStates.whatsapp, 'whatsapp', b.isToday)
                      : selected.whatsapp && (
                        <button type="button" onClick={() => openWhatsApp(b, selected)}
                          aria-label={`Send ${b.person.first_name || 'them'} a birthday WhatsApp${selected.recipient === 'young_person' ? ' directly' : ''}`}
                          style={{ ...actionBtn, border: 'none', background: '#25D366', color: '#073B2A' }}>
                          {selected.email && !selectedStates.email ? '💬 WhatsApp' : '💬 Send WhatsApp'}
                        </button>
                      )}
                    {!selected.available && (
                      <span style={{ fontSize: 12, color: b.isToday ? '#6B7280' : 'var(--text3)', alignSelf: 'center' }}>
                        {selected.recipient === 'young_person' ? 'No direct contact details' : 'No parent contact details'}
                      </span>
                    )}
                  </span>
                </span>
              ) : (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                  <span style={{ fontSize: 12, color: b.isToday ? '#6B7280' : 'var(--text3)' }}>No contact details</span>
                  {onOpen && <button type="button" onClick={onOpen} aria-label={`Add contact details for ${b.person.first_name || 'them'}`} style={linkBtn}>Add →</button>}
                </span>
              ))}
            </div>
          )
        })}
      </div>
      {waError && <div role="alert" style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--danger-bg, #FEF2F2)', color: 'var(--danger-text, #B91C1C)', fontSize: 13, fontWeight: 700 }}>{waError}</div>}
      {canEmail && <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8 }}>Email, WhatsApp, or both — to the parent or carer, or directly to young people turning 13+ with their own contact details. WhatsApp opens the chat with the message typed; you press send.</div>}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
        {items.length > 4 && <button type="button" onClick={() => setShowAll(v => !v)} aria-expanded={showAll} style={linkBtn}>{showAll ? 'Show fewer' : `See all ${items.length}`}</button>}
        {onOpen && <button type="button" onClick={onOpen} style={linkBtn}>{terms.People} →</button>}
      </div>
      {open && <BirthdayEmailSheet org={org} item={open.item} terms={terms} senderName={senderName} recipient={open.recipient}
        onClose={() => setOpen(null)}
        onSent={row => markSent(open.item.person.id, open.item.date.slice(0, 4), row)} />}
    </section>
  )
}

// ── Worth planning for ───────────────────────────────────────────────────────
export function ComingUpCard({ data, terms, today, canPlan, onPlan }) {
  const { holiday, idea } = data
  if (!holiday && !idea) return null
  const rows = [
    holiday && {
      key: 'holiday', icon: '🏖️', from: '#F59E0B', to: '#F97316',
      title: holiday.now ? `${holiday.label} are on` : `${holiday.label} in ${holiday.inDays} day${holiday.inDays === 1 ? '' : 's'}`,
      detail: `${fmt(holiday.start, { day: 'numeric', month: 'short' })} – ${fmt(holiday.end, { day: 'numeric', month: 'short' })} (approx.)`,
      action: `Plan a holiday ${terms.session}`,
      date: holiday.now ? today : holiday.start,
    },
    idea && {
      key: 'idea', icon: '✨', from: '#8B5CF6', to: '#EC4899',
      title: idea.name,
      detail: idea.inDays === 0 ? 'Today' : `${fmt(idea.date, { weekday: 'long', day: 'numeric', month: 'short' })} · in ${idea.inDays} day${idea.inDays === 1 ? '' : 's'}`,
      action: 'Plan something for it',
      date: idea.date,
    },
  ].filter(Boolean)
  return (
    <section aria-label="Worth planning for" style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <WidgetBadge icon="✨" from="#8B5CF6" to="#EC4899" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>Worth planning for</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>Holidays and days to build a {terms.session} around.</div>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        {rows.map((r, i) => (
          <div key={r.key} className="ls-rise" style={{ animationDelay: `${160 + i * 70}ms`, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: 12, borderRadius: 16, background: `linear-gradient(120deg, ${withAlpha(r.from, '14')}, ${withAlpha(r.to, '0f')})`, border: `1px solid ${withAlpha(r.from, '33')}` }}>
            <WidgetBadge icon={r.icon} from={r.from} to={r.to} />
            <div style={{ flex: '1 1 160px', minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 850, color: 'var(--text)' }}>{r.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 1 }}>{r.detail}</div>
            </div>
            {canPlan && <button type="button" onClick={() => onPlan(r.date)} style={{ minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>{r.action} →</button>}
          </div>
        ))}
      </div>
    </section>
  )
}

// ── Arrivals ─────────────────────────────────────────────────────────────────
export function ArrivalsCard({ weeks, terms, onOpen }) {
  const thisWeek = weeks[weeks.length - 1]?.count || 0
  const lastWeek = weeks[weeks.length - 2]?.count || 0
  const n = useCountUp(thisWeek, 900)
  const max = Math.max(1, ...weeks.map(w => w.count))
  if (!weeks.some(w => w.count)) return null
  const change = lastWeek ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null
  return (
    <section aria-label="Arrivals" style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <WidgetBadge icon="children" from="#10B981" to="#0EA5E9" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>Arrivals</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{terms.People} signed in, week by week</div>
        </div>
        {onOpen && <button type="button" onClick={onOpen} style={linkBtn}>Reports →</button>}
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14 }}>
        <div style={{ flexShrink: 0 }}>
          <div style={{ fontSize: 34, fontWeight: 900, lineHeight: 1, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-display, inherit)' }}>{n}</div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>this week</div>
          {change != null && <div style={{ fontSize: 12, fontWeight: 850, marginTop: 4, color: change >= 0 ? 'var(--ok-text)' : 'var(--warn-text)' }}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)}% on last week</div>}
        </div>
        <div aria-hidden="true" style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: 6, height: 84 }}>
          {weeks.map((w, i) => (
            <div key={w.weekStart} title={`Week of ${fmt(w.weekStart, { day: 'numeric', month: 'short' })}: ${w.count}`} className="ls-bar"
              style={{ animationDelay: `${200 + i * 60}ms`, flex: 1, height: `${Math.max(6, (w.count / max) * 100)}%`, borderRadius: 8,
                background: i === weeks.length - 1 ? 'linear-gradient(180deg, #34D399, #0EA5E9)' : 'linear-gradient(180deg, var(--org-a35, #9FD8DF), var(--org-a20, #CDEDF1))' }} />
          ))}
        </div>
      </div>
    </section>
  )
}

// ── Post session review ──────────────────────────────────────────────────────
// Sessions that have just finished, with the three things that follow one:
// send participants a questionnaire, write the lead's reflection, and read the
// session report. The list runs newest first, so the session that just
// ended is at the top while it is fresh; the header still says how long
// the oldest has waited. Questionnaires go through the Forms sender, opened
// on this session with the group already picked; the Quick review link can
// also be copied straight from here, and its QR code shown while the day is
// still today.
const reviewDay = iso => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short' })

// Copy text without a prompt: the clipboard API where it exists, a hidden
// textarea where it does not.
async function copyText(text) {
  if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return }
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  const ok = document.execCommand ? document.execCommand('copy') : false
  document.body.removeChild(ta)
  if (!ok) throw new Error('Could not copy the link.')
}

// Progress ring: the arc fills as reflections are written. On mobile the
// arc sweeps in when the card first reaches the screen and sweeps again
// when a reflection lands; desktop and reduced-motion render it settled.
function ReviewRing({ done, total, size = 40, animate = false, stroke }) {
  const r = (size - 8) / 2
  const c = 2 * Math.PI * r
  const frac = total ? done / total : 1
  const reduced = usePrefersReducedMotion()
  const ringRef = useRef(null)
  const inView = useInViewOnce(ringRef)
  const sweeping = animate && !reduced
  const [shown, setShown] = useState(sweeping ? 0 : frac)
  useEffect(() => { if (!sweeping || inView) setShown(frac) }, [frac, inView, sweeping])
  const width = size < 48 ? 5 : 6
  return (
    <svg ref={ringRef} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${done} of ${total} reflections done`} style={{ flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={width} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={stroke || 'var(--org-solid, var(--org-primary))'} strokeWidth={width} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - shown)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={sweeping ? { transition: 'stroke-dashoffset .9s cubic-bezier(0.22,0.8,0.3,1)' } : undefined} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" style={{ fontSize: Math.max(9, Math.round(size * 0.27)), fontWeight: 900, fill: 'var(--text)' }}>{done}/{total}</text>
    </svg>
  )
}

// The slim bar under the header: the same fraction as the ring, readable at
// a glance across the card's width. It animates when a reflection lands;
// reduced-motion jumps straight there.
function ReviewProgressBar({ done, total }) {
  const reduced = usePrefersReducedMotion()
  const frac = total ? done / total : 1
  const [shown, setShown] = useState(reduced ? frac : 0)
  useEffect(() => { setShown(frac) }, [frac])
  return (
    <div role="progressbar" aria-label="Reflections progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-valuetext={`${done} of ${total} reflections done`}
      style={{ height: 6, borderRadius: 99, background: 'var(--border)', marginTop: 12, overflow: 'hidden' }}>
      <div style={{ height: '100%', width: `${shown * 100}%`, borderRadius: 99, background: 'var(--ok-text, #17724C)', transition: reduced ? undefined : 'width .65s ease' }} />
    </div>
  )
}

// Age colour fades with age — green while fresh, sky same-day, amber
// yesterday, grey when older. Never red: a stale reflection is a
// close-out, not a failure.
const BUCKET_TONES = {
  justFinished: { background: 'var(--ok-bg)', color: 'var(--ok-text)' },
  earlierToday: { background: 'var(--org-a10, var(--surface2))', color: 'var(--org-ink)' },
  yesterday: { background: 'var(--warn-bg)', color: 'var(--warn-text)' },
  older: { background: 'var(--surface2, var(--surface))', color: 'var(--text3)' },
  snoozed: { background: 'rgba(124,58,237,.12)', color: '#6D28D9' },
}
const agePill = (bucket, text) => (
  <span style={{ fontSize: 11, fontWeight: 850, padding: '3px 8px', borderRadius: 99, whiteSpace: 'nowrap', flexShrink: 0, ...(BUCKET_TONES[bucket] || BUCKET_TONES.older) }}>{text}</span>
)
const stateChip = (ok, text) => (
  <span style={{ fontSize: 11, fontWeight: 850, padding: '3px 8px', borderRadius: 99, whiteSpace: 'nowrap', flexShrink: 0, background: ok ? 'var(--ok-bg)' : 'var(--surface2, var(--surface))', color: ok ? 'var(--ok-text)' : 'var(--text3)' }}>{text}</span>
)
const timeOf = t => String(t || '').slice(0, 5)

export function PostSessionReviewCard({ items, live = null, terms, audiences, org, userId, onAsk, onReflect, onReport, onQuick, onAll, onQuestionnaireSent, onSnooze, onUnsnooze, onCloseOut, animateRing = false }) {
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState(null)
  const [askMenuFor, setAskMenuFor] = useState(null)
  const [askFor, setAskFor] = useState(null)
  const [laterFor, setLaterFor] = useState(null)
  const [closeFor, setCloseFor] = useState(null)
  const [closeReason, setCloseReason] = useState(null)
  const [showAllWaiting, setShowAllWaiting] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const [note, setNote] = useState(null)
  const noteTimer = useRef(null)
  useEffect(() => () => { if (noteTimer.current) clearTimeout(noteTimer.current) }, [])
  const now = new Date()
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' })

  // Items from the model arrive classified; derive the same fields here so
  // the card also stands alone. Waiting is ended + reflection due only —
  // the questionnaire never makes a session wait, and reflected sessions
  // are done, so headline, ring and list always reconcile.
  const liveList = Array.isArray(live) ? live : live ? [live] : []
  const classified = items.map(i => {
    const waiting = i.waiting != null ? i.waiting : !!i.reflectionDue && !i.snoozed
    const snoozed = !!i.snoozed
    return {
      ...i,
      waiting, snoozed,
      done: i.done != null ? i.done : !i.reflectionDue,
      bucket: i.bucket || reviewBucket(i.session, now),
      ageText: i.ageText || reviewAgeText(i.session, now),
      ageDays: i.ageDays != null ? i.ageDays : reviewAgeDays(i.session.session_date, today),
      canCloseOut: i.canCloseOut != null ? i.canCloseOut : waiting && reviewAgeDays(i.session.session_date, today) >= 3,
    }
  })
  // Freshest first within each state, whatever order items arrived in.
  const endKey = i => `${i.session.session_date || ''}T${i.session.end_time || ''}`
  classified.sort((a, b) => ((a.waiting ? 0 : a.snoozed ? 1 : 2) - (b.waiting ? 0 : b.snoozed ? 1 : 2)) || endKey(b).localeCompare(endKey(a)))
  if (!classified.length && !liveList.length) return null
  const counts = reviewCounts(classified)
  const waitingItems = classified.filter(i => i.waiting)
  const snoozedItems = classified.filter(i => i.snoozed)
  const doneItems = classified.filter(i => i.done)
  const groups = groupReviewItems(classified)
  const queue = catchUpQueue(classified)
  const hero = waitingItems[0] || null
  const caughtUp = counts.waiting === 0 && counts.snoozed === 0
  const nextLive = liveList[0] || null
  const hasMenu = audiences.length > 0 || !!onReport
  // Keep the card short: the freshest few waiting, the rest behind one tap.
  const WAITING_SHOWN = 4
  let waitingBudget = showAllWaiting ? Infinity : WAITING_SHOWN
  const visibleGroups = groups.map(g => {
    const take = Math.max(0, Math.min(g.items.length, waitingBudget))
    waitingBudget -= take
    return { ...g, items: g.items.slice(0, take) }
  }).filter(g => g.items.length)
  const hiddenWaiting = counts.waiting - visibleGroups.reduce((n, g) => n + g.items.length, 0)
  const doneShown = filterReviewItems(doneItems, { query })

  const pill = { minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }
  const primaryPill = { ...pill, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }
  const menuItem = { minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', width: '100%', display: 'flex', alignItems: 'center', gap: 8 }
  const subMenuItem = { ...menuItem, marginLeft: 14, width: 'calc(100% - 14px)' }
  const showMoreBtn = { width: '100%', minHeight: 46, marginTop: 12, borderRadius: 12, border: '1.5px dashed var(--border)', background: 'var(--surface)', color: 'var(--org-ink)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
  const groupHead = { display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 14, marginBottom: 4 }
  const groupLabel = { fontSize: 10.5, fontWeight: 900, letterSpacing: 1.1, textTransform: 'uppercase', color: 'var(--text3)' }
  const groupHint = { fontSize: 11.5, color: 'var(--text3)' }

  const flash = (id, text, kind = 'ok') => {
    setNote({ id, text, kind })
    if (noteTimer.current) clearTimeout(noteTimer.current)
    noteTimer.current = setTimeout(() => setNote(null), 5000)
  }
  const closeMenus = () => { setMenuFor(null); setAskMenuFor(null); setAskFor(null); setLaterFor(null) }

  const copyLink = async (s) => {
    try {
      const url = await getQuickReviewLink({ org, session: s, userId })
      await copyText(url)
      flash(s.id, '✓ Link copied — share it with anyone who came.')
      closeMenus()
      if (onQuestionnaireSent) onQuestionnaireSent()
    } catch (e) {
      flash(s.id, e?.message || 'Could not copy the link.', 'error')
    }
  }

  const snooze = async (s, option) => {
    closeMenus()
    if (!onSnooze) return
    const ok = await onSnooze(s, option.until)
    flash(s.id, ok === false ? 'Could not snooze — check your connection.' : `${displayTitle(s)} snoozed. It will resurface ${option.label.toLowerCase()} — no nagging before.`, ok === false ? 'error' : 'ok')
  }
  const unsnooze = async (s) => {
    if (!onUnsnooze) return
    const ok = await onUnsnooze(s)
    if (ok === false) flash(s.id, 'Could not bring it back — check your connection.', 'error')
  }
  const closeOut = async (item, reason) => {
    if (!onCloseOut || !reason) return
    const ok = await onCloseOut(item.session, reason)
    setCloseFor(null); setCloseReason(null)
    flash(item.session.id, ok === false ? 'Could not close it out — check your connection.' : `${displayTitle(item.session)} closed out. It is in All reviews if you ever need it.`, ok === false ? 'error' : 'ok')
  }
  const closeAllOlder = async () => {
    const older = waitingItems.filter(i => i.bucket === 'older' && i.canCloseOut)
    for (const item of older) await onCloseOut(item.session, 'Went as planned') // eslint-disable-line no-await-in-loop
    flash('bulk', `${older.length} older ${terms.sessions} closed out. Home is clear — history kept in All reviews.`)
  }

  // The overflow menu, shared by every row. Inline expansion, not floating:
  // the card clips its overflow.
  const rowExtras = (s) => (
    <>
      {menuFor === s.id && (
        <div role="menu" aria-label={`More actions for ${displayTitle(s)}`} style={{ display: 'grid', gap: 6, marginTop: 8 }}>
          {audiences.length > 0 && (
            <>
              <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={askMenuFor === s.id}
                onClick={() => setAskMenuFor(askMenuFor === s.id ? null : s.id)} style={menuItem}>
                Send questionnaire {askMenuFor === s.id ? '▴' : '▾'}
              </button>
              {askMenuFor === s.id && (
                <>
                  <button type="button" role="menuitem" onClick={() => { closeMenus(); setAskFor(s.id) }} style={subMenuItem}>Email to attendees</button>
                  {org?.id && <button type="button" role="menuitem" onClick={() => copyLink(s)} style={subMenuItem}>Copy feedback link</button>}
                  {onQuick && s.session_date === today && <button type="button" role="menuitem" onClick={() => { closeMenus(); onQuick(s) }} style={subMenuItem}><Icon name="📱" /> Show QR code</button>}
                </>
              )}
            </>
          )}
          {onReport && <button type="button" role="menuitem" onClick={() => { closeMenus(); onReport(s) }} style={menuItem}>Report</button>}
        </div>
      )}
      {askFor === s.id && <div role="group" aria-label={`Who to send the questionnaire to for ${displayTitle(s)}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginTop: 8 }}>
        {audiences.map(a => (
          <button key={a.key} type="button" onClick={() => onAsk(s, a.key)}
            style={{ minHeight: 52, padding: '8px 10px', borderRadius: 11, border: `1.5px solid ${withAlpha(a.color, '55')}`, background: withAlpha(a.color, '12'), color: 'var(--text)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 850 }}><Icon name={a.icon} /> {a.label(terms)}</span>
            <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>{a.hint}</span>
          </button>
        ))}
      </div>}
    </>
  )

  const overflowBtn = (s) => hasMenu && (
    <button type="button" aria-haspopup="menu" aria-expanded={menuFor === s.id} aria-label={`More actions for ${displayTitle(s)}`}
      onClick={() => { setMenuFor(menuFor === s.id ? null : s.id); setAskMenuFor(null); setAskFor(null); setLaterFor(null) }}
      style={{ width: 44, height: 44, minHeight: 44, borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 16, fontWeight: 900, letterSpacing: 1, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>⋯</button>
  )

  const questionnaireLine = (sent, replies) => audiences.length > 0
    ? (sent > 0 ? `Questionnaire sent · ${replies} ${replies === 1 ? 'reply' : 'replies'}` : 'No questionnaire sent yet')
    : null

  const contextChips = (item) => {
    const s = item.session
    const chips = []
    if (item.attendance && item.attendance.total > 0) chips.push(`${item.attendance.attended} attended of ${item.attendance.total} booked`)
    if (item.attendance?.stillIn > 0) chips.push(`${item.attendance.stillIn} still signed in`)
    if (s.closed_at) chips.push('Register closed')
    else if (item.waiting) chips.push('Register still open — close it first')
    if (item.leadName) chips.push(item.leadName === 'You' ? 'You led' : `Led by ${item.leadName}`)
    const quest = questionnaireLine(item.sent, item.replies)
    if (quest) chips.push(quest)
    if (!chips.length) return null
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 5 }}>
        {chips.map(c => <span key={c} style={{ fontSize: 11, fontWeight: 750, padding: '2px 7px', borderRadius: 99, background: 'var(--surface2, var(--surface))', color: 'var(--text3)' }}>{c}</span>)}
      </div>
    )
  }

  const metaLine = (s) => [reviewDay(s.session_date), s.start_time && s.end_time ? `${timeOf(s.start_time)}–${timeOf(s.end_time)}` : null, s.location]
    .filter(Boolean).join(' · ')

  const renderWaiting = (item, isHero) => {
    const s = item.session
    const stale = item.bucket === 'older'
    return (
      <div key={s.id} className="ls-rise" style={{
        marginTop: 8, borderRadius: 14, padding: '11px 10px 11px 13px',
        background: isHero ? 'var(--org-a05, var(--surface2))' : 'var(--surface)',
        border: `1px solid ${isHero ? 'var(--org-a20, var(--border))' : 'var(--border)'}`,
        opacity: stale ? 0.82 : 1,
      }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {agePill(item.bucket, item.ageText)}
            <div style={{ fontSize: isHero ? 15.5 : 14, fontWeight: 900, color: 'var(--text)', lineHeight: 1.25, marginTop: 5 }}>{displayTitle(s)}</div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{metaLine(s)}</div>
            {contextChips(item)}
          </div>
          {overflowBtn(s)}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {stale && item.canCloseOut && onCloseOut ? (
            <>
              <button type="button" onClick={() => { setCloseFor(closeFor === s.id ? null : s.id); setCloseReason(null); closeMenus() }} style={primaryPill}>Close out</button>
              {onReflect && <button type="button" onClick={() => onReflect(s)} style={pill}>Add a late note</button>}
            </>
          ) : (
            <>
              {onReflect && <button type="button" onClick={() => onReflect(s)} style={primaryPill}>{item.bucket === 'justFinished' ? 'Reflect now · 1 min' : 'Reflect · 1 min'}</button>}
              {onSnooze && <button type="button" aria-expanded={laterFor === s.id} onClick={() => { setLaterFor(laterFor === s.id ? null : s.id); setMenuFor(null) }} style={pill}>Later</button>}
            </>
          )}
        </div>
        {laterFor === s.id && (
          <div role="group" aria-label={`Snooze ${displayTitle(s)}`} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {snoozeOptions(now).map(o => (
              <button key={o.key} type="button" onClick={() => snooze(s, o)}
                style={{ ...pill, borderColor: 'rgba(124,58,237,.4)', color: '#6D28D9' }}>{o.label}</button>
            ))}
          </div>
        )}
        {closeFor === s.id && (
          <div role="group" aria-label={`Close out ${displayTitle(s)}`} style={{ marginTop: 10, padding: 11, borderRadius: 12, background: 'var(--surface2, var(--surface))' }}>
            <div style={{ fontSize: 13, fontWeight: 850, color: 'var(--text)' }}>Close this {terms.session} out</div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>It leaves Home and stays in All reviews as closed without a reflection. Pick a reason so the record still means something.</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 9 }}>
              {CLOSE_OUT_REASONS.map(r => (
                <button key={r} type="button" aria-pressed={closeReason === r} onClick={() => setCloseReason(r)}
                  style={{ ...pill, ...(closeReason === r ? { background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', border: 'none' } : null) }}>{r}</button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
              <button type="button" disabled={!closeReason} onClick={() => closeOut(item, closeReason)}
                style={{ ...primaryPill, opacity: closeReason ? 1 : 0.45 }}>Close out {terms.session}</button>
              <button type="button" onClick={() => { setCloseFor(null); setCloseReason(null) }} style={pill}>Cancel</button>
            </div>
          </div>
        )}
        {note?.id === s.id && (
          <div role={note.kind === 'error' ? 'alert' : 'status'} style={{ marginTop: 8, fontSize: 12.5, fontWeight: 750, color: note.kind === 'error' ? 'var(--danger-text)' : 'var(--ok-text)' }}>{note.text}</div>
        )}
        {rowExtras(s)}
      </div>
    )
  }

  const renderSnoozed = (item) => {
    const s = item.session
    return (
      <div key={s.id} className="ls-rise" style={{ marginTop: 8, borderRadius: 14, padding: '11px 10px 11px 13px', border: '1px solid var(--border)', background: 'var(--surface)' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            {agePill('snoozed', snoozeLabel(item.snoozedUntil, now))}
            <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)', marginTop: 5 }}>{displayTitle(s)}</div>
            <div style={{ fontSize: 12, color: 'var(--text3)' }}>{metaLine(s)}</div>
          </div>
          {overflowBtn(s)}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
          {onReflect && <button type="button" onClick={() => onReflect(s)} style={primaryPill}>Reflect now anyway</button>}
          {onUnsnooze && <button type="button" onClick={() => unsnooze(s)} style={pill}>Bring back</button>}
        </div>
        {note?.id === s.id && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, fontWeight: 750, color: 'var(--danger-text)' }}>{note.text}</div>}
        {rowExtras(s)}
      </div>
    )
  }

  const renderDone = (item, i) => {
    const s = item.session
    return (
      <div key={s.id} className="ls-rise" style={{ animationDelay: `${i * 40}ms`, borderTop: i ? '1px solid var(--border)' : 'none', padding: '8px 0' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 52 }}>
          <span aria-hidden="true" style={{ color: 'var(--ok-text)', fontWeight: 900, flexShrink: 0 }}>✓</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{displayTitle(s)}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 1 }}>
              {metaLine(s)}{item.closedOut && s.reflection_closed_reason ? ` · Closed out — ${s.reflection_closed_reason}` : ''}{questionnaireLine(item.sent, item.replies) ? ` · ${questionnaireLine(item.sent, item.replies)}` : ''}
            </div>
            {note?.id === s.id && <div role="status" style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--ok-text)', marginTop: 2 }}>{note.text}</div>}
          </div>
          {item.hasReflection ? stateChip(true, 'Reflected') : item.closedOut ? stateChip(false, 'Closed out') : stateChip(false, 'No reflection needed')}
          {onReflect && item.hasReflection && <button type="button" onClick={() => onReflect(s)} style={pill}>Update</button>}
          {overflowBtn(s)}
        </div>
        {rowExtras(s)}
      </div>
    )
  }

  const headline = caughtUp
    ? (nextLive ? `All caught up — ${liveList.length > 1 ? `${liveList.length} sessions are` : `${displayTitle(nextLive.session)} is`} live` : 'All caught up')
    : queue.length > 1 && counts.waiting === queue.length
      ? `${queue.length} from yesterday · one short catch-up`
      : waitingItems.every(i => i.bucket === 'older') && counts.waiting > 0
        ? `${counts.waiting} older ${counts.waiting === 1 ? terms.session : terms.sessions} to close out`
        : `${counts.waiting} waiting · freshest first`
  const subline = caughtUp
    ? (nextLive ? `Reviews open as each ${terms.session} ends — next at ${timeOf(nextLive.session.end_time)}.` : `Every ended ${terms.session} reflected.`)
    : hero && hero.bucket === 'justFinished'
      ? `${displayTitle(hero.session)} ${hero.ageText.toLowerCase()} — reflect while it's fresh.`
      : queue.length > 1 && counts.waiting === queue.length
        ? 'About a minute each, then you are clear.'
        : `${counts.done} of ${counts.total} ended ${terms.sessions} reflected${liveList.length ? ` · ${liveList.length} live ${liveList.length === 1 ? terms.session : terms.sessions} not counted yet` : ''}`

  return (
    <section aria-label="Post-session review" style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
        <ReviewRing done={counts.done} total={counts.total} animate={animateRing} stroke={caughtUp ? 'var(--ok-text, #17724C)' : undefined} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>Post-session review</h2>
          <div style={{ fontSize: 13, fontWeight: 800, color: caughtUp ? 'var(--ok-text)' : 'var(--text)', marginTop: 2 }}>{headline}{caughtUp ? ' ✓' : ''}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 1 }}>{subline}</div>
        </div>
        {caughtUp && <Orbit mood="celebrating" size={44} bob />}
        {onAll && <button type="button" onClick={onAll} style={{ ...linkBtn, flexShrink: 0 }}>All reviews</button>}
      </div>

      <ReviewProgressBar done={counts.done} total={counts.total} />
      {note?.id === 'bulk' && <div role="status" style={{ marginTop: 10, fontSize: 12.5, fontWeight: 750, color: 'var(--ok-text)' }}>{note.text}</div>}

      {liveList.length > 0 && (
        <>
          <div style={groupHead}><span style={groupLabel}>Live now · {liveList.length}</span><span style={groupHint}>reviews open at the end</span></div>
          <div style={{ borderRadius: 14, padding: '11px 13px', background: 'var(--surface2, var(--surface))', border: '1px solid var(--border)' }}>
            {liveList.slice(0, 3).map(({ session: s, minutesLeft }) => (
              <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '4px 0' }}>
                {agePill('earlierToday', `Live · ends ${timeOf(s.end_time)}`)}
                <span style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)' }}>{displayTitle(s)}</span>
                <span style={{ fontSize: 12, color: 'var(--text3)' }}>{metaLine(s)}{minutesLeft != null ? ` · review in ${minutesLeft} ${minutesLeft === 1 ? 'minute' : 'minutes'}` : ''}</span>
              </div>
            ))}
            {liveList.length > 3 && (
              <div style={{ fontSize: 12.5, fontWeight: 750, color: 'var(--text3)', paddingTop: 4 }}>
                + {liveList.length - 3} more running — each review appears here as it ends. Nothing to do yet.
              </div>
            )}
            {liveList.length <= 3 && (
              <div style={{ fontSize: 12, color: 'var(--text3)', paddingTop: 2 }}>Nothing to do yet — a review appears here the moment a {terms.session} ends.</div>
            )}
          </div>
        </>
      )}

      {queue.length > 1 && onReflect && (
        <div style={{ marginTop: 12, borderRadius: 14, padding: '11px 13px', background: 'var(--org-a05, var(--surface2))', border: '1px solid var(--org-a20, var(--border))', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 200, fontSize: 13, color: 'var(--text2)' }}>
            <strong>Yesterday's catch-up:</strong> {queue.length} reflections back to back, about {queue.length} minutes in total.
          </div>
          <button type="button" onClick={() => onReflect(queue[0].session, queue.map(i => i.session.id))} style={primaryPill}>Start {queue.length === 2 ? 'both' : `all ${queue.length}`}</button>
        </div>
      )}

      {visibleGroups.map(g => (
        <div key={g.key}>
          <div style={groupHead}><span style={groupLabel}>{g.label} · {groups.find(x => x.key === g.key)?.items.length}</span><span style={groupHint}>{g.hint}</span></div>
          {g.items.map(item => renderWaiting(item, hero && item.session.id === hero.session.id))}
        </div>
      ))}
      {(hiddenWaiting > 0 || showAllWaiting) && counts.waiting > WAITING_SHOWN && (
        <button type="button" onClick={() => setShowAllWaiting(!showAllWaiting)} aria-expanded={showAllWaiting} style={showMoreBtn}>
          {showAllWaiting ? 'Show less' : `Show ${hiddenWaiting} more ${terms.sessions}`}
        </button>
      )}
      {waitingItems.filter(i => i.bucket === 'older' && i.canCloseOut).length > 1 && onCloseOut && (
        <button type="button" onClick={closeAllOlder} style={showMoreBtn}>Close all older {terms.sessions} out</button>
      )}

      {snoozedItems.length > 0 && (
        <>
          <div style={groupHead}><span style={groupLabel}>Snoozed</span><span style={groupHint}>back at the time you chose</span></div>
          {snoozedItems.map(renderSnoozed)}
        </>
      )}

      {doneItems.length > 0 && (
        <>
          <button type="button" aria-expanded={showDone} onClick={() => setShowDone(!showDone)} style={showMoreBtn}>
            {showDone ? 'Hide done' : `Done — ${doneItems.length} ${doneItems.length === 1 ? terms.session : terms.sessions} out of the way`}
          </button>
          {showDone && (
            <div style={{ marginTop: 10 }}>
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search past reviews…" aria-label="Search past reviews"
                style={{ width: '100%', boxSizing: 'border-box', minHeight: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, padding: '0 12px', fontFamily: 'inherit' }} />
              {doneShown.length === 0
                ? <div role="status" style={{ marginTop: 12, fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>No reviews match “{query}”.</div>
                : <div style={{ marginTop: 4 }}>{doneShown.map(renderDone)}</div>}
            </div>
          )}
        </>
      )}
    </section>
  )
}
