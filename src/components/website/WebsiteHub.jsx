import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import Icon from '../../lib/icons'
import {
  WEBSITE_ADDON_MONTHLY, WEBSITE_ADDON_FEATURES, PUBLIC_SESSION_TYPES, ENQUIRY_STATUSES,
  enquiryStatusLabel, filterEnquiries, ukToday, addDays, noticeState, currentNotice,
  validateNotice, ukDate, shortTime, replyLink,
} from '../../lib/website'

// Website: the organisation's own website, run from here. Off until
// LaunchSession switches it on (an add-on, on request). Owners and admins
// without it see what it does and can ask for it; with it, owners, admins and
// managers handle website enquiries, choose which sessions the site lists and
// put a notice across the site.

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
  { key: 'timetable', label: 'Timetable', icon: 'calendar' },
  { key: 'notice', label: 'Site notice', icon: 'megaphone' },
]

export default function WebsiteHub({ org, userRole, userId, onStateChange }) {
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
          ? 'Run your website from here: answer enquiries, choose which sessions it lists, and put a notice across it.'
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
        <div role="tablist" aria-label="Website" style={{ display: 'flex', gap: 6, marginBottom: 16, overflowX: 'auto' }}>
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
        {view === 'timetable' && <Timetable org={org} mobile={mobile} isAdmin={isAdmin} state={state} siteUrl={siteUrl} flash={flash} onChanged={loadState} />}
        {view === 'notice' && <Notices org={org} mobile={mobile} flash={flash} />}
      </>}
    </div>
  )
}

// ── Not switched on: what it is, and asking for it ─────────────────────────
function RequestAddon({ state, mobile, isAdmin, orgWebsite, onDone }) {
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
          <div style={eyebrow}>Add-on</div>
          <h2 id="web-addon" style={{ margin: '4px 0 6px', fontSize: mobile ? 21 : 25, fontWeight: 850, color: 'var(--text)' }}>Run your website from LaunchSession</h2>
          <p style={{ margin: 0, maxWidth: 560, fontSize: 14.5, lineHeight: 1.55, color: 'var(--text2)' }}>
            We connect your website to your LaunchSession account. Your timetable stays up to date by itself, and you change the rest from here.
          </p>
        </div>
        <div style={{ flexShrink: 0, textAlign: mobile ? 'left' : 'right' }}>
          <div style={{ fontSize: 34, fontWeight: 900, color: 'var(--text)', lineHeight: 1 }}>£{WEBSITE_ADDON_MONTHLY}</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 4 }}>a month, on top of your plan</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : 'repeat(3, 1fr)', gap: 12, marginBottom: 22 }}>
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
            <span style={labelText}>Your website address</span>
            <input type="url" inputMode="url" placeholder="https://" value={url} maxLength={300} onChange={e => setUrl(e.target.value)} style={field} />
          </label>
          <label>
            <span style={labelText}>Anything we should know? <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span></span>
            <textarea rows={3} value={message} maxLength={1000} onChange={e => setMessage(e.target.value)} style={{ ...field, resize: 'vertical' }} placeholder="Who built it, where it's hosted, what you'd like to change from here" />
          </label>
          {err && <div role="alert" style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--danger-text)' }}>{err}</div>}
          <div>
            <button type="button" style={{ ...solidBtn, padding: '0 20px' }} disabled={busy} onClick={request}>
              {busy ? 'Sending…' : `Request the Website add-on · £${WEBSITE_ADDON_MONTHLY}/month`}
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
              onDelete={() => remove(e.id)} />
          ))}
        </div>
      )}
    </section>
  )
}

function StatusPill({ status }) {
  const tone = status === 'done' ? ['var(--ok-bg)', 'var(--ok-text)'] : status === 'in_progress' ? ['var(--org-a10)', 'var(--org-ink)'] : ['var(--warn-bg, #FEF3C7)', 'var(--warn-text, #92400E)']
  return <span style={{ fontSize: 11.5, fontWeight: 850, padding: '3px 9px', borderRadius: 999, background: tone[0], color: tone[1], whiteSpace: 'nowrap' }}>{enquiryStatusLabel(status)}</span>
}

function EnquiryRow({ e, first, open, mobile, members, org, userId, onToggle, onUpdate, onDelete }) {
  const [note, setNote] = useState(e.note || '')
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
function Timetable({ org, mobile, isAdmin, state, siteUrl, flash, onChanged }) {
  const [rows, setRows] = useState(null)
  const [busy, setBusy] = useState(null)
  const today = ukToday()

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('sessions')
      .select('id, title, session_date, start_time, end_time, session_type, location, hide_from_website, cancelled_at, status')
      .eq('org_id', org.id).is('archived_at', null)
      .gte('session_date', today).lt('session_date', addDays(today, 42))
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

  return (
    <section aria-label="Website timetable">
      <div style={{ ...card, padding: mobile ? 16 : 20, marginBottom: 16, display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: 14, alignItems: mobile ? 'stretch' : 'center' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 850, color: 'var(--text)' }}>{state.public_timetable ? 'Your website shows your timetable' : 'Your timetable is off the website'}</div>
          <div style={{ fontSize: 13.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.5 }}>
            {state.public_timetable
              ? `The next six weeks of activities, sports, workshops and events, updated within two minutes of a change here.${rows ? ` ${listed} session${listed === 1 ? '' : 's'} listed.` : ''}`
              : 'Turn it on and your website lists the sessions you plan here.'}
            {!isAdmin && ' Owners and admins can turn this on or off.'}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {siteUrl && state.public_timetable && <a href={siteUrl} target="_blank" rel="noopener noreferrer" style={quietBtn}>View on site <Icon name="↗" /></a>}
          {isAdmin && <button type="button" role="switch" aria-checked={!!state.public_timetable} disabled={busy === 'switch'} onClick={toggleSite} style={state.public_timetable ? quietBtn : solidBtn}>
            {state.public_timetable ? 'Turn off' : 'Show on website'}
          </button>}
        </div>
      </div>

      <h2 style={{ ...eyebrow, margin: '0 0 8px' }}>Next six weeks</h2>
      {!rows && <div style={{ ...card, height: 120, opacity: 0.5 }} aria-hidden="true" />}
      {rows && rows.length === 0 && <div style={{ ...card, padding: 20, fontSize: 14, color: 'var(--text3)' }}>No sessions planned in the next six weeks. Sessions you add in Sessions appear here.</div>}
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
    </section>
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
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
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
