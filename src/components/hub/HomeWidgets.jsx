import React, { useEffect, useRef, useState } from 'react'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { filterReviewItems } from './postSessionReview'
import { displayTitle } from '../../lib/sessionForm'
import { getQuickReviewLink } from '../forms/QuickReview'
import { KINDS, sessionTypeMeta, timeRange } from '../../lib/calendarItems'
import { londonNow } from '../../lib/sessionPhase'
import { orgBrand } from '../shared/OrgPageHero'
import { RiskRow, useSessionRisk } from '../riskassessments/SessionRiskRow'
import { useCountUp } from './HubHomeSections'
import { nextSession, countdownParts } from './homeWidgetData'
import BirthdayEmailSheet, { useBirthdaySends } from './BirthdayEmailSheet'
import { hasParentEmail } from '../../lib/birthdayEmail'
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

// canEmail: staff, managers, admins and owners can send each family one
// birthday email from here (the server checks again). The email goes to the
// parent or carer on file, so a row with no parent email has no button.
export function BirthdaysCard({ items, terms, onOpen, org, canEmail = false, senderName }) {
  const [showAll, setShowAll] = useState(false)
  const [open, setOpen] = useState(null)
  const shown = showAll ? items : items.slice(0, 4)
  const [sends, markSent] = useBirthdaySends(canEmail ? items.map(b => b.person.id).filter(Boolean) : [])
  if (!items.length) return null
  return (
    <section aria-label="Birthdays this week" style={card}>
      <div aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 5, background: 'linear-gradient(90deg, #EC4899, #F97316, #FACC15)' }} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <span className="ls-wiggle" aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', fontSize: 19, background: 'linear-gradient(135deg, #FCE7F3, #FFEDD5)', flexShrink: 0 }}>🎂</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>Birthdays this week</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{items.length} coming up. {canEmail ? 'Send the family a birthday email from you all.' : 'A card or a cheer goes a long way.'}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 8 }}>
        {shown.map((b, i) => {
          const hue = AVATAR_HUES[i % AVATAR_HUES.length]
          const name = [b.person.first_name, b.person.last_name].filter(Boolean).join(' ')
          const sent = sends[`${b.person.id}:${b.date.slice(0, 4)}`]
          const emailable = canEmail && b.person.id && hasParentEmail(b.person)
          return (
            <div key={`${b.person.id || name}-${b.date}`} className="ls-rise" style={{ animationDelay: `${150 + i * 60}ms`, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: '8px 10px', borderRadius: 14, background: b.isToday ? 'linear-gradient(90deg, #FDF2F8, #FFF7ED)' : 'var(--surface2)' }}>
              <span style={{ flex: '1 1 170px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 10 }}>
                <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: '50%', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 900, color: '#fff', background: hue, boxShadow: `0 0 0 3px ${withAlpha(hue, '33')}`, flexShrink: 0 }}>{(b.person.first_name || '?')[0]}</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: b.isToday ? '#111827' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  <span style={{ display: 'block', fontSize: 12, color: b.isToday ? '#9D174D' : 'var(--text3)', fontWeight: b.isToday ? 800 : 500 }}>{b.isToday ? `Turns ${b.age} today 🎉` : `Turns ${b.age} on ${fmt(b.date, { weekday: 'long' })}`}</span>
                </span>
              </span>
              {canEmail && (sent
                ? <span role="status" title={sent.sent_by_name ? `Sent by ${sent.sent_by_name}` : 'Birthday email sent'}
                    style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '0 12px', borderRadius: 12, fontSize: 13, fontWeight: 800, color: b.isToday ? '#047857' : 'var(--ok-text, #047857)', background: b.isToday ? '#ECFDF5' : 'var(--ok-bg, #ECFDF5)' }}>
                    ✓ {sent.status === 'sending' ? 'Sending' : 'Sent'}
                  </span>
                : emailable
                  ? <button type="button" onClick={() => setOpen(b)} aria-label={`Send ${b.person.first_name || 'them'} a birthday email`}
                      style={{ minHeight: 44, padding: '0 14px', borderRadius: 12, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                      🎉 Send birthday email
                    </button>
                  : <span style={{ fontSize: 12, color: b.isToday ? '#6B7280' : 'var(--text3)' }}>No parent email</span>)}
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
        {items.length > 4 && <button type="button" onClick={() => setShowAll(v => !v)} aria-expanded={showAll} style={linkBtn}>{showAll ? 'Show fewer' : `See all ${items.length}`}</button>}
        {onOpen && <button type="button" onClick={onOpen} style={linkBtn}>{terms.People} →</button>}
      </div>
      {open && <BirthdayEmailSheet org={org} item={open} terms={terms} senderName={senderName}
        onClose={() => setOpen(null)}
        onSent={row => markSent(open.person.id, open.date.slice(0, 4), row)} />}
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
// session report. The list runs oldest first so the longest-waiting session
// is the one to start on. Questionnaires go through the Forms sender, opened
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
function ReviewRing({ done, total, size = 56, animate = false }) {
  const r = (size - 8) / 2
  const c = 2 * Math.PI * r
  const frac = total ? done / total : 1
  const reduced = usePrefersReducedMotion()
  const ringRef = useRef(null)
  const inView = useInViewOnce(ringRef)
  const sweeping = animate && !reduced
  const [shown, setShown] = useState(sweeping ? 0 : frac)
  useEffect(() => { if (!sweeping || inView) setShown(frac) }, [frac, inView, sweeping])
  return (
    <svg ref={ringRef} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${done} of ${total} reflections done`} style={{ flexShrink: 0 }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border)" strokeWidth={6} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--org-solid, var(--org-primary))" strokeWidth={6} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - shown)} transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={sweeping ? { transition: 'stroke-dashoffset .9s cubic-bezier(0.22,0.8,0.3,1)' } : undefined} />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" style={{ fontSize: 13, fontWeight: 900, fill: 'var(--text)' }}>{done}/{total}</text>
    </svg>
  )
}

const FILTER_LABELS = { all: 'All', reflection: 'Needs reflection', reflected: 'Reflected', questionnaire: 'Questionnaire pending' }

export function PostSessionReviewCard({ items, terms, audiences, org, userId, onAsk, onReflect, onReport, onQuick, onAll, onQuestionnaireSent, animateRing = false }) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState(null)
  const [askFor, setAskFor] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const [copyNote, setCopyNote] = useState(null)
  const copyTimer = useRef(null)
  useEffect(() => () => { if (copyTimer.current) clearTimeout(copyTimer.current) }, [])
  // A new filter or search starts the list collapsed again.
  useEffect(() => { setShowAll(false) }, [filter, query])
  if (!items.length) return null
  // The Quick review QR only helps while people are still about: offered for
  // what ran today.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
  const reflected = items.filter(i => i.hasReflection).length
  const due = items.filter(i => i.reflectionDue).length
  const toAsk = items.filter(i => !i.sent).length
  const oldestWaiting = items.find(i => i.todo > 0)
  const counts = { all: items.length, reflection: due, reflected, questionnaire: toAsk }
  const filters = ['all', 'reflection', 'reflected', ...(audiences.length > 0 ? ['questionnaire'] : [])]
  const shown = filterReviewItems(items, { filter, query })
  // Keep the card short: three sessions, the rest behind one tap.
  const visible = showAll ? shown : shown.slice(0, 3)
  const hiddenCount = shown.length - visible.length
  const startHere = shown.find(i => i.todo > 0)
  const parts = []
  if (due) parts.push(`${due} ${due === 1 ? 'reflection' : 'reflections'} still to write`)
  if (toAsk) parts.push(`${toAsk} questionnaire${toAsk === 1 ? '' : 's'} to send`)
  if (oldestWaiting) parts.push(`oldest waiting ${reviewDay(oldestWaiting.session.session_date)}`)
  const subtitle = parts.length ? parts.join(' · ') : `Recent ${terms.sessions} all reviewed`
  const chip = (ok, text) => <span style={{ fontSize: 11.5, fontWeight: 800, padding: '3px 8px', borderRadius: 99, background: ok ? 'var(--ok-bg)' : 'var(--warn-bg)', color: ok ? 'var(--ok-text)' : 'var(--warn-text)', whiteSpace: 'nowrap' }}>{text}</span>
  const pill = { minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6 }
  const primaryPill = { ...pill, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)' }
  const menuItem = { minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'left', width: '100%' }

  const copyLink = async (s) => {
    setCopyNote(null)
    try {
      const url = await getQuickReviewLink({ org, session: s, userId })
      await copyText(url)
      setCopyNote({ id: s.id, kind: 'copied', text: 'Link copied — share it with anyone who came.' })
      setMenuFor(null)
      if (copyTimer.current) clearTimeout(copyTimer.current)
      copyTimer.current = setTimeout(() => setCopyNote(null), 4000)
      if (onQuestionnaireSent) onQuestionnaireSent()
    } catch (e) {
      setCopyNote({ id: s.id, kind: 'error', text: e?.message || 'Could not copy the link.' })
    }
  }

  return (
    <section aria-label="Post-session review" style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <WidgetBadge icon="✅" from="var(--org-primary, #1B9AAA)" to="#BE185D" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={heading}>Post-session review</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{subtitle}</div>
        </div>
        <ReviewRing done={reflected} total={items.length} animate={animateRing} />
      </div>

      {due === 0 && toAsk === 0 && filter === 'all' && !query && (
        <div role="status" style={{ marginTop: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--ok-bg)', color: 'var(--ok-text)', fontSize: 13, fontWeight: 800 }}>
          ✓ All caught up — every session reviewed.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 14 }}>
        <div role="group" aria-label="Filter sessions" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {filters.map(key => {
            const on = filter === key
            return (
              <button key={key} type="button" aria-pressed={on} onClick={() => setFilter(key)}
                style={{ minHeight: 40, padding: '0 12px', borderRadius: 99, border: on ? 'none' : '1px solid var(--border)', background: on ? 'var(--org-solid, var(--org-primary))' : 'var(--surface)', color: on ? 'var(--org-on-solid, #fff)' : 'var(--text2)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                {FILTER_LABELS[key]} · {counts[key]}
              </button>
            )
          })}
        </div>
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${terms.sessions} or places`} aria-label={`Search ${terms.sessions} or places`}
          style={{ flex: '1 1 180px', minWidth: 0, minHeight: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, padding: '0 12px', fontFamily: 'inherit' }} />
        {onAll && <button type="button" onClick={onAll} style={linkBtn}>All reviews</button>}
      </div>

      {shown.length === 0 ? (
        <div role="status" style={{ marginTop: 14, padding: '16px 12px', borderRadius: 14, background: 'var(--surface2, var(--surface))', color: 'var(--text3)', fontSize: 13.5, textAlign: 'center' }}>
          Nothing matches — try a different filter or search.
        </div>
      ) : (
        <>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
          {visible.map(({ session: s, hasReflection, reflectionDue, sent, replies }) => {
            const isStartHere = startHere?.session.id === s.id
            return (
              <div key={s.id} style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 12, background: 'var(--surface2, var(--surface))' }}>
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <div aria-hidden="true" style={{ width: 46, flexShrink: 0, textAlign: 'center', padding: '6px 0', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: 10, fontWeight: 850, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--text3)' }}>{fmt(s.session_date, { weekday: 'short' })}</div>
                    <div style={{ fontSize: 19, fontWeight: 900, lineHeight: 1.15, color: 'var(--text)' }}>{fmt(s.session_date, { day: 'numeric' })}</div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text3)' }}>{fmt(s.session_date, { month: 'short' })}</div>
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 850, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayTitle(s)}</div>
                    <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{reviewDay(s.session_date)}{s.location ? ` · ${s.location}` : ''}</div>
                    {audiences.length > 0 && (
                      <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>
                        {sent > 0 ? `Questionnaire sent · ${replies} ${replies === 1 ? 'reply' : 'replies'}` : 'No questionnaire sent yet'}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6, flexShrink: 0 }}>
                    {isStartHere && <span style={{ fontSize: 11, fontWeight: 850, padding: '3px 8px', borderRadius: 99, background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', whiteSpace: 'nowrap' }}>Start here</span>}
                    {chip(hasReflection || !reflectionDue, hasReflection ? 'Reflected' : reflectionDue ? 'Reflection due' : 'No reflection needed')}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
                  {onReflect && <button type="button" onClick={() => onReflect(s)} style={primaryPill}>{hasReflection ? 'Update reflection' : 'Reflect'}</button>}
                  {audiences.length > 0 && (
                    <button type="button" aria-expanded={menuFor === s.id} aria-haspopup="menu" onClick={() => { setMenuFor(menuFor === s.id ? null : s.id); setAskFor(null); setCopyNote(null) }} style={pill}>
                      Send questionnaire {menuFor === s.id ? '▴' : '▾'}
                    </button>
                  )}
                  {onReport && <button type="button" onClick={() => onReport(s)} style={{ ...linkBtn, minHeight: 44, padding: '0 10px' }}>Report</button>}
                  {copyNote?.id === s.id && copyNote.kind === 'copied' && <span role="status" style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--ok-text)' }}>✓ Link copied</span>}
                </div>
                {menuFor === s.id && (
                  <div role="menu" aria-label={`Questionnaire options for ${displayTitle(s)}`} style={{ display: 'grid', gap: 6, marginTop: 10 }}>
                    <button type="button" role="menuitem" onClick={() => { setMenuFor(null); setAskFor(s.id) }} style={menuItem}>Email to attendees</button>
                    {org?.id && <button type="button" role="menuitem" onClick={() => copyLink(s)} style={menuItem}>Copy feedback link</button>}
                    {onQuick && s.session_date === today && <button type="button" role="menuitem" onClick={() => { setMenuFor(null); onQuick(s) }} style={menuItem}><Icon name="📱" /> Show QR code</button>}
                  </div>
                )}
                {copyNote?.id === s.id && copyNote.kind === 'error' && (
                  <div role="alert" style={{ marginTop: 10, padding: '9px 12px', borderRadius: 11, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 12.5, fontWeight: 700 }}>{copyNote.text}</div>
                )}
                {askFor === s.id && <div role="group" aria-label={`Who to send the questionnaire to for ${displayTitle(s)}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginTop: 10 }}>
                  {audiences.map(a => (
                    <button key={a.key} type="button" onClick={() => onAsk(s, a.key)}
                      style={{ minHeight: 52, padding: '8px 10px', borderRadius: 11, border: `1.5px solid ${withAlpha(a.color, '55')}`, background: withAlpha(a.color, '12'), color: 'var(--text)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                      <span style={{ display: 'block', fontSize: 13, fontWeight: 850 }}><Icon name={a.icon} /> {a.label(terms)}</span>
                      <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>{a.hint}</span>
                    </button>
                  ))}
                </div>}
              </div>
            )
          })}
        </div>
        {shown.length > 3 && (
          <button type="button" onClick={() => setShowAll(!showAll)} aria-expanded={showAll}
            style={{ ...linkBtn, width: '100%', marginTop: 10, textAlign: 'center' }}>
            {showAll ? 'Show less' : `Show ${hiddenCount} more ${terms.sessions}`}
          </button>
        )}
        </>
      )}
    </section>
  )
}
