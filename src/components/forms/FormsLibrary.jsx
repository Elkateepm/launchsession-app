import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import OverlayPortal from '../shared/OverlayPortal'
import { QRCard } from '../shared/QRShareSheet'
import { relative } from '../office/officeHub'
import {
  GROUPS, SORTS, STATUS_LABEL, EMPTY_STATS, statusOf, groupOf, groupLabel, findLookalikes, lookalikeNote,
  replyStats, buildFormsNeeds, visibleForms, statusCounts,
} from './formsRules'
import FormPreviewSheet from './FormPreviewSheet'
import { replyWeeks } from './reviewRules'

// The forms library: one list for finding a form and doing the everyday jobs
// on it -- read who replied, share or send it, edit it, archive or copy it.
//
// It replaces two lists that had grown side by side (a "Workspace" library and
// a "Manage forms" table) and a row of seven unlabelled icon buttons. Every row
// now has the same three labelled buttons and a labelled "More"; the colour
// fill is kept for the one thing on a row that is waiting on someone (unread
// replies, an unfinished draft), so a glance down the list finds the work.

export const CARD = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }
export const BTN = {
  minHeight: 44, padding: '0 14px', borderRadius: 11, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text2, #334155)', fontSize: 13, fontWeight: 700,
  cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', gap: 7, whiteSpace: 'nowrap', boxSizing: 'border-box',
}
export const BTN_BRAND = { ...BTN, border: '1px solid transparent', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }

// One colour and picture per purpose, used everywhere a form appears, so a form
// is found by colour before it is read. Each holds white text at 4.5:1.
export const LOOK = {
  records: { color: '#BE185D', icon: '📋' }, registration: { color: '#2563EB', icon: 'addChild' },
  consent: { color: '#0369A1', icon: '✏️' }, safety: { color: '#DC2626', icon: 'safeguarding' },
  people: { color: '#B45309', icon: 'team' }, feedback: { color: '#7C3AED', icon: '💬' },
  trips: { color: '#0F766E', icon: '🚌' }, requests: { color: '#047857', icon: '🧾' },
  general: { color: '#475569', icon: 'forms' },
}
const STATUS_TONE = {
  active: { bg: 'var(--ok-bg)', color: 'var(--ok-text)' },
  draft: { bg: 'var(--warn-bg)', color: 'var(--warn-text)' },
  archived: { bg: 'var(--surface-hover)', color: 'var(--text3)' },
}
const NEED_LOOK = {
  unread: { color: '#2563EB', icon: '📬' }, review: { color: '#DC2626', icon: '⚠️' },
  closing: { color: '#B45309', icon: 'clock' }, drafts: { color: '#475569', icon: '✏️' }, same: { color: '#B45309', icon: 'templates' },
}

// A colour block with a white picture on it.
const Tile = ({ color, icon, size = 40 }) => (
  <span aria-hidden="true" style={{ width: size, height: size, borderRadius: size * 0.3, flexShrink: 0, background: color, color: '#fff', display: 'grid', placeItems: 'center', fontSize: size * 0.46 }}><Icon name={icon} /></span>
)

const shortDate = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' })
const todayLondon = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
export const formLink = (org, form) => `${window.location.origin}/forms/${org?.slug}/${form.id}`

// ─── what needs doing ────────────────────────────────────────────────

function NeedsStrip({ needs, onGo }) {
  if (!needs.length) return null
  return (
    <section aria-labelledby="forms-needs" style={{ marginBottom: 18 }}>
      <h2 id="forms-needs" style={{ margin: '0 2px 9px', fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>Needs you</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', gap: 10 }}>
        {needs.map((n, i) => {
          const look = NEED_LOOK[n.key.split(':')[0]] || NEED_LOOK.drafts
          return (
            <motion.div key={n.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.24 }}
              style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 13, borderRadius: 15, background: withAlpha(look.color, '1F') }}>
              <Tile {...look} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{n.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text2, var(--text3))', marginTop: 2, lineHeight: 1.45 }}>{n.detail}</div>
              </div>
              <button type="button" onClick={() => onGo(n.go)} style={{ ...(n.tone === 'brand' || n.tone === 'urgent' ? BTN_BRAND : BTN), flexShrink: 0 }}>{n.action}</button>
            </motion.div>
          )
        })}
      </div>
    </section>
  )
}

// A popover on a desktop; on a phone an action sheet, because a popover from
// the last row opens off the bottom of the screen and its items are too small
// to hit with a thumb.
function MoreMenu({ form, items, onClose, isMobile, anchorRef }) {
  const ref = useRef(null)
  // The parent re-renders while this is open; a fresh onClose each time must
  // not re-run the effect, or focus jumps back to the first item.
  const close = useRef(onClose)
  close.current = onClose
  // The last rows sit near the bottom of the scroller, where a menu opening
  // downwards is cut off by the window; those open upwards instead.
  const [up, setUp] = useState(false)
  useLayoutEffect(() => {
    if (isMobile || !ref.current) return
    if (ref.current.getBoundingClientRect().bottom > window.innerHeight - 8) setUp(true)
  }, [isMobile])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close.current() }
    // Measured against the button as well as the list: otherwise pressing
    // More to close the menu closes it on mousedown and reopens it on click.
    const onDown = e => {
      const inside = (anchorRef?.current || ref.current)
      if (inside && !inside.contains(e.target)) close.current()
    }
    document.addEventListener('keydown', onKey)
    if (!isMobile) document.addEventListener('mousedown', onDown)
    // Keyboard users land on the first item; on a phone that only paints a
    // focus ring nobody asked for.
    if (!isMobile) ref.current?.querySelector('[role="menuitem"]')?.focus()
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown) }
  }, [isMobile, anchorRef])

  const list = (
    <div ref={ref} role="menu" aria-label={`More for ${form.name}`} style={isMobile ? { display: 'grid' } : {
      position: 'absolute', ...(up ? { bottom: 'calc(100% + 6px)' } : { top: 'calc(100% + 6px)' }), right: 0, zIndex: 40, minWidth: 230,
      ...CARD, borderRadius: 13, boxShadow: '0 18px 40px -16px rgba(15,23,42,0.35)', overflow: 'hidden', padding: 4,
    }}>
      {items.map(it => (
        <button key={it.label} type="button" role="menuitem" onClick={() => { onClose(); it.run() }}
          style={{
            display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: isMobile ? 52 : 44,
            padding: '0 14px', border: 'none', borderRadius: 9, background: 'transparent', textAlign: 'left',
            fontSize: isMobile ? 15 : 13.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
            color: it.danger ? 'var(--danger-text)' : 'var(--text)',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-hover)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
          <span aria-hidden="true" style={{ width: 18, display: 'inline-flex', justifyContent: 'center', color: it.danger ? 'var(--danger-text)' : 'var(--text3)' }}><Icon name={it.icon} /></span>
          {it.label}
        </button>
      ))}
    </div>
  )
  if (!isMobile) return list
  return (
    <OverlayPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10700, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: 'flex-end' }}>
        <div onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--surface)', borderRadius: '22px 22px 0 0', padding: '14px 12px calc(14px + env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
          <div style={{ padding: '2px 14px 10px', fontSize: 13, fontWeight: 800, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{form.name}</div>
          {list}
          <button type="button" onClick={onClose} style={{ ...BTN, width: '100%', marginTop: 8, minHeight: 50, fontSize: 15 }}>Cancel</button>
        </div>
      </div>
    </OverlayPortal>
  )
}

// ─── Share ───────────────────────────────────────────────────────────

// The frame both sending sheets use: up from the bottom on a phone, a dialog
// on anything wider.
export function FormSheet({ title, subtitle, onClose, maxWidth = 460, children }) {
  const isMobile = useIsMobile()
  const ref = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') close.current() }
    document.addEventListener('keydown', onKey)
    ref.current?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <OverlayPortal>
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }} onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 10700, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }}>
        <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
          initial={{ y: isMobile ? 60 : 18 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
          style={{ outline: 'none', background: 'var(--surface)', width: '100%', maxWidth: isMobile ? '100%' : maxWidth, maxHeight: '92vh', overflowY: 'auto', boxSizing: 'border-box', borderRadius: isMobile ? '22px 22px 0 0' : 20, padding: `20px 20px ${isMobile ? 'calc(20px + env(safe-area-inset-bottom))' : '22px'}`, boxShadow: '0 30px 80px -20px rgba(15,23,42,0.45)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
            <div style={{ flex: 1, minWidth: 0, paddingTop: subtitle ? 0 : 9 }}>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>{title}</h2>
              {subtitle && <div style={{ fontSize: 13.5, color: 'var(--text3)', marginTop: 3, overflowWrap: 'anywhere' }}>{subtitle}</div>}
            </div>
            <button type="button" onClick={onClose} aria-label="Close" style={{ ...BTN, width: 44, padding: 0, border: 'none', background: 'var(--surface-hover)', fontSize: 18 }}><Icon name="✕" /></button>
          </div>
          {children}
        </motion.div>
      </motion.div>
    </OverlayPortal>
  )
}

// Link, email, QR code and preview in one place: they were three of the seven
// unlabelled icons on every row.
export function ShareSheet({ org, form, onClose, onEmail, onWhatsApp }) {
  const isMobile = useIsMobile()
  const [copied, setCopied] = useState(false)
  const [showQr, setShowQr] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const url = formLink(org, form)

  const copy = async () => {
    try { await navigator.clipboard.writeText(url) } catch (e) { window.prompt('Copy this link:', url) }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <FormSheet title="Share this form" subtitle={form.name} onClose={onClose}>
          <label htmlFor="share-form-link" style={{ display: 'block', fontSize: 12, fontWeight: 800, color: 'var(--text3)', marginBottom: 6 }}>Link to the form</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
            <input id="share-form-link" readOnly value={url} onFocus={e => e.target.select()}
              style={{ flex: 1, minWidth: 0, width: isMobile ? '100%' : undefined, minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface2, var(--bg))', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', boxSizing: 'border-box' }} />
            <button type="button" onClick={copy} style={{ ...BTN_BRAND, width: isMobile ? '100%' : 'auto' }}>
              <Icon name={copied ? '✓' : '🔗'} /> {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8, lineHeight: 1.5 }}>
            {form.visibility === 'private' ? 'Staff only: people sign in before they can fill it in.' : 'Anyone with the link can fill it in. No sign-in needed.'}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 16 }}>
            <button type="button" onClick={() => { onClose(); onEmail(form) }} style={{ ...BTN, padding: '0 8px' }}><Icon name="✉️" /> Email it</button>
            <button type="button" onClick={() => { onClose(); onWhatsApp(form) }} style={{ ...BTN, padding: '0 8px' }}><Icon name="💬" /> WhatsApp it</button>
            <button type="button" aria-expanded={showQr} onClick={() => setShowQr(v => !v)} style={{ ...BTN, padding: '0 8px' }}><Icon name="📱" /> {showQr ? 'Hide QR' : 'QR code'}</button>
            <button type="button" onClick={() => setPreviewing(true)} style={{ ...BTN, padding: '0 8px' }}><Icon name="👁" /> Preview</button>
          </div>
          {showQr && (
            <div style={{ marginTop: 18 }}>
              <QRCard icon={<Icon name="forms" />} title={form.name} subtitle="Scan to open the form" url={url} primary="var(--org-solid)" />
            </div>
          )}
          {previewing && <FormPreviewSheet url={url} title={form.name} onClose={() => setPreviewing(false)} />}
    </FormSheet>
  )
}

// Replies a week over the last eight, so a busy form shows at a glance.
function ReplySpark({ weeks, color }) {
  const max = Math.max(...weeks, 1)
  const total = weeks.reduce((a, b) => a + b, 0)
  return (
    <div style={{ float: 'right', marginLeft: 10, textAlign: 'right' }}>
      <div role="img" aria-label={`${total} ${total === 1 ? 'reply' : 'replies'} in the last 8 weeks`} style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 26 }}>
        {weeks.map((n, i) => (
          <motion.span key={i} initial={{ height: 2 }} animate={{ height: Math.max(2, (n / max) * 26) }} transition={{ duration: 0.5, delay: 0.2 + i * 0.03 }}
            style={{ width: 5, borderRadius: 2, background: n ? color : 'var(--surface-hover)' }} />
        ))}
      </div>
      <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text3)', marginTop: 2 }}>8 wks</div>
    </div>
  )
}

// ─── one form ────────────────────────────────────────────────────────

function FormCard({ form, index, stats, weeks, note, terms, isMobile, isAdmin, canView, updatedBy, menuOpen, onToggleMenu, onCloseMenu, menuItems, onReplies, onShare, onEdit }) {
  const moreRef = useRef(null)
  const status = statusOf(form)
  const statusTone = STATUS_TONE[status] || STATUS_TONE.draft
  const group = groupOf(form)
  const look = LOOK[group]
  const questions = (form.fields || []).length
  const live = status === 'active' && form.is_active !== false
  const meta = [
    groupLabel(group, terms),
    `${questions} question${questions === 1 ? '' : 's'}`,
    form.updated_at || form.created_at ? `Updated ${shortDate(form.updated_at || form.created_at)}${updatedBy ? ` by ${updatedBy.split(' ')[0]}` : ''}` : null,
    form.closing_date ? `Closes ${shortDate(form.closing_date)}` : null,
    form.visibility === 'private' ? 'Staff only' : null,
    isAdmin && form.submission_view_mode === 'custom' ? `Replies shared with ${(form.submission_viewer_ids || []).length}` : null,
  ].filter(Boolean)

  const repliesLabel = stats.total === 0 ? 'none yet' : `${stats.total} in all${stats.unread ? `, ${stats.unread} new` : ''}`
  // Solid colour means people can fill it in now. A draft is the same colour
  // washed out, and an archived form has none.
  const band = live ? { background: look.color, color: '#fff' }
    : status === 'archived' ? { background: 'var(--surface-hover)', color: 'var(--text2, var(--text))' }
      : { background: withAlpha(look.color, '24'), color: 'var(--text)' }
  const grow = { flex: '1 1 auto', padding: '0 9px' }
  const buttons = (
    <>
      {canView ? (
        <button type="button" onClick={onReplies} aria-label={`Replies to ${form.name}: ${repliesLabel}`} style={{ ...(stats.unread ? BTN_BRAND : BTN), width: isMobile ? '100%' : undefined, ...grow }}>
          <Icon name="📬" /> Replies
          {stats.unread > 0
            ? <span aria-hidden="true" style={{ fontSize: 11.5, fontWeight: 900, padding: '2px 7px', borderRadius: 99, background: 'var(--org-on-solid)', color: 'var(--org-solid)' }}>{stats.unread} new</span>
            : stats.total > 0 && <span aria-hidden="true" style={{ fontSize: 11.5, fontWeight: 800, padding: '2px 7px', borderRadius: 99, background: 'var(--surface-hover)', color: 'var(--text3)' }}>{stats.total}</span>}
        </button>
      ) : (
        <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, width: isMobile ? '100%' : undefined, ...grow }}><Icon name="🔒" /> Admins read replies</span>
      )}
      {live && <button type="button" onClick={onShare} style={{ ...BTN, width: isMobile ? '100%' : undefined, ...grow }}><Icon name="📡" /> Share</button>}
      {isAdmin && (
        <button type="button" onClick={onEdit} style={{ ...(status === 'draft' ? BTN_BRAND : BTN), width: isMobile ? '100%' : undefined, ...grow }}>
          <Icon name="✏️" /> {status === 'draft' ? 'Edit draft' : 'Edit'}
        </button>
      )}
      {menuItems.length > 0 && (
        <div ref={moreRef} style={{ position: 'relative', display: 'flex', flex: '1 1 auto' }}>
          <button type="button" onClick={onToggleMenu} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`More for ${form.name}`} style={{ ...BTN, ...grow }}>
            <Icon name="⋯" /> More
          </button>
          {menuOpen && <MoreMenu form={form} items={menuItems} onClose={onCloseMenu} isMobile={isMobile} anchorRef={moreRef} />}
        </div>
      )}
    </>
  )

  return (
    <motion.article aria-label={form.name} layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} whileHover={isMobile ? undefined : { y: -3 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.035, 0.25), layout: { duration: 0.28, delay: 0 } }}
      // Moving the card gives it its own layer, so an open menu has to be lifted over the next card.
      style={{ ...CARD, position: 'relative', zIndex: menuOpen ? 5 : undefined, display: 'flex', flexDirection: 'column' }}>
      <div style={{ ...band, display: 'flex', alignItems: 'center', gap: 11, padding: '13px 14px', borderRadius: '15px 15px 0 0' }}>
        <span aria-hidden="true" style={{ fontSize: 20, flexShrink: 0, display: 'inline-flex' }}><Icon name={look.icon} /></span>
        {/* Plain text, not a link: the card's labelled buttons are the way in. */}
        <h3 style={{ flex: 1, minWidth: 0, margin: 0, fontSize: 16, fontWeight: 800, lineHeight: 1.3, overflowWrap: 'anywhere' }}>{form.name}</h3>
        <span style={{ flexShrink: 0, fontSize: 11.5, fontWeight: 800, padding: '4px 10px', borderRadius: 99, whiteSpace: 'nowrap', ...(live ? { background: '#fff', color: look.color } : statusTone) }}>{STATUS_LABEL[status] || status}</span>
      </div>
      <div style={{ flex: 1, padding: '12px 14px 14px', display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1 }}>
          {canView && weeks && <ReplySpark weeks={weeks} color={look.color} />}
          {form.description && <div style={{ fontSize: 13.5, color: 'var(--text2, var(--text))', lineHeight: 1.5, marginBottom: 6, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{form.description}</div>}
          <div style={{ fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.55 }}>
            {meta.join(' · ')}
            {canView && stats.last && <> · Last reply {relative(stats.last)}</>}
            {canView && stats.review > 0 && <span style={{ color: 'var(--danger-text)', fontWeight: 800 }}> · {stats.review} to check</span>}
          </div>
          {note && (
            <div role="note" style={{ display: 'flex', gap: 7, alignItems: 'flex-start', marginTop: 9, fontSize: 12.5, fontWeight: 700, color: 'var(--warn-text)', background: 'var(--warn-bg)', borderRadius: 9, padding: '7px 10px' }}>
              <span aria-hidden="true" style={{ marginTop: 1 }}><Icon name="⚠️" /></span><span>{note}</span>
            </div>
          )}
        </div>
        <div style={isMobile ? { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 13 } : { display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 13 }}>{buttons}</div>
      </div>
    </motion.article>
  )
}

export default function FormsLibrary({
  org, forms, allForms = forms, submissions, staff = [], loading, isAdmin, canViewSubmissions,
  onCreate, onTemplates, onEdit, onReplies, onEmail, onWhatsApp, onSetStatus, onDuplicate, onDelete, onAccess,
}) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [group, setGroup] = useState('all')
  const [sort, setSort] = useState('updated')
  const [narrow, setNarrow] = useState(null) // { lookalike } | { closing: true }
  const [menuFor, setMenuFor] = useState(null)
  const [shareFor, setShareFor] = useState(null)
  const [previewFor, setPreviewFor] = useState(null)
  const today = todayLondon()

  const stats = useMemo(() => replyStats(submissions), [submissions])
  const weeks = useMemo(() => replyWeeks(submissions), [submissions])
  const lookalikes = useMemo(() => findLookalikes(forms), [forms])
  const groupOfForm = useMemo(() => {
    const m = {}
    lookalikes.forEach(g => g.forms.forEach(f => { m[f.id] = g }))
    return m
  }, [lookalikes])
  // Needs counts every reply, session feedback included; twins are only
  // looked for among the forms in this list.
  const needs = useMemo(() => buildFormsNeeds({ forms: allForms, submissions, canView: canViewSubmissions, isAdmin, today }), [allForms, submissions, canViewSubmissions, isAdmin, today])
  const counts = statusCounts(forms)
  const groupsPresent = GROUPS.filter(g => forms.some(f => groupOf(f) === g.key))
  // Forms of one kind sit together, so the colours run in blocks; archived ones
  // go last whatever their kind.
  const matching = visibleForms(forms, { query, status, group, sort, stats, lookalike: narrow?.lookalike, closing: !!narrow?.closing, today })
  const list = [...matching.filter(f => statusOf(f) !== 'archived'), ...matching.filter(f => statusOf(f) === 'archived')]
  const staffName = id => staff.find(s => s.id === id)?.full_name || null
  const narrowGroup = narrow?.lookalike ? lookalikes.find(g => g.key === narrow.lookalike) : null

  // The strip's buttons say where they go; this is the one place that knows
  // how to get there.
  const go = target => {
    if (target.section === 'replies') return onReplies({ filter: target.filter })
    if (target.share) { const f = forms.find(x => x.id === target.share); if (f) setShareFor(f); return }
    if (target.edit) { const f = forms.find(x => x.id === target.edit); if (f) onEdit(f); return }
    if (target.status) { setNarrow(null); setStatus(target.status); return }
    if (target.lookalike) return setNarrow({ lookalike: target.lookalike })
    if (target.closing) return setNarrow({ closing: true })
  }

  const menuItemsFor = form => {
    if (!isAdmin) return []
    const s = statusOf(form)
    return [
      s === 'active' && { label: 'Preview', icon: '👁', run: () => setPreviewFor(form) },
      { label: 'Make a copy', icon: '📋', run: () => onDuplicate(form) },
      { label: 'Who can read replies', icon: '🔒', run: () => onAccess(form) },
      s === 'draft' && { label: 'Publish', icon: '✅', run: () => onSetStatus(form, 'active') },
      s === 'active' && { label: 'Move back to draft', icon: '📄', run: () => onSetStatus(form, 'draft') },
      s === 'archived' && { label: 'Restore as a draft', icon: '↻', run: () => onSetStatus(form, 'draft') },
      s !== 'archived' && { label: 'Archive', icon: '📦', run: () => onSetStatus(form, 'archived') },
      { label: 'Delete', icon: '🗑️', danger: true, run: () => onDelete(form) },
    ].filter(Boolean)
  }

  const select = { minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2, #334155)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', boxSizing: 'border-box' }
  const clearAll = () => { setQuery(''); setStatus('all'); setGroup('all'); setNarrow(null) }

  if (loading) return <div role="status" style={{ ...CARD, padding: 40, textAlign: 'center', color: 'var(--text3)' }}>Loading your forms…</div>

  return (
    // One column: what needs doing, then the forms. How sessions went lives on
    // Feedback and the replies on Replies, so neither crowds the list.
    <div>
      <div style={{ minWidth: 0 }}>
        <NeedsStrip needs={needs} onGo={go} />

        <section aria-labelledby="your-forms">
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, margin: '0 2px 10px' }}>
          <h2 id="your-forms" style={{ margin: 0, fontSize: 17, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.2 }}>Your forms</h2>
          {forms.length > 0 && <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text3)' }}>{forms.length}</span>}
        </div>

        {narrow ? (
          <div role="status" style={{ ...CARD, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 10px 10px 16px', marginBottom: 14, flexWrap: isMobile ? 'wrap' : 'nowrap', background: 'var(--org-a05, var(--surface))' }}>
            <div style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>
              {narrowGroup ? <>Showing the {narrowGroup.forms.length} forms called “{narrowGroup.name}”. Keep the one people should use; archive the rest.</> : 'Showing forms that close in the next 7 days.'}
            </div>
            <button type="button" onClick={() => setNarrow(null)} style={{ ...BTN, width: isMobile ? '100%' : 'auto' }}>Show all forms</button>
          </div>
        ) : forms.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', flex: '1 1 260px', minWidth: 0 }}>
                <span aria-hidden="true" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)' }}><Icon name="🔍" /></span>
                <input type="search" aria-label="Find a form" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a form by name or description"
                  style={{ width: '100%', minHeight: 46, padding: '0 14px 0 40px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit', boxSizing: 'border-box' }} />
              </div>
              <div role="group" aria-label="Show forms that are" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 13, background: 'var(--surface-hover)', overflowX: 'auto', maxWidth: '100%', boxSizing: 'border-box' }}>
                {[['all', 'All'], ['active', 'Live'], ['draft', 'Drafts'], ['archived', 'Archived']].map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)}
                    style={{ minHeight: 40, padding: '0 12px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap', background: status === key ? 'var(--surface)' : 'transparent', color: status === key ? 'var(--text)' : 'var(--text3)', boxShadow: status === key ? '0 1px 3px rgba(15,23,42,0.12)' : 'none' }}>
                    {label} <span style={{ fontSize: 11.5, color: 'var(--text3)', fontWeight: 700 }}>{counts[key] || 0}</span>
                  </button>
                ))}
              </div>
              {groupsPresent.length > 1 && (
                <select aria-label="Type of form" value={group} onChange={e => setGroup(e.target.value)} style={{ ...select, width: isMobile ? '100%' : undefined, minWidth: 0 }}>
                  <option value="all">All types ({forms.length})</option>
                  {groupsPresent.map(g => <option key={g.key} value={g.key}>{g.label(terms)} ({forms.filter(f => groupOf(f) === g.key).length})</option>)}
                </select>
              )}
              <select aria-label="Sort forms" value={sort} onChange={e => setSort(e.target.value)} style={{ ...select, width: isMobile ? '100%' : undefined, minWidth: 0 }}>
                {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
            </div>
          </div>
        )}

        {forms.length === 0 ? (
          <div style={{ ...CARD, padding: '44px 20px', textAlign: 'center' }}>
            <div style={{ fontSize: 34, color: 'var(--text3)', marginBottom: 10 }}><Icon name="forms" /></div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--text)' }}>No forms yet</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text3)', margin: '6px auto 16px', maxWidth: 380, lineHeight: 1.6 }}>
              {isAdmin ? 'Collect sign-ups, consent and feedback with a link. Start blank, or from a ready-made form.' : 'An admin has not made any forms yet.'}
            </p>
            {isAdmin && (
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                <button type="button" onClick={onTemplates} style={BTN_BRAND}>Browse ready-made forms</button>
                <button type="button" onClick={onCreate} style={BTN}>Start a blank form</button>
              </div>
            )}
          </div>
        ) : list.length === 0 ? (
          <div style={{ ...CARD, padding: '36px 20px', textAlign: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>No forms match</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text3)', margin: '6px 0 14px' }}>Try another word, or show every form.</p>
            <button type="button" onClick={clearAll} style={BTN}>Show all forms</button>
          </div>
        ) : (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))', gap: 12, marginBottom: 10 }}>
              {list.map((form, i) => (
                <FormCard
                  key={form.id}
                  form={form}
                  index={i}
                  stats={stats[form.id] || EMPTY_STATS}
                  weeks={weeks[form.id]}
                  note={isAdmin ? lookalikeNote(form, groupOfForm[form.id]) : null}
                  terms={terms}
                  isMobile={isMobile}
                  isAdmin={isAdmin}
                  canView={canViewSubmissions(form)}
                  updatedBy={staffName(form.updated_by)}
                  menuOpen={menuFor === form.id}
                  onToggleMenu={() => setMenuFor(id => (id === form.id ? null : form.id))}
                  onCloseMenu={() => setMenuFor(null)}
                  menuItems={menuItemsFor(form)}
                  onReplies={() => onReplies({ formId: form.id })}
                  onShare={() => setShareFor(form)}
                  onEdit={() => onEdit(form)}
                />
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text3)', padding: '4px 2px' }}>Showing {list.length} of {forms.length} form{forms.length === 1 ? '' : 's'}</div>
          </div>
        )}
        </section>
      </div>

      {shareFor && <ShareSheet org={org} form={shareFor} onClose={() => setShareFor(null)} onEmail={onEmail} onWhatsApp={onWhatsApp} />}
      {previewFor && <FormPreviewSheet url={formLink(org, previewFor)} title={previewFor.name} onClose={() => setPreviewFor(null)} />}
    </div>
  )
}
