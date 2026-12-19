import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { londonDate } from '../../lib/sessionPhase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import OverlayPortal from '../shared/OverlayPortal'
import { QRCard } from '../shared/QRShareSheet'
import { SlidersHorizontal } from 'lucide-react'
import {
  GROUPS, SORTS, STATUS_LABEL, EMPTY_STATS, statusOf, libraryStatus, groupOf, groupLabel, findLookalikes, lookalikeNote,
  replyStats, buildFormsNeeds, visibleForms, statusCounts,
} from './formsRules'
import FormPreviewSheet from './FormPreviewSheet'

export const CARD = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16 }
export const BTN = {
  minHeight: 44, padding: '0 14px', borderRadius: 11, border: '1px solid var(--border)',
  background: 'var(--surface)', color: 'var(--text2, #334155)', fontSize: 13, fontWeight: 700,
  cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', gap: 7, whiteSpace: 'nowrap', boxSizing: 'border-box',
}
export const BTN_BRAND = { ...BTN, border: '1px solid transparent', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }

export const LOOK = {
  records: { color: '#BE185D', icon: '📋' }, registration: { color: '#2563EB', icon: 'addChild' },
  consent: { color: '#0369A1', icon: '✏️' }, safety: { color: '#DC2626', icon: 'safeguarding' },
  people: { color: '#B45309', icon: 'team' }, feedback: { color: '#7C3AED', icon: '💬' },
  trips: { color: '#0F766E', icon: '🚌' }, requests: { color: '#047857', icon: '🧾' },
  general: { color: '#475569', icon: 'forms' },
}
const STATUS_TONE = {
  active: { background: 'var(--ok-bg)', color: 'var(--ok-text)' },
  draft: { background: 'var(--warn-bg)', color: 'var(--warn-text)' },
  archived: { background: 'var(--surface-hover)', color: 'var(--text3)' },
}
const NEED_LOOK = {
  unread: { color: '#2563EB', icon: '📬' }, review: { color: '#DC2626', icon: '⚠️' },
  closing: { color: '#B45309', icon: 'clock' }, drafts: { color: '#475569', icon: '✏️' }, same: { color: '#B45309', icon: 'templates' },
}

const shortDate = iso => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' })
export const formLink = (org, form) => `${window.location.origin}/forms/${org?.slug}/${form.id}`

// ─── what needs doing ────────────────────────────────────────────────

// A draft already has a next step on its row. Reserve the prompt for jobs
// that are easy to miss, especially a reply flagged for review.
function NeedsStrip({ needs, onGo }) {
  const [expanded, setExpanded] = useState(false)
  const jobs = needs.filter(n => n.key !== 'drafts').sort((a, b) => Number(b.key === 'review') - Number(a.key === 'review'))
  if (!jobs.length) return null
  return (
    <section aria-label="Needs you" style={{ ...CARD, padding: '6px 12px', marginBottom: 14 }}>
      {(expanded ? jobs : jobs.slice(0, 1)).map((n, i) => {
        const look = NEED_LOOK[n.key.split(':')[0]]
        return (
          <div key={n.key} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0', flexWrap: 'wrap', borderTop: i ? '1px solid var(--border)' : undefined }}>
            <span style={{ color: look.color, display: 'flex' }}><Icon name={look.icon} size={18} /></span>
            <span style={{ flex: '1 1 120px', fontSize: 14, fontWeight: 750, overflowWrap: 'anywhere' }}>{n.title}</span>
            <button type="button" onClick={() => onGo(n.go)} style={{ ...BTN, color: 'var(--org-ink)', background: 'var(--org-a05)', border: 'none' }}>{n.action}</button>
            {!i && jobs.length > 1 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}
              style={{ ...BTN, border: 'none', padding: '0 6px' }}>{expanded ? 'Show less' : `+${jobs.length - 1} more`}</button>}
          </div>
        )
      })}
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
        <div onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--surface)', maxHeight: '90vh', overflowY: 'auto', borderRadius: '22px 22px 0 0', padding: '14px 12px calc(14px + env(safe-area-inset-bottom))', boxSizing: 'border-box' }}>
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
  const still = useReducedMotion()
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
      <motion.div initial={still ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.16 }} onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 10700, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 20 }}>
        <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()}
          initial={still ? false : { y: isMobile ? 60 : 18 }} animate={{ y: 0 }} transition={{ type: 'spring', stiffness: 380, damping: 32 }}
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

// The headings and rows share one grid so long form names can wrap without
// moving reply counts or actions out of alignment.
const columns = {
  display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(80px, 10%) minmax(116px, 13%) minmax(114px, 12%) 256px',
  alignItems: 'center', gap: 12,
}

function FormRow({ form, index, wide, stats, note, terms, isMobile, isAdmin, canView, updatedBy, menuOpen, onToggleMenu, onCloseMenu, menuItems, onReplies, onShare, onEdit, today }) {
  const moreRef = useRef(null)
  const status = statusOf(form)
  const availability = libraryStatus(form, today)
  const expired = availability === 'closed'
  const live = availability === 'active'
  const group = groupOf(form)
  const look = LOOK[group]
  const questions = (form.fields || []).length
  const updated = (form.updated_at || form.created_at) && `Updated ${shortDate(form.updated_at || form.created_at)}${updatedBy ? ` by ${updatedBy.split(' ')[0]}` : ''}`
  const meta = [
    wide && groupLabel(group, terms),
    `${questions} question${questions === 1 ? '' : 's'}`,
    form.closing_date ? `${expired ? 'Closed' : 'Closes'} ${shortDate(form.closing_date)}` : !wide && updated,
    form.visibility === 'private' && 'Staff only',
    isAdmin && form.submission_view_mode === 'custom' && `Replies shared with ${(form.submission_viewer_ids || []).length}`,
  ].filter(Boolean)
  const repliesLabel = stats.total === 0 ? 'none yet' : `${stats.total} in all${stats.unread ? `, ${stats.unread} new` : ''}`
  const quiet = { ...BTN, background: 'transparent', border: 'none', padding: '0 9px', fontSize: 13 }
  const badge = (
    <span style={{ ...(expired ? STATUS_TONE.archived : STATUS_TONE[status]), fontSize: wide ? 12 : 11, fontWeight: 800,
      padding: wide ? '5px 10px' : '3px 8px', borderRadius: 99, display: 'inline-flex', justifySelf: 'start', alignItems: 'center', gap: 6 }}>
      {wide && <span aria-hidden="true" style={{ width: 6, height: 6, background: 'currentColor', borderRadius: '50%' }} />}
      {expired ? 'Closed' : STATUS_LABEL[status] || status}
    </span>
  )
  const last = canView && stats.last && new Date(stats.last)
  return (
    <motion.article aria-label={form.name} whileHover={wide ? { backgroundColor: 'var(--org-a05)' } : undefined}
      transition={{ duration: 0.14 }} style={{
      ...(wide ? columns : { display: 'flex', alignItems: isMobile ? 'stretch' : 'center', flexDirection: isMobile ? 'column' : 'row', flexWrap: 'wrap', gap: isMobile ? 9 : 16 }),
      position: 'relative', zIndex: menuOpen ? 5 : undefined,
      padding: isMobile ? 14 : wide ? '15px 20px' : '18px 20px', borderTop: index || wide ? '1px solid var(--border)' : undefined,
    }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flex: isMobile ? undefined : '1 1 235px', minWidth: 0 }}>
        <motion.span initial={group === 'safety' ? false : { scale: 0.85, rotate: -8 }} animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 340, damping: 18, delay: Math.min(index, 5) * 0.04 }} title={groupLabel(group, terms)} aria-hidden="true" style={{
          width: 42, height: 42, flexShrink: 0, borderRadius: 13, background: withAlpha(look.color, '14'), color: look.color, display: 'grid', placeItems: 'center',
        }}><Icon name={look.icon} size={20} /></motion.span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <h3 title={form.description || undefined} style={{ margin: 0, fontWeight: 800, fontSize: 15, letterSpacing: -0.2, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{form.name}</h3>
            {!wide && badge}
          </div>
          <div style={{ color: 'var(--text3)', fontSize: 12.5, lineHeight: 1.45, marginTop: 3 }}>
            <span title={wide ? updated : undefined}>{meta.join(' · ')}</span>
            {canView && stats.review > 0 && <span style={{ color: 'var(--danger-text)', fontWeight: 800 }}> · {stats.review} to check</span>}
          </div>
          {note && <div role="note" style={{ fontSize: 12, color: 'var(--warn-text)', marginTop: 4 }}>{note}</div>}
        </div>
      </div>
      {wide && <>
        {badge}
        <div style={{ color: 'var(--text2)', fontSize: 13 }}>
          {last ? <time dateTime={stats.last} style={{ whiteSpace: 'nowrap' }}>
            {last.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })}
          </time> : '—'}
        </div>
      </>}
      <div style={wide ? { display: 'contents' } : { display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: isMobile ? 3 : 8, justifyContent: 'flex-end' }}>
        {wide ? (
          <div style={{ minWidth: 0 }}>
            {!canView ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text3)', fontSize: 12 }}><Icon name="lock" /> Admins only</span>
              : stats.total > 0 || live ? (
                <button type="button" onClick={onReplies} aria-label={`Replies to ${form.name}: ${repliesLabel}`}
                  style={{ ...quiet, color: 'var(--org-ink)', padding: 0, flexWrap: 'wrap', fontWeight: 800, minWidth: 44, justifyContent: 'flex-start' }}>
                  <Icon name="mail" size={15} /> {stats.total}
                  {stats.unread > 0 && <span style={{ padding: '3px 7px', fontSize: 11, borderRadius: 99, color: 'var(--org-on-solid)', background: 'var(--org-solid)' }}>{stats.unread} new</span>}
                </button>
              ) : <span style={{ color: 'var(--text3)' }}>—</span>}
          </div>
        ) : canView ? (
          (stats.total > 0 || live) && <button type="button" onClick={onReplies} aria-label={`Replies to ${form.name}: ${repliesLabel}`}
            style={{ ...quiet, color: stats.unread ? 'var(--org-ink)' : 'var(--text2)', marginRight: isMobile ? 'auto' : 10 }}>
            Replies <span aria-hidden="true" style={{ borderRadius: 99, padding: '3px 7px', fontSize: 12, fontWeight: 800,
              background: stats.unread ? 'var(--org-solid)' : 'var(--surface-hover)', color: stats.unread ? 'var(--org-on-solid)' : 'var(--text3)' }}>
              {stats.unread ? `${stats.unread} new` : stats.total}
            </span>
          </button>
        ) : <span style={{ display: 'inline-flex', gap: 5, alignItems: 'center', color: 'var(--text3)', fontSize: 12, marginRight: 8 }}><Icon name="lock" /> Admins read replies</span>}
        <div style={wide ? { display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, flexWrap: 'wrap' } : { display: 'contents' }}>
          {live && <button type="button" onClick={onShare} style={{ ...BTN, color: 'var(--org-ink)', padding: '0 14px' }}><Icon name="📡" /> Share</button>}
          {isAdmin && (!live || !isMobile) && <button type="button" onClick={onEdit} style={status === 'draft' ? BTN_BRAND : quiet}>
            <Icon name="edit" /> {status === 'draft' ? 'Edit draft' : 'Edit'}
          </button>}
          {menuItems.length > 0 && (
            <div ref={moreRef} style={{ position: 'relative' }}>
              <button type="button" onClick={onToggleMenu} aria-haspopup="menu" aria-expanded={menuOpen} aria-label={`More for ${form.name}`} style={quiet}>
                <Icon name="⋯" /> More
              </button>
              {menuOpen && <MoreMenu form={form} items={menuItems} onClose={onCloseMenu} isMobile={isMobile} anchorRef={moreRef} />}
            </div>
          )}
        </div>
      </div>
    </motion.article>
  )
}

export default function FormsLibrary({
  wide = false, org, forms, allForms = forms, submissions, staff = [], loading, isAdmin, canViewSubmissions,
  onCreate, onTemplates, onEdit, onReplies, onEmail, onWhatsApp, onSetStatus, onDuplicate, onDelete, onAccess,
}) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('all')
  const [group, setGroup] = useState('all')
  const [sort, setSort] = useState('smart')
  const [filters, setFilters] = useState(false)
  const filterCount = [group !== 'all', !wide && status !== 'all', sort !== 'smart'].filter(Boolean).length
  const [narrow, setNarrow] = useState(null) // { lookalike } | { closing: true }
  const [menuFor, setMenuFor] = useState(null)
  const [shareFor, setShareFor] = useState(null)
  const [previewFor, setPreviewFor] = useState(null)
  const today = londonDate()

  const stats = useMemo(() => {
    const ids = new Set(forms.filter(canViewSubmissions).map(f => f.id))
    return replyStats(submissions.filter(s => ids.has(s.form_id)))
  }, [forms, canViewSubmissions, submissions])
  const lookalikes = useMemo(() => findLookalikes(forms), [forms])
  const groupOfForm = useMemo(() => {
    const m = {}
    lookalikes.forEach(g => g.forms.forEach(f => { m[f.id] = g }))
    return m
  }, [lookalikes])
  // Needs counts every reply, session feedback included; twins are only
  // looked for among the forms in this list.
  const needs = useMemo(() => buildFormsNeeds({ forms: allForms, submissions, canView: canViewSubmissions, isAdmin, today }), [allForms, submissions, canViewSubmissions, isAdmin, today])
  const counts = statusCounts(forms, today)
  const statuses = [['all', wide ? 'All' : 'All statuses'], ['active', 'Live'], ['draft', 'Drafts'],
    (counts.closed || status === 'closed') && ['closed', 'Closed'], ['archived', 'Archived']].filter(Boolean)
  const groupsPresent = GROUPS.filter(g => forms.some(f => groupOf(f) === g.key))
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
      isMobile && libraryStatus(form, today) === 'active' && { label: 'Edit', icon: 'edit', run: () => onEdit(form) },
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
  const clearAll = () => { setQuery(''); setStatus('all'); setGroup('all'); setSort('smart'); setNarrow(null) }

  if (loading) return <div role="status" style={{ ...CARD, padding: 40, textAlign: 'center', color: 'var(--text3)' }}>Loading your forms…</div>

  return (
    // One column: what needs doing, then the forms. How sessions went lives on
    // Feedback and the replies on Replies, so neither crowds the list.
    <div>
      <div style={{ minWidth: 0 }}>
        <NeedsStrip needs={needs} onGo={go} />

        <section aria-label="Your forms">
        {narrow ? (
          <div role="status" style={{ ...CARD, display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', marginBottom: 14, flexWrap: 'wrap' }}>
            <span style={{ flex: '1 1 200px', fontSize: 14, fontWeight: 700 }}>
              {narrowGroup ? `Showing the ${narrowGroup.forms.length} forms called “${narrowGroup.name}”.` : 'Showing forms that close in the next 7 days.'}
            </span>
            <button type="button" onClick={clearAll} style={BTN}>Show all forms</button>
          </div>
        ) : forms.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <span aria-hidden="true" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)', display: 'flex' }}><Icon name="search" size={17} /></span>
                <input type="search" aria-label="Find a form" value={query} onChange={e => setQuery(e.target.value)}
                  placeholder={`Search ${forms.length} form${forms.length === 1 ? '' : 's'}`}
                  style={{ ...select, fontSize: isMobile ? 16 : 14, fontWeight: 500, width: '100%', paddingLeft: 40 }} />
              </div>
              {wide && <div role="group" aria-label="Form status" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {statuses.map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)}
                    style={{ ...BTN, padding: '0 12px', borderColor: status === key ? 'var(--border)' : 'transparent',
                      color: status === key ? 'var(--org-ink)' : 'var(--text3)', background: status === key ? 'var(--surface)' : 'transparent' }}>
                    {label} <span style={{ fontSize: 12, fontWeight: 650 }}>{counts[key] || 0}</span>
                  </button>
                ))}
              </div>}
              <button type="button" aria-expanded={filters} onClick={() => setFilters(v => !v)}
                style={{ ...BTN, ...(filters || filterCount ? { color: 'var(--org-ink)', border: '1px solid var(--org-ink)' } : {}) }}>
                <SlidersHorizontal size={16} /> Filters{filterCount > 0 ? ` (${filterCount})` : ''}
              </button>
            </div>
            {filters && <motion.div initial={{ opacity: 0.5, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              {!wide && <select aria-label="Form status" value={status} onChange={e => setStatus(e.target.value)} style={{ ...select, flex: '1 1 120px', minWidth: 0 }}>
                {statuses.map(([key, label]) =>
                  <option key={key} value={key}>{label} ({counts[key] || 0})</option>)}
              </select>}
              {(groupsPresent.length > 1 || group !== 'all') && (
                <select aria-label="Type of form" value={group} onChange={e => setGroup(e.target.value)} style={{ ...select, flex: '1 1 180px', minWidth: 0 }}>
                  <option value="all">All types ({forms.length})</option>
                  {groupsPresent.map(g => <option key={g.key} value={g.key}>{g.label(terms)} ({forms.filter(f => groupOf(f) === g.key).length})</option>)}
                </select>
              )}
              <select aria-label="Sort forms" value={sort} onChange={e => setSort(e.target.value)} style={{ ...select, flex: '1 1 160px', minWidth: 0 }}>
                {SORTS.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              {filterCount > 0 && <button type="button" style={BTN} onClick={clearAll}>Reset</button>}
            </motion.div>}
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
            <div style={CARD}>
              {wide && <div aria-hidden="true" style={{ ...columns, padding: '12px 20px', fontSize: 12, fontWeight: 750, color: 'var(--text3)' }}>
                <span>Form</span><span>Status</span><span>Last reply</span><span>Replies</span><span style={{ textAlign: 'right', paddingRight: 10 }}>Actions</span>
              </div>}
              {list.map((form, i) => (
                <FormRow
                  key={form.id}
                  form={form}
                  index={i}
                  wide={wide}
                  stats={stats[form.id] || EMPTY_STATS}
                  today={today}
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
            {list.length < forms.length && <div style={{ fontSize: 12, color: 'var(--text3)', padding: '10px 2px' }}>Showing {list.length} of {forms.length} forms</div>}
          </div>
        )}
        </section>
      </div>

      {shareFor && <ShareSheet org={org} form={shareFor} onClose={() => setShareFor(null)} onEmail={onEmail} onWhatsApp={onWhatsApp} />}
      {previewFor && <FormPreviewSheet url={formLink(org, previewFor)} title={previewFor.name} onClose={() => setPreviewFor(null)} />}
    </div>
  )
}
