import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import Icon from '../../lib/icons'
import { isDbError, readableDbError } from '../../lib/dbErrors'
import {
  WEBSITE_ADDON_MONTHLY, WEBSITE_ADDON_NAME, WEBSITE_ADDON_FEATURES, PUBLIC_SESSION_TYPES, PUBLIC_TIMETABLE_DAYS, ENQUIRY_STATUSES,
  enquiryStatusLabel, filterEnquiries, ukToday, addDays, noticeState, currentNotice,
  validateNotice, ukDate, shortTime, replyLink, isVolunteerEnquiry,
  TIMETABLE_SOURCES, timetableSource, WEEKDAYS, PUBLIC_TYPE_OPTIONS, publicTypeLabel, blankEntry,
  entryToDraft, validateTimetableEntry, entryPayload, nextEntryDate, entryState, entriesOnSoon,
  groupEntries, entryWhen, agesLabel,
} from '../../lib/website'

// Website: the organisation's own website, run from here. Off until
// LaunchSession switches it on (an add-on, on request). Owners and admins
// without it see what it does and can ask for it; with it, owners, admins and
// managers handle website enquiries, see who joins the mailing list on the
// website, choose which sessions the site lists or write its timetable
// themselves, and put a notice across the site.

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18 }
const quietBtn = {
  minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)',
  color: 'var(--text)', fontSize: 13.5, fontWeight: 750, cursor: 'pointer', fontFamily: 'inherit',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, textDecoration: 'none',
}
const solidBtn = { ...quietBtn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontWeight: 800 }
const field = {
  width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '10px 14px', borderRadius: 12, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit',
}
const labelText = { display: 'block', fontSize: 13, fontWeight: 800, color: 'var(--text2)', marginBottom: 6 }
const eyebrow = { fontSize: 12, fontWeight: 850, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--text3)' }

const VIEWS = [
  { key: 'enquiries', label: 'Enquiries', icon: 'mail' },
  { key: 'mailing', label: 'Mailing list', icon: '📨' },
  { key: 'timetable', label: 'Timetable', icon: 'calendar' },
  { key: 'custom', label: 'Custom timetable', icon: '📝' },
  { key: 'notice', label: 'Site notice', icon: 'megaphone' },
]

export default function WebsiteHub({ org, userRole, userId, onStateChange, onNavigate, newsletterAccess = true }) {
  const mobile = useIsMobile()
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [view, setView] = useState(() => {
    const v = new URLSearchParams(window.location.search).get('view')
    return VIEWS.some(x => x.key === v) ? v : 'enquiries'
  })

  const loadState = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('my_website_state')
    if (e) { setError('The Website page couldn\'t load. Check your connection and refresh.'); setState({}); return }
    setError('')
    setState(data || {})
    onStateChange?.(data || {})
  }, [onStateChange])
  useEffect(() => { loadState() }, [loadState, org?.id])

  // On a phone the tabs scroll sideways: keep the chosen one in view, for
  // instance after "Open the custom timetable". Only the strip moves.
  const tabsRef = useRef(null)
  useEffect(() => {
    const strip = tabsRef.current
    const tab = strip && strip.querySelector('[aria-selected="true"]')
    if (!tab || strip.scrollWidth <= strip.clientWidth) return
    const s = strip.getBoundingClientRect()
    const t = tab.getBoundingClientRect()
    if (t.left < s.left) strip.scrollLeft -= s.left - t.left + 12
    else if (t.right > s.right) strip.scrollLeft += t.right - s.right + 12
  }, [view, state?.enabled, state?.can_manage])

  const flash = msg => { setNotice(msg); setTimeout(() => setNotice(''), 3200) }
  const isAdmin = userRole === 'owner' || userRole === 'admin'

  const brand = orgBrand(org)
  const btn = heroButtons(brand, { minHeight: 44, padding: '0 18px', borderRadius: 12, border: '1px solid transparent', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 8, textDecoration: 'none' })
  const siteUrl = state?.website ? (/^https?:\/\//i.test(state.website) ? state.website : `https://${state.website}`) : null

  return (
    <div style={{ padding: mobile ? 12 : '22px 28px 40px', maxWidth: 1100, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <OrgPageHero
        org={org}
        mobile={mobile}
        title="Website"
        subtitle={state?.enabled
          ? 'Run your website from here: answer enquiries, grow your mailing list, choose what its timetable shows, and put a notice across it.'
          : 'Connect your website to LaunchSession and run it from here.'}
        label="Website"
        detail={!state ? 'Loading…' : state.enabled ? 'Connected' : state.request?.status === 'pending' ? 'Requested' : 'Add-on'}
        actions={state?.enabled && siteUrl ? (
          <a href={siteUrl} target="_blank" rel="noopener noreferrer" style={btn.main}>
            <Icon name="website" /> Open your website
          </a>
        ) : null}
      />

      {notice && <div role="status" style={{ ...card, padding: '12px 16px', marginBottom: 14, background: 'var(--ok-bg)', borderColor: 'var(--ok-border, var(--border))', color: 'var(--ok-text)', fontWeight: 700, fontSize: 14 }}>{notice}</div>}
      {error && <div role="alert" style={{ ...card, padding: '12px 16px', marginBottom: 14, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontWeight: 700, fontSize: 14 }}>{error}</div>}

      {!state && <div style={{ ...card, height: 160, opacity: 0.5 }} aria-hidden="true" />}

      {state && !state.enabled && (
        <RequestAddon state={state} mobile={mobile} isAdmin={isAdmin} orgWebsite={state.website}
          onDone={msg => { flash(msg); loadState() }} />
      )}

      {state?.enabled && !state.can_manage && (
        <div style={{ ...card, padding: 20, fontSize: 14, color: 'var(--text2)' }}>
          Owners, admins and managers run the website. Ask one of them if something on it needs changing.
        </div>
      )}

      {state?.enabled && state.can_manage && <>
        <div ref={tabsRef} role="tablist" aria-label="Website" style={{ display: 'flex', gap: 6, marginBottom: 16, overflowX: 'auto' }}>
          {VIEWS.map(v => {
            const on = view === v.key
            return (
              <button key={v.key} type="button" role="tab" aria-selected={on} onClick={() => setView(v.key)}
                style={{ ...quietBtn, flexShrink: 0, borderRadius: 999, background: on ? 'var(--org-solid, var(--org-primary))' : 'var(--surface)', color: on ? 'var(--org-on-solid, #fff)' : 'var(--text)', borderColor: on ? 'transparent' : 'var(--border)' }}>
                <Icon name={v.icon} /> {v.label}
              </button>
            )
          })}
        </div>
        {view === 'enquiries' && <Enquiries org={org} mobile={mobile} userId={userId} flash={flash} />}
        {view === 'mailing' && <MailingList org={org} mobile={mobile} onNavigate={onNavigate} newsletterAccess={newsletterAccess} />}
        {view === 'timetable' && <Timetable org={org} mobile={mobile} isAdmin={isAdmin} state={state} siteUrl={siteUrl} flash={flash} onChanged={loadState} onOpenCustom={() => setView('custom')} />}
        {view === 'custom' && <CustomTimetable org={org} mobile={mobile} isAdmin={isAdmin} state={state} siteUrl={siteUrl} flash={flash} onChanged={loadState} />}
        {view === 'notice' && <Notices org={org} mobile={mobile} flash={flash} />}
      </>}
    </div>
  )
}

// ── Not switched on: what it is, and asking for it ─────────────────────────
// Also shown in Settings > LaunchSession Connect, so an organisation without
// the add-on can ask for it from where people look for account options.
export function RequestAddon({ state, mobile, isAdmin, orgWebsite, onDone }) {
  const [url, setUrl] = useState(orgWebsite || '')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const pending = state.request?.status === 'pending'

  const request = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('request_website_addon', { p_website_url: url.trim() || null, p_message: message.trim() || null })
    setBusy(false)
    if (error) { setErr(error.message || 'That didn\'t send. Try again.'); return }
    onDone('Request sent. LaunchSession will be in touch to set it up.')
  }
  const withdraw = async () => {
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('withdraw_website_addon_request')
    setBusy(false)
    if (error) { setErr('That didn\'t work. Try again.'); return }
    onDone('Request withdrawn.')
  }

  return (
    <section aria-labelledby="web-addon" style={{ ...card, padding: mobile ? 18 : 26, background: 'linear-gradient(135deg, var(--org-a10), var(--surface) 65%)' }}>
      <div style={{ display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: mobile ? 10 : 24, alignItems: mobile ? 'flex-start' : 'flex-end', justifyContent: 'space-between', marginBottom: 20 }}>
        <div>
          <div style={eyebrow}>Add-on · {WEBSITE_ADDON_NAME}</div>
          <h2 id="web-addon" style={{ margin: '4px 0 6px', fontSize: mobile ? 21 : 25, fontWeight: 850, color: 'var(--text)' }}>Your website, designed, connected and hosted by us</h2>
          <p style={{ margin: 0, maxWidth: 560, fontSize: 14.5, lineHeight: 1.55, color: 'var(--text2)' }}>
            We design your website, connect it to your LaunchSession account and host it for you. Your timetable stays up to date by itself, and you change the rest from here. Already have a website? We can connect that instead.
          </p>
        </div>
        <div style={{ flexShrink: 0, textAlign: mobile ? 'left' : 'right' }}>
          <div style={{ fontSize: 34, fontWeight: 900, color: 'var(--text)', lineHeight: 1 }}>£{WEBSITE_ADDON_MONTHLY}</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 4 }}>a month, on top of your plan</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12, marginBottom: 22 }}>
        {WEBSITE_ADDON_FEATURES.map(f => (
          <div key={f.title} style={{ ...card, padding: 16 }}>
            <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', marginBottom: 10 }}><Icon name={f.icon} /></span>
            <div style={{ fontSize: 15, fontWeight: 850, color: 'var(--text)', marginBottom: 4 }}>{f.title}</div>
            <div style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--text3)' }}>{f.text}</div>
          </div>
        ))}
      </div>

      {pending ? (
        <div style={{ ...card, padding: 16, display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: 12, alignItems: mobile ? 'stretch' : 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 850, color: 'var(--text)' }}>Requested {ukDate(state.request.created_at)}</div>
            <div style={{ fontSize: 13.5, color: 'var(--text3)', marginTop: 2 }}>LaunchSession will be in touch to connect your website. Nothing is charged until it's switched on.</div>
          </div>
          {isAdmin && <button type="button" style={quietBtn} disabled={busy} onClick={withdraw}>Withdraw request</button>}
        </div>
      ) : isAdmin ? (
        <div style={{ display: 'grid', gap: 12, maxWidth: 560 }}>
          <label>
            <span style={labelText}>Your website address <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(if you have one)</span></span>
            <input type="url" inputMode="url" placeholder="https://" value={url} maxLength={300} onChange={e => setUrl(e.target.value)} style={field} />
          </label>
          <label>
            <span style={labelText}>Anything we should know? <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span></span>
            <textarea rows={3} value={message} maxLength={1000} onChange={e => setMessage(e.target.value)} style={{ ...field, resize: 'vertical' }} placeholder="What you'd like on your website, or who built your current one and where it's hosted" />
          </label>
          {err && <div role="alert" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--danger-text)' }}>{err}</div>}
          <div>
            <button type="button" style={{ ...solidBtn, padding: '0 20px' }} disabled={busy} onClick={request}>
              {busy ? 'Sending…' : `Request ${WEBSITE_ADDON_NAME} · £${WEBSITE_ADDON_MONTHLY}/month`}
            </button>
            <p style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--text3)' }}>Nothing is charged until LaunchSession has connected your website and switched it on.</p>
          </div>
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text2)' }}>Your organisation's owner or an admin can ask for this.</p>
      )}
    </section>
  )
}

// ── Enquiries ──────────────────────────────────────────────────────────────
function Enquiries({ org, mobile, userId, flash }) {
  const [rows, setRows] = useState(null)
  const [members, setMembers] = useState([])
  const [filter, setFilter] = useState('open')
  const [openId, setOpenId] = useState(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const [{ data, error }, { data: people }] = await Promise.all([
      supabase.from('website_enquiries').select('*').eq('org_id', org.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('user_profiles').select('id, full_name, role, status').eq('org_id', org.id).in('role', ['owner', 'admin', 'manager', 'staff']),
    ])
    if (error) { setErr('Enquiries couldn\'t load. Refresh to try again.'); setRows([]); return }
    setErr(''); setRows(data || [])
    setMembers((people || []).filter(p => p.status !== 'suspended'))
  }, [org.id])
  useEffect(() => { load() }, [load])

  const update = async (id, patch, msg) => {
    const { error } = await supabase.from('website_enquiries').update(patch).eq('id', id)
    if (error) { flash('That didn\'t save. Try again.'); return }
    if (msg) flash(msg)
    load()
  }
  const remove = async id => {
    if (!window.confirm('Delete this enquiry? It can\'t be brought back.')) return
    const { error } = await supabase.from('website_enquiries').delete().eq('id', id)
    if (error) { flash('That didn\'t delete. Try again.'); return }
    setOpenId(null); flash('Enquiry deleted.'); load()
  }

  const shown = filterEnquiries(rows, filter)
  const openCount = filterEnquiries(rows, 'open').length

  return (
    <section aria-label="Website enquiries">
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[['open', `To do${rows ? ` (${openCount})` : ''}`], ['done', 'Done'], ['all', 'All']].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
            style={{ ...quietBtn, minHeight: 36, fontSize: 13, background: filter === k ? 'var(--org-a10)' : 'var(--surface)', color: filter === k ? 'var(--org-ink)' : 'var(--text2)' }}>{l}</button>
        ))}
      </div>
      {err && <div role="alert" style={{ fontSize: 14, fontWeight: 700, color: 'var(--danger-text)', marginBottom: 10 }}>{err}</div>}
      {!rows && <div style={{ ...card, height: 120, opacity: 0.5 }} aria-hidden="true" />}
      {rows && shown.length === 0 && (
        <div style={{ ...card, padding: mobile ? 20 : 28, textAlign: 'center' }}>
          <div style={{ fontSize: 17, fontWeight: 850, color: 'var(--text)', marginBottom: 4 }}>{filter === 'open' ? 'Nothing waiting' : 'No enquiries here'}</div>
          <p style={{ margin: 0, fontSize: 14, color: 'var(--text3)' }}>Messages from your website's contact and partner forms arrive here.</p>
        </div>
      )}
      {rows && shown.length > 0 && (
        <div style={{ ...card, overflow: 'hidden' }}>
          {shown.map((e, i) => (
            <EnquiryRow key={e.id} e={e} first={i === 0} open={openId === e.id} mobile={mobile} members={members} org={org} userId={userId}
              onToggle={() => setOpenId(openId === e.id ? null : e.id)}
              onUpdate={(patch, msg) => update(e.id, patch, msg)}
              onDelete={() => remove(e.id)}
              onSent={(msg, isError) => { flash(msg, isError); if (!isError) load() }} />
          ))}
        </div>
      )}
    </section>
  )
}

// ── Mailing list: who joins on the website ─────────────────────────────────
// A website run from here can have its own sign-up form. Its server sends
// each sign-up to LaunchSession with the website's key, and they join the
// same mailing list Newsletter sends to (newsletter_subscribers, marked
// website_form), once they tap the link we email them. This shows that list's
// size, who joined on the website lately, and the way into Newsletter.

const SUBSCRIBER_STATES = {
  on: { label: 'On the list', bg: 'var(--ok-bg)', fg: 'var(--ok-text)' },
  waiting: { label: 'Waiting to confirm', bg: 'var(--warn-bg)', fg: 'var(--warn-text)' },
  left: { label: 'Unsubscribed', bg: 'var(--surface-hover)', fg: 'var(--text3)' },
}

function MailingList({ org, mobile, onNavigate, newsletterAccess }) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    const mine = () => supabase.from('newsletter_subscribers')
    const [audience, waiting, fromSite, recent, gone] = await Promise.all([
      // Who a newsletter to sign-ups would reach: confirmed, and not unsubscribed.
      supabase.rpc('resolve_newsletter_audience', {
        p_org_id: org.id, p_roles: ['subscriber'], p_group_names: [], p_project_ids: [], p_manual_emails: [], p_excluded_emails: [],
      }),
      mine().select('id', { count: 'exact', head: true }).eq('org_id', org.id).is('confirmed_at', null),
      mine().select('id', { count: 'exact', head: true }).eq('org_id', org.id).eq('source', 'website_form'),
      mine().select('id, first_name, email, confirmed_at, created_at').eq('org_id', org.id).eq('source', 'website_form')
        .order('created_at', { ascending: false }).limit(8),
      supabase.from('newsletter_unsubscribes').select('email').eq('org_id', org.id),
    ])
    if (audience.error || recent.error) {
      setErr('Your mailing list couldn\'t load. Refresh to try again.')
      setData({ onList: null, waiting: null, fromSite: null, recent: [] })
      return
    }
    const left = new Set((gone.data || []).map(u => String(u.email || '').toLowerCase()))
    setErr('')
    setData({
      onList: (audience.data || []).length,
      waiting: waiting.count ?? 0,
      fromSite: fromSite.count ?? 0,
      recent: (recent.data || []).map(r => ({
        ...r,
        state: !r.confirmed_at ? 'waiting' : left.has(String(r.email || '').toLowerCase()) ? 'left' : 'on',
      })),
    })
  }, [org.id])
  useEffect(() => { if (newsletterAccess) load() }, [load, newsletterAccess])

  if (!newsletterAccess) {
    return (
      <section aria-label="Mailing list" style={{ ...card, padding: mobile ? 20 : 28 }}>
        <div style={{ fontSize: 17, fontWeight: 850, color: 'var(--text)', marginBottom: 4 }}>Your mailing list lives in Newsletter</div>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text2)', lineHeight: 1.55 }}>
          People who join on your website still go onto it. Newsletter isn't open to you, so ask an owner or admin if you need to see who's on it.
        </p>
      </section>
    )
  }

  const stat = (label, value, hint) => (
    <div style={{ borderRadius: 14, padding: '12px 14px', background: 'var(--org-a05, var(--surface-hover))', border: '1px solid var(--border)', minWidth: 0 }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text3)' }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--org-ink, var(--text))', marginTop: 2 }}>{value == null ? '…' : value}</div>
      {hint && <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.4, marginTop: 2 }}>{hint}</div>}
    </div>
  )

  return (
    <section aria-label="Mailing list">
      <div style={{ ...card, padding: mobile ? 18 : 24, marginBottom: 14 }}>
        <div style={eyebrow}>Your website's sign-up form</div>
        <h2 style={{ margin: '6px 0', fontSize: mobile ? 19 : 21, fontWeight: 850, color: 'var(--text)' }}>Sign-ups go straight onto your mailing list</h2>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--text2)', lineHeight: 1.55 }}>
          When someone joins on your website, they go onto the same mailing list your newsletters are sent to. We email them a link first, and they're on the list once they tap it, so nobody can sign someone else up.
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 16 }}>
          {stat('On your mailing list', data?.onList, 'Confirmed, however they joined')}
          {stat('Joined on your website', data?.fromSite)}
          {stat('Waiting to confirm', data?.waiting, 'Removed after 30 days if they never tap the link')}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
          <button type="button" style={solidBtn} onClick={() => onNavigate?.('newsletter')}>Write a newsletter</button>
          <button type="button" style={quietBtn} onClick={() => onNavigate?.('newsletter', { view: 'list' })}>See your mailing list</button>
        </div>
      </div>

      {err && <div role="alert" style={{ fontSize: 14, fontWeight: 700, color: 'var(--danger-text)', marginBottom: 10 }}>{err}</div>}
      <div style={{ ...card, overflow: 'hidden' }}>
        <div style={{ padding: mobile ? '14px 16px' : '14px 20px', borderBottom: '1px solid var(--border)', fontSize: 15, fontWeight: 850, color: 'var(--text)' }}>
          Latest from your website
        </div>
        {!data && <div style={{ height: 96, opacity: 0.5 }} aria-hidden="true" />}
        {data && data.recent.length === 0 && (
          <div style={{ padding: mobile ? 20 : 26, textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)', marginBottom: 4 }}>Nobody yet</div>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text3)' }}>People who join on your website show up here as they come in.</p>
          </div>
        )}
        {data && data.recent.length > 0 && (
          <ul aria-label="Latest sign-ups from your website" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {data.recent.map((r, i) => {
              const st = SUBSCRIBER_STATES[r.state]
              return (
                <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: mobile ? '12px 16px' : '12px 20px', borderTop: i ? '1px solid var(--border)' : 'none', flexWrap: mobile ? 'wrap' : 'nowrap' }}>
                  <span aria-hidden="true" style={{ width: 36, height: 36, flexShrink: 0, borderRadius: '50%', display: 'grid', placeItems: 'center', background: 'var(--org-a10, var(--surface-hover))', color: 'var(--org-ink, var(--text))', fontWeight: 900 }}>
                    {(r.first_name || r.email || '?').trim().charAt(0).toUpperCase()}
                  </span>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>{r.first_name || 'No name given'}</div>
                    <div style={{ fontSize: 13, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.email}</div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 800, padding: '4px 10px', borderRadius: 999, background: st.bg, color: st.fg, whiteSpace: 'nowrap' }}>{st.label}</span>
                  <span style={{ fontSize: 12.5, color: 'var(--text3)', whiteSpace: 'nowrap' }}>{ukDate(r.created_at, { day: 'numeric', month: 'short' })}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <p style={{ fontSize: 13, color: 'var(--text3)', margin: '12px 2px 0', lineHeight: 1.5 }}>
        Website without a sign-up form yet? The pop-up in Your mailing list adds one with a single line of code.
      </p>
    </section>
  )
}

function StatusPill({ status }) {
  const tone = status === 'done' ? ['var(--ok-bg)', 'var(--ok-text)'] : status === 'in_progress' ? ['var(--org-a10)', 'var(--org-ink)'] : ['var(--warn-bg, #FEF3C7)', 'var(--warn-text, #92400E)']
  return <span style={{ fontSize: 11.5, fontWeight: 850, padding: '3px 9px', borderRadius: 999, background: tone[0], color: tone[1], whiteSpace: 'nowrap' }}>{enquiryStatusLabel(status)}</span>
}

function EnquiryRow({ e, first, open, mobile, members, org, userId, onToggle, onUpdate, onDelete, onSent }) {
  const [note, setNote] = useState(e.note || '')
  const [sending, setSending] = useState(false)
  useEffect(() => { setNote(e.note || '') }, [e.note])
  const who = members.find(m => m.id === e.assigned_to)
  const panelId = `enq-${e.id}`
  return (
    <div style={{ borderTop: first ? 'none' : '1px solid var(--border)' }}>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={onToggle}
        style={{ width: '100%', textAlign: 'left', background: open ? 'var(--surface2, var(--surface))' : 'transparent', border: 'none', padding: mobile ? '14px 14px' : '14px 18px', cursor: 'pointer', fontFamily: 'inherit', display: 'flex', gap: 12, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 15, fontWeight: 850, color: 'var(--text)', overflowWrap: 'anywhere' }}>{e.name}</span>
            {e.organisation && <span style={{ fontSize: 13, color: 'var(--text3)' }}>· {e.organisation}</span>}
          </div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {[e.topic || (e.source === 'partner' ? 'Partnering' : 'Website message'), e.partner_kind].filter(Boolean).join(' · ')}
            {e.message ? ` — ${e.message}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5, flexShrink: 0 }}>
          <StatusPill status={e.status} />
          <span style={{ fontSize: 12, color: 'var(--text3)' }}>{ukDate(e.created_at, { day: 'numeric', month: 'short' })}</span>
        </div>
      </button>
      {open && (
        <div id={panelId} style={{ padding: mobile ? '4px 14px 16px' : '4px 18px 18px', background: 'var(--surface2, var(--surface))' }}>
          <dl style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '140px 1fr', gap: mobile ? '2px' : '6px 12px', margin: '0 0 14px', fontSize: 14 }}>
            {[
              ['Email', <a href={`mailto:${e.email}`} style={{ color: 'var(--org-ink)', fontWeight: 700 }}>{e.email}</a>],
              ['Topic', e.topic], ['Organisation', e.organisation], ['Partner type', e.partner_kind],
              ['Sent from', e.page], ['Received', new Date(e.created_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })],
              ['Dealt with', e.status === 'done' && e.handled_at ? `${ukDate(e.handled_at)}${members.find(m => m.id === e.handled_by) ? ` by ${members.find(m => m.id === e.handled_by).full_name}` : ''}` : null],
            ].filter(([, v]) => v).map(([k, v]) => (
              <React.Fragment key={k}>
                <dt style={{ color: 'var(--text3)', fontWeight: 700, marginTop: mobile ? 6 : 0 }}>{k}</dt>
                <dd style={{ margin: 0, color: 'var(--text)', overflowWrap: 'anywhere' }}>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          {e.message && <div style={{ ...card, padding: 14, fontSize: 14.5, lineHeight: 1.6, color: 'var(--text)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', marginBottom: 14 }}>{e.message}</div>}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <a href={replyLink(e, org?.name)} style={solidBtn} onClick={() => { if (e.status === 'new') onUpdate({ status: 'in_progress', assigned_to: e.assigned_to || userId }) }}>
              <Icon name="mail" /> Reply by email
            </a>
            {isVolunteerEnquiry(e) && (
              <button type="button" style={quietBtn} disabled={sending}
                title={`Emails ${e.email} the link to your full volunteer application`}
                onClick={async () => {
                  if (!window.confirm(`Email ${e.name || 'them'} (${e.email}) your full volunteer application?`)) return
                  setSending(true)
                  try {
                    const { data: { session } } = await supabase.auth.getSession()
                    const res = await fetch('/api/send-volunteer-broadcast', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
                      body: JSON.stringify({ type: 'volunteer_application', enquiryId: e.id }),
                    })
                    const out = await res.json().catch(() => ({}))
                    if (!res.ok) throw new Error(out.error || 'The email didn’t send. Please try again.')
                    onSent(`Full application emailed to ${out.sentTo || e.email}.`)
                  } catch (err) {
                    onSent(err.message, true)
                  } finally {
                    setSending(false)
                  }
                }}>
                <Icon name="addChild" /> {sending ? 'Sending…' : 'Send full application'}
              </button>
            )}
            {ENQUIRY_STATUSES.filter(s => s.key !== e.status).map(s => (
              <button key={s.key} type="button" style={quietBtn} onClick={() => onUpdate({ status: s.key }, s.key === 'done' ? 'Marked as done.' : null)}>
                {s.key === 'done' ? <><Icon name="check" /> Mark done</> : `Move to ${s.label.toLowerCase()}`}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '240px 1fr', gap: 12, alignItems: 'start' }}>
            <label>
              <span style={labelText}>Who's dealing with it</span>
              <select value={e.assigned_to || ''} onChange={ev => onUpdate({ assigned_to: ev.target.value || null })} style={field}>
                <option value="">Nobody yet</option>
                {members.map(m => <option key={m.id} value={m.id}>{m.full_name || 'Unnamed'}</option>)}
              </select>
              {who && <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>{who.full_name} has it.</span>}
            </label>
            <label>
              <span style={labelText}>Team note <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(only your team sees this)</span></span>
              <textarea rows={2} maxLength={2000} value={note} onChange={ev => setNote(ev.target.value)}
                onBlur={() => { if ((note || '') !== (e.note || '')) onUpdate({ note: note.trim() || null }, 'Note saved.') }}
                style={{ ...field, resize: 'vertical' }} placeholder="Called back on Tuesday, sending the forms…" />
            </label>
          </div>
          <div style={{ marginTop: 12 }}>
            <button type="button" onClick={onDelete} style={{ ...quietBtn, minHeight: 36, color: 'var(--danger-text)', borderColor: 'transparent', background: 'transparent', padding: 0 }}>
              <Icon name="delete" /> Delete enquiry
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ── Timetable ──────────────────────────────────────────────────────────────
function Timetable({ org, mobile, isAdmin, state, siteUrl, flash, onChanged, onOpenCustom }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const today = ukToday()

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('sessions')
      .select('id, title, session_date, start_time, end_time, session_type, location, hide_from_website, cancelled_at, status')
      .eq('org_id', org.id).is('archived_at', null)
      .gte('session_date', today).lt('session_date', addDays(today, PUBLIC_TIMETABLE_DAYS))
      .in('session_type', PUBLIC_SESSION_TYPES)
      .order('session_date').order('start_time')
    setRows(error ? [] : (data || []))
  }, [org.id, today])
  useEffect(() => { load() }, [load])

  const toggleSite = async () => {
    setBusy('switch')
    const { error } = await supabase.rpc('set_public_timetable', { p_on: !state.public_timetable })
    setBusy(null)
    if (error) { flash('That didn\'t save. Try again.'); return }
    flash(state.public_timetable ? 'Your website no longer shows your timetable.' : 'Your website now shows your timetable.')
    onChanged()
  }
  const toggleSession = async s => {
    setBusy(s.id)
    const { error } = await supabase.rpc('set_session_on_website', { p_session: s.id, p_show: s.hide_from_website })
    setBusy(null)
    if (error) { flash('That didn\'t save. Try again.'); return }
    setRows(rs => rs.map(r => r.id === s.id ? { ...r, hide_from_website: !s.hide_from_website } : r))
  }

  const byDay = useMemo(() => {
    const m = new Map()
    for (const s of rows || []) { if (!m.has(s.session_date)) m.set(s.session_date, []); m.get(s.session_date).push(s) }
    return [...m.entries()]
  }, [rows])
  const listed = (rows || []).filter(s => !s.hide_from_website).length
  const source = timetableSource(state)
  const sessionsNote = rows && source !== 'custom' ? ` ${listed} session${listed === 1 ? '' : 's'} listed.` : ''

  return (
    <section aria-label="Website timetable">
      <div style={{ ...card, padding: mobile ? 16 : 20, marginBottom: 16, display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: 14, alignItems: mobile ? 'stretch' : 'center' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)' }}>
            {!state.public_timetable ? 'Your timetable is off the website' : source === 'custom' ? 'Your website shows your custom timetable' : 'Your website shows your timetable'}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5 }}>
            {!state.public_timetable
              ? (source === 'custom' ? 'Turn it on and your website shows your custom timetable.' : 'Turn it on and your website lists the sessions you plan here.')
              : source === 'custom'
                ? 'The next 7 days of what you write in the Custom timetable tab, updated within two minutes of a change. The sessions you plan here aren\'t listed.'
                : `The next 7 days of activities, sports, workshops and events, updated within two minutes of a change here.${sessionsNote}${source === 'both' ? ' Your custom timetable is listed too.' : ''}`}
            {!isAdmin && ' Owners and admins can turn this on or off.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {siteUrl && state.public_timetable && <a href={siteUrl} target="_blank" rel="noopener noreferrer" style={quietBtn}>View on site <Icon name="↗" /></a>}
          {source !== 'sessions' && <button type="button" onClick={onOpenCustom} style={quietBtn}><Icon name="📝" /> Custom timetable</button>}
          {isAdmin && <button type="button" role="switch" aria-checked={!!state.public_timetable} disabled={busy === 'switch'} onClick={toggleSite} style={state.public_timetable ? quietBtn : solidBtn}>
            {state.public_timetable ? 'Turn off' : 'Show on website'}
          </button>}
        </div>
      </div>

      {source === 'custom' ? (
        <div style={{ ...card, padding: mobile ? 16 : 20, fontSize: 14, color: 'var(--text2)', lineHeight: 1.5 }}>
          Your website is showing your custom timetable, so the sessions you plan here aren't on it.{' '}
          {isAdmin ? 'To list them, choose Planned sessions or Both in the Custom timetable tab.' : 'Owners and admins choose what your website lists, in the Custom timetable tab.'}
          <div style={{ marginTop: 12 }}><button type="button" onClick={onOpenCustom} style={solidBtn}>Open the custom timetable</button></div>
        </div>
      ) : <>
      <h2 style={{ ...eyebrow, margin: '0 0 8px' }}>Next 7 days</h2>
      {!rows && <div style={{ ...card, height: 120, opacity: 0.5 }} aria-hidden="true" />}
      {rows && rows.length === 0 && <div style={{ ...card, padding: 20, fontSize: 14, color: 'var(--text3)' }}>No sessions planned in the next 7 days. Sessions you add in Sessions appear here.</div>}
      {byDay.map(([day, list]) => (
        <div key={day} style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 850, color: 'var(--text2)', margin: '0 0 6px' }}>{ukDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <div style={{ ...card, overflow: 'hidden' }}>
            {list.map((s, i) => {
              const cancelled = s.cancelled_at || s.status === 'cancelled'
              const shown = !s.hide_from_website
              return (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: mobile ? '12px 14px' : '12px 18px', borderTop: i ? '1px solid var(--border)' : 'none', opacity: shown ? 1 : 0.6 }}>
                  <div style={{ width: 92, flexShrink: 0, fontSize: 13.5, fontWeight: 800, color: 'var(--text2)' }}>{shortTime(s.start_time)}{s.end_time ? `–${shortTime(s.end_time)}` : ''}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)', textDecoration: cancelled ? 'line-through' : 'none', overflowWrap: 'anywhere' }}>{s.title}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>{[s.location, cancelled ? 'Cancelled (shown as cancelled)' : null].filter(Boolean).join(' · ')}</div>
                  </div>
                  <button type="button" role="switch" aria-checked={shown} aria-label={`${s.title} on the website`} disabled={busy === s.id} onClick={() => toggleSession(s)}
                    style={{ ...quietBtn, minHeight: 36, fontSize: 12.5, flexShrink: 0, background: shown ? 'var(--org-a10)' : 'var(--surface)', color: shown ? 'var(--org-ink)' : 'var(--text3)' }}>
                    {shown ? <><Icon name="view" /> Listed</> : <><Icon name="👁️‍🗨️" /> Hidden</>}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      ))}
      </>}
    </section>
  )
}

// ── Custom timetable ───────────────────────────────────────────────────────
// The timetable as the organisation wants the public to read it, written here
// instead of (or as well as) the sessions planned in LaunchSession. Owners,
// admins and managers write it; owners and admins choose what the website
// lists.
const saveProblem = error => (isDbError(error, 'ORG_BILLING_LOCKED') ? readableDbError(error) : 'That didn\'t save. Try again.')
const optional = <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span>
const pill = picked => ({
  ...quietBtn, minHeight: 38, borderRadius: 999, fontSize: 13,
  background: picked ? 'var(--org-solid, var(--org-primary))' : 'var(--surface)',
  color: picked ? 'var(--org-on-solid, #fff)' : 'var(--text)',
  borderColor: picked ? 'transparent' : 'var(--border)',
})
const smallBtn = { ...quietBtn, minHeight: 34, padding: '0 10px', fontSize: 12.5 }
// Columns that may shrink below their content (date and time boxes don't on
// their own), so the form fits a phone.
const twoCols = 'minmax(0, 1fr) minmax(0, 1fr)'

function CustomTimetable({ org, mobile, isAdmin, state, siteUrl, flash, onChanged }) {
  const today = ukToday()
  const [rows, setRows] = useState(null)
  const [draft, setDraft] = useState(blankEntry)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(null)
  const [confirming, setConfirming] = useState(null)
  const [venues, setVenues] = useState([])
  const formRef = useRef(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('website_timetable_entries').select('*').eq('org_id', org.id).order('created_at')
    setRows(error ? [] : (data || []))
  }, [org.id])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    let live = true
    supabase.from('venues').select('name').eq('org_id', org.id).order('name').limit(200)
      .then(({ data }) => { if (live) setVenues((data || []).map(v => v.name)) })
    return () => { live = false }
  }, [org.id])

  const source = timetableSource(state)
  const on = !!state.public_timetable
  const groups = useMemo(() => groupEntries(rows, today), [rows, today])
  const soon = entriesOnSoon(rows, today)
  const places = useMemo(() => [...new Set([...venues, ...(rows || []).map(r => r.location)]
    .map(p => (p || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [venues, rows])

  const set = k => e => { setErr(''); setDraft(d => ({ ...d, [k]: e.target.value })) }
  const editing = !!draft.id

  const save = async () => {
    const problem = validateTimetableEntry(draft, today)
    if (problem) { setErr(problem); return }
    setBusy('save'); setErr('')
    const row = entryPayload(draft)
    const { error } = editing
      ? await supabase.from('website_timetable_entries').update(row).eq('id', draft.id)
      : await supabase.from('website_timetable_entries').insert({ ...row, org_id: org.id })
    setBusy(null)
    if (error) { setErr(saveProblem(error)); return }
    flash(editing ? `${row.title} saved.` : `${row.title} added: ${entryWhen(row)} at ${row.start_time}.`)
    setDraft(blankEntry())
    load()
  }
  const startEdit = e => {
    setErr(''); setConfirming(null); setDraft(entryToDraft(e))
    formRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }
  const cancelEdit = () => { setErr(''); setDraft(blankEntry()) }
  const togglePause = async e => {
    setBusy(e.id)
    const { error } = await supabase.from('website_timetable_entries').update({ hidden: !e.hidden }).eq('id', e.id)
    setBusy(null)
    if (error) { flash(saveProblem(error)); return }
    setRows(rs => rs.map(r => (r.id === e.id ? { ...r, hidden: !e.hidden } : r)))
    flash(e.hidden ? `${e.title} is back on your timetable.` : `${e.title} is paused. It stays here, off your website.`)
  }
  const remove = async e => {
    setBusy(e.id)
    const { error } = await supabase.from('website_timetable_entries').delete().eq('id', e.id)
    setBusy(null); setConfirming(null)
    if (error) { flash(saveProblem(error)); return }
    setRows(rs => rs.filter(r => r.id !== e.id))
    if (draft.id === e.id) setDraft(blankEntry())
    flash(`${e.title} deleted.`)
  }
  // Choosing while the timetable is off also turns it on: the button says so.
  const choose = async next => {
    if (busy === 'source' || (on && next === source)) return
    setBusy('source')
    let { error } = next === source ? { error: null } : await supabase.rpc('set_public_timetable_source', { p_source: next })
    if (!error && !on) ({ error } = await supabase.rpc('set_public_timetable', { p_on: true }))
    setBusy(null)
    // Reload either way: the choice may have saved even if turning on didn't.
    if (error) { flash(saveProblem(error)); onChanged(); return }
    flash(next === 'custom' ? 'Your website now shows this timetable.'
      : next === 'both' ? 'Your website now shows this timetable and your planned sessions.'
        : 'Your website lists your planned sessions again.')
    onChanged()
  }

  const empty = rows && soon === 0 && on && source !== 'sessions'
  const title = !on ? 'Your website isn\'t showing a timetable'
    : source === 'custom' ? 'Your website shows this timetable'
      : source === 'both' ? 'Your website shows this timetable and your planned sessions'
        : 'Not on your website yet'
  const detail = !on
    ? (isAdmin ? 'Put what you write here on your website.' : 'An owner or admin can put it on your website.')
    : source === 'sessions'
      ? `Your website lists the sessions you plan in LaunchSession. ${isAdmin ? 'Choose This timetable or Both to show what you write here.' : 'An owner or admin can switch it to this timetable.'}`
      : empty
        ? (source === 'custom'
          ? 'Nothing here is on in the next 7 days, so your website\'s timetable is empty. Add something below.'
          : 'Nothing here is on in the next 7 days, so only your planned sessions are listed.')
        : 'Your website shows the next 7 days of it. Changes here reach it within two minutes.'
  const rowProps = {
    today, mobile, busy, confirming, editingId: draft.id,
    onEdit: startEdit, onPause: togglePause, onDelete: remove,
    onAskDelete: e => setConfirming(e.id), onCancelDelete: () => setConfirming(null),
  }

  return (
    <section aria-label="Custom timetable">
      <div style={{ ...card, padding: mobile ? 16 : 20, marginBottom: 16 }}>
        <div style={{ display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: 12, alignItems: mobile ? 'stretch' : 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)' }}>{title}</div>
            <div style={{ fontSize: 13.5, color: empty ? 'var(--warn-text)' : 'var(--text3)', fontWeight: empty ? 700 : 400, marginTop: 3, lineHeight: 1.5 }}>{detail}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {siteUrl && on && source !== 'sessions' && <a href={siteUrl} target="_blank" rel="noopener noreferrer" style={quietBtn}>View on site <Icon name="↗" /></a>}
            {isAdmin && !on && (
              <button type="button" style={solidBtn} disabled={busy === 'source'} onClick={() => choose(source === 'sessions' ? 'custom' : source)}>
                Show on your website
              </button>
            )}
          </div>
        </div>
        {isAdmin && on && (
          <div style={{ marginTop: 14 }}>
            <div id="website-lists" style={labelText}>What your website lists</div>
            <div role="radiogroup" aria-labelledby="website-lists" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {TIMETABLE_SOURCES.map(o => (
                <button key={o.key} type="button" role="radio" aria-checked={source === o.key} disabled={busy === 'source'}
                  onClick={() => choose(o.key)} style={pill(source === o.key)}>{o.label}</button>
              ))}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 6, lineHeight: 1.45 }}>{TIMETABLE_SOURCES.find(o => o.key === source).text}</div>
          </div>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) minmax(0, 1.2fr)', gap: 16, alignItems: 'start' }}>
        <div ref={formRef} style={{ ...card, padding: mobile ? 16 : 20, scrollMarginTop: 16 }}>
          <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 850, color: 'var(--text)', overflowWrap: 'anywhere' }}>{editing ? 'Edit entry' : 'Add to your timetable'}</h2>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.5 }}>Write it the way you'd tell a young person or a parent. Your website shows it as you write it.</p>
          <div style={{ display: 'grid', gap: 12 }}>
            <label><span style={labelText}>What's on</span>
              <input value={draft.title} onChange={set('title')} maxLength={120} placeholder="Youth Club" style={field} /></label>
            <div>
              <span id="entry-repeat" style={labelText}>How often</span>
              <div role="radiogroup" aria-labelledby="entry-repeat" style={{ display: 'flex', gap: 6 }}>
                {[['weekly', 'Every week'], ['once', 'One date']].map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={draft.repeat === k}
                    onClick={() => { setErr(''); setDraft(d => ({ ...d, repeat: k })) }} style={pill(draft.repeat === k)}>{l}</button>
                ))}
              </div>
            </div>
            {draft.repeat === 'once' ? (
              <label><span style={labelText}>Date</span>
                <input type="date" value={draft.on_date} min={editing ? undefined : today} onChange={set('on_date')} style={field} />
                {on && source !== 'sessions' && draft.on_date >= addDays(today, PUBLIC_TIMETABLE_DAYS) && (
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 5, lineHeight: 1.45 }}>
                    Your website lists the next 7 days, so this shows from {ukDate(addDays(draft.on_date, 1 - PUBLIC_TIMETABLE_DAYS), { weekday: 'short', day: 'numeric', month: 'short' })}.
                  </span>
                )}</label>
            ) : <>
              <label><span style={labelText}>Day</span>
                <select value={draft.weekday} onChange={set('weekday')} style={field}>
                  <option value="">Choose a day</option>
                  {WEEKDAYS.map((d, i) => <option key={d} value={String(i + 1)}>{d}s</option>)}
                </select></label>
              <div>
                <div style={{ display: 'grid', gridTemplateColumns: twoCols, gap: 10 }}>
                  <label><span style={labelText}>From {optional}</span>
                    <input type="date" value={draft.starts_on} onChange={set('starts_on')} style={field} /></label>
                  <label><span style={labelText}>Until {optional}</span>
                    <input type="date" value={draft.ends_on} min={draft.starts_on || undefined} onChange={set('ends_on')} style={field} /></label>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 5, lineHeight: 1.45 }}>Leave these empty if it runs all year. Set them for a term or a holiday programme.</div>
              </div>
            </>}
            <div style={{ display: 'grid', gridTemplateColumns: twoCols, gap: 10 }}>
              <label><span style={labelText}>Starts</span>
                <input type="time" value={draft.start_time} onChange={set('start_time')} style={field} /></label>
              <label><span style={labelText}>Ends {optional}</span>
                <input type="time" value={draft.end_time} onChange={set('end_time')} style={field} /></label>
            </div>
            <label><span style={labelText}>Where {optional}</span>
              <input value={draft.location} onChange={set('location')} list="website-timetable-places" maxLength={160} placeholder="Community centre, Main Street" style={field} /></label>
            <datalist id="website-timetable-places">{places.map(p => <option key={p} value={p} />)}</datalist>
            <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'minmax(0, 1fr)' : twoCols, gap: 10 }}>
              <label><span style={labelText}>Ages {optional}</span>
                <input value={draft.age_range} onChange={set('age_range')} maxLength={40} placeholder="11–18" style={field} /></label>
              <label><span style={labelText}>Kind of session</span>
                <select value={draft.session_type} onChange={set('session_type')} style={field}>
                  {PUBLIC_TYPE_OPTIONS.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select></label>
            </div>
            <label><span style={labelText}>Note for visitors {optional}</span>
              <input value={draft.note} onChange={set('note')} maxLength={200} placeholder="Free, just turn up" style={field} /></label>
            {err && <div role="alert" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--danger-text)' }}>{err}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" style={solidBtn} disabled={busy === 'save'} onClick={save}>
                {busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Add to timetable'}
              </button>
              {editing && <button type="button" style={quietBtn} onClick={cancelEdit}>Cancel</button>}
            </div>
          </div>
        </div>

        <div>
          {!rows && <div style={{ ...card, height: 160, opacity: 0.5 }} aria-hidden="true" />}
          {rows && rows.length === 0 && (
            <div style={{ ...card, padding: 20, fontSize: 14, color: 'var(--text3)', lineHeight: 1.5 }}>
              Nothing here yet. Add your regular sessions, like Youth Club on Mondays from 5 to 7pm, and one-off dates such as a summer fair.
            </div>
          )}
          {groups.weekly.length > 0 && <h2 style={{ ...eyebrow, margin: '0 0 8px' }}>Every week</h2>}
          {groups.weekly.map(g => (
            <div key={g.weekday} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 850, color: 'var(--text2)', margin: '0 0 6px' }}>{g.name}s</div>
              <div style={{ ...card, overflow: 'hidden' }}>
                {g.entries.map((e, i) => <EntryRow key={e.id} e={e} first={i === 0} {...rowProps} />)}
              </div>
            </div>
          ))}
          {groups.coming.length > 0 && <>
            <h2 style={{ ...eyebrow, margin: '16px 0 8px' }}>One-off dates</h2>
            <div style={{ ...card, overflow: 'hidden', marginBottom: 12 }}>
              {groups.coming.map((e, i) => <EntryRow key={e.id} e={e} first={i === 0} {...rowProps} />)}
            </div>
          </>}
          {groups.past.length > 0 && <>
            <h2 style={{ ...eyebrow, margin: '16px 0 8px' }}>Past dates</h2>
            <div style={{ ...card, overflow: 'hidden' }}>
              {groups.past.slice(0, 10).map((e, i) => <EntryRow key={e.id} e={e} first={i === 0} {...rowProps} />)}
            </div>
          </>}
        </div>
      </div>
    </section>
  )
}

function EntryRow({ e, first, today, mobile, busy, confirming, editingId, onEdit, onPause, onDelete, onAskDelete, onCancelDelete }) {
  const next = nextEntryDate(e, today)
  const state = entryState(e, today)
  const short = { day: 'numeric', month: 'short' }
  const chips = []
  if (state === 'paused') chips.push('Paused')
  else if (state === 'over') chips.push(e.on_date ? 'Past' : `Ended ${ukDate(e.ends_on, short)}`)
  else if (!e.on_date) {
    chips.push(`${e.starts_on && e.starts_on > today ? 'Starts' : 'Next'} ${ukDate(next, { weekday: 'short', ...short })}`)
    if (e.ends_on) chips.push(`Until ${ukDate(e.ends_on, short)}`)
  }
  const meta = [
    e.on_date ? ukDate(e.on_date, { weekday: 'long', day: 'numeric', month: 'long' }) : null,
    e.location,
    agesLabel(e.age_range),
    e.session_type && e.session_type !== 'activity' ? publicTypeLabel(e.session_type) : null,
  ].filter(Boolean).join(' · ')
  return (
    <div style={{
      display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: mobile ? 8 : 12, alignItems: mobile ? 'stretch' : 'center',
      padding: mobile ? '12px 14px' : '12px 18px', borderTop: first ? 'none' : '1px solid var(--border)',
      background: editingId === e.id ? 'var(--org-a10)' : 'transparent',
    }}>
      <div style={{ display: 'flex', gap: 12, flex: 1, minWidth: 0, opacity: state === 'on' ? 1 : 0.6 }}>
        <div style={{ width: 92, flexShrink: 0, fontSize: 13.5, fontWeight: 800, color: 'var(--text2)' }}>{shortTime(e.start_time)}{e.end_time ? `–${shortTime(e.end_time)}` : ''}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{e.title}</div>
          {meta && <div style={{ fontSize: 12.5, color: 'var(--text3)', overflowWrap: 'anywhere' }}>{meta}</div>}
          {e.note && <div style={{ fontSize: 12.5, color: 'var(--text2)', fontStyle: 'italic', marginTop: 2, overflowWrap: 'anywhere' }}>{e.note}</div>}
          {chips.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              {chips.map(c => (
                <span key={c} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 22, padding: '0 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 800,
                  background: state === 'on' ? 'var(--org-a10)' : 'var(--surface2, var(--surface))', color: state === 'on' ? 'var(--org-ink)' : 'var(--text2)', border: '1px solid var(--border)' }}>{c}</span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0, justifyContent: mobile ? 'flex-end' : 'flex-start', alignItems: 'center' }}>
        {confirming === e.id ? <>
          <span style={{ fontSize: 12.5, fontWeight: 750, color: 'var(--text2)' }}>Delete it?</span>
          <button type="button" disabled={busy === e.id} onClick={() => onDelete(e)}
            style={{ ...smallBtn, background: 'var(--danger-bg)', color: 'var(--danger-text)', borderColor: 'transparent' }}>Delete</button>
          <button type="button" onClick={onCancelDelete} style={smallBtn}>Keep</button>
        </> : <>
          <button type="button" onClick={() => onEdit(e)} aria-label={`Edit ${e.title}`} style={smallBtn}><Icon name="edit" /> Edit</button>
          {next && <button type="button" disabled={busy === e.id} onClick={() => onPause(e)} aria-label={`${e.hidden ? 'Resume' : 'Pause'} ${e.title}`} style={smallBtn}>{e.hidden ? 'Resume' : 'Pause'}</button>}
          <button type="button" onClick={() => onAskDelete(e)} aria-label={`Delete ${e.title}`} style={smallBtn}><Icon name="delete" /></button>
        </>}
      </div>
    </div>
  )
}
// ── Site notice ────────────────────────────────────────────────────────────
function Notices({ org, mobile, flash }) {
  const today = ukToday()
  const blank = { message: '', link_url: '', link_label: '', starts_on: today, ends_on: '' }
  const [rows, setRows] = useState(null)
  const [draft, setDraft] = useState(blank)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('website_notices').select('*').eq('org_id', org.id).order('starts_on', { ascending: false }).order('created_at', { ascending: false }).limit(50)
    setRows(data || [])
  }, [org.id])
  useEffect(() => { load() }, [load])

  const live = currentNotice(rows, today)
  const set = k => e => setDraft(d => ({ ...d, [k]: e.target.value }))

  const save = async () => {
    const problem = validateNotice(draft)
    if (problem) { setErr(problem); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('website_notices').insert({
      org_id: org.id,
      message: draft.message.trim(),
      link_url: draft.link_url.trim() || null,
      link_label: draft.link_label.trim() || null,
      starts_on: draft.starts_on,
      ends_on: draft.ends_on || null,
    })
    setBusy(false)
    if (error) { setErr('That didn\'t save. Try again.'); return }
    setDraft(blank)
    flash(draft.starts_on > today ? `Notice scheduled for ${ukDate(draft.starts_on)}.` : 'Notice is on your website now.')
    load()
  }
  const endNow = async n => {
    // Not started before today: nothing to keep a record of, so it goes.
    // Otherwise it ends yesterday and stays in the Ended list.
    const { error } = n.starts_on >= today
      ? await supabase.from('website_notices').delete().eq('id', n.id)
      : await supabase.from('website_notices').update({ ends_on: addDays(today, -1) }).eq('id', n.id)
    if (error) { flash('That didn\'t save. Try again.'); return }
    flash(n.starts_on > today ? 'Notice cancelled.' : 'Notice taken down.'); load()
  }

  return (
    <section aria-label="Site notice" style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1.1fr 1fr', gap: 16, alignItems: 'start' }}>
      <div style={{ ...card, padding: mobile ? 16 : 20 }}>
        <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 850, color: 'var(--text)' }}>New notice</h2>
        <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.5 }}>A banner across the top of every page of your website. Visitors can close it.</p>
        <div style={{ display: 'grid', gap: 12 }}>
          <label>
            <span style={labelText}>Message</span>
            <textarea rows={3} maxLength={240} value={draft.message} onChange={set('message')} style={{ ...field, resize: 'vertical' }} placeholder="We're closed over Christmas. Sessions start again on Tuesday 6 January." />
            <span style={{ display: 'block', textAlign: 'right', fontSize: 12, color: 'var(--text3)', marginTop: 3 }}>{draft.message.trim().length}/240</span>
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1.4fr 1fr', gap: 10 }}>
            <label><span style={labelText}>Link <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span></span>
              <input value={draft.link_url} onChange={set('link_url')} placeholder="/sessions or https://…" style={field} maxLength={500} /></label>
            <label><span style={labelText}>Link text</span>
              <input value={draft.link_label} onChange={set('link_label')} placeholder="See dates" style={field} maxLength={40} /></label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: twoCols, gap: 10 }}>
            <label><span style={labelText}>From</span><input type="date" value={draft.starts_on} min={today} onChange={set('starts_on')} style={field} /></label>
            <label><span style={labelText}>Until <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span></span><input type="date" value={draft.ends_on} min={draft.starts_on || today} onChange={set('ends_on')} style={field} /></label>
          </div>
          {err && <div role="alert" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--danger-text)' }}>{err}</div>}
          <div><button type="button" style={solidBtn} disabled={busy} onClick={save}>{busy ? 'Saving…' : draft.starts_on > today ? 'Schedule notice' : 'Put it on the website'}</button></div>
        </div>
      </div>

      <div>
        <h2 style={{ ...eyebrow, margin: '0 0 8px' }}>On your website now</h2>
        {live ? <NoticePreview n={live} onEnd={() => endNow(live)} /> : <div style={{ ...card, padding: 16, fontSize: 14, color: 'var(--text3)', marginBottom: 16 }}>No notice showing.</div>}
        {(rows || []).filter(n => n !== live && noticeState(n, today) !== 'ended').length > 0 && <>
          <h2 style={{ ...eyebrow, margin: '16px 0 8px' }}>Coming up</h2>
          {(rows || []).filter(n => n !== live && noticeState(n, today) !== 'ended').map(n => <NoticePreview key={n.id} n={n} onEnd={() => endNow(n)} />)}
        </>}
        {(rows || []).some(n => noticeState(n, today) === 'ended') && <>
          <h2 style={{ ...eyebrow, margin: '16px 0 8px' }}>Ended</h2>
          {(rows || []).filter(n => noticeState(n, today) === 'ended').slice(0, 5).map(n => (
            <div key={n.id} style={{ fontSize: 13, color: 'var(--text3)', padding: '6px 2px', overflowWrap: 'anywhere' }}>{ukDate(n.starts_on)}{n.ends_on ? `–${ukDate(n.ends_on)}` : ''}: {n.message}</div>
          ))}
        </>}
      </div>
    </section>
  )
}

function NoticePreview({ n, onEnd }) {
  const today = ukToday()
  const state = noticeState(n, today)
  return (
    <div style={{ ...card, padding: 14, marginBottom: 10 }}>
      <div style={{ borderRadius: 12, padding: '10px 14px', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontSize: 14, fontWeight: 700, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
        {n.message}{n.link_url && <span style={{ textDecoration: 'underline', marginLeft: 8 }}>{n.link_label || 'Find out more'}</span>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 10 }}>
        <span style={{ fontSize: 12.5, color: 'var(--text3)' }}>
          {state === 'scheduled' ? `Starts ${ukDate(n.starts_on)}` : `Since ${ukDate(n.starts_on)}`}{n.ends_on ? ` · until ${ukDate(n.ends_on)}` : ' · no end date'}
        </span>
        <button type="button" onClick={onEnd} style={{ ...quietBtn, minHeight: 34, fontSize: 12.5 }}>{state === 'scheduled' ? 'Cancel' : 'Take down'}</button>
      </div>
    </div>
  )
}
