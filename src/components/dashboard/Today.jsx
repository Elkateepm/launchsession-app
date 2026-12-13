import React, { useEffect, useMemo, useRef, useState } from 'react'
import { dayInLondon } from '../../lib/today'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { useTerms } from '../../context/OrgContext'
import { getAuthBranding } from '../auth/authBranding'
import { brandPalette, hexToRgb } from '../../lib/brandColors'
import { withAlpha } from '../../lib/withAlpha'
import { OrgLogo, orgBrand } from '../shared/OrgPageHero'
import Icon from '../../lib/icons'
import { supabase } from '../../lib/supabase'
import BroadcastSheet from '../sessions/broadcast/BroadcastSheet'
import { canSendBroadcast } from '../../lib/sessionBroadcast'
import Orbit, { orbitShown } from '../orbit/Orbit'
import { buildTodaySummary } from './todayModel'
import {
  buildWeek, dateLong, dateShort, dayLong, daySubLabel, defaultSelection,
  familyMessage, hhmm, livePlanNow, planPrompts, quietSuggestions, weekChips,
} from './weekHubModel'
import useTodayData from './useTodayData'

// The Next 7 days hub: the week ahead is the page. Sessions, who's running
// them, what's ready and what needs a nudge — office work stays in Office.
// Readiness comes from real signals (see weekHubModel); the only ticks a
// person makes by hand are the ones no record can prove, and they save to
// the session so the whole team sees the same week.

const CARD = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18 }
const BUTTON = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 44, padding: '10px 15px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 12.5, fontWeight: 750, fontFamily: 'inherit', cursor: 'pointer', outlineOffset: 3 }
const PHASE = {
  live: { label: 'Running now', color: 'var(--ok-text)', bg: 'var(--ok-bg)' },
  upcoming: { label: 'Coming up', color: 'var(--today-ink)', bg: 'var(--today-tint)' },
  completed: { label: 'Finished', color: 'var(--text3)', bg: 'var(--surface2)' },
  scheduled: { label: 'Time to confirm', color: 'var(--warn-text)', bg: 'var(--warn-bg)' },
  draft: { label: 'Draft', color: 'var(--text3)', bg: 'var(--surface2)' },
}
const MODE = {
  before: { label: 'Before', detail: 'Prep without the panic' },
  during: { label: 'During', detail: 'Register in one tap' },
  after: { label: 'After', detail: 'Celebrate, note, done' },
}
const DAY_COLOURS = ['#0E9F6E', '#E4572E', '#7C3AED', '#2563EB', '#DB2777', '#D97706', '#0E7490']
const show = n => (n == null ? '—' : n)
const validColour = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) && hexToRgb(c) ? c : null)

function ReadinessBar({ checklist, colour }) {
  const pct = checklist.total ? Math.round((checklist.done / checklist.total) * 100) : 0
  return <div aria-hidden="true" style={{ height: 7, borderRadius: 99, background: 'var(--surface2)', overflow: 'hidden' }}>
    <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: colour || 'var(--today-ink)', transition: 'width .3s ease' }} />
  </div>
}

function SectionTitle({ icon, children, detail }) {
  return <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
    <Icon name={icon} size={17} style={{ color: 'var(--today-ink)' }} />
    <h2 style={{ margin: 0, color: 'var(--text)', fontSize: 16, fontWeight: 800 }}>{children}</h2>
    {detail && <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--text3)' }}>{detail}</span>}
  </div>
}

export default function Today({ org, userProfile, onNavigate, access = {} }) {
  const terms = useTerms()
  const mobile = useIsMobile()
  const narrow = useIsMobile(640)
  const compact = useIsMobile(1100)
  const dark = useIsDarkTheme()
  const brand = getAuthBranding(org)
  const palette = brandPalette(brand.primary, dark)
  const identity = { name: brand.name, logo_url: brand.logo, primary_color: brand.primary, secondary_color: brand.secondary, accent_color: brand.accent }
  const colours = orgBrand(identity)
  const { data, loading, refreshing, checkedAt, refresh } = useTodayData(org?.id, access)
  const summary = useMemo(() => buildTodaySummary(data?.sessions || [], data?.attendance, data?.staff), [data])

  const [tickOverrides, setTickOverrides] = useState({})
  const [tickError, setTickError] = useState('')
  const [selection, setSelection] = useState(null)
  const [tab, setTab] = useState('ready')
  const [broadcast, setBroadcast] = useState(null)
  const [drafts, setDrafts] = useState({})
  const [copied, setCopied] = useState(false)
  const [restNote, setRestNote] = useState(false)
  const detailRef = useRef(null)
  const messageRef = useRef(null)

  const week = useMemo(() => {
    const sessions = (data?.sessions || []).map(s => (tickOverrides[s.id] ? { ...s, prep_ticks: tickOverrides[s.id] } : s))
    return buildWeek(sessions, data?.attendance, data?.staff, data?.broadcasts, {
      currentUserId: userProfile?.id || null,
      staffNames: data?.staffNames || {},
      terms,
    })
  }, [data, tickOverrides, userProfile?.id, terms])

  const fallback = useMemo(() => defaultSelection(week), [week])
  const selectedDate = selection?.date && week.days.some(d => d.date === selection.date) ? selection.date : fallback.date
  const selectedDay = week.days.find(d => d.date === selectedDate) || week.days[0]
  const session = (selection?.sessionId && week.byId.get(selection.sessionId)) || selectedDay?.sessions[0] || null
  const next = week.next
  const live = week.sessions.find(s => s.mode === 'during') || null
  const errors = data?.errors || []
  const heading = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())
  const firstName = userProfile?.full_name ? userProfile.full_name.split(' ')[0] : null

  useEffect(() => { setCopied(false); setRestNote(false) }, [session?.id, selectedDate])

  const openRegister = id => onNavigate?.('registers', id ? { sessionId: id, returnTo: 'today' } : undefined)
  const editPlan = s => onNavigate?.('planner', access.plannerEdit ? { editSessionId: s.id } : { viewSessionId: s.id })
  const viewSession = s => onNavigate?.('planner', { viewSessionId: s.id })
  const reflect = s => onNavigate?.('planner', { reflectSessionId: s.id })
  const createPlan = () => onNavigate?.('planner', { autoOpenWizard: true })
  const primaryButton = { ...BUTTON, background: colours.ink, color: '#fff', borderColor: 'transparent' }
  const canBroadcast = canSendBroadcast({ role: userProfile?.role, hasMessagingModule: !!access.broadcasts, messagingLevel: access.broadcastsSend ? 'edit' : 'view' })

  const scrollToDetail = () => {
    if (!compact) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    detailRef.current?.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  }
  const selectDay = (date, sessionId, nextTab) => {
    setSelection({ date, sessionId: sessionId || null })
    setTab(nextTab || 'ready')
    scrollToDetail()
  }
  const selectSession = (s, nextTab) => selectDay(s.session_date < week.today ? week.today : s.session_date, s.id, nextTab)

  // Manual ticks save to the session and are read back from the write, so
  // the bar never claims a tick the database refused.
  const toggleTick = async (s, key) => {
    if (!access.plannerEdit || !org?.id) return
    const current = tickOverrides[s.id] || s.prep_ticks || {}
    const nextTicks = { ...current, [key]: !current[key] }
    setTickError('')
    setTickOverrides(prev => ({ ...prev, [s.id]: nextTicks }))
    const { data: saved, error } = await supabase.from('sessions')
      .update({ prep_ticks: nextTicks }).eq('id', s.id).eq('org_id', org.id).select('id,prep_ticks')
    if (error || !saved?.length || saved[0].prep_ticks?.[key] !== nextTicks[key]) {
      setTickOverrides(prev => ({ ...prev, [s.id]: current }))
      setTickError('That tick did not save. Check your connection and try again.')
    }
  }

  const copyMessage = async () => {
    const text = drafts[session.id] ?? familyMessage(session, { orgName: brand.name })
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      messageRef.current?.focus()
      messageRef.current?.select()
      setCopied(false)
    }
  }

  const priorities = []
  const addRegisters = (rows, id, title, detail) => {
    if (!rows.length || !access.registers) return
    priorities.push({ id, icon: 'registers', title, detail, label: access.registerEdit ? (rows.length === 1 ? 'Open register' : 'Open registers') : 'View registers', action: () => openRegister(access.registerEdit && rows.length === 1 ? rows[0].id : null) })
  }
  addRegisters(summary.leftOpen, 'left-open', `${summary.leftOpen.length} register${summary.leftOpen.length === 1 ? '' : 's'} left open`, summary.leftOpen.length === 1 ? `${summary.leftOpen[0].title || terms.Session} has finished with ${summary.leftOpen[0].present} still signed in.` : `Check sign-outs for finished ${terms.sessions}.`)
  addRegisters(summary.notStarted, 'not-started', `${summary.notStarted.length} register${summary.notStarted.length === 1 ? '' : 's'} not started`, summary.notStarted.length === 1 ? `${summary.notStarted[0].title || terms.Session} is running with nobody marked in` : `${terms.Sessions} are running with nobody marked in`)
  if (summary.unstaffed.length && access.planner) priorities.push({ id: 'staffing', icon: 'team', title: `${summary.unstaffed.length} ${summary.unstaffed.length === 1 ? terms.session : terms.sessions} with no team assigned`, detail: 'Review who is supporting delivery.', label: 'Review staffing', action: () => editPlan(summary.unstaffed[0]) })
  if (summary.untimed.length && access.planner) priorities.push({ id: 'times', icon: 'clock', title: 'Start times need confirming', detail: `${summary.untimed.length} ${summary.untimed.length === 1 ? terms.session : terms.sessions} without a start time.`, label: 'Review plans', action: () => editPlan(summary.untimed[0]) })

  const chips = weekChips(week, terms)
  const weekRange = week.days.length ? `${dateShort(week.days[0].date)} – ${dateShort(week.days[6].date)}` : ''
  const dayColour = (day, i) => validColour(day.sessions[0]?.colour) || DAY_COLOURS[i % DAY_COLOURS.length]
  const sessionColour = session ? validColour(session.colour) || colours.ink : colours.ink
  const tabs = !session ? [] : session.phase === 'draft'
    ? [{ key: 'ready', label: 'Finish planning', icon: 'edit' }]
    : session.mode === 'during'
      ? [{ key: 'register', label: 'Register', icon: 'registers' }, { key: 'message', label: 'Message families', icon: 'messaging' }, { key: 'plan', label: 'Session plan', icon: 'forms' }]
      : session.mode === 'after'
        ? [{ key: 'summary', label: 'How it went', icon: 'check' }, { key: 'plan', label: 'Session plan', icon: 'forms' }]
        : [{ key: 'ready', label: 'Get ready', icon: 'check' }, { key: 'message', label: 'Message families', icon: 'messaging' }, { key: 'plan', label: 'Session plan', icon: 'forms' }]
  const activeTab = tabs.some(t => t.key === tab) ? tab : tabs[0]?.key

  const heroTitle = loading ? 'Your week, coming up.'
    : !data?.sessions ? 'Your week, once it loads.'
    : live ? `${live.title || terms.Session} is on now.`
    : week.days[0]?.sessions.length ? 'Today, and the week ahead.'
    : 'Your next 7 days, front & centre.'
  const heroCopy = loading ? 'Getting your week ready…'
    : !data?.sessions ? 'Your delivery week will appear here once the schedule loads.'
    : live ? `${firstName ? `${firstName}, the` : 'The'} register is one tap away, and the rest of the week is right behind it.`
    : week.days[0]?.sessions.length ? `${firstName ? `${firstName}, here's` : "Here's"} today and everything it leads into — what each ${terms.session} needs, and the quiet days in between.`
    : `No ${terms.session} today${firstName ? `, ${firstName}` : ''} — so the week ahead is the page. What each ${terms.session} needs from you, and the quiet days in between. Nothing else competing for your attention.`

  const renderChecklist = s => {
    const { checklist } = s
    const lede = checklist.ready
      ? `That's everything. ${s.title || terms.Session} is ready when you are.`
      : checklist.done > 0 ? `Nice — ${checklist.done} down, ${checklist.total - checklist.done} to go.`
      : `${checklist.total} small things stand between now and a calm ${dayLong(s.session_date)}.`
    const actionFor = item => {
      if (item.action === 'message') return { label: 'Write it', run: () => setTab('message') }
      if (item.action === 'register') return access.registers ? { label: 'Open register', run: () => openRegister(access.registerEdit ? s.id : null) } : null
      if (item.action === 'team') return access.planner ? { label: 'Sort the team', run: () => viewSession(s) } : null
      return null
    }
    return <div>
      <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>Get ready, gently</h3>
      <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>{lede}</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {checklist.items.map(item => {
          const done = item.state === 'done'
          const action = !done && !item.manual ? actionFor(item) : null
          const box = <span aria-hidden="true" style={{ width: 26, height: 26, borderRadius: 8, flexShrink: 0, display: 'grid', placeItems: 'center', border: `2px solid ${done ? 'var(--ok-text)' : 'var(--border)'}`, background: done ? 'var(--ok-bg)' : 'var(--surface)', color: 'var(--ok-text)' }}>{done ? <Icon name="check" size={15} /> : item.state === 'unknown' ? <Icon name="clock" size={13} /> : null}</span>
          const body = <>
            {box}
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: done ? 'var(--text3)' : 'var(--text)', textDecoration: done ? 'line-through' : 'none' }}>{item.label}</span>
              <span style={{ display: 'block', marginTop: 3, fontSize: 12, lineHeight: 1.55, color: 'var(--text3)' }}>{item.detail}</span>
            </span>
          </>
          const rowStyle = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 56, padding: '12px 14px', borderRadius: 13, border: '1px solid var(--border)', background: done ? 'var(--surface2)' : 'var(--surface)', textAlign: 'left', fontFamily: 'inherit', boxSizing: 'border-box' }
          if (item.manual) {
            return <button key={item.key} type="button" aria-pressed={done} disabled={!access.plannerEdit} onClick={() => toggleTick(s, item.key)} style={{ ...rowStyle, cursor: access.plannerEdit ? 'pointer' : 'default', opacity: access.plannerEdit ? 1 : 0.75 }}>{body}</button>
          }
          return <div key={item.key} style={rowStyle}>{body}{action && <button type="button" onClick={action.run} style={{ ...BUTTON, flexShrink: 0, padding: '8px 12px', fontSize: 11.5 }}>{action.label}<Icon name="→" size={13} /></button>}</div>
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 16 }}>
        <div style={{ flex: 1 }}><ReadinessBar checklist={checklist} colour={sessionColour} /></div>
        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap' }}>{checklist.total ? `${checklist.done} of ${checklist.total} ready` : 'Readiness unavailable'}</span>
      </div>
      {tickError && <p role="alert" style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--warn-text)' }}>{tickError}</p>}
      <p style={{ margin: '10px 0 0', fontSize: 11.5, lineHeight: 1.6, color: 'var(--text3)' }}>
        Team, messages and the expected list tick themselves from your real records. Kit{checklist.items.some(i => i.key === 'venue') ? ' and venue' : ''} ticks save to the {terms.session} for the whole team{access.plannerEdit ? '' : ' — ask a planner to tick them'}.
      </p>
    </div>
  }

  const renderMessage = s => {
    const draft = drafts[s.id] ?? familyMessage(s, { orgName: brand.name })
    const sent = (data?.broadcasts || []).filter(b => b.session_id === s.id && (b.emailed_count || 0) > 0)
    return <div>
      <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>Message families</h3>
      <p style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>Written for you from the {terms.session} details — tweak it, copy it, send it wherever your families actually are.</p>
      <label htmlFor="hub-family-message" style={{ display: 'block', fontSize: 11.5, fontWeight: 750, color: 'var(--text3)', marginBottom: 6 }}>Your message</label>
      <textarea id="hub-family-message" ref={messageRef} value={draft} rows={5}
        onChange={e => { setDrafts(prev => ({ ...prev, [s.id]: e.target.value })); setCopied(false) }}
        style={{ width: '100%', boxSizing: 'border-box', padding: '13px 14px', borderRadius: 13, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, lineHeight: 1.6, fontFamily: 'inherit', resize: 'vertical' }} />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
        <button type="button" onClick={copyMessage} style={canBroadcast ? BUTTON : primaryButton}><Icon name={copied ? 'check' : 'messaging'} size={15} />{copied ? 'Copied — paste it anywhere' : 'Copy message'}</button>
        <button type="button" onClick={() => { setDrafts(prev => ({ ...prev, [s.id]: familyMessage(s, { orgName: brand.name }) })); setCopied(false) }} style={BUTTON}>Start again</button>
        {canBroadcast && <button type="button" aria-haspopup="dialog" onClick={() => setBroadcast({ session: s, body: draft })} style={primaryButton}><Icon name="📣" size={15} />Send with Broadcast</button>}
      </div>
      <p style={{ margin: '12px 0 0', fontSize: 11.5, lineHeight: 1.6, color: 'var(--text3)' }}>
        {sent.length ? `Last email for this ${terms.session} on ${dateShort(dayInLondon(sent[sent.length - 1].sent_at || sent[sent.length - 1].created_at))}. Check the history before sending again.` : canBroadcast ? 'Review recipients and choose your delivery routes in Broadcast Station.' : 'Copy your message to share it in another app.'}
      </p>
    </div>
  }

  const renderPlan = s => {
    const { groups, fit: planFit, count } = planPrompts(s)
    return <div>
      <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>The plan, on one screen</h3>
      <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>{count ? `${planFit.text}. Enough for anyone on the team to run ${s.title || `this ${terms.session}`} well.` : `Four prompts, not a form. Build the plan once and anyone on the team can run ${s.title || `this ${terms.session}`} well.`}</p>
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        {groups.map(g => <div key={g.key} style={{ padding: '13px 14px', borderRadius: 13, border: '1px solid var(--border)', background: 'var(--surface)' }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', color: 'var(--today-ink)', marginBottom: 8 }}>{g.label}</div>
          {g.lines.length ? g.lines.map((line, i) => <div key={i} style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--text)', marginTop: i ? 6 : 0 }}>
            {line.start && <span style={{ color: 'var(--text3)', fontWeight: 750 }}>{line.start} · </span>}{line.title}
            {line.minutes ? <span style={{ color: 'var(--text3)' }}> ({line.minutes} min)</span> : null}
            {line.detail ? <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)' }}>{line.detail}</span> : null}
          </div>) : <div style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--text3)' }}>{g.empty}</div>}
        </div>)}
      </div>
      {access.planner && <button type="button" onClick={() => viewSession(s)} style={{ ...primaryButton, marginTop: 14 }}><Icon name="forms" size={15} />{count ? 'Open the plan builder' : 'Build the plan'}<Icon name="→" size={14} /></button>}
    </div>
  }

  const renderRegister = s => {
    const nowPlan = livePlanNow(s)
    return <div>
      <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>{s.title || terms.Session} is on now</h3>
      <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>Tap a name to sign in. That's the whole job — everything else can wait.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8, padding: '14px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', marginBottom: 14 }}>
        {[{ n: s.present, label: 'Signed in' }, { n: s.waiting, label: 'Awaiting arrival' }, { n: s.staffAssigned == null ? null : `${show(s.staffOnSite)}/${s.staffAssigned}`, label: 'Team on site' }].map(metric => <div key={metric.label}><div style={{ color: 'var(--text)', fontSize: 22, fontWeight: 800 }}>{show(metric.n)}</div><div style={{ marginTop: 4, color: 'var(--text3)', fontSize: 11 }}>{metric.label}</div></div>)}
      </div>
      {nowPlan?.phase === 'during' && <p style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.6, color: 'var(--text)' }}><strong>On now:</strong> {nowPlan.current.title || 'Activity'} · {nowPlan.left} min left{nowPlan.next ? ` · Next: ${nowPlan.next.title || 'Activity'}` : ''}</p>}
      {access.registers && <button type="button" onClick={() => openRegister(access.registerEdit ? s.id : null)} style={{ ...primaryButton, width: narrow ? '100%' : undefined, minHeight: 52, fontSize: 14 }}>{access.registerEdit ? 'Open the register' : 'View registers'}<Icon name="→" size={15} /></button>}
    </div>
  }

  const renderSummary = s => <div>
    <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>{s.title || terms.Session} — done</h3>
    <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>Thirty seconds, not a report: a shout-out and one line on how it went, while it's fresh.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, padding: '14px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)', marginBottom: 14 }}>
      {[{ n: s.present != null && s.signedOut != null ? s.present + s.signedOut : null, label: 'Came' }, { n: s.signedOut, label: 'Signed out' }, { n: s.absent, label: 'Absent' }, { n: s.present, label: 'Still signed in' }].map(metric => <div key={metric.label}><div style={{ color: metric.label === 'Still signed in' && metric.n > 0 ? 'var(--warn-text)' : 'var(--text)', fontSize: 22, fontWeight: 800 }}>{show(metric.n)}</div><div style={{ marginTop: 4, color: 'var(--text3)', fontSize: 11 }}>{metric.label}</div></div>)}
    </div>
    {s.leftOpen && <p style={{ margin: '0 0 14px', fontSize: 13, lineHeight: 1.6, color: 'var(--warn-text)' }}>This register is still open with {s.present} signed in — open it to sign everyone out and close it.</p>}
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      {access.planner && <button type="button" onClick={() => reflect(s)} style={primaryButton}><Icon name="star" size={15} />Add a shout-out</button>}
      {access.registers && <button type="button" onClick={() => openRegister(access.registerEdit ? s.id : null)} style={BUTTON}>{s.leftOpen ? 'Open register to close it' : 'View register'}<Icon name="→" size={14} /></button>}
    </div>
  </div>

  const renderQuiet = day => {
    const suggestions = quietSuggestions(day, week, { leftOpen: summary.leftOpen.map(s => week.byId.get(s.id) || s) })
    const run = sug => {
      if (sug.action === 'rest') { setRestNote(true); return }
      const target = week.byId.get(sug.sessionId)
      if (!target) return
      if (sug.action === 'register') { openRegister(access.registerEdit ? target.id : null); return }
      selectSession(target, sug.action === 'message' ? 'message' : 'ready')
    }
    return <div>
      <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>Useful, if you want it</h3>
      <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>No {terms.session} {day.isToday ? 'today' : `on ${day.weekdayLong}`}, so no register, no rush, no invented jobs. Just a few gentle options:</p>
      <div style={{ display: 'grid', gap: 10 }}>
        {suggestions.map(sug => <button key={sug.key} type="button" onClick={() => run(sug)} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 56, padding: '12px 14px', borderRadius: 13, border: '1px solid var(--border)', background: 'var(--surface)', textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', boxSizing: 'border-box' }}>
          <span style={{ width: 38, height: 38, borderRadius: 11, display: 'grid', placeItems: 'center', background: 'var(--today-tint)', color: 'var(--today-ink)', flexShrink: 0 }}><Icon name={sug.icon} size={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{sug.title}</span>
            <span style={{ display: 'block', marginTop: 3, fontSize: 12, lineHeight: 1.55, color: 'var(--text3)' }}>{sug.detail}</span>
          </span>
          <Icon name="chevron" size={15} style={{ color: 'var(--text3)', flexShrink: 0 }} />
        </button>)}
      </div>
      {restNote && <p role="status" style={{ margin: '12px 0 0', fontSize: 13, color: 'var(--text)' }}>Good call. The week will still be here tomorrow.</p>}
      {access.plannerEdit && <button type="button" onClick={createPlan} style={{ ...BUTTON, marginTop: 14 }}><Icon name="add" size={15} />Plan a {terms.session}</button>}
    </div>
  }

  return <div style={{ '--today-ink': palette.ink, '--today-tint': palette.tint, '--today-border': palette.border, '--font': brand.font.body, '--font-display': brand.font.display, fontFamily: brand.font.body, padding: mobile ? '16px 12px 28px' : '22px 24px 36px', width: '100%', maxWidth: 1280, boxSizing: 'border-box', margin: '0 auto' }}>
    <section aria-label="Your week at a glance" style={{ background: colours.hero, color: '#fff', borderRadius: mobile ? 22 : 26, padding: mobile ? 22 : '26px 30px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap', position: 'relative', overflow: 'hidden' }}>
      <div aria-hidden="true" style={{ position: 'absolute', width: 440, height: 440, border: '1px solid #ffffff20', borderRadius: '50%', right: -120, top: -220, pointerEvents: 'none' }} />
      <div style={{ flex: '1 1 340px', minWidth: 0, position: 'relative' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <OrgLogo org={identity} height={46} maxWidth={150} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.1, textTransform: 'uppercase', overflowWrap: 'anywhere' }}>{brand.name}</div>
            <div style={{ marginTop: 4, fontSize: 12, color: '#ffffffd6' }}>{heading}</div>
          </div>
          {orbitShown(org) && <span style={{ marginLeft: 'auto' }}><Orbit mood={live ? 'excited' : 'happy'} size={52} /></span>}
        </div>
        <h1 style={{ margin: 0, fontFamily: brand.font.display, fontSize: mobile ? 30 : 36, letterSpacing: -0.9, fontWeight: 800, lineHeight: 1.15 }}>{heroTitle}</h1>
        <p style={{ margin: '9px 0 14px', fontSize: 13.5, lineHeight: 1.6, color: '#ffffffde' }}>{heroCopy}</p>
        {chips.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {chips.map(chip => <span key={chip} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 750, padding: '7px 12px', borderRadius: 99, background: '#ffffff1f', border: '1px solid #ffffff40' }}><span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: '#FFB52D' }} />{chip}</span>)}
        </div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {access.plannerEdit && <button type="button" onClick={createPlan} style={{ ...BUTTON, background: '#fff', borderColor: 'transparent', color: colours.ink }}><Icon name="add" size={16} />Plan a {terms.session}</button>}
          {access.calendar && <button type="button" onClick={() => onNavigate?.('calendar')} style={{ ...BUTTON, color: '#fff', background: '#ffffff16', borderColor: '#ffffff55' }}><Icon name="calendar" size={16} />Open calendar</button>}
        </div>
      </div>
      {!compact && <div style={{ flex: '0 1 330px', minWidth: 0, padding: '20px 22px', border: '1px solid #ffffff35', background: '#00000020', borderRadius: 18, position: 'relative' }}>
        <div style={{ fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1.4, color: '#ffffffcc', marginBottom: 10 }}>{loading ? 'Your week' : live ? 'Happening now' : 'Next up'}</div>
        <div style={{ fontSize: 18, lineHeight: 1.4, fontWeight: 800 }}>{loading ? 'Getting things ready…' : next ? next.title || terms.Session : data?.sessions ? 'A little room to plan ahead' : 'Your delivery week'}</div>
        <div style={{ fontSize: 12.5, color: '#ffffffde', marginTop: 9, lineHeight: 1.7 }}>{next ? `${dateLong(next.session_date)} · ${hhmm(next.start_time) || 'Time to confirm'}` : `No published ${terms.sessions} in the next seven days.`}</div>
        {next?.location && <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#ffffffde', marginTop: 6 }}><Icon name="location" size={14} />{next.location}</div>}
        {next && <span style={{ display: 'inline-block', marginTop: 12, fontSize: 11.5, fontWeight: 800, padding: '6px 11px', borderRadius: 99, background: '#FFB52D', color: '#3A2A00' }}>{next.countdown}</span>}
        {next && <button type="button" onClick={() => next.mode === 'during' && access.registers ? openRegister(access.registerEdit ? next.id : null) : selectSession(next, 'ready')} style={{ ...BUTTON, marginTop: 14, width: '100%', color: colours.ink }}>{next.mode === 'during' ? 'Open the register' : `Get ${dayLong(next.session_date)} ready`}<Icon name="→" size={14} /></button>}
      </div>}
    </section>

    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
      <span role="status" style={{ color: 'var(--text3)', fontSize: 11.5 }}>{loading ? 'Loading your week…' : checkedAt ? `Last checked ${new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(checkedAt)} · updates every minute` : ''}</span>
      <button type="button" onClick={refresh} disabled={refreshing} style={{ ...BUTTON, padding: '8px 12px', minHeight: 44, background: 'transparent', opacity: refreshing ? 0.6 : 1 }}><Icon name="🔄" size={14} />{refreshing ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {errors.length > 0 && <div role="alert" style={{ ...CARD, borderColor: 'var(--warn-border)', background: 'var(--warn-bg)', color: 'var(--warn-text)', padding: '14px 18px', marginBottom: 16, fontSize: 13, lineHeight: 1.6 }}>
      We couldn’t update {errors.join(', ')}. Anything unavailable is marked as such below — nothing is guessed. Refresh to try again.
    </div>}

    {priorities.length > 0 && <section aria-label="Delivery priorities" style={{ ...CARD, padding: mobile ? 17 : 21, marginBottom: 22 }}>
      <SectionTitle icon="today">Needs attention</SectionTitle>
      <div style={{ display: 'grid', gap: 12 }}>{priorities.map(item => <div key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '13px 14px', borderRadius: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)' }}>
        <Icon name={item.icon} size={18} style={{ color: 'var(--warn-text)' }} />
        <div style={{ flex: '1 1 200px', minWidth: 0 }}><div style={{ color: 'var(--text)', fontSize: 13, fontWeight: 800 }}>{item.title}</div><div style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--text3)', marginTop: 4 }}>{item.detail}</div></div>
        <button type="button" onClick={item.action} style={{ ...BUTTON, width: mobile ? '100%' : undefined }}>{item.label}<Icon name="→" size={14} /></button>
      </div>)}</div>
    </section>}

    {access.schedule && <section aria-label="Next seven days" style={{ ...CARD, padding: mobile ? 17 : 22, marginBottom: 22 }}>
      <SectionTitle icon="clock" detail={weekRange}>The week ahead</SectionTitle>
      <p style={{ margin: '-6px 0 16px', fontSize: 12.5, color: 'var(--text3)' }}>Tap a day to open it up.</p>
      {!data?.sessions ? <p style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text3)', margin: 0 }}>{loading ? 'Looking ahead…' : 'Your schedule is unavailable. Refresh to try again.'}</p>
      : <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'repeat(7, minmax(0, 1fr))', gap: narrow ? 8 : 10, position: 'relative' }}>
        {!narrow && <div aria-hidden="true" style={{ position: 'absolute', left: '7%', right: '7%', top: 34, borderTop: '2px dashed var(--border)' }} />}
        {week.days.map((day, i) => {
          const colour = dayColour(day, i)
          const selected = day.date === selectedDate
          const first = day.sessions[0]
          const stone = <span aria-hidden="true" style={{ width: narrow ? 52 : 62, height: narrow ? 52 : 62, borderRadius: '50%', display: 'grid', placeItems: 'center', flexShrink: 0, position: 'relative', zIndex: 1, background: first ? colour : 'var(--surface2)', color: first ? '#fff' : 'var(--text3)', border: selected ? `3px solid var(--text)` : `2px solid ${first ? colour : 'var(--border)'}`, boxShadow: selected ? '0 0 0 3px var(--surface), 0 0 0 5px var(--border)' : 'none' }}>
            <span style={{ textAlign: 'center', lineHeight: 1.1 }}>
              <span style={{ display: 'block', fontSize: 9, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase' }}>{day.weekday}</span>
              <span style={{ display: 'block', fontSize: 19, fontWeight: 800 }}>{day.dayNum}</span>
            </span>
          </span>
          const label = <span style={{ minWidth: 0 }}>
            {day.isToday && <span style={{ display: 'inline-block', fontSize: 9.5, fontWeight: 800, letterSpacing: 0.8, textTransform: 'uppercase', padding: '2px 7px', borderRadius: 99, background: '#FFB52D', color: '#3A2A00', marginBottom: 5 }}>Today</span>}
            <span style={{ display: 'block', fontSize: 12.5, fontWeight: 800, color: 'var(--text)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>{first ? first.title || terms.Session : day.isToday ? `No ${terms.session} today` : `No ${terms.session}`}</span>
            <span style={{ display: 'block', fontSize: 11.5, lineHeight: 1.5, color: 'var(--text3)', marginTop: 3 }}>{daySubLabel(day, week)}</span>
            {first?.youreOnIt && <span style={{ display: 'inline-block', marginTop: 5, fontSize: 10.5, fontWeight: 800, padding: '3px 8px', borderRadius: 99, background: 'var(--today-tint)', color: 'var(--today-ink)' }}>★ You're on this one</span>}
            {first && first.mode !== 'after' && first.phase !== 'draft' && <span style={{ display: 'block', marginTop: 8, maxWidth: narrow ? 160 : '100%' }}><ReadinessBar checklist={first.checklist} colour={colour} /></span>}
          </span>
          return <button key={day.date} type="button" aria-pressed={selected} aria-label={`${dateLong(day.date)}${first ? `, ${first.title || terms.Session}` : ', no ' + terms.session}`}
            onClick={() => selectDay(day.date, first?.id)}
            style={{ display: 'flex', flexDirection: narrow ? 'row' : 'column', alignItems: narrow ? 'center' : 'center', gap: narrow ? 14 : 9, textAlign: narrow ? 'left' : 'center', minHeight: 44, padding: narrow ? '10px 12px' : '8px 4px 4px', borderRadius: 14, border: narrow ? `1px solid ${selected ? 'var(--text)' : 'var(--border)'}` : 'none', background: narrow && selected ? 'var(--today-tint)' : 'transparent', fontFamily: 'inherit', cursor: 'pointer', minWidth: 0 }}>
            {stone}{label}
          </button>
        })}
      </div>}
    </section>}

    {access.schedule && data?.sessions && <section ref={detailRef} aria-label="Day detail" aria-live="polite" style={{ ...CARD, overflow: 'hidden', marginBottom: 22, scrollMarginTop: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: compact ? 'minmax(0, 1fr)' : 'minmax(260px, 0.85fr) minmax(0, 1.6fr)' }}>
        <div style={{ background: session ? `linear-gradient(160deg, ${sessionColour}, ${withAlpha(sessionColour, 'cc')})` : colours.hero, color: '#fff', padding: mobile ? 20 : 24, position: 'relative', overflow: 'hidden' }}>
          <div aria-hidden="true" style={{ position: 'absolute', width: 280, height: 280, border: '1px solid #ffffff25', borderRadius: '50%', right: -90, bottom: -140, pointerEvents: 'none' }} />
          <div style={{ position: 'relative' }}>
            <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 1.2, textTransform: 'uppercase', color: '#ffffffcc', marginBottom: 10 }}>{dateLong(selectedDay.date)}</div>
            <h2 style={{ margin: '0 0 10px', fontFamily: brand.font.display, fontSize: mobile ? 24 : 28, fontWeight: 800, lineHeight: 1.2 }}>{session ? session.title || terms.Session : 'A quieter day'}</h2>
            <div style={{ fontSize: 13, lineHeight: 1.7, color: '#ffffffde' }}>
              {session ? <>{dateShort(session.session_date)}{hhmm(session.start_time) ? ` · ${hhmm(session.start_time)}${hhmm(session.end_time) ? `–${hhmm(session.end_time)}` : ''}` : ' · Time to confirm'}<br />{session.location || 'Location to confirm'}</>
              : week.next ? `Nothing scheduled ${selectedDay.isToday ? 'today' : `on ${selectedDay.weekdayLong}`}. ${week.next.title || terms.Session} is next, ${dateShort(week.next.session_date)}.` : `Nothing scheduled ${selectedDay.isToday ? 'today' : `on ${selectedDay.weekdayLong}`}, and nothing in the next seven days yet.`}
            </div>
            {session && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginTop: 14 }}>
              <span style={{ fontSize: 11, fontWeight: 800, padding: '5px 10px', borderRadius: 99, background: '#ffffff2b', border: '1px solid #ffffff45' }}>{MODE[session.mode].label} · {MODE[session.mode].detail}</span>
              <span style={{ fontSize: 11, fontWeight: 800, padding: '5px 10px', borderRadius: 99, background: '#ffffff2b', border: '1px solid #ffffff45' }}>{PHASE[session.phase].label}</span>
              {session.youreOnIt && <span style={{ fontSize: 11, fontWeight: 800, padding: '5px 10px', borderRadius: 99, background: '#FFB52D', color: '#3A2A00' }}>★ You're on this one{firstName ? `, ${firstName}` : ''}</span>}
            </div>}
            {session && session.mode === 'before' && session.phase !== 'draft' && <span style={{ display: 'inline-block', marginTop: 12, fontSize: 11.5, fontWeight: 800, padding: '6px 11px', borderRadius: 99, background: '#FFB52D', color: '#3A2A00' }}>{session.countdown}</span>}
            {session && <div style={{ display: 'grid', gap: 7, marginTop: 18, fontSize: 12.5, color: '#ffffffde' }}>
              {session.expectedCount != null && <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Icon name="children" size={14} />{session.expectedCount} expected{session.max_capacity ? ` of ${session.max_capacity} places` : ''}</span>}
              {session.staffAssigned != null && <span style={{ display: 'flex', gap: 7, alignItems: 'center' }}><Icon name="team" size={14} />{session.staffNames.length ? session.staffNames.join(', ') : session.staffAssigned ? `${session.staffAssigned} on the team` : 'Team to confirm'}</span>}
              {session.description && <span style={{ lineHeight: 1.6 }}>{session.description}</span>}
            </div>}
            {!session && orbitShown(org) && <div style={{ marginTop: 18 }}><Orbit mood="happy" size={64} /></div>}
          </div>
        </div>

        <div style={{ padding: mobile ? 18 : 24, minWidth: 0 }}>
          {selectedDay.sessions.length > 1 && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }} role="group" aria-label={`${terms.Sessions} on this day`}>
            {selectedDay.sessions.map(s => <button key={s.id} type="button" aria-pressed={session?.id === s.id} onClick={() => selectSession(s)} style={{ ...BUTTON, padding: '8px 12px', fontSize: 11.5, background: session?.id === s.id ? 'var(--today-tint)' : 'var(--surface)', borderColor: session?.id === s.id ? 'var(--today-border)' : 'var(--border)', color: session?.id === s.id ? 'var(--today-ink)' : 'var(--text3)' }}>{hhmm(s.start_time) || ''} {s.title || terms.Session}</button>)}
          </div>}
          {!session ? renderQuiet(selectedDay)
          : session.phase === 'draft' ? <div>
              <h3 style={{ margin: '0 0 6px', fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>This {terms.session} is still a draft</h3>
              <p style={{ margin: '0 0 16px', fontSize: 13, lineHeight: 1.6, color: 'var(--text3)' }}>Finish planning it and it joins the week properly — register, messages and all.</p>
              {access.planner && <button type="button" onClick={() => editPlan(session)} style={primaryButton}>{access.plannerEdit ? 'Continue planning' : 'View plans'}<Icon name="→" size={14} /></button>}
            </div>
          : <>
            <div role="tablist" aria-label={`${session.title || terms.Session} tools`} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 18 }}>
              {tabs.map(t => <button key={t.key} type="button" role="tab" aria-selected={activeTab === t.key} onClick={() => setTab(t.key)} style={{ ...BUTTON, padding: '9px 14px', background: activeTab === t.key ? colours.ink : 'var(--surface)', color: activeTab === t.key ? '#fff' : 'var(--text3)', borderColor: activeTab === t.key ? 'transparent' : 'var(--border)' }}><Icon name={t.icon} size={14} />{t.label}</button>)}
            </div>
            {activeTab === 'ready' && renderChecklist(session)}
            {activeTab === 'message' && renderMessage(session)}
            {activeTab === 'plan' && renderPlan(session)}
            {activeTab === 'register' && renderRegister(session)}
            {activeTab === 'summary' && renderSummary(session)}
          </>}
        </div>
      </div>
    </section>}

    {access.schedule && data?.sessions && week.sessions.filter(s => s.mode !== 'after').length > 0 && <section aria-label="Get the week ready" style={{ marginBottom: 22 }}>
      <SectionTitle icon="sessions" detail="One glance: how ready is each session?">Get the week ready</SectionTitle>
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : `repeat(${Math.min(3, Math.max(1, week.sessions.filter(s => s.mode !== 'after').length))}, minmax(0, 1fr))`, gap: 12 }}>
        {week.sessions.filter(s => s.mode !== 'after').map(s => {
          const colour = validColour(s.colour) || colours.ink
          const selected = session?.id === s.id
          return <button key={s.id} type="button" onClick={() => selectSession(s, s.mode === 'during' ? 'register' : 'ready')} style={{ ...CARD, padding: 18, textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', border: `2px solid ${selected ? 'var(--text)' : 'var(--border)'}`, minWidth: 0 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
              <span style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: colour, color: '#fff', flexShrink: 0 }}><Icon name={s.mode === 'during' ? 'registers' : 'sessions'} size={19} /></span>
              <span style={{ fontSize: 11.5, fontWeight: 750, color: 'var(--text3)', textAlign: 'right' }}>{dateShort(s.session_date)}<br />{hhmm(s.start_time) || 'Time TBC'}</span>
            </span>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: 'var(--text)', lineHeight: 1.35 }}>{s.title || terms.Session}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', margin: '5px 0 12px' }}>{s.location || 'Location to confirm'}{s.youreOnIt ? ' · ★ you\'re on it' : ''}</span>
            {s.phase === 'draft' ? <span style={{ fontSize: 12, fontWeight: 750, color: 'var(--text3)' }}>Draft — finish planning</span>
            : s.mode === 'during' ? <span style={{ fontSize: 12, fontWeight: 750, color: 'var(--ok-text)' }}>On now · {show(s.present)} signed in</span>
            : <><ReadinessBar checklist={s.checklist} colour={colour} /><span style={{ display: 'block', marginTop: 8, fontSize: 12, fontWeight: 750, color: s.checklist.ready ? 'var(--ok-text)' : 'var(--text3)' }}>{s.checklist.label}</span></>}
          </button>
        })}
      </div>
    </section>}

    {canBroadcast && access.schedule && broadcast && (
      <BroadcastSheet key={broadcast.session.id} org={org} session={broadcast.session}
        initialAudience="expected" initialBody={broadcast.body} onRecorded={refresh}
        onClose={() => setBroadcast(null)} />
    )}

    {!access.schedule && <section style={{ ...CARD, padding: mobile ? 22 : 28, background: 'linear-gradient(120deg, var(--surface), var(--today-tint))' }}>
      <span style={{ width: 44, height: 44, borderRadius: 13, display: 'grid', placeItems: 'center', color: 'var(--today-ink)', background: 'var(--today-tint)', marginBottom: 15 }}><Icon name="calendar" size={23} /></span>
      <h3 style={{ fontSize: 17, margin: '0 0 8px', color: 'var(--text)' }}>Schedule access is not available</h3>
      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.7, color: 'var(--text3)', maxWidth: 440 }}>Your week of {terms.sessions} lives here once schedule access is on. Use the tools you can access in the meantime.</p>
    </section>}

    <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.7, color: 'var(--text3)', textAlign: 'center' }}>
      This page is for the week of delivery — {terms.sessions}, {terms.people} and families. Office work stays in Office, where it belongs.
      {access.office && <> <button type="button" onClick={() => onNavigate?.('office')} style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', fontWeight: 800, color: 'var(--today-ink)', cursor: 'pointer', minHeight: 44 }}>Open Office →</button></>}
    </p>
  </div>
}
