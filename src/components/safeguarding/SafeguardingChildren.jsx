import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowUpDown, Check, ChevronDown, ChevronRight, Eye, HeartPulse, LayoutGrid, List,
  MessageCirclePlus, Search, SearchX, ShieldAlert, ShieldPlus, UsersRound, X,
} from 'lucide-react'
import { useTerms } from '../../context/OrgContext'
import SignedImg from '../shared/SignedImg'
import { ageFrom, childFlags, formatDay, fullName, moodOf, relativeDay } from './sgModel'
import { signalChips } from './SafeguardingOverview'

const filters = {
  all: { label: 'Everyone', Icon: UsersRound, tone: 'info', match: () => true },
  watch: { label: 'Keep an eye on', Icon: Eye, tone: 'warn', match: s => s?.score > 0,
    hint: 'Open concerns or cases, recent injuries, or recent worried or upset check-ins' },
  open: { label: 'Open concern or case', Icon: ShieldAlert, tone: 'danger', match: s => s?.openConcerns || s?.openCases },
  low: { label: 'Recent low mood', Icon: HeartPulse, tone: 'violet', match: s => s?.lowMoods,
    hint: 'A worried or upset check-in in the last 14 days' },
}

const wine = '#911537'
const accent = 'color-mix(in srgb, var(--danger-text) 55%, var(--text))'
const border = '1px solid var(--border)'
const panel = { background: 'var(--surface)', border, borderRadius: 17, boxShadow: '0 3px 12px rgba(15,23,42,.035)' }
const centre = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7 }
const control = { minWidth: 0, minHeight: 44, border, borderRadius: 10, fontFamily: 'inherit', fontSize: 14, background: 'var(--surface)', color: 'var(--text)' }
const button = { ...control, ...centre, cursor: 'pointer', fontWeight: 750, fontSize: 13, padding: '0 12px' }
const columns = { display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1.2fr) minmax(133px, .75fr) 324px', gap: 16, alignItems: 'center', padding: '13px 18px' }
const muted = { color: 'var(--text3)', fontSize: 13 }
const norm = value => (value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const compare = new Intl.Collator('en-GB', { sensitivity: 'base', numeric: true }).compare

function FilterTiles({ counts, filter, onChange, small, loading }) {
  return (
    <div role="group" aria-label="Filter safeguarding files" style={{ display: 'grid', gridTemplateColumns: `repeat(${small ? 2 : 4}, minmax(0, 1fr))`, gap: small ? 8 : 12 }}>
      {Object.entries(filters).map(([key, { label, Icon, tone, hint }]) => {
        const active = key === filter
        const size = small ? 32 : 46
        return (
          <button key={key} type="button" className="ls-stat" aria-pressed={active} title={hint} onClick={() => onChange(key)}
            style={{ ...panel, position: 'relative', display: 'flex', alignItems: 'center', gap: small ? 9 : 14, textAlign: 'left',
              padding: small ? '11px 10px' : '17px 18px', color: active ? '#fff' : 'var(--text)', fontFamily: 'inherit',
              background: active ? 'linear-gradient(115deg, #a21440, #75102c)' : 'var(--surface)', borderColor: active ? wine : 'var(--border)',
              boxShadow: active ? '0 8px 20px -12px rgba(145,21,55,.7)' : panel.boxShadow }}>
            <span style={{ ...centre, width: size, height: size, flexShrink: 0, borderRadius: small ? 10 : 14,
              background: active ? '#ffffff22' : `var(--${tone}-bg)`, color: active ? '#fff' : `var(--${tone}-text)` }}>
              <Icon size={small ? 18 : 23} aria-hidden="true" />
            </span>
            <span>
              <strong style={{ display: 'block', fontFamily: 'var(--font-display)', fontSize: small ? 21 : 27, fontWeight: 800, lineHeight: 1.1 }}>{loading ? '–' : counts[key]}</strong>
              <span style={{ display: 'block', marginTop: 4, fontWeight: 700, fontSize: small ? 12 : 13.5, color: active ? '#fff' : 'var(--text2)' }}>{label}</span>
            </span>
            {active && <Check size={16} aria-hidden="true" style={{ position: 'absolute', top: 10, right: 10 }} />}
          </button>
        )
      })}
    </div>
  )
}

function Select({ label, icon: Icon, value, setValue, children, small }) {
  const adornment = { position: 'absolute', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none', color: 'var(--text3)' }
  return (
    <div style={{ position: 'relative', minWidth: 0 }}>
      {!small && <Icon size={17} aria-hidden="true" style={{ ...adornment, left: 13 }} />}
      <select aria-label={label} value={value} onChange={e => setValue(e.target.value)}
        style={{ ...control, width: '100%', appearance: 'none', textOverflow: 'ellipsis', padding: small ? '0 28px 0 10px' : '0 34px 0 39px', fontWeight: 650, cursor: 'pointer' }}>
        {children}
      </select>
      <ChevronDown size={16} aria-hidden="true" style={{ ...adornment, right: 10 }} />
    </div>
  )
}

function Identity({ child, name, today, onOpen }) {
  const age = ageFrom(child.date_of_birth, today)
  const initials = [child.first_name, child.last_name].map(s => s?.trim()[0]).join('').toUpperCase()
  const detail = [age != null && `${age} ${age === 1 ? 'year' : 'years'} old`, child.group_name?.trim()].filter(Boolean).join(' · ')
  return (
    <button type="button" aria-label={`View ${name}’s file${detail ? ', ' + detail : ''}`} onClick={onOpen}
      style={{ ...button, justifyContent: 'flex-start', textAlign: 'left', gap: 12, border: 0, padding: 0, background: 'transparent' }}>
      <span aria-hidden="true" style={{ ...centre, position: 'relative', width: 44, height: 44, flexShrink: 0, borderRadius: '50%', overflow: 'hidden',
        background: 'var(--surface3)', color: 'var(--text2)', fontSize: 15, fontWeight: 800 }}>
        {initials || '?'}
        {child.photo_url && <SignedImg key={child.photo_url} bucket="gallery" src={child.photo_url} alt="" loading="lazy"
          onError={e => { e.currentTarget.hidden = true }} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />}
      </span>
      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
        <strong style={{ fontSize: 15, fontWeight: 800 }}>{name}</strong>
        {detail && <span style={{ ...muted, display: 'block', marginTop: 3, fontWeight: 500 }}>{detail}</span>}
      </span>
    </button>
  )
}

function Indicators({ child, signal, stacked }) {
  const chips = signalChips(signal)
  if (!chips.length && signal?.concernsEver) {
    const count = signal.concernsEver
    chips.push({ label: `${count} past concern${count === 1 ? '' : 's'}`, bg: 'var(--surface3)', fg: 'var(--text2)' })
  }
  // Never truncate the list of flags. Collection restrictions can come after several medical flags.
  for (const flag of childFlags(child)) {
    chips.push({ label: flag.label, bg: `var(--${flag.tone}-bg)`, fg: `var(--${flag.tone}-text)` })
  }
  if (!chips.length) return stacked ? null : <span style={muted}>—</span>
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
      {chips.map(c => <span key={c.label} style={{ background: c.bg, color: c.fg, fontSize: 12, fontWeight: 750, borderRadius: 8, padding: '4px 9px' }}>{c.label}</span>)}
    </div>
  )
}

function LatestCheck({ check, today, stacked }) {
  // The hub only loads recent records. A missing check here does not mean there has never been one.
  if (!check) return <span style={muted}>No check-in shown</span>
  const mood = moodOf(check.mood)
  const date = relativeDay(check.created_at, today).replace(/^on /, '')
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {mood && <span aria-hidden="true" style={{ fontSize: 21 }}>{mood.emoji}</span>}
      <span style={muted}>
        {stacked && 'Last check-in · '}
        <strong style={{ color: 'var(--text)', fontSize: 13.5 }}>{mood?.label || 'Check-in'}</strong>
        {stacked && ' · '}
        <span title={formatDay(check.created_at)} style={{ display: stacked ? 'inline' : 'block', marginTop: 2 }}>{date[0].toUpperCase() + date.slice(1)}</span>
      </span>
    </div>
  )
}

function FileEntry({ child, signal, today, stacked, compact, onOpenChild, onCheckIn, onReport }) {
  const name = fullName(child) || 'Unnamed'
  const open = () => onOpenChild(child.id)
  const stripe = signal?.openCases || signal?.openConcerns ? wine : signal?.score ? '#D99420' : null
  return (
    <article aria-label={name} style={{ ...(stacked
      ? { ...panel, display: 'flex', flexDirection: 'column', gap: 12, padding: 15 }
      : { ...columns, borderTop: border }), minWidth: 0, boxShadow: stripe ? `inset 4px 0 ${stripe}` : undefined }}>
      <Identity child={child} name={name} today={today} onOpen={open} />
      <Indicators child={child} signal={signal} stacked={stacked} />
      <LatestCheck check={signal?.lastCheck} today={today} stacked={stacked} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6, marginTop: stacked ? 'auto' : 0 }}>
        <button type="button" aria-label={`Report a concern for ${name}`} onClick={() => onReport({ child })}
          style={{ ...button, flex: stacked ? '1 0 auto' : undefined, borderColor: 'transparent', color: accent, padding: stacked ? '0 4px' : '0 8px' }}>
          {!compact && <ShieldPlus size={17} aria-hidden="true" />}Report
        </button>
        <button type="button" aria-label={`Check-in for ${name}`} onClick={() => onCheckIn(child)}
          style={{ ...button, flex: stacked ? '1 0 auto' : undefined, padding: stacked ? '0 5px' : '0 10px' }}>
          {!compact && <MessageCirclePlus size={16} aria-hidden="true" />}Check-in
        </button>
        <button type="button" aria-label={`Open file for ${name}`} onClick={open}
          style={{ ...button, flex: stacked ? '1 0 auto' : undefined, background: 'var(--danger-bg)', borderColor: 'transparent', color: accent, padding: stacked ? '0 6px' : '0 9px' }}>
          Open file{!stacked && <ChevronRight size={16} aria-hidden="true" />}
        </button>
      </div>
    </article>
  )
}

export default function SafeguardingChildren({ children, signals, loading, today, onOpenChild, onCheckIn, onReport, mobile }) {
  const terms = useTerms()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [group, setGroup] = useState('all')
  const [sort, setSort] = useState('attention')
  const [view, setView] = useState('list')
  const container = useRef(null)
  const [width, setWidth] = useState(mobile ? 390 : 1100)

  // The sidebar can open and close without the viewport changing width.
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(container.current)
    return () => observer.disconnect()
  }, [])
  const small = width < 740
  const canList = width >= 880
  const stacked = !canList || view === 'cards'
  const groups = [...new Set(children.map(ch => ch.group_name?.trim() || ''))].sort(compare)
  const words = norm(query).split(/\s+/)
  const matches = children.filter(ch => {
    if (group !== 'all' && group !== 'g:' + (ch.group_name?.trim() || '')) return false
    const text = norm(fullName(ch) + ' ' + (ch.group_name || ''))
    return words.every(word => text.includes(word))
  })
  const counts = Object.fromEntries(Object.entries(filters).map(([key, f]) => [key, matches.filter(ch => f.match(signals[ch.id])).length]))
  const list = matches.filter(ch => filters[filter].match(signals[ch.id])).sort((a, b) => {
    const left = signals[a.id], right = signals[b.id]
    const byName = () => compare(fullName(a), fullName(b))
    if (sort === 'surname') return compare(a.last_name || '', b.last_name || '') || byName()
    if (sort === 'latest') return (Date.parse(right?.lastCheck?.created_at) || 0) - (Date.parse(left?.lastCheck?.created_at) || 0) || byName()
    if (sort === 'name') return byName()
    return (right?.score || 0) - (left?.score || 0) || byName()
  })
  const filtered = !!query || group !== 'all' || filter !== 'all'
  const clear = () => { setQuery(''); setGroup('all'); setFilter('all') }

  return (
    <div ref={container} style={{ minWidth: 0 }}>
      <FilterTiles counts={counts} filter={filter} onChange={setFilter} small={small} loading={loading} />
      <section aria-label="Safeguarding files" style={{ ...panel, marginTop: small ? 12 : 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: small ? '10px 12px 6px' : '12px 18px 8px', flexWrap: 'wrap' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: small ? 16 : 19, fontFamily: 'var(--font-display)', fontWeight: 800, marginRight: 'auto', minHeight: 36 }}>
            Safeguarding files
            <span role="status" style={{ fontFamily: 'var(--font)', fontSize: 12, fontWeight: 750, color: 'var(--text2)', background: 'var(--surface3)', borderRadius: 20, padding: '4px 9px' }}>
              {loading ? '…' : filtered ? `${list.length} of ${children.length}` : list.length}
            </span>
          </h2>
          {filtered && <button type="button" onClick={clear} style={{ ...button, border: 0, color: accent, padding: '0 4px' }}><X size={15} aria-hidden="true" />Clear filters</button>}
          {canList && <div role="group" aria-label="Directory layout" style={{ ...centre, gap: 0, background: 'var(--surface3)', borderRadius: 12, padding: 3 }}>
            {[['list', List, 'List'], ['cards', LayoutGrid, 'Cards']].map(([key, Icon, label]) => (
              <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
                style={{ ...button, border: 0, background: view === key ? 'var(--surface)' : 'transparent', color: view === key ? accent : 'var(--text3)', boxShadow: view === key ? 'var(--shadow)' : 'none' }}>
                <Icon size={17} aria-hidden="true" />{label}
              </button>
            ))}
          </div>}
        </div>
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: small ? 'repeat(2, minmax(0,1fr))' : 'minmax(0, 1fr) minmax(165px, 21%) minmax(198px, 21%)', padding: small ? '0 12px 12px' : '0 18px 16px' }}>
          <div style={{ position: 'relative', gridColumn: small ? '1 / -1' : undefined }}>
            <Search size={19} aria-hidden="true" style={{ position: 'absolute', top: 13, left: 14, color: 'var(--text3)', pointerEvents: 'none' }} />
            <input type="search" aria-label="Search safeguarding files" autoComplete="off" placeholder={`Search by name or ${terms.group}`} value={query} onChange={e => setQuery(e.target.value)}
              style={{ ...control, width: '100%', padding: '0 12px 0 42px' }} />
          </div>
          <Select label={`Filter by ${terms.group}`} icon={UsersRound} small={small} value={group} setValue={setGroup}>
            <option value="all">All {terms.Groups.toLowerCase()}</option>
            {groups.map(g => <option key={g} value={'g:' + g}>{g || `No ${terms.group}`}</option>)}
          </Select>
          <Select label="Sort files" icon={ArrowUpDown} small={small} value={sort} setValue={setSort}>
            <option value="attention">{width < 340 ? 'Priority' : 'Attention first'}</option>
            <option value="name">First name A–Z</option>
            <option value="surname">Surname A–Z</option>
            <option value="latest">Latest check-in</option>
          </Select>
        </div>
        {loading ? <div style={{ padding: 32, textAlign: 'center' }}>Loading files…</div> : !list.length ? (
          <div style={{ padding: '30px 18px', textAlign: 'center', borderTop: border, color: 'var(--text3)' }}>
            <SearchX size={32} aria-hidden="true" />
            <h3 style={{ fontSize: 17, color: 'var(--text)', margin: '10px 0 6px' }}>{filtered ? 'No matching files' : 'No files to show'}</h3>
            {filtered && <p style={{ fontSize: 14 }}>Try a different name or clear the filters to see everyone.</p>}
          </div>
        ) : (
          <div style={stacked ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: 12, padding: small ? 8 : 16, borderRadius: '0 0 17px 17px', background: 'var(--surface2)' } : undefined}>
            {!stacked && <div style={{ ...columns, ...muted, paddingBlock: 10, borderTop: border, background: 'var(--surface2)', fontSize: 11.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.06em' }}>
              <span>Name</span><span>Safeguarding &amp; support</span><span>Last check-in</span><span style={{ textAlign: 'right' }}>Actions</span>
            </div>}
            {list.map(ch => <FileEntry key={ch.id} child={ch} signal={signals[ch.id]} today={today} stacked={stacked} compact={width < 340}
              onOpenChild={onOpenChild} onCheckIn={onCheckIn} onReport={onReport} />)}
          </div>
        )}
      </section>
    </div>
  )
}
