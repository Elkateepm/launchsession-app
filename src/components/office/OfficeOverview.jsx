import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useIsDarkTheme } from '../../hooks/useIsDarkTheme'
import { getOfficeBranding } from './officeBranding'
import Icon from '../../lib/icons'
import { orgBrand, heroButtons } from '../shared/OrgPageHero'
import { rgba } from '../../lib/brandColors'
import OfficeIllustration from './OfficeIllustration'
import { useHrAttention } from '../../lib/hrAccess'
import { buildNeeds, monthTiles, recentActivity, relative } from './officeHub'

const COPY = {
  forms:            'Create forms and keep track of the replies.',
  newsletter:       'Keep families and your team in the loop.',
  hr:               'Look after your team, training and leave.',
  payments:         'Keep fees, invoices and payments organised.',
  resource_booking: 'Find a space, book equipment and plan ahead.',
  templates:        'Save time with ready-to-use emails and registers.',
  policies:         'Read your policies and procedures.',
  parent_portal:    'A closer connection with the families you support.',
}

const GROUPS = [
  { title: 'Connect & communicate', keys: ['forms', 'newsletter', 'templates', 'parent_portal'] },
  { title: 'People & planning', keys: ['hr', 'payments', 'resource_booking', 'policies'] },
]

const panel = {
  background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 'calc(var(--radius) + 4px)',
  boxShadow: '0 2px 5px rgba(15,23,42,.035)', overflow: 'hidden', minWidth: 0,
}
const row = {
  width: '100%', display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, minHeight: 48,
  textAlign: 'left', fontFamily: 'inherit', border: 0, color: 'var(--text)', outlineOffset: -3,
}
const textBlock = { flex: 1, minWidth: 0, overflowWrap: 'anywhere', lineHeight: 1.4 }
const caption = { display: 'block', fontSize: 12.5, fontWeight: 500, color: 'var(--text3)', marginTop: 3 }

const startOfMonthISO = () => {
  // Europe/London, not UTC: between midnight and 1am BST a UTC month boundary
  // is still in last month and the figure would be wrong for an hour.
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date()).map(p => [p.type, p.value])
  )
  return `${parts.year}-${parts.month}-01T00:00:00Z`
}

/**
 * One count per card. Each is independent and allowed to fail: a card with no
 * number is a smaller problem than a screen that will not render because one
 * table was unreachable.
 */
async function loadCounts(orgId, tabs) {
  const want = new Set(tabs.map(t => t.tab))
  const out = {}

  const count = async (key, build) => {
    if (!want.has(key)) return
    try {
      const { count: n, error } = await build()
      if (!error && typeof n === 'number') out[key] = n
    } catch (e) { /* leave the card numberless */ }
  }

  await Promise.all([
    count('forms', () => supabase.from('org_forms')
      .select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('is_active', true)),
    count('newsletter', () => supabase.from('newsletters')
      .select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('status', 'draft')),
    count('payments', () => supabase.from('payment_transactions')
      .select('id', { count: 'exact', head: true }).eq('org_id', orgId).gte('created_at', startOfMonthISO())),
    count('resource_booking', () => supabase.from('resource_bookings')
      .select('id', { count: 'exact', head: true }).eq('org_id', orgId)
      .gte('start_time', new Date().toISOString()).neq('status', 'cancelled')),
    count('policies', () => supabase.from('org_policies')
      .select('id', { count: 'exact', head: true }).eq('org_id', orgId)),
    count('templates', () => supabase.from('templates')
      .select('id', { count: 'exact', head: true }).eq('org_id', orgId).eq('is_active', true)),
  ])

  return out
}

/**
 * The rows behind "Needs you", "This month" and "Recent". Same rules as the
 * counts: only tools this person can open are queried, and each query may
 * fail on its own, leaving its part of the page out rather than showing 0.
 */
async function loadHub(orgId, tabs) {
  const want = new Set(tabs)
  const monthStart = startOfMonthISO()
  const now = new Date()
  const d = {}
  const get = async (key, tab, build, pick = r => r.data) => {
    if (!want.has(tab)) return
    try {
      const r = await build()
      if (!r.error) d[key] = pick(r)
      else d.incomplete = true
    } catch (e) { d.incomplete = true }
  }
  await Promise.all([
    get('forms', 'forms', () => supabase.from('org_forms').select('id, name, closing_date').eq('org_id', orgId).eq('is_active', true)),
    get('repliesThisMonth', 'forms', () => supabase.from('form_submissions').select('id', { count: 'exact', head: true }).eq('org_id', orgId).gte('created_at', monthStart), r => r.count),
    get('recentReplies', 'forms', () => supabase.from('form_submissions').select('id, created_at, submitted_name, org_forms(name)').eq('org_id', orgId).order('created_at', { ascending: false }).limit(5)),
    get('newsletters', 'newsletter', () => supabase.from('newsletters').select('id, subject, status, sent_at, sent_count, created_at').eq('org_id', orgId).order('created_at', { ascending: false }).limit(30)),
    get('charges', 'payments', () => supabase.from('payment_charge_balances').select('id, due_date, remaining, computed_status').eq('org_id', orgId).in('computed_status', ['unpaid', 'part_paid'])),
    get('transactions', 'payments', () => supabase.from('payment_transactions').select('id, amount, payment_date, created_at').eq('org_id', orgId).gte('created_at', monthStart).order('created_at', { ascending: false }).limit(200)),
    get('bookings', 'resource_booking', () => supabase.from('resource_bookings').select('id, resource_id, start_time, status').eq('org_id', orgId).gte('start_time', new Date(now.getTime() - 86400000).toISOString()).order('start_time').limit(200)),
    get('recentBookings', 'resource_booking', () => supabase.from('resource_bookings').select('id, resource_id, created_at').eq('org_id', orgId).order('created_at', { ascending: false }).limit(5)),
    get('checkouts', 'resource_booking', () => supabase.from('resource_checkouts').select('id, expected_return_at, returned_at').eq('org_id', orgId).is('returned_at', null)),
    get('resources', 'resource_booking', () => supabase.from('resources').select('id, name').eq('org_id', orgId)),
  ])
  return d
}

const TONE = {
  urgent: { ink: 'var(--danger-text)', bg: 'var(--danger-bg)', label: 'Now' },
  soon: { ink: 'var(--warn-text)', bg: 'var(--warn-bg)', label: 'This week' },
  later: { ink: 'var(--text3)', bg: 'var(--surface3)', label: 'When you can' },
}

// Each tool keeps its colour across shortcuts, totals and the activity feed.
// Urgency is shown separately so the meaning of an icon never changes.
const ICON_TONES = {
  forms: 'info', newsletter: 'violet', payments: 'ok', resources: 'warn',
  hr: 'office-secondary', policies: 'office', templates: 'office-secondary', parents: 'office',
}

function ToolIcon({ name, size = 38 }) {
  const tone = ICON_TONES[name] || 'office'
  const fill = tone.startsWith('office') ? 'tint' : 'bg'
  const ink = tone.startsWith('office') ? 'ink' : 'text'
  return (
    <span aria-hidden="true" style={{
      display: 'grid', placeItems: 'center', flexShrink: 0, width: size, height: size,
      borderRadius: size * .29, background: `var(--${tone}-${fill})`, color: `var(--${tone}-${ink})`,
    }}>
      <Icon name={name} size={Math.round(size / 2)} strokeWidth={1.9} />
    </span>
  )
}

function SectionTitle({ id, title, hint }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 11, flexWrap: 'wrap' }}>
      <h2 id={id} style={{ margin: 0, font: '800 18px/1.35 var(--font-display)', letterSpacing: '-.4px', color: 'var(--text)' }}>{title}</h2>
      {hint && <span style={{ fontSize: 12, fontWeight: 550, color: 'var(--text3)' }}>{hint}</span>}
    </div>
  )
}

// The sentence under each number. Singular/plural handled here rather than in
// the card, so the card stays a layout and nothing else.
export function statFor(key, counts, newResponses) {
  const n = counts[key]
  switch (key) {
    case 'forms':
      if (newResponses > 0) return { text: `${newResponses} new response${newResponses === 1 ? '' : 's'}`, urgent: true }
      if (n == null) return null
      return { text: n === 0 ? 'No live forms' : `${n} live form${n === 1 ? '' : 's'}` }
    case 'newsletter':
      if (n == null) return null
      return { text: n === 0 ? 'Nothing in draft' : `${n} draft${n === 1 ? '' : 's'}` }
    case 'payments':
      if (n == null) return null
      return { text: n === 0 ? 'Nothing this month' : `${n} this month` }
    case 'resource_booking':
      if (n == null) return null
      return { text: n === 0 ? 'Nothing booked' : `${n} upcoming` }
    case 'templates':
      if (n == null) return null
      return { text: n === 0 ? 'None yet' : `${n} ready to use` }
    case 'policies':
      if (n == null) return null
      return n === 0 ? { text: 'Add your safeguarding policy', urgent: true } : { text: `${n} polic${n === 1 ? 'y' : 'ies'}` }
    case 'parent_portal':
      return { text: 'Coming soon', muted: true }
    default:
      return null
  }
}

export default function OfficeOverview(props) {
  // The shared HR hook holds its own counts. Drop its state as soon as the
  // organisation or role changes, before any new queries can resolve.
  return <OfficeWorkspace key={`${props.org?.id}-${props.userRole}`} {...props} />
}

function OfficeWorkspace({ org, tabs, onSelect, newResponses = 0, unread = [], userRole }) {
  const isMobile = useIsMobile()
  const isCompact = useIsMobile(1140)
  const dark = useIsDarkTheme()
  const brand = getOfficeBranding(org, dark)
  const [snapshot, setSnapshot] = useState(null)
  const orgId = org?.id
  const tabKeys = JSON.stringify(tabs.map(t => t.tab))
  // A permission change can replace a tab without changing the number of tabs.
  const loaded = !!orgId && snapshot?.orgId === orgId && snapshot?.tabKeys === tabKeys
  const counts = loaded ? snapshot.counts : {}
  const [hubSnap, setHubSnap] = useState(null)
  const hubLoaded = !!orgId && hubSnap?.orgId === orgId && hubSnap?.tabKeys === tabKeys
  const hub = hubLoaded ? hubSnap.data : {}
  const canOpen = key => tabs.some(t => t.tab === key)
  const hr = useHrAttention(canOpen('hr') ? orgId : null, userRole)

  useEffect(() => {
    let cancelled = false
    if (!orgId) return undefined
    loadCounts(orgId, JSON.parse(tabKeys).map(tab => ({ tab }))).then(result => {
      if (!cancelled) setSnapshot({ orgId, tabKeys, counts: result })
    })
    loadHub(orgId, JSON.parse(tabKeys)).then(data => {
      if (!cancelled) setHubSnap({ orgId, tabKeys, data })
    })
    return () => { cancelled = true }
  }, [orgId, tabKeys])

  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
  // Unread replies come from the dashboard (the bell uses the same list), so
  // they show before the rest of the hub has loaded.
  const needs = buildNeeds({ ...hub, unread: unread.length ? unread : Array.from({ length: newResponses }, () => ({ created_at: new Date().toISOString() })), hr: hr.canView ? hr : null }, { tabs, today })
  const tiles = hubLoaded ? monthTiles(hub, { tabs, monthStart: startOfMonthISO(), today }) : []
  const resourceNames = Object.fromEntries((hub.resources || []).map(r => [r.id, r.name]))
  const recent = hubLoaded ? recentActivity(hub, { tabs, resourceNames }) : []
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: 'long', year: 'numeric' }).format(new Date())
  const shortcuts = [
    canOpen('newsletter') && { tab: 'newsletter', label: 'Write a newsletter', icon: 'newsletter' },
    canOpen('forms') && { tab: 'forms', label: 'Forms', icon: 'forms' },
    canOpen('payments') && { tab: 'payments', label: 'Payments', icon: 'payments' },
    canOpen('resource_booking') && { tab: 'resource_booking', label: 'Book something', icon: 'resources' },
  ].filter(Boolean).slice(0, 3)

  const showSummary = ['forms', 'newsletter', 'payments', 'resource_booking'].some(canOpen)
  const gap = isMobile ? 20 : 24
  const stack = { display: 'grid', alignContent: 'start', minWidth: 0, gap }
  const summary = showSummary && <MonthlySummary wide={isCompact && !isMobile} month={month} tiles={tiles} loaded={hubLoaded} onSelect={onSelect} />

  return (
    <div className="ls-office-overview" style={{ ...brand.style, width: '100%', maxWidth: 1550, margin: '0 auto', flexShrink: 0, padding: isMobile ? '12px 12px 24px' : '20px 24px 32px' }}>
      <style>{`
        .ls-office-row { background: transparent }
        .ls-office-row + .ls-office-row { border-top: 1px solid var(--border-soft) !important }
        .ls-office-overview button:focus-visible { outline: 3px solid var(--office-ink) }
        .ls-office-overview .ls-office-shortcut:focus-visible { outline-color: white }
        @media (max-width: 365px) {
          .ls-office-shortcut { flex-direction: column; padding-block: 7px !important }
        }
        @media (hover: hover) {
          .ls-office-row:hover { background: var(--surface-hover) }
          .ls-office-stat:hover { border-color: var(--office-border) !important }
        }
        @media (prefers-reduced-motion: no-preference) {
          .ls-office-overview section { animation: ls-fade-up .34s cubic-bezier(.22,1,.36,1) backwards }
          .ls-office-overview button { transition: transform .18s, background-color .16s, border-color .16s, box-shadow .18s }
          .ls-office-row .ls-office-arrow { transition: transform .18s }
          .ls-office-overview button:active { transform: scale(.985) }
        }
        @media (hover: hover) and (prefers-reduced-motion: no-preference) {
          .ls-office-row:hover .ls-office-arrow { transform: translateX(3px) }
          .ls-office-shortcut:hover, .ls-office-stat:hover { transform: translateY(-2px); box-shadow: 0 6px 14px #0f172a12 }
        }
        @media (prefers-reduced-motion: reduce) { .ls-office-overview button { transition: none } }
      `}</style>
      <OfficeBanner name={org?.name || brand.name} brand={brand} today={today} shortcuts={shortcuts} onSelect={onSelect} mobile={isMobile} />
      <div style={{ display: 'grid', gridTemplateColumns: isCompact || !showSummary ? 'minmax(0, 1fr)' : 'minmax(0, 1.52fr) minmax(345px, 1fr)', gap, marginTop: gap }}>
        <div style={stack}>
          <NeedsList needs={needs} loaded={hubLoaded} incomplete={hub.incomplete} onSelect={onSelect} compact={isMobile} />
          {isCompact && summary}
          <ToolDirectory tabs={tabs} counts={counts} newResponses={newResponses} onSelect={onSelect} />
        </div>
        {showSummary && (!isCompact || recent.length > 0) && <div style={stack}>
          {!isCompact && summary}
          {recent.length > 0 && <RecentActivity recent={recent} onSelect={onSelect} />}
        </div>}
      </div>
    </div>
  )
}

function OfficeBanner({ name, brand, today, shortcuts, onSelect, mobile }) {
  const palette = orgBrand({ primary_color: brand.primary, secondary_color: brand.secondary, accent_color: brand.accent })
  const buttons = heroButtons(palette, {
    minHeight: 44, padding: mobile ? '0 7px' : '0 15px', borderRadius: 10, border: '1px solid transparent',
    fontSize: mobile ? 12 : 13.5, fontWeight: 700, fontFamily: 'inherit', display: 'inline-flex',
    alignItems: 'center', justifyContent: 'center', gap: 7, whiteSpace: 'nowrap', outlineOffset: 3,
  })

  return (
    <section aria-label={`${name} Office`} style={{
      position: 'relative', overflow: 'hidden', borderRadius: 'calc(var(--radius) + 8px)',
      padding: mobile ? '18px 14px 14px' : '24px 28px', color: '#fff',
      background: `radial-gradient(ellipse 45% 170% at 81% 100%, ${rgba(brand.secondary, .52)}, transparent), ${palette.hero}`,
      boxShadow: `0 12px 30px -22px ${rgba(brand.primary, .65)}`,
    }}>
      <div aria-hidden="true" style={{
        position: 'absolute', inset: '0 0 0 42%', pointerEvents: 'none',
        background: 'radial-gradient(#ffffff40 1px, transparent 1.3px) 0 0 / 17px 17px',
        maskImage: 'linear-gradient(90deg, transparent, #000 75%)',
      }} />
      <div style={{ position: 'absolute', pointerEvents: 'none', right: mobile ? 0 : '3%', top: mobile ? 3 : 0, width: mobile ? '43%' : '42%', height: mobile ? 78 : '100%' }}>
        <OfficeIllustration today={today} brand={brand} />
      </div>
      <div style={{ position: 'relative', width: mobile ? '66%' : '54%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: mobile ? 10 : 11, fontWeight: 750, letterSpacing: '1.4px', textTransform: 'uppercase', color: '#ffffffe6', overflowWrap: 'anywhere' }}>
          <span aria-hidden="true" style={{ width: 19, height: 3, borderRadius: 2, flexShrink: 0, background: brand.accentInk }} />
          <span title={name} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{name}</span>
        </div>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: mobile ? 'clamp(21px, 5.7vw, 28px)' : 34, fontWeight: 800, letterSpacing: '-.035em', lineHeight: 1.15, margin: '6px 0 0' }}>Office overview</h1>
      </div>
      {shortcuts.length > 0 && (
        <nav aria-label="Office shortcuts" style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: mobile ? 6 : 9, marginTop: mobile ? 18 : 20, maxWidth: mobile ? '100%' : '60%' }}>
          {shortcuts.map((sc, index) => (
            <button key={sc.tab} type="button" className="ls-office-shortcut" aria-label={sc.label} onClick={() => onSelect(sc.tab)}
              style={{ ...(index === 0 ? buttons.main : buttons.quiet), flex: mobile ? '1 0 auto' : undefined }}>
              <Icon name={sc.icon} size={16} />{mobile && sc.tab === 'newsletter' ? 'Newsletter' : sc.label}
            </button>
          ))}
        </nav>
      )}
    </section>
  )
}

function NeedsList({ needs, loaded, incomplete, onSelect, compact }) {
  const priority = needs.filter(n => n.tone !== 'later').length
  const toolCount = new Set(needs.map(n => n.tab)).size
  const hint = priority ? `${priority} to do this week` : toolCount ? `${toolCount} ${toolCount === 1 ? 'tool' : 'tools'} to review` : null
  const clear = loaded && !incomplete
  return (
    <section aria-labelledby="office-needs" style={{ minWidth: 0, animationDelay: '50ms' }}>
      <SectionTitle id="office-needs" title="Needs you" hint={hint} />
      <div style={panel}>
        {!needs.length && (
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 18 }}>
            <span style={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: 12, background: clear ? 'var(--ok-bg)' : 'var(--office-tint)', color: clear ? 'var(--ok-text)' : 'var(--office-ink)' }}>
              <Icon name={clear ? 'check' : incomplete ? 'risk' : 'clock'} size={20} />
            </span>
            <span style={{ ...textBlock, fontSize: 14, fontWeight: 700 }}>{incomplete ? 'Some tools couldn’t be checked.' : clear ? 'Nothing waiting on you.' : 'Checking your tools…'}</span>
          </div>
        )}
        {needs.map(n => {
          const tone = TONE[n.tone]
          return (
            <button key={n.key} className="ls-office-row" type="button" onClick={() => onSelect(n.tab)}
              aria-label={`${n.title}. ${n.action}`} aria-describedby={`office-detail-${n.key}`}
              style={{ ...row, padding: compact ? '14px 12px' : '17px 18px' }}>
              <ToolIcon name={n.icon} size={compact ? 36 : 42} />
              <span style={textBlock}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px 9px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 14.5, fontWeight: 750 }}>{n.title}</span>
                  <span style={{ fontSize: 11, fontWeight: 650, color: tone.ink, background: tone.bg, borderRadius: 6, padding: '2px 7px' }}>{tone.label}</span>
                </span>
                <span id={`office-detail-${n.key}`} style={caption}>{n.detail}</span>
              </span>
              <span style={{ display: 'inline-flex', gap: 7, alignItems: 'center', fontSize: 12.5, fontWeight: 700, color: 'var(--office-ink)', whiteSpace: 'nowrap' }}>
                {!compact && n.action}<Icon name="→" className="ls-office-arrow" size={17} />
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function MonthlySummary({ month, tiles, loaded, onSelect, wide }) {
  const columns = wide ? tiles.length : Math.min(2, tiles.length)
  return (
    <section aria-labelledby="office-month" style={{ minWidth: 0, animationDelay: '80ms' }}>
      <SectionTitle id="office-month" title="This month" hint={month} />
      {tiles.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: 10 }}>
          {tiles.map((tile, i) => (
            <button key={tile.key} type="button" className="ls-office-stat" onClick={() => onSelect(tile.tab)}
              style={{ ...panel, display: 'flex', flexDirection: 'column', gridColumn: !wide && i === 2 && tiles.length === 3 ? '1 / -1' : undefined, padding: '13px 14px', textAlign: 'left', color: 'var(--text)', fontFamily: 'inherit', outlineOffset: 2 }}>
              <span style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap' }}>
                <ToolIcon name={tile.icon} size={32} />
                <span style={{ fontSize: tile.value.length > 8 ? 17 : tile.value.length > 5 ? 20 : 24, fontWeight: 800, fontVariantNumeric: 'tabular-nums', letterSpacing: '-.04em', overflowWrap: 'anywhere' }}>{tile.value}</span>
                {tile.value.length <= 4 && <Icon name="↗" size={15} style={{ color: 'var(--text3)', marginLeft: 'auto' }} />}
              </span>
              <span style={{ ...caption, marginTop: 9, fontWeight: 600 }}>{tile.label}</span>
              {tile.hint && <span style={{ ...caption, fontSize: 11.5 }}>{tile.hint}</span>}
            </button>
          ))}
        </div>
      ) : (
        <div role="status" style={{ ...panel, padding: 18, fontSize: 13, color: 'var(--text3)' }}>
          {loaded ? 'Monthly figures are unavailable.' : 'Adding up this month…'}
        </div>
      )}
    </section>
  )
}

function ToolDirectory({ tabs, counts, newResponses, onSelect }) {
  const groups = GROUPS.map(group => ({ ...group, items: tabs.filter(t => group.keys.includes(t.tab)) })).filter(group => group.items.length)
  const otherTabs = tabs.filter(t => !GROUPS.some(group => group.keys.includes(t.tab)))
  if (otherTabs.length) groups.push({ title: 'More tools', items: otherTabs })

  return (
    <section aria-labelledby="office-tools" style={{ minWidth: 0, animationDelay: '110ms' }}>
      <SectionTitle id="office-tools" title="Your tools" />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 232px), 1fr))', gap: 12, alignItems: 'start' }}>
        {groups.map(group => (
          <div role="group" aria-label={group.title} key={group.title} style={panel}>
            <h3 style={{ margin: 0, padding: '13px 16px', fontSize: 12.5, fontWeight: 700, background: 'var(--surface2)', color: 'var(--text2)', borderBottom: '1px solid var(--border-soft)' }}>{group.title}</h3>
            {group.items.map(t => {
              const stat = statFor(t.tab, counts, newResponses)
              return (
                <button key={t.tab} type="button" className="ls-office-row" title={COPY[t.tab]} onClick={() => onSelect(t.tab)} style={{ ...row, padding: '14px 15px' }}>
                  <ToolIcon name={t.icon} />
                  <span style={textBlock}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 700 }}>{t.label}</span>
                    <span style={{ ...caption, fontSize: 12, color: stat?.urgent ? 'var(--danger-text)' : 'var(--text3)' }}>
                      {stat?.urgent && <Icon name="bell" size={12} style={{ marginRight: 4 }} />}
                      {stat?.text || (t.tab === 'hr' ? 'Team, training and leave' : COPY[t.tab])}
                    </span>
                  </span>
                  <Icon name="chevron" className="ls-office-arrow" size={16} style={{ color: 'var(--text3)' }} />
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}

function RecentActivity({ recent, onSelect }) {
  return (
    <section aria-labelledby="office-recent" style={{ minWidth: 0, animationDelay: '140ms' }}>
      <SectionTitle id="office-recent" title="Recent activity" />
      <div style={panel}>
        {recent.map((item, i) => (
          <button key={`${item.tab}-${item.at}-${i}`} type="button" className="ls-office-row" onClick={() => onSelect(item.tab)}
            style={{ ...row, padding: '11px 14px', gap: 10 }}>
            <ToolIcon name={item.icon} size={30} />
            <span style={{ ...textBlock, fontSize: 12.5, fontWeight: 600 }}>{item.text}</span>
            <time dateTime={item.at} style={{ fontSize: 11.5, color: 'var(--text3)', whiteSpace: 'nowrap' }}>{relative(item.at)}</time>
          </button>
        ))}
      </div>
    </section>
  )
}
