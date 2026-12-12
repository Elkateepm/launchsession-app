import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useIsMobile } from '../../hooks/useIsMobile'
import { Avatar } from '../volunteers/vh_shared'
import Icon from '../../lib/icons'
import Orbit from '../orbit/Orbit'
import OrbitIcon from '../orbit/OrbitIcon'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import { useScrollFade } from '../../hooks/useScrollFade'

// Fixed rather than a theme token: it sits on a white pill on the banner in
// both themes. 4.5:1 on white.
const ON_BAND_LIVE = '#15803D'

const UI = {
  text: 'var(--text, #172033)', muted: 'var(--text2, #526075)',
  surface: 'var(--surface, #fff)', soft: 'var(--bg, #F6F8FC)',
  border: 'var(--border, #E3E8F0)', accentSoft: 'var(--org-a05, #F5F3FF)',
}
const panel = { background: UI.surface, border: `1px solid ${UI.border}`, borderRadius: 16 }
const button = {
  minHeight: 44, padding: '10px 15px', borderRadius: 10,
  border: `1px solid ${UI.border}`, background: UI.surface, color: UI.text,
  font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer',
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
}
const control = {
  minHeight: 44, padding: '10px 12px', borderRadius: 9,
  border: `1px solid ${UI.border}`, background: UI.surface, color: UI.text,
  font: 'inherit', fontSize: 13, minWidth: 0, boxSizing: 'border-box',
}
const columns = 'minmax(210px, 1.8fr) minmax(95px, .8fr) minmax(150px, 1.2fr) minmax(155px, 1.3fr) minmax(105px, .8fr) 24px'

// The top of Young People, in the organisation's identity: the same banner,
// logo plate and buttons as Sessions and Registers. It was a grey header with
// a black title and LaunchSession-blue buttons, so the page people open most
// after Home looked like it belonged to someone else.
export function PeopleHeader({ org, terms, stats, loading, onAdd, onInvite, onQR, onOnSite }) {
  const mobile = useIsMobile()
  const onHero = heroButtons(orgBrand(org), button)
  const total = loading ? '…' : stats.total
  const onSite = loading ? '…' : stats.onSite
  return (
    <OrgPageHero org={org} mobile={mobile} title={terms.People}
      subtitle={mobile ? 'Profiles, contacts and support.' : 'The people you support, and the details that matter.'}
      label="Your directory" detail={`${total} ${stats.total === 1 ? terms.person : terms.people}`}
      actions={<>
        <button onClick={onAdd} style={{ ...onHero.main, flex: mobile ? '1 1 100%' : undefined }}>+ Add {terms.person}</button>
        <button onClick={onInvite} style={{ ...onHero.quiet, flex: mobile ? 1 : undefined }}><Icon name="✉️" /> {mobile ? 'Invite' : 'Invite & register'}</button>
        <button onClick={onQR} style={onHero.quiet}><Icon name="⊞" /> QR code</button>
        {/* The banner hides its shortcuts on a phone, so there the count
            joins the actions. */}
        {mobile && <OnSiteButton count={onSite} onClick={onOnSite} />}
      </>}
      shortcuts={<OnSiteButton count={onSite} onClick={onOnSite} />} />
  )
}

// Who is signed in right now, as a white pill so the green reads on any
// organisation's colour. Opens the On site tab.
function OnSiteButton({ count, onClick }) {
  return <button onClick={onClick} style={{ ...button, minHeight: 44, padding: '6px 13px 6px 11px', borderRadius: 99, border: 0, background: '#fff', color: ON_BAND_LIVE, fontSize: 12, fontWeight: 800, boxShadow: '0 4px 14px #0000002e', whiteSpace: 'nowrap' }}>
    <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: 'currentColor', boxShadow: '0 0 0 3px #15803D29' }} />
    {count} on site
  </button>
}

// Same tab bar as Sessions: brand underline, brand-ink label, and a count
// chip in the brand tint. On a phone the row scrolls and fades at the edge.
export function PeopleTabs({ terms, stats, value, onChange }) {
  const mobile = useIsMobile()
  const fade = useScrollFade(value)
  const tabs = [
    ['directory', 'Directory', stats.total], ['onsite', 'On site', stats.onSite], ['groups', terms.Groups],
    ['consents', 'Consents'], ['medical', 'Medical & support', stats.medical], ['requests', mobile ? 'Requests' : 'Registration requests', stats.pendingRegs, true],
  ]
  return (
    <nav ref={fade.ref} aria-label={`${terms.People} sections`} style={{ display: 'flex', gap: mobile ? 0 : 4, borderBottom: `1px solid ${UI.border}`, WebkitOverflowScrolling: 'touch', ...fade.style }}>
      {tabs.map(([key, label, count, urgent]) => {
        const active = value === key
        return (
          <button key={key} onClick={() => onChange(key)} aria-current={active ? 'page' : undefined}
            style={{ ...button, minHeight: 48, padding: mobile ? '10px 8px' : '10px 14px', flex: mobile ? '1 0 auto' : undefined, borderRadius: 0, border: 'none', borderBottom: `2.5px solid ${active ? 'var(--org-primary, #7C5CFC)' : 'transparent'}`, background: 'transparent', color: active ? 'var(--org-ink, #7C5CFC)' : UI.muted, whiteSpace: 'nowrap', gap: 6 }}>
            {label}
            {count > 0 && <span style={urgent
              ? { background: 'var(--warn-bg)', color: 'var(--warn-text)', padding: '1px 7px', borderRadius: 99, fontSize: 11, fontWeight: 800 }
              : { background: active ? 'var(--org-a10)' : 'var(--border-soft)', color: active ? UI.text : UI.muted, padding: '1px 7px', borderRadius: 99, fontSize: 11, fontWeight: 800 }}>{count}</span>}
          </button>
        )
      })}
    </nav>
  )
}

// The four counts as filter tiles. The two about the whole directory carry
// the organisation's colour; the two that need someone to act keep their
// warning colours, so brand never hides a medical alert. The chosen tile
// fills with the brand tint.
export function PeopleSummary({ stats, terms, value, onChange, loading }) {
  const mobile = useIsMobile()
  const brandTone = ['var(--org-a10)', 'var(--org-ink)']
  return (
    <div style={{ display: 'grid', gridTemplateColumns: mobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: mobile ? 10 : 14, marginBottom: 22 }}>
      {[
        [null, `All ${terms.people}`, stats.total, 'Active records', '👥', brandTone],
        ['active', mobile ? 'Active · 30 days' : 'Active in last 30 days', stats.activeThisMonth, 'With recorded activity', '📈', brandTone],
        ['medical', 'Medical alerts', stats.medical, 'Care information to know', '❤️', ['var(--danger-bg)', 'var(--danger-text)']],
        ['attention', 'Needs attention', stats.attention, 'Consents or profile details', '⚠️', ['var(--warn-bg)', 'var(--warn-text)']],
      ].map(([key, label, count, detail, icon, [chipBg, tone]]) => {
        const chosen = value === key
        return (
          <button key={label} aria-pressed={chosen} onClick={() => onChange(key)} style={{
            ...panel, position: 'relative', overflow: 'hidden', textAlign: 'left', padding: mobile ? '12px 13px' : '18px 20px', font: 'inherit', cursor: 'pointer', color: UI.text,
            borderRadius: mobile ? 16 : 20,
            background: chosen ? 'linear-gradient(150deg, var(--org-a10), var(--surface, #fff) 75%)' : UI.surface,
            borderColor: chosen ? 'var(--org-primary)' : UI.border,
            boxShadow: chosen ? 'inset 0 0 0 1px var(--org-primary), 0 12px 28px -20px var(--org-a60)' : '0 1px 2px #0F172A0A',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <span style={{ color: chosen ? 'var(--org-ink)' : UI.muted, fontSize: 12, fontWeight: 750, lineHeight: 1.35, minHeight: mobile ? 16 : 20 }}>{label}</span>
              <span aria-hidden="true" style={{ width: mobile ? 30 : 36, height: mobile ? 30 : 36, borderRadius: mobile ? 9 : 11, display: 'grid', placeItems: 'center', background: chipBg, color: tone, fontSize: mobile ? 15 : 17, flexShrink: 0 }}><Icon name={icon} /></span>
            </div>
            <div style={{ fontFamily: 'var(--font-display, inherit)', color: UI.text, fontSize: mobile ? 26 : 34, fontWeight: 800, letterSpacing: -1, lineHeight: 1, margin: mobile ? '4px 0 0' : '6px 0 8px' }}>{loading ? '—' : count}</div>
            {!mobile && <span style={{ color: UI.muted, fontSize: 11.5, lineHeight: 1.5 }}>{detail}</span>}
          </button>
        )
      })}
    </div>
  )
}

function Chip({ children, tone = 'neutral' }) {
  const colors = {
    neutral: [UI.soft, UI.muted], amber: ['var(--warn-bg)', 'var(--warn-text)'],
    red: ['var(--danger-bg)', 'var(--danger-text)'], green: ['var(--ok-bg)', 'var(--ok-text)'],
  }
  const [background, color] = colors[tone]
  return <span style={{ display: 'inline-block', padding: '4px 7px', borderRadius: 6, background, color, fontSize: 10.5, fontWeight: 700, lineHeight: 1.3 }}>{children}</span>
}

function activityDate(attendance) {
  if (!attendance?.created_at) return 'No activity recorded'
  return new Date(attendance.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })
}

export function PeopleRoster({
  records, total, terms, primary, loading, search, onSearch, groupFilter, groups, onGroup,
  quickFilter, onFilter, sort, onSort, onClear, onOpen, onAdd, groupLabel,
  latestAttByChild, onSiteIds, medicalAlerts, consentIssue, age,
}) {
  // The permanent sidebar leaves less space than the viewport width suggests.
  const compact = useIsMobile(1250)
  const filtersActive = !!search || groupFilter !== 'all' || quickFilter !== null
  return (
    <section style={{ ...panel, overflow: 'hidden', minWidth: 0 }} aria-label={`${terms.People} directory`}>
      <div style={{ padding: compact ? 16 : 20, borderBottom: `1px solid ${UI.border}` }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 17, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ fontSize: 16, fontWeight: 800, color: UI.text, margin: 0 }}>Your directory</h2>
            <span style={{ fontSize: 11, background: UI.soft, borderRadius: 6, padding: '5px 8px', color: UI.muted }}>{loading ? 'Loading' : total}</span>
          </div>
          <span style={{ fontSize: 12, color: UI.muted }}>Select a name to open their profile</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 13, top: 14, color: UI.muted }}><Icon name="🔍" /></span>
            <input aria-label={`Search ${terms.people}`} placeholder={`Search names, family, school or ${terms.group}…`} value={search} onChange={e => onSearch(e.target.value)} style={{ ...control, width: '100%', paddingLeft: 36 }} />
          </div>
          <select aria-label={`Filter by ${terms.group}`} value={groupFilter} onChange={e => onGroup(e.target.value)} style={{ ...control, flex: compact ? '1 1 130px' : '0 1 170px' }}>
            <option value="all">All {terms.Groups.toLowerCase()}</option>
            <option value="__ungrouped">Unassigned</option>
            {groups.map(g => <option key={g.toLowerCase()} value={g}>{g}</option>)}
          </select>
          <select aria-label="Filter records" value={quickFilter || 'all'} onChange={e => onFilter(e.target.value === 'all' ? null : e.target.value)} style={{ ...control, flex: compact ? '1 1 130px' : '0 1 180px' }}>
            <option value="all">All records</option>
            <option value="active">Active in last 30 days</option>
            <option value="onsite">On site</option>
            <option value="medical">Medical alerts</option>
            <option value="attention">Needs attention</option>
            <option value="consent">Consents to check</option>
            <option value="incomplete">Incomplete profiles</option>
          </select>
        </div>
      </div>
      <div style={{ padding: compact ? '10px 16px' : '10px 20px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, background: UI.soft, borderBottom: `1px solid ${UI.border}` }}>
        <div role="status" style={{ fontSize: 12, color: UI.muted }}>
          {loading ? 'Loading records…' : <><strong style={{ color: UI.text }}>{records.length}</strong> of {total} {terms.people}</>}
          {filtersActive && <button onClick={onClear} style={{ ...button, background: 'transparent', border: 0, color: 'var(--org-ink)', fontSize: 12, padding: '8px 12px' }}>Clear filters</button>}
        </div>
        <select aria-label="Sort directory" value={sort} onChange={e => onSort(e.target.value)} style={{ ...control, background: 'transparent', borderColor: 'transparent', fontSize: 12, maxWidth: '100%' }}>
          <option value="name">Name A–Z</option>
          <option value="surname">Surname A–Z</option>
          <option value="recent">Recent activity</option>
          <option value="group">{terms.Group} A–Z</option>
        </select>
      </div>
      {!compact && <div aria-hidden="true" style={{ display: 'grid', gridTemplateColumns: columns, alignItems: 'center', gap: 16, padding: '13px 20px', color: UI.muted, fontSize: 10, letterSpacing: .6, fontWeight: 700, textTransform: 'uppercase', borderBottom: `1px solid ${UI.border}` }}>
        <span>{terms.Person}</span><span>{terms.Group}</span><span>Family contact</span><span>Care & consents</span><span>Last activity</span><span />
      </div>}
      {loading ? <div role="status" style={{ padding: 36, textAlign: 'center', color: UI.muted }}>Loading your directory…</div> : records.length === 0 ? (
        <div style={{ padding: '48px 22px', textAlign: 'center' }}>
          {total
            ? <div style={{ marginBottom: 12 }}><OrbitIcon name="searching" size={52} float fallback={<span style={{ color: 'var(--org-ink)', fontSize: 28 }}><Icon name="👥" /></span>} /></div>
            : <div style={{ marginBottom: 8 }}><Orbit mood="helpful" size={72} bob /></div>}
          <h3 style={{ margin: '0 0 8px', color: UI.text, fontSize: 18 }}>{total ? 'No matching records' : `Welcome to your ${terms.people} directory`}</h3>
          <p style={{ color: UI.muted, fontSize: 13, lineHeight: 1.6 }}>{total ? 'Try another name or clear your filters to see everyone.' : `Add your first ${terms.person} to keep their details together.`}</p>
          <button style={button} onClick={total ? onClear : onAdd}>{total ? 'Clear filters' : `Add ${terms.person}`}</button>
        </div>
      ) : <div>{records.map(person => {
        const name = `${person.first_name || ''} ${person.last_name || ''}`.trim()
        const personAge = age(person.date_of_birth) ?? (Number.isInteger(person.age_years) ? person.age_years : null)
        const att = latestAttByChild[person.id]
        const onSite = onSiteIds ? onSiteIds.has(person.id) : att?.status === 'signed_in'
        const alerts = medicalAlerts(person)
        const consentDue = consentIssue(person.id)
        return (
          <button key={person.id} aria-label={`Open ${name} profile`} onClick={() => onOpen(person.id)}
            style={{ display: 'grid', gridTemplateColumns: compact ? '1fr' : columns, gap: compact ? 12 : 16, width: '100%', padding: compact ? 16 : '18px 20px', border: 0, borderBottom: `1px solid ${UI.border}`, background: UI.surface, color: UI.text, cursor: 'pointer', font: 'inherit', textAlign: 'left', alignItems: 'center' }}
            onMouseEnter={e => { e.currentTarget.style.background = UI.accentSoft }} onMouseLeave={e => { e.currentTarget.style.background = UI.surface }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
              <Avatar name={name} photoUrl={person.photo_url} size={42} color={primary} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 14, fontWeight: 750, color: UI.text, overflowWrap: 'anywhere' }}>{name}</div>
                <div style={{ fontSize: 11.5, color: UI.muted, marginTop: 5, lineHeight: 1.4 }}>{personAge != null ? `Age ${personAge}` : 'Age not recorded'}{person.school ? ` · ${person.school}` : ''}</div>
              </div>
              {compact && <span style={{ color: 'var(--org-ink)', fontSize: 18 }} aria-hidden="true">↗</span>}
            </div>
            <div style={{ fontSize: 12, color: UI.muted }}>{compact && <span style={{ fontWeight: 700 }}>{terms.Group}: </span>}{groupLabel(person.group_name) || 'Unassigned'}</div>
            <div style={{ minWidth: 0, color: UI.muted, fontSize: 12, overflowWrap: 'anywhere' }}>
              <div style={{ color: UI.text, fontWeight: 600 }}>{person.parent_name || 'No family contact'}</div>
              <div style={{ marginTop: 5 }}>{person.parent_phone || person.parent_email || 'Contact details missing'}</div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
              {personAge != null && personAge >= 18 && <Chip tone="green">Adult participant (18+)</Chip>}
              {alerts.map(alert => <Chip key={alert.label} tone={alert.label === 'Allergy' ? 'amber' : 'red'}>{alert.label}</Chip>)}
              {person.has_behaviour_plan && <Chip tone="amber">Support plan</Chip>}
              {person.collection_restricted && <Chip tone="red">Collection restriction</Chip>}
              {person.profile_incomplete && <Chip tone="amber">Profile incomplete</Chip>}
              {consentDue && <Chip tone="amber">Check consents</Chip>}
              {!(personAge != null && personAge >= 18) && !alerts.length && !person.has_behaviour_plan && !person.collection_restricted && !person.profile_incomplete && !consentDue && <span style={{ fontSize: 12, color: UI.muted }}>No flags recorded</span>}
            </div>
            <div style={{ fontSize: 11.5, color: UI.muted, lineHeight: 1.5 }}>{onSite ? <Chip tone="green">● On site</Chip> : <>{compact && 'Last activity: '}{activityDate(att)}</>}</div>
            {!compact && <span style={{ color: 'var(--org-ink)', fontSize: 18 }} aria-hidden="true">↗</span>}
          </button>
        )
      })}</div>}
    </section>
  )
}

export function PeopleProfileDrawer({ name, onClose, children, heading = 'Profile & support' }) {
  const mobile = useIsMobile()
  const dialog = useRef(null)
  const close = useRef(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const previousFocus = document.activeElement
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    close.current?.focus()
    const onKey = event => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseRef.current(); return }
      if (event.key !== 'Tab') return
      const items = Array.from(dialog.current.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]')).filter(el => el.getClientRects().length)
      const first = items[0], last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [])
  return createPortal(
    <div onClick={event => { if (event.target === event.currentTarget) onClose() }} style={{ position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(15,23,42,.4)', display: 'flex', justifyContent: 'flex-end' }}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-label={`${name} profile`} style={{ width: mobile ? '100%' : 'min(860px, 90vw)', height: '100%', background: UI.soft, boxShadow: '-12px 0 48px rgba(15,23,42,.12)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '12px 20px', borderBottom: `1px solid ${UI.border}`, background: UI.surface, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: UI.text }}>{heading}</span>
          <button ref={close} style={button} onClick={onClose} aria-label="Close profile">Close <span aria-hidden="true">×</span></button>
        </div>
        <div style={{ padding: mobile ? 12 : 20, overflowY: 'auto', overscrollBehavior: 'contain', flex: 1 }}>{children}</div>
      </section>
    </div>, document.body,
  )
}
