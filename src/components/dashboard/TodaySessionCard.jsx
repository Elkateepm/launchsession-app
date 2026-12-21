import React, { useState } from 'react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import { darken } from '../../lib/brandColors'
import { kindOf } from '../../lib/sessionPlan'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { orgBrand } from '../shared/OrgPageHero'
import { riskChipTarget } from '../riskassessments/SessionRiskRow'
import SessionBuilder from '../sessions/builder/SessionBuilder'
import { toneOf } from '../sessions/builder/BlockFields'
import { sessionEndDate } from './todayModel'
import { dateLong, dateShort, hhmm, livePlanNow, planOverview, teamBrief } from './weekHubModel'

const row = { display: 'flex', alignItems: 'center', gap: 8 }
const button = { ...row, justifyContent: 'center', minHeight: 44, padding: '8px 14px', background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 11, fontFamily: 'inherit', fontWeight: 750, fontSize: 12.5, cursor: 'pointer', outlineOffset: 2 }
const primary = { ...button, background: 'var(--org-solid, var(--today-ink))', color: 'var(--org-on-solid, white)', borderColor: 'transparent' }
const eyebrow = { fontSize: 10.5, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase' }
const title = { margin: 0, fontSize: 17, fontWeight: 800, letterSpacing: -0.3, color: 'var(--text)' }
const detail = { fontSize: 12, color: 'var(--text3)', lineHeight: 1.5 }
const divider = '1px solid var(--border)'
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many)

function DayPicker({ sessions, current, onSelect, small, terms }) {
  if (sessions.length < 2) return null
  const label = terms.Sessions + ' on this day'
  const time = s => hhmm(s.start_time) || 'Time TBC'
  if (small || sessions.length > 4) return (
    <div style={{ ...row, padding: '8px 12px', background: 'var(--surface2)' }}>
      <span style={{ ...detail, fontWeight: 750, flexShrink: 0 }}>{sessions.indexOf(current) + 1} of {sessions.length}</span>
      <select aria-label={label} value={current.id} onChange={e => onSelect(sessions[e.target.selectedIndex])}
        style={{ ...button, display: 'block', flex: 1, minWidth: 0, fontSize: 16, textOverflow: 'ellipsis' }}>
        {sessions.map(s => <option key={s.id} value={s.id}>{time(s)} · {s.title || terms.Session}</option>)}
      </select>
    </div>
  )
  return <div role="group" aria-label={label} style={{ display: 'flex', padding: 7, gap: 5, background: 'var(--surface2)' }}>
    {sessions.map(s => {
      const selected = current.id === s.id
      return <button key={s.id} type="button" aria-pressed={selected} onClick={() => onSelect(s)}
        style={{ ...button, flex: 1, minWidth: 0, textAlign: 'left', padding: '9px 12px', color: selected ? 'var(--today-ink)' : 'var(--text2)', borderColor: selected ? 'var(--today-border)' : 'transparent', background: selected ? 'var(--today-tint)' : 'transparent' }}>
        <span style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}>{time(s)}</span>
        <span style={{ fontSize: 12, fontWeight: 650 }}>{s.title || terms.Session}</span>
      </button>
    })}
  </div>
}

function Banner({ s, colour, terms, small, access, edit, openRegister, duration }) {
  const { base, ink } = orgBrand({ primary_color: colour })
  const end = sessionEndDate(s)
  const phase = s.phase === 'draft' ? 'Draft' : s.mode === 'after' ? 'Finished' : s.mode === 'during' ? 'Live now' : s.countdown.split(' — ')[0]
  const editAvailable = access.planner && s.mode === 'before' && s.phase !== 'draft'
  const registerAvailable = access.registers && s.mode === 'before' && s.phase !== 'draft'
  return <header style={{ position: 'relative', overflow: 'hidden', background: 'linear-gradient(108deg, ' + darken(base, .32) + ', ' + base + ' 57%, ' + ink + ')', color: '#fff' }}>
    <svg aria-hidden="true" viewBox="0 0 500 165" width="500" height="165" style={{ position: 'absolute', right: 0, top: 0, opacity: small ? .45 : 1, pointerEvents: 'none' }}>
      <g transform="rotate(-21 318 80)" fill="none" stroke="white" strokeWidth="1">
        {[0, 1, 2, 3].map(n => <ellipse key={n} cx="318" cy="80" rx={178 + n * 36} ry={54 + n * 15} opacity={.19 - n * .035} />)}
        <circle cx="140" cy="80" r="4" fill="white" opacity=".65" />
        <circle cx="318" cy="11" r="3" fill="white" opacity=".45" />
      </g>
    </svg>
    <div style={{ ...row, gap: 16, padding: small ? 17 : '22px 26px', position: 'relative', flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 330px', minWidth: 0 }}>
        <div style={{ ...row, flexWrap: 'wrap', gap: 10 }}>
          <span style={{ padding: '4px 9px', background: '#fff', color: base, borderRadius: 7, fontSize: 11.5, fontWeight: 800 }}>{phase}</span>
          <span style={eyebrow}>{end === s.session_date ? dateLong(s.session_date) : dateShort(s.session_date) + ' – ' + dateShort(end)}</span>
        </div>
        <h2 style={{ fontSize: small ? 25 : 30, lineHeight: 1.2, letterSpacing: -.7, color: '#fff', fontFamily: 'var(--font-display)', fontWeight: 800, margin: '9px 0 10px' }}>{s.title || terms.Session}</h2>
        <div style={{ ...row, fontSize: 13, fontWeight: 550, gap: '7px 18px', flexWrap: 'wrap' }}>
          <span style={row}><Icon name="clock" size={15} />{hhmm(s.start_time) || 'Time to confirm'}{s.start_time && s.end_time && '–' + hhmm(s.end_time)}{duration && ' · ' + duration + ' min'}</span>
          <span style={row}><Icon name="location" size={15} />{s.location || 'Location to confirm'}</span>
          {s.youreOnIt && <span style={{ ...row, fontWeight: 750 }}><Icon name="star" size={15} />You're on the team</span>}
        </div>
      </div>
      {(editAvailable || registerAvailable) && <div style={{ ...row, flexWrap: 'wrap', width: small ? '100%' : 'auto' }}>
        {editAvailable && <button type="button" onClick={() => edit('details')} style={{ ...button, flexGrow: 1, color: '#fff', background: '#00000018', borderColor: '#ffffff60' }}>
          <Icon name={access.plannerEdit ? 'edit' : 'view'} size={15} />{access.plannerEdit ? 'Edit details' : 'View details'}
        </button>}
        {registerAvailable && <button type="button" onClick={openRegister} style={{ ...button, flexGrow: 1, color: base, background: '#fff', borderColor: '#fff' }}>
          <Icon name="registers" size={16} />{access.registerEdit ? 'Open register' : 'View registers'}
        </button>}
      </div>}
    </div>
  </header>
}

function Stat({ small, icon, label, value, hint, warning, children }) {
  return <div style={{ minWidth: 0 }}>
    <div style={{ ...row, color: 'var(--text3)', fontSize: 12, fontWeight: 700 }}>
      <Icon name={icon} size={16} style={{ color: 'var(--today-ink)' }} />{label}
    </div>
    <div style={{ ...row, flexDirection: small ? 'column' : 'row', alignItems: 'baseline', marginTop: 6, flexWrap: 'wrap', gap: '2px 9px' }}>
      <strong style={{ fontSize: 22, letterSpacing: -.6, fontWeight: 800, color: 'var(--text)' }}>{value}</strong>
      {hint && <span style={{ ...detail, fontSize: 11.5, fontWeight: 700, color: warning ? 'var(--warn-text)' : 'var(--text3)' }}>{hint}</span>}
    </div>
    {children}
  </div>
}

function CopyBrief({ s, plan }) {
  const terms = useTerms()
  const [result, setResult] = useState(null)
  const text = teamBrief(s, plan, terms)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setResult({ text, copied: true })
    } catch {
      setResult({ text, copied: false })
    }
  }
  const current = result?.text === text
  return <div style={{ marginTop: 15 }}>
    <button type="button" style={{ ...button, width: '100%' }} onClick={copy}>
      <Icon name={current && result.copied ? 'check' : '📋'} size={15} />
      <span role="status">{current && result.copied ? 'Team brief copied' : 'Copy team brief'}</span>
    </button>
    {current && !result.copied && <label style={detail}>Select and copy your brief
      <textarea readOnly rows={5} onFocus={e => e.target.select()} style={{ width: '100%', color: 'var(--text)', background: 'var(--surface)', border: divider, padding: 10, font: 'inherit' }} value={result.text} />
    </label>}
  </div>
}

function Brief({ s, plan, workingPlan, small, access, edit, selectPlan }) {
  const [expanded, setExpanded] = useState(false)
  const { timing, blocks } = workingPlan || plan
  const cap = s.max_capacity > 0 ? s.max_capacity : null
  const places = cap && s.expectedCount != null ? cap - s.expectedCount : null
  const needed = s.staffAssigned == null ? 0 : Math.max(0, (s.min_staff || 0) - s.staffAssigned)
  const timeLeft = timing.length != null ? timing.length - timing.total : null
  const hint = timeLeft == null ? plural(blocks.length, 'activity', 'activities')
    : timeLeft < 0 ? -timeLeft + ' min over' : timeLeft ? timeLeft + ' min free' : 'Time filled'
  const more = !small || expanded
  const limit = small || expanded ? s.team.length : 3
  const draft = s.phase === 'draft'
  const hasDetails = (!draft && (access.registers || access.planner)) || s.meeting_point || s.description
  const link = { ...button, background: 'transparent', color: 'var(--today-ink)', padding: '6px 0', border: 'none', fontSize: 12 }
  return <aside aria-label="At a glance" style={{ background: 'var(--surface2)', minWidth: 0, padding: small ? '14px 16px 6px' : '22px 24px', borderRight: small ? undefined : divider, borderBottom: small ? divider : undefined }}>
    <div style={{ display: 'grid', gridTemplateColumns: small ? 'repeat(auto-fit, minmax(80px, 1fr))' : '1fr', gap: small ? 10 : 16 }}>
      {!draft && access.registers && <Stat small={small} icon="children" label={s.mode === 'before' ? 'Expected' : 'On register'} value={s.expectedCount ?? '—'}
        hint={s.expectedCount == null ? 'Unavailable' : places == null ? s.allow_walk_ins ? 'Walk-ins' : null : places < 0 ? -places + ' over limit' : places === 0 ? 'Full' : plural(places, 'place left', 'places left')} warning={places < 0}>
        {!small && s.expectedCount != null && cap && <div style={{ marginTop: 9, height: 6, borderRadius: 9, background: 'var(--border)' }}>
          <div style={{ height: '100%', width: Math.min(100, 100 * s.expectedCount / cap) + '%', background: places < 0 ? 'var(--warn-text)' : 'var(--today-ink)', borderRadius: 9 }} />
        </div>}
      </Stat>}
      {!draft && access.planner && <Stat small={small} icon="team" label="Team" value={s.staffAssigned ?? '—'} warning={needed > 0}
        hint={s.staffAssigned == null ? 'Unavailable' : needed ? needed + ' more needed' : s.min_staff ? 'Minimum ' + s.min_staff : 'Assigned'} />}
      {access.planner && <Stat small={small} icon="clock" label={workingPlan ? 'Draft plan' : 'Planned'} value={timing.total + ' min'} hint={hint} warning={timeLeft < 0}>
        {!small && !draft && <button type="button" style={link} onClick={selectPlan}>{workingPlan ? 'Resume editing' : blocks.length ? 'See running order' : 'Plan activities'}<Icon name="→" size={14} /></button>}
      </Stat>}
    </div>
    {small && hasDetails && <button type="button" style={{ ...link, width: '100%' }} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Hide details' : 'More details'}<Icon name="▾" size={14} style={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />
    </button>}
    {more && <>
      {!draft && access.planner && <div style={{ borderTop: divider, paddingTop: 8 }}>
        <div style={{ ...row, justifyContent: 'space-between', minHeight: 44 }}>
          <h3 style={{ ...title, fontSize: 14 }}>Team list</h3>
          {access.plannerEdit && s.mode === 'before' && <button type="button" aria-label="Manage team" onClick={() => edit('people')} style={link}>Manage<Icon name="chevron" size={14} /></button>}
        </div>
        {s.team.slice(0, limit).map((person, i) => <div key={person.id || i} style={{ ...row, marginTop: 6, color: 'var(--text2)', fontSize: 12.5, fontWeight: 650 }}>
          <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', flexShrink: 0, width: 32, height: 32, background: 'var(--today-tint)', color: 'var(--today-ink)', border: '1px solid var(--today-border)', fontSize: 11, fontWeight: 800, borderRadius: '50%' }}>
            {person.name?.trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || <Icon name="team" size={15} />}
          </span>
          <span style={{ flex: 1 }}>{person.name || 'Team member'}{person.me && ' (you)'}</span>
          {person.lead && <span style={{ ...detail, fontWeight: 700 }}>Lead</span>}
          {s.mode === 'during' && person.onSite && <span style={{ ...detail, color: 'var(--ok-text)' }}>On site</span>}
        </div>)}
        {s.staffAssigned === 0 && <p style={detail}>No one assigned yet.</p>}
        {!small && s.team.length > 3 && <button type="button" style={link} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show fewer' : 'Show all ' + s.team.length}</button>}
      </div>}
      <div style={{ ...detail, display: 'grid', gap: 5, marginTop: 14, whiteSpace: 'pre-line' }}>
        {access.registers && !draft && <span>{[cap && 'Capacity ' + cap, s.allow_walk_ins ? 'Walk-ins welcome' : 'Pre-booked only'].filter(Boolean).join(' · ')}</span>}
        {s.meeting_point && <span>Meet at {s.meeting_point}</span>}
        {s.description && <span>{s.description}</span>}
      </div>
      {workingPlan && <div style={{ ...detail, marginTop: 10, color: 'var(--warn-text)' }}>Save your changes to update the team brief.</div>}
      {access.planner && !draft && s.mode !== 'after' && !workingPlan && <CopyBrief s={s} plan={plan} />}
    </>}
  </aside>
}

const order = { todo: 0, unknown: 1, done: 2 }
const icons = { clash: 'risk', plan: 'clock', details: 'location', team: 'team', expected: 'children', kit: '📦', venue: 'location', families: 'messaging' }

function Preparation({ s, access, onNavigate, edit, openRegister, selectTab, onClash, toggle, saving, error }) {
  const { items, done, unknown } = s.checklist
  const left = items.length - done - unknown
  const pct = Math.round(done * 100 / items.length)
  const summary = [left && plural(left, 'step left', 'steps left'), unknown && unknown + ' unavailable'].filter(Boolean).join(' · ')
  const actionFor = item => {
    if (item.manual && access.plannerEdit) {
      return { label: saving === item.key ? 'Saving…' : item.state === 'done' ? 'Undo' : 'Confirm', run: () => toggle(item.key) }
    }
    if (item.state === 'unknown') return null
    if (item.action === 'risk' && access.risk && (item.assessment || access.plannerEdit)) {
      return { label: item.assessment ? 'Review' : 'Link', run: () => onNavigate?.(...riskChipTarget(s, item.assessment)) }
    }
    if (item.state === 'done') return null
    if (item.action === 'clash') return { label: 'View', run: () => onClash(item.targetId) }
    if (item.action === 'plan') return { label: 'Review', run: () => selectTab('plan') }
    if (item.action === 'message') return { label: 'Draft', run: () => selectTab('message') }
    if (item.action === 'register' && access.registerEdit) return { label: 'Open', run: openRegister }
    if (!access.plannerEdit) return null
    if (item.action === 'team') return { label: 'Add staff', run: () => edit('people') }
    if (item.action === 'details' || item.action === 'register') return { label: 'Edit', run: () => edit('details') }
    if (item.action === 'capacity') return { label: 'Review', run: () => edit('notes') }
    return null
  }
  return <div>
    <div style={{ ...row, gap: 13, margin: '1px 0 12px' }}>
      <div aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 54, height: 54, flexShrink: 0, borderRadius: '50%', background: 'conic-gradient(var(--today-ink) ' + pct + '%, var(--border) 0)' }}>
        <span style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: '50%', background: 'var(--surface)', fontSize: 12, color: 'var(--today-ink)', fontWeight: 850 }}>{pct}%</span>
      </div>
      <div role="status">
        <h3 style={title}>{summary || 'Prep checks complete'}</h3>
        <div style={{ ...detail, marginTop: 4 }}>{done} of {items.length} ready</div>
      </div>
    </div>
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {[...items].sort((a, b) => order[a.state] - order[b.state]).map(item => {
        const complete = item.state === 'done'
        const unknown = item.state === 'unknown'
        const action = actionFor(item)
        const blocked = item.manual && !!saving
        const warning = ['clash', 'capacity', 'plan', 'risk'].includes(item.action)
        return <li key={item.key} style={{ ...row, gap: 11, minHeight: 65, padding: '10px 0', borderTop: divider }}>
          <span aria-hidden="true" style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, flexShrink: 0, borderRadius: complete ? '50%' : 10, color: complete ? 'var(--ok-text)' : unknown ? 'var(--text3)' : warning ? 'var(--warn-text)' : 'var(--today-ink)', background: complete ? 'var(--ok-bg)' : unknown ? 'var(--surface2)' : warning ? 'var(--warn-bg)' : 'var(--today-tint)' }}>
            <Icon name={complete ? 'check' : unknown ? 'help' : icons[item.key] || icons[item.action] || 'safeguarding'} size={17} />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--text)' }}>{item.label}</div>
            <div style={{ ...detail, marginTop: 3 }}>{item.detail}</div>
          </div>
          {action ? <button type="button" disabled={blocked} aria-pressed={item.manual ? complete : undefined}
            aria-label={action.label + ' · ' + item.label} onClick={action.run}
            style={{ ...button, flexShrink: 0, padding: '8px 11px', fontSize: 12, background: complete ? 'transparent' : 'var(--today-tint)', borderColor: complete ? 'var(--border)' : 'transparent', color: complete ? 'var(--text3)' : 'var(--today-ink)', opacity: blocked ? .65 : 1 }}>
            {action.label}{!complete && <Icon name={item.manual ? 'check' : '→'} size={14} />}
          </button> : <span style={{ ...detail, fontWeight: 700, color: complete ? 'var(--ok-text)' : 'var(--text3)' }}>{complete ? 'Done' : unknown ? 'Unknown' : 'To do'}</span>}
        </li>
      })}
    </ul>
    {error && <p role="alert" style={{ ...detail, marginTop: 8, color: 'var(--warn-text)' }}>{error}</p>}
    <div style={{ ...detail, fontSize: 11.5, marginTop: 9 }}>{access.plannerEdit ? 'Confirmations are shared with your team. Other checks update automatically.' : 'A planner can confirm readiness for your team.'}</div>
  </div>
}

function RunningOrder({ s, plan, staffNames }) {
  const { blocks, kit, timing } = plan
  const live = s.mode === 'during' && livePlanNow(s)
  const progress = timing.length ? Math.max(timing.total, timing.length) : timing.total
  const meta = timing.over ? timing.over + ' min over the finish time' :
    timing.spare ? timing.spare + ' min unplanned' : timing.length && blocks.length ? 'All time planned' : ''
  return <>
    <div style={{ ...row, justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 16 }}>
      <div style={{ flex: '1 1 150px', minWidth: 0 }}>
        <h3 style={title}>Running order</h3>
        <div style={{ ...detail, marginTop: 4, color: timing.over ? 'var(--warn-text)' : 'var(--text3)' }}>
          {blocks.length ? plural(blocks.length, 'activity', 'activities') + ' · ' + timing.total + ' min' : 'No activities yet'}{meta && ' · ' + meta}
        </div>
      </div>
    </div>
    {blocks.length ? <>
      <div aria-hidden="true" style={{ ...row, height: 8, gap: 0, background: 'var(--surface3)', borderRadius: 8, overflow: 'hidden', marginBottom: 12 }}>
        {blocks.map((b, i) => <div key={i} style={{ width: b.minutes / progress * 100 + '%', height: '100%', background: toneOf(b.kind).ink, borderRight: '2px solid var(--surface)' }} />)}
      </div>
      <ol aria-label="Activities in order" style={{ listStyle: 'none', padding: 0 }}>
        {blocks.map((b, i) => {
          const current = live?.index === i
          const byline = [b.lead_id && (staffNames[b.lead_id] || 'Lead assigned'), b.area, ...b.groups].filter(Boolean)
          const body = <div style={{ ...row, gap: 11, padding: '11px 0', minHeight: 46 }}>
            <strong style={{ fontSize: 12.5, color: 'var(--text2)', fontVariantNumeric: 'tabular-nums' }}>{b.start || i + 1}</strong>
            <div aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 9, flexShrink: 0, background: toneOf(b.kind).ink }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 750, color: 'var(--text)' }}>{b.title || kindOf(b.kind).label}</div>
              {current && <strong style={{ ...detail, color: 'var(--ok-text)' }}>Now · {live.left} min left</strong>}
              {byline.length > 0 && <div style={detail}>{byline.join(' · ')}</div>}
            </div>
            <span style={{ ...detail, fontWeight: 700 }}>{b.minutes} min</span>
            {(b.details || b.safety || b.equipment.length > 0) && <Icon name="▾" size={15} />}
          </div>
          return <li key={b.id} style={{ borderBottom: divider }}>
            {b.details || b.safety || b.equipment.length ? <details>
              <summary style={{ cursor: 'pointer', listStyle: 'none' }}>{body}</summary>
              <div style={{ ...detail, padding: '0 4px 14px', whiteSpace: 'pre-line', display: 'grid', gap: 5 }}>
                {b.details && <p>{b.details}</p>}
                {!!b.equipment.length && <p><strong>Kit</strong> · {b.equipment.join(', ')}</p>}
                {b.safety && <p style={{ color: 'var(--warn-text)' }}><strong>Safety</strong> · {b.safety}</p>}
              </div>
            </details> : body}
          </li>
        })}
      </ol>
      {!!kit.length && <div style={{ ...detail, marginTop: 15 }}><strong style={{ color: 'var(--text)' }}>What to bring</strong> · {kit.map(k => k.item).join(', ')}</div>}
    </> : <div style={{ padding: '26px 20px', textAlign: 'center', borderRadius: 15, border: '1px dashed var(--today-border)', background: 'var(--today-tint)' }}>
      <Icon name="clock" size={25} style={{ color: 'var(--today-ink)' }} />
      <h4 style={{ ...title, fontSize: 15, margin: '10px 0 6px' }}>{timing.length ? timing.length + ' minutes available' : 'No running order saved'}</h4>
      <p style={{ ...detail, maxWidth: 340, margin: 'auto' }}>Activities and equipment will appear here when a planner saves the plan.</p>
    </div>}
  </>
}

export default function TodaySessionCard({ org, userProfile, session: s, sessions, colour, access, onNavigate, onSelect, onClash, tab, setTab, patchSession, staffNames, panels, planDraft, changePlanDraft }) {
  const terms = useTerms()
  const small = useIsMobile(950)
  const phone = useIsMobile(640)
  const [saves, setSaves] = useState({})
  const save = saves[s.id]
  const plan = planOverview(s)
  const canEdit = access.planner && access.plannerEdit && ['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role)
  const canBuild = canEdit && s.mode !== 'after' && s.phase !== 'draft'
  const workingPlan = canBuild && planDraft ? planOverview({ ...s, plan: planDraft.blocks }) : null
  const openRegister = () => onNavigate?.('registers', access.registerEdit ? { sessionId: s.id, returnTo: 'today' } : undefined)
  const edit = editStep => onNavigate?.('planner', access.plannerEdit ? { editSessionId: s.id, editStep } : { viewSessionId: s.id })
  const tabs = [
    s.mode === 'during' ? { key: 'register', label: 'Register', icon: 'registers' }
      : s.mode === 'after' ? { key: 'summary', label: 'Summary', icon: 'check' }
      : { key: 'ready', label: 'Prep checks', icon: 'registers' },
    access.planner && { key: 'plan', label: 'Running order', icon: 'forms' },
    s.mode !== 'after' && { key: 'message', label: 'Message families', icon: 'messaging' },
  ].filter(Boolean)
  const active = tabs.some(t => t.key === tab) ? tab : tabs[0].key
  const selectTab = key => {
    setTab(key)
    document.getElementById('today-tab-' + key)?.focus({ preventScroll: true })
  }
  const navigateTabs = (event, index) => {
    const keys = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }
    if (!Number.isInteger(keys[event.key])) return
    event.preventDefault()
    selectTab(tabs[keys[event.key]].key)
  }
  const toggle = async key => {
    if (save?.key || !access.plannerEdit || !org?.id) return
    const ticks = { ...s.prep_ticks, [key]: !s.prep_ticks?.[key] }
    const record = state => setSaves(prev => ({ ...prev, [s.id]: state }))
    record({ key })
    try {
      // Both manual checks share one JSON column. Don't overwrite a
      // teammate's venue confirmation when saving the kit check.
      let query = supabase.from('sessions').update({ prep_ticks: ticks }).eq('id', s.id).eq('org_id', org.id)
      query = s.prep_ticks == null ? query.is('prep_ticks', null) : query.eq('prep_ticks', JSON.stringify(s.prep_ticks))
      const { data, error } = await query.select('id,prep_ticks')
      if (error || data?.[0]?.id !== s.id || data[0].prep_ticks?.[key] !== ticks[key]) throw new Error()
      patchSession(s.id, { prep_ticks: data[0].prep_ticks })
      record(null)
    } catch {
      record({ error: 'That check did not save. Refresh and try again.' })
    }
  }

  const showBrief = access.planner || (access.registers && s.phase !== 'draft') || s.description || s.meeting_point
  return <div style={{ overflowWrap: 'anywhere', color: 'var(--text)' }}>
    <DayPicker sessions={sessions} current={s} small={small} terms={terms} onSelect={onSelect} />
    <Banner s={s} colour={colour} terms={terms} small={small} access={access} edit={edit} openRegister={openRegister} duration={plan.timing.length} />
    <div style={{ display: 'grid', gridTemplateColumns: small || !showBrief ? 'minmax(0, 1fr)' : 'minmax(270px, 35%) minmax(0, 1fr)' }}>
      {showBrief && <Brief key={s.id} s={s} plan={plan} workingPlan={workingPlan} small={small} access={access} edit={edit} selectPlan={() => selectTab('plan')} />}
      <div style={{ padding: phone ? '0 15px 18px' : '0 24px 22px', minWidth: 0 }}>
        {s.phase === 'draft' ? <div style={{ padding: '24px 0' }}>
          <h3 style={title}>This {terms.session} is still a draft</h3>
          <p style={{ ...detail, margin: '8px 0 16px' }}>Publish it to start taking attendance and messaging families.</p>
          {access.planner && <button type="button" style={primary} onClick={() => edit('details')}>{access.plannerEdit ? 'Continue planning' : 'View details'}<Icon name="→" size={14} /></button>}
        </div> : <>
          <div role="tablist" aria-label={(s.title || terms.Session) + ' tools'} style={{ display: 'flex', gap: phone ? 6 : 18, borderBottom: divider, marginBottom: 18 }}>
            {tabs.map((t, i) => <button key={t.key} type="button" id={'today-tab-' + t.key} aria-controls="today-tools" role="tab" aria-selected={active === t.key} tabIndex={active === t.key ? 0 : -1}
              onKeyDown={event => navigateTabs(event, i)} onClick={() => setTab(t.key)}
              style={{ ...button, minWidth: 0, flex: phone ? 1 : undefined, flexDirection: phone ? 'column' : 'row', gap: 6, color: active === t.key ? 'var(--today-ink)' : 'var(--text3)', fontSize: phone ? 11.5 : 13, background: 'transparent', border: 'none', borderRadius: 0, borderBottom: '3px solid ' + (active === t.key ? 'var(--today-ink)' : 'transparent'), padding: phone ? '12px 0 9px' : '17px 4px 14px', marginBottom: -1 }}>
              <Icon name={t.icon} size={16} />{t.label}
            </button>)}
          </div>
          <div role="tabpanel" id="today-tools" aria-labelledby={'today-tab-' + active} tabIndex={0} key={s.id}>
            {active === 'ready' ? <Preparation s={s} access={access} onNavigate={onNavigate} edit={edit} openRegister={openRegister} selectTab={selectTab} onClash={onClash}
              toggle={toggle} saving={save?.key} error={save?.error} />
            : active === 'plan' && canBuild ? <SessionBuilder org={org} session={s} userRole={userProfile.role}
              staff={s.team.filter(p => p.id && p.name).map(p => ({ id: p.id, full_name: p.name }))}
              inline={{ draft: planDraft, onChange: next => changePlanDraft(s.id, next), length: plan.timing.length }}
              onSaved={saved => {
                patchSession(saved.id, { plan: saved.plan })
                changePlanDraft(saved.id, null, planDraft)
              }} />
            : active === 'plan' ? <RunningOrder s={s} plan={plan} staffNames={staffNames} />
            : panels[active](s)}
          </div>
        </>}
      </div>
    </div>
  </div>
}
