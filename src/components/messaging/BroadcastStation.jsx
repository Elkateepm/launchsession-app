import React, { useEffect, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, History, Mail, MapPin, MessageCircle, MessagesSquare, Radio, Search, Send, X } from 'lucide-react'
import { useTerms } from '../../context/OrgContext'
import { useIsMobile } from '../../hooks/useIsMobile'
import { supabase } from '../../lib/supabase'
import { londonDayOffset, todayInLondon } from '../../lib/today'
import { sessionFacts } from '../../lib/sessionBroadcast'
import { isCancelled, isOnDay, sessionEndDate } from '../dashboard/todayModel'
import { OrgLogo, orgBrand } from '../shared/OrgPageHero'
import { getAuthBranding } from '../auth/authBranding'
import { flowButton, flowInput } from '../sessions/SessionSheet'
import BroadcastSheet from '../sessions/broadcast/BroadcastSheet'

const columns = 'id,title,session_date,end_date,start_time,end_time,location,status,session_type,cancelled_at,allow_walk_ins'
const line = { display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }
const button = { ...flowButton, ...line, justifyContent: 'center', fontFamily: 'inherit', fontSize: 13 }
const iconButton = { ...button, width: 44, padding: 0, flexShrink: 0 }
const dateLabel = (date, options) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...options }).format(new Date(date + 'T12:00:00Z'))
const monthDay = date => dateLabel(date, { day: 'numeric', month: 'short' })

// Each arc is part of the same signal, with the channels at its edges.
function Signal() {
  return <div aria-hidden="true" style={{ position: 'absolute', top: '50%', right: '5%', width: 302, height: 230, transform: 'translateY(-50%)', pointerEvents: 'none' }}>
    {[92, 154, 226, 306, 388].map((size, i) => <div key={size} style={{ width: size, height: size, position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', borderRadius: '50%', border: '1px solid #ffffff36', background: i === 0 ? '#ffffff20' : 'transparent' }} />)}
    <Radio size={52} style={{ position: 'absolute', top: 89, left: 125 }} />
    {[Mail, MessageCircle, MessagesSquare].map((Glyph, i) => <span key={i} style={{ display: 'grid', placeItems: 'center', position: 'absolute', left: [30, 223, 199][i], top: [43, 154, 19][i], transform: 'rotate(' + [-12, 10, 12][i] + 'deg)', width: 42, height: 42, borderRadius: 14, background: ['#f0efff', '#e1fff4', '#e1f2ff'][i], color: ['#584597', '#037958', '#2563b8'][i], boxShadow: '0 8px 18px #0002' }}><Glyph size={23} /></span>)}
  </div>
}

export default function BroadcastStation({ org, canSend, canSeeSessions, onLog, mailingList = false, website = false, onNavigate }) {
  const terms = useTerms()
  const compact = useIsMobile(960)
  const phone = useIsMobile()
  const brand = getAuthBranding(org)
  const identity = { name: brand.name, logo_url: brand.logo, primary_color: brand.primary }
  const colours = orgBrand(identity)
  const [offset, setOffset] = useState(0)
  const [query, setQuery] = useState('')
  const [snapshot, setSnapshot] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const [opened, setOpened] = useState(null)
  // Who the broadcast is for: the people on a session, or the mailing list.
  const [sendTo, setSendTo] = useState('session')
  const toList = mailingList && sendTo === 'list'
  const today = todayInLondon()
  const start = londonDayOffset(offset)
  const end = londonDayOffset(offset + 13)
  const orgId = org?.id
  const enabled = !!(canSeeSessions && canSend && orgId)
  const key = [orgId, start, end, attempt].join('/')
  const current = snapshot?.key === key ? snapshot : null

  useEffect(() => {
    if (!enabled) { setOpened(null); setSnapshot(null); return undefined }
    let active = true
    async function load() {
      try {
        const { data, error } = await supabase.from('sessions').select(columns)
          .eq('org_id', orgId).lte('session_date', end)
          .or(`session_date.gte.${start},end_date.gte.${start}`)
          .order('session_date').order('start_time')
        if (error) throw error
        const rows = (data || []).filter(s => s.status !== 'draft' && sessionEndDate(s) >= start)
        if (active) setSnapshot({ key, rows })
      } catch {
        if (active) setSnapshot({ key, error: true })
      }
    }
    load()
    return () => { active = false }
  }, [enabled, key, orgId, start, end])

  const search = query.trim().toLowerCase()
  const rows = (current?.rows || []).filter(s => !search || [s.title, s.location, sessionFacts(s).date].join(' ').toLowerCase().includes(search))
  const open = (session, history = false) => setOpened({ session, history, orgId })
  const note = { padding: '36px 20px', textAlign: 'center', color: 'var(--text3)', fontSize: 14, lineHeight: 1.6 }
  // width 100%: the dashboard centres its pages, so without it this shrank to
  // its content (about 660px) even on a wide desktop.
  return <div style={{ maxWidth: 1220, margin: '0 auto', color: 'var(--text)', width: '100%', minWidth: 0, boxSizing: 'border-box', ...(phone ? null : { padding: '22px 24px 40px' }) }}>
    <section style={{ position: 'relative', overflow: 'hidden', padding: compact ? 20 : '26px 32px', borderRadius: compact ? 19 : 24, background: colours.hero, color: '#fff', boxShadow: '0 16px 36px -24px ' + colours.base, marginBottom: 22 }}>
      {!compact && <Signal />}
      <div style={{ position: 'relative', maxWidth: compact ? '100%' : '62%' }}>
        <div style={{ ...line, gap: 12 }}>
          <OrgLogo org={identity} height={40} maxWidth={100} />
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.2, textTransform: 'uppercase', overflowWrap: 'anywhere' }}>{brand.name}</span>
        </div>
        <h1 style={{ fontFamily: 'var(--font-display, inherit)', fontSize: compact ? 28 : 38, lineHeight: 1.1, margin: '16px 0 8px', letterSpacing: '-.04em', fontWeight: 850 }}>Broadcast Station</h1>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#ffffffea' }}>Choose a {terms.session} to email families and staff, or share the same update by WhatsApp and text.{mailingList ? ' Or write to everyone on your mailing list.' : ''}</p>
        {onLog && <button type="button" onClick={onLog} style={{ ...button, marginTop: 18, background: '#fff', color: colours.ink, border: 0 }}><History size={17} /> Messages log <ChevronRight size={16} /></button>}
      </div>
    </section>
    {mailingList && orgId && <div role="group" aria-label="Send to" style={{ ...line, gap: 6, padding: 5, marginBottom: 16, borderRadius: 16, background: 'var(--surface2)', border: '1px solid var(--border)', width: compact ? '100%' : 'fit-content', boxSizing: 'border-box' }}>
      {[['session', CalendarDays, 'A ' + terms.session], ['list', Mail, 'Mailing list']].map(([value, Glyph, label]) => {
        const on = sendTo === value
        return <button key={value} type="button" aria-pressed={on} onClick={() => setSendTo(value)}
          style={{ ...button, flex: compact ? 1 : 'none', border: 0, padding: '10px 18px', fontWeight: 800, background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--org-ink)' : 'var(--text3)', boxShadow: on ? '0 2px 8px #0000001a' : 'none' }}>
          <Glyph size={17} /> {label}
        </button>
      })}
    </div>}
    {toList ? <MailingListCard orgId={orgId} session={terms.session} compact={compact} canSend={canSend} website={website} onNavigate={onNavigate} />
    : <section style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, overflow: 'hidden' }}>
      {!enabled ? <p style={note}>{!canSend ? 'You need permission to send messages to start a broadcast.' : 'You need schedule access to choose a ' + terms.session + '.'}</p> : <>
        <div style={{ padding: compact ? 15 : '22px 24px', display: 'grid', gap: 16 }}>
          <div style={{ ...line, flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
            <h2 style={{ ...line, fontSize: 18, margin: 0, fontWeight: 800 }}><CalendarDays color="var(--org-ink)" size={20} /> Choose a {terms.session}</h2>
            <div style={{ ...line, justifyContent: 'space-between', width: compact ? '100%' : 'auto', flexWrap: 'wrap' }}>
              <button type="button" aria-label="Previous two weeks" style={iconButton} onClick={() => setOffset(n => n - 14)}><ChevronLeft size={18} /></button>
              <span style={{ fontWeight: 750, fontSize: 13 }} aria-live="polite">{monthDay(start)} – {monthDay(end)} {end.slice(0, 4)}</span>
              <button type="button" aria-label="Next two weeks" style={iconButton} onClick={() => setOffset(n => n + 14)}><ChevronRight size={18} /></button>
              {!!offset && <button type="button" onClick={() => setOffset(0)} style={{ ...button, color: 'var(--org-ink)' }}>Today</button>}
            </div>
          </div>
          <div style={{ ...line, position: 'relative' }}>
            <Search size={18} color="var(--text3)" aria-hidden="true" style={{ position: 'absolute', left: 14 }} />
            <input type="search" aria-label="Search by name, day or venue" placeholder="Search by name, day or venue" value={query} onChange={e => setQuery(e.target.value)} style={{ ...flowInput, padding: '12px 42px', background: 'var(--surface2)', border: '1px solid var(--border)' }} />
            {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')} style={{ ...iconButton, position: 'absolute', right: 0, background: 'var(--surface2)', border: 0 }}><X size={16} /></button>}
          </div>
        </div>
        {!current ? <div role="status" style={note}>Loading {terms.sessions}…</div>
          : current.error ? <div role="alert" style={note}>Couldn’t load {terms.sessions}.<button type="button" style={{ ...button, margin: '12px auto' }} onClick={() => setAttempt(n => n + 1)}>Try again</button></div>
          : !rows.length ? <div role="status" style={note}>{search ? 'No matches in these two weeks. Try a different name, day or venue.' : 'No published ' + terms.sessions + ' in these two weeks. Use the arrows to change dates.'}</div>
          : rows.map(s => {
            const { title, time, venue } = sessionFacts(s)
            const cancelled = isCancelled(s)
            const active = !cancelled && isOnDay(s, today)
            const ended = s.status === 'completed' || sessionEndDate(s) < today
            return <div key={s.id} style={{ ...line, alignItems: 'center', gap: 14, padding: compact ? 15 : '17px 24px', flexWrap: 'wrap', borderTop: '1px solid var(--border)' }}>
              <div style={{ ...line, gap: 14, flex: '1 1 225px' }}>
                <div style={{ display: 'grid', textAlign: 'center', minWidth: 58, gap: 2, borderRadius: 14, color: active ? '#fff' : 'var(--org-ink)', background: active ? colours.ink : 'var(--org-a10)', padding: '9px 5px' }}>
                  <span style={{ fontSize: 10, textTransform: 'uppercase', fontWeight: 800, letterSpacing: .5 }}>{dateLabel(s.session_date, { weekday: 'short' })}</span>
                  <strong style={{ fontSize: 14 }}>{monthDay(s.session_date)}</strong>
                </div>
                <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <div style={{ ...line, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 16, fontWeight: 800 }}>{title}</strong>
                    {(cancelled || active || ended) && <span style={{ padding: '3px 8px', fontWeight: 800, fontSize: 11, borderRadius: 8, background: cancelled ? 'var(--danger-bg)' : active ? 'var(--org-a10)' : 'var(--surface2)', color: cancelled ? 'var(--danger-text)' : active ? 'var(--org-ink)' : 'var(--text3)' }}>{cancelled ? 'Cancelled' : active ? 'Today' : 'Ended'}</span>}
                  </div>
                  <div style={{ ...line, marginTop: 5, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--text3)' }}>
                    <span style={line}><Clock3 size={14} /> {time}</span>
                    {venue && <span style={line}><MapPin size={14} style={{ flexShrink: 0 }} /> {venue}</span>}
                  </div>
                </div>
              </div>
              <div style={{ ...line, width: compact ? '100%' : 'auto' }}>
                <button type="button" aria-label={`History for ${title}`} title="Broadcast history" style={iconButton} aria-haspopup="dialog" onClick={() => open(s, true)}><History size={18} /></button>
                <button type="button" aria-label={`Compose for ${title}`} aria-haspopup="dialog" style={{ ...button, background: 'var(--org-solid)', color: 'var(--org-on-solid)', borderColor: 'transparent', flex: 1 }} onClick={() => open(s)}><Send size={16} /> Compose</button>
              </div>
            </div>
          })}
      </>}
    </section>}
    {enabled && opened?.orgId === orgId && <BroadcastSheet key={opened.session.id} org={org} session={opened.session}
      initialTab={opened.history ? 'history' : 'compose'} initialAudience="expected"
      initialTemplate={isCancelled(opened.session) ? 'cancelled' : sessionEndDate(opened.session) < today || opened.session.status === 'completed' ? 'custom' : 'reminder'}
      onClose={() => setOpened(null)} />}
  </div>
}

// The people who joined the mailing list (on the sign-up page, or the
// website for organisations with LaunchSession Connect) aren't tied to a session,
// so they never appear in a session broadcast. This card shows the list and
// hands off to Newsletter, which is where the list is written to.
function MailingListCard({ orgId, session, compact, canSend, website, onNavigate }) {
  const [counts, setCounts] = useState(null)
  useEffect(() => {
    let active = true
    const mine = () => supabase.from('newsletter_subscribers')
    Promise.all([
      supabase.rpc('resolve_newsletter_audience', {
        p_org_id: orgId, p_roles: ['subscriber'], p_group_names: [], p_project_ids: [], p_manual_emails: [], p_excluded_emails: [],
      }),
      mine().select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('source', 'website_form'),
      mine().select('id', { count: 'exact', head: true }).eq('org_id', orgId).is('confirmed_at', null),
    ]).then(([audience, site, waiting]) => {
      if (!active) return
      setCounts(audience.error ? { error: true } : { onList: (audience.data || []).length, site: site.count ?? 0, waiting: waiting.count ?? 0 })
    }).catch(() => { if (active) setCounts({ error: true }) })
    return () => { active = false }
  }, [orgId])

  const stat = (label, value) => <div style={{ minWidth: 0, padding: '9px 12px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--border)' }}>
    <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--org-ink)', lineHeight: 1.1 }}>{value == null ? '…' : value}</div>
    <div style={{ fontSize: 11.5, fontWeight: 750, color: 'var(--text3)', marginTop: 2 }}>{label}</div>
  </div>
  const n = counts?.onList
  return <section aria-label="Mailing list" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 20, padding: compact ? 15 : '20px 24px', display: 'grid', gap: 14, gridTemplateColumns: compact ? 'minmax(0, 1fr)' : 'minmax(0, 1.2fr) minmax(0, 1fr) auto', alignItems: 'center' }}>
    <div style={{ minWidth: 0 }}>
      <h2 style={{ ...line, fontSize: 18, margin: 0, fontWeight: 800 }}><Mail color="var(--org-ink)" size={20} /> Your mailing list</h2>
      <p style={{ margin: '5px 0 0', fontSize: 13, color: 'var(--text3)', lineHeight: 1.5 }}>
        {counts?.error ? 'Your mailing list couldn’t load. Refresh to try again.'
          : n === 0 ? (website ? 'Nobody has joined yet. People who sign up on your website land here once they confirm.' : 'Nobody has joined yet. Share your mailing list sign-up link and people land here once they confirm.')
          : `People on your mailing list aren’t on any ${session}, so ${session} broadcasts don’t reach them. Write to them all with a newsletter.`}
      </p>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${website ? 3 : 2}, minmax(0, 1fr))`, gap: 8, minWidth: 0 }}>
      {stat('On the list', counts?.error ? '–' : n)}
      {website && stat('From website', counts?.error ? '–' : counts?.site)}
      {stat('To confirm', counts?.error ? '–' : counts?.waiting)}
    </div>
    <div style={{ ...line, flexWrap: 'wrap', gap: 8, justifyContent: compact ? 'stretch' : 'flex-end' }}>
      {canSend && <button type="button" disabled={!n} onClick={() => onNavigate?.('newsletter', { view: 'compose_subscribers' })}
        style={{ ...button, background: 'var(--org-solid)', color: 'var(--org-on-solid)', borderColor: 'transparent', flex: compact ? 1 : 'none', opacity: n ? 1 : 0.55, cursor: n ? 'pointer' : 'default' }}>
        <Send size={16} /> Write to your mailing list
      </button>}
      <button type="button" onClick={() => onNavigate?.('newsletter', { view: 'list' })} style={{ ...button, flex: compact ? 1 : 'none' }}>See who’s on it</button>
    </div>
  </section>
}
