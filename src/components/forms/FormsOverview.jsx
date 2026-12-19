import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { relative } from '../office/officeHub'
import { replierName } from './formsRules'
import { CARD, BTN, BTN_BRAND } from './FormsLibrary'
import { sessionDay } from './sessionFeedback'

// Replies to every form, in one inbox.
//
// This used to sit beside a per-form "Submission #3" list that worked
// differently: opening a reply there cleared the sidebar badge, opening it here
// did not, and "New" here meant "not marked reviewed" while the badge meant
// "not opened". Now there is one place to read replies, "New" is the number on
// the badge, and opening a reply marks it read wherever you came from.
//
// The file keeps its old name so its history stays with it; the overview that
// gave it that name was folded into the forms library.

const FLAG_LABELS = {
  medical: { label: 'Medical information', tone: 'var(--danger-text)', bg: 'var(--danger-bg)' },
  medication: { label: 'Medication', tone: 'var(--danger-text)', bg: 'var(--danger-bg)' },
  consent_withdrawn: { label: 'Consent withdrawn', tone: 'var(--warn-text)', bg: 'var(--warn-bg)' },
}

// Answers are keyed by question label, and jsonb does not keep key order, so
// reading Object.entries showed a form's answers shuffled. The form's own
// question order wins; anything it no longer asks (a question since removed)
// follows, so no answer goes missing.
export function orderedAnswers(form, data) {
  const answers = data && typeof data === 'object' ? data : {}
  const asked = (form?.fields || []).map(f => f.label).filter(label => label && label in answers)
  const rest = Object.keys(answers).filter(k => !asked.includes(k))
  return [...asked, ...rest].map(k => [k, answers[k]])
}

const show = v => {
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.join(', ') || '—'
  if (v && typeof v === 'object') return JSON.stringify(v)
  return v === null || v === undefined || v === '' ? '—' : String(v)
}

export function ResponseInbox({ wide = false, org, forms = [], sessions = [], initialFilter = 'all', initialFormId = null, initialSessionId = null, initialOpenId = null, onChanged, onDownload }) {
  const isMobile = useIsMobile()
  const still = useReducedMotion()
  const [filter, setFilter] = useState(initialFilter)
  const [formId, setFormId] = useState(initialFormId || 'all')
  const [sessionId, setSessionId] = useState(initialSessionId || 'all')
  const [loadedRows, setRows] = useState([])
  const rows = useMemo(() => {
    const visible = new Set(forms.map(f => f.id))
    return loadedRows.filter(r => visible.has(r.form_id))
  }, [loadedRows, forms])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [openId, setOpenId] = useState(initialOpenId)

  useEffect(() => {
    if (!org?.id) return
    let cancelled = false
    setLoading(true)
    // Apply the session filter before the inbox limit so older reviews open their own replies.
    let query = supabase.from('form_submissions').select('*').eq('org_id', org.id)
    if (sessionId !== 'all') query = query.eq('session_id', sessionId)
    query.order('created_at', { ascending: false }).limit(300).then(({ data }) => {
      if (cancelled) return
      setRows(data || [])
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [org?.id, sessionId])

  const markRead = useCallback(async ids => {
    if (!ids.length) return
    const at = new Date().toISOString()
    const { error } = await supabase.from('form_submissions').update({ viewed_at: at }).in('id', ids).is('viewed_at', null)
    if (error) return
    setRows(list => list.map(r => (ids.includes(r.id) && !r.viewed_at ? { ...r, viewed_at: at } : r)))
    onChanged?.()
  }, [onChanged])

  // Opening a reply is reading it.
  const open = rows.find(r => r.id === openId) || null
  useEffect(() => {
    if (open && !open.viewed_at) markRead([open.id])
  }, [open, markRead])

  const inForm = useMemo(() => rows.filter(r => (formId === 'all' || r.form_id === formId) && (sessionId === 'all' || r.session_id === sessionId)), [rows, formId, sessionId])
  const sessionOf = r => (r.session_id ? sessions.find(s => s.id === r.session_id) : null)
  const sessionOptions = sessionId === 'all' ? sessions.filter(s => rows.some(r => r.session_id === s.id)) : sessions
  const counts = useMemo(() => ({
    all: inForm.length,
    new: inForm.filter(r => !r.viewed_at).length,
    needs_review: inForm.filter(r => r.review_status === 'needs_review').length,
  }), [inForm])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return inForm.filter(r => {
      if (filter === 'new' && r.viewed_at) return false
      if (filter === 'needs_review' && r.review_status !== 'needs_review') return false
      if (!q) return true
      const form = forms.find(f => f.id === r.form_id)
      return [replierName(r), form?.name || '', JSON.stringify(r.data || {})].join(' ').toLowerCase().includes(q)
    })
  }, [inForm, filter, search, forms])

  const formsWithReplies = useMemo(() => {
    const ids = new Set(rows.map(r => r.form_id))
    return forms.filter(f => ids.has(f.id) || f.id === formId)
  }, [rows, forms, formId])

  async function markReviewed(row) {
    const { error } = await supabase.from('form_submissions')
      .update({ review_status: 'reviewed', reviewed_at: new Date().toISOString() })
      .eq('id', row.id)
    if (error) return
    setRows(list => list.map(r => r.id === row.id ? { ...r, review_status: 'reviewed' } : r))
    setOpenId(null)
    onChanged?.()
  }

  const form = open && forms.find(f => f.id === open.form_id)
  // Keep the reader empty until a deliberate click. Auto-selecting the first
  // result would mark it read as soon as someone opened the inbox.
  const detail = open && (
      <motion.section aria-label="Selected reply" key={open.id}
        initial={wide && !still ? { opacity: 0.6, x: 7 } : false} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.16 }}>
        {!wide && <button type="button" onClick={() => setOpenId(null)} style={{ ...BTN, marginBottom: 14 }}><Icon name="←" /> All replies</button>}
        <div style={{ ...CARD, padding: isMobile ? 18 : 24, maxWidth: wide ? undefined : 760, overflowWrap: 'anywhere' }}>
          {wide && <button type="button" aria-label="Close reply" title="Close reply" onClick={() => setOpenId(null)}
            style={{ ...BTN, float: 'right', width: 44, padding: 0, marginLeft: 10 }}><Icon name="close" size={18} /></button>}
          <h2 style={{ margin: 0, fontSize: 21, fontWeight: 900, color: 'var(--text)', overflowWrap: 'anywhere' }}>{replierName(open)}</h2>
          <div style={{ fontSize: 13.5, color: 'var(--text3)', marginTop: 3 }}>
            {form?.name || 'Form'} · {new Date(open.created_at).toLocaleString('en-GB', {
              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
            })}
          </div>
          {sessionOf(open) && <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', marginTop: 3 }}>About {sessionOf(open).title}, {sessionDay(sessionOf(open))}</div>}

          {open.flags?.length > 0 && (
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 14 }}>
              {open.flags.map(fl => {
                const meta = FLAG_LABELS[fl] || { label: fl, tone: 'var(--warn-text)', bg: 'var(--warn-bg)' }
                return (
                  <span key={fl} style={{ padding: '5px 12px', borderRadius: 99, fontSize: 12.5, fontWeight: 700, background: meta.bg, color: meta.tone }}><Icon name="⚠" /> {meta.label}</span>
                )
              })}
            </div>
          )}

          <dl style={{ margin: '20px 0 0', display: 'grid', gap: 14 }}>
            {orderedAnswers(form, open.data).map(([k, v]) => (
              <div key={k}>
                <dt style={{ fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginBottom: 3 }}>{k}</dt>
                <dd style={{ margin: 0, fontSize: 14.5, color: 'var(--text)', lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{show(v)}</dd>
              </div>
            ))}
          </dl>

          {open.review_status !== 'reviewed' && (
            <button type="button" onClick={() => markReviewed(open)} style={{ ...BTN_BRAND, marginTop: 22, padding: '0 20px' }}>Mark reviewed</button>
          )}
        </div>
      </motion.section>
  )
  if (open && !wide) return detail

  const unreadHere = filtered.filter(r => !r.viewed_at).map(r => r.id)

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <div role="group" aria-label="Show replies that are" style={{ display: 'flex', gap: 4, padding: 4, borderRadius: 13, background: 'var(--surface-hover)', maxWidth: '100%', overflowX: 'auto', boxSizing: 'border-box' }}>
          {[['all', 'All'], ['new', 'New'], ['needs_review', 'To check']].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => { setFilter(key); setOpenId(null) }} style={{
              minHeight: 44, padding: '0 13px', borderRadius: 10, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              fontSize: 13, fontWeight: 800, whiteSpace: 'nowrap',
              background: filter === key ? 'var(--surface)' : 'transparent',
              color: filter === key ? 'var(--text)' : 'var(--text3)',
              boxShadow: filter === key ? '0 1px 3px rgba(15,23,42,0.12)' : 'none',
            }}>
              {label} <span style={{ fontSize: 11.5, fontWeight: 700, color: key === 'new' && counts.new ? 'var(--org-ink)' : 'var(--text3)' }}>{counts[key]}</span>
            </button>
          ))}
        </div>
        <select aria-label="Replies to" value={formId} onChange={e => { setFormId(e.target.value); setOpenId(null) }} style={{
          minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)',
          color: 'var(--text2, #334155)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', maxWidth: '100%',
          flex: isMobile ? '1 1 100%' : wide ? '1 1 160px' : '0 1 280px', minWidth: 0,
        }}>
          <option value="all">Every form</option>
          {formsWithReplies.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        {sessionOptions.length > 0 && (
          <select aria-label="Replies about" value={sessionId} onChange={e => { setSessionId(e.target.value); setOpenId(null) }} style={{
            minHeight: 44, padding: '0 12px', borderRadius: 11, border: '1px solid var(--border)', background: 'var(--surface)',
            color: 'var(--text2, #334155)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', maxWidth: '100%',
            flex: isMobile ? '1 1 100%' : wide ? '1 1 160px' : '0 1 260px', minWidth: 0,
          }}>
            <option value="all">Any session</option>
            {sessionOptions.map(s => <option key={s.id} value={s.id}>{s.title}, {sessionDay(s)}</option>)}
          </select>
        )}
        {unreadHere.length > 0 && (
          <button type="button" onClick={() => markRead(unreadHere)} style={{ ...BTN, marginLeft: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 'auto' }}>
            <Icon name="✓" /> Mark {unreadHere.length === 1 ? 'it' : `all ${unreadHere.length}`} as read
          </button>
        )}
        {onDownload && inForm.length > 0 && (
          <button type="button" onClick={() => onDownload({ formId: formId === 'all' ? undefined : formId, sessionId: sessionId === 'all' ? undefined : sessionId })}
            style={{ ...BTN, marginLeft: isMobile || unreadHere.length ? 0 : 'auto', width: isMobile ? '100%' : 'auto' }}>
            <Icon name="⬇" /> Download these replies
          </button>
        )}
      </div>

      <div style={wide ? { display: 'grid', gridTemplateColumns: 'minmax(350px, 37%) minmax(0, 1fr)', alignItems: 'start', gap: 18 } : undefined}>
      <div style={wide ? { minWidth: 0, position: 'sticky', top: 12 } : undefined}>
      <input
        type="search"
        aria-label="Search replies"
        value={search}
        onChange={e => { setSearch(e.target.value); setOpenId(null) }}
        placeholder="Search replies by name or answer"
        style={{
          width: '100%', minHeight: 46, padding: '0 14px', borderRadius: 12, fontSize: 14,
          border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)',
          boxSizing: 'border-box', fontFamily: 'inherit', marginBottom: 14,
        }}
      />

      {loading && <div role="status" style={{ padding: 30, textAlign: 'center', color: 'var(--text3)', fontSize: 14 }}>Loading…</div>}

      {!loading && filtered.length === 0 && (
        <div style={{ ...CARD, padding: '38px 24px', textAlign: 'center' }}>
          <div style={{ fontSize: 15.5, fontWeight: 800, color: 'var(--text)', marginBottom: 5 }}>
            {inForm.length === 0 ? 'No replies yet' : filter === 'new' ? 'You are up to date' : 'Nothing matches that'}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text3)' }}>
            {inForm.length === 0
              ? 'When someone fills in a form, their reply appears here.'
              : filter === 'new' ? 'Every reply here has been opened.' : 'Try a different search or filter.'}
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gap: 8, ...(wide ? { maxHeight: 'max(280px, calc(100dvh - 280px))', overflowY: 'auto', padding: 3 } : {}) }}>
        {filtered.map((r, i) => {
          const form = forms.find(f => f.id === r.form_id)
          const flagged = r.review_status === 'needs_review'
          const fresh = !r.viewed_at
          const selected = wide && openId === r.id
          const edge = selected ? 'var(--org-ink)' : 'var(--border)'
          const stripe = flagged ? 'var(--danger-text)' : fresh || selected ? 'var(--org-solid)' : edge
          return (
            <motion.button
              key={r.id}
              type="button"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: Math.min(i * 0.015, 0.2) }}
              aria-pressed={wide ? selected : undefined}
              onClick={() => setOpenId(r.id)}
              style={{
                borderRadius: CARD.borderRadius, padding: 14, minHeight: 60, textAlign: 'left', cursor: 'pointer', minWidth: 0, overflowWrap: 'anywhere',
                background: selected ? 'var(--org-a05)' : CARD.background,
                borderStyle: 'solid', borderWidth: '1px 1px 1px 3px',
                borderColor: `${edge} ${edge} ${edge} ${stripe}`,
                fontFamily: 'inherit', width: '100%',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: fresh ? 900 : 700, color: 'var(--text)', overflowWrap: 'anywhere' }}>{replierName(r)}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>{form?.name || 'Form'}{sessionOf(r) ? ` · ${sessionOf(r).title}` : ''} · {relative(r.created_at)}</div>
                </div>
                {flagged && <span style={{ padding: '4px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, background: 'var(--danger-bg)', color: 'var(--danger-text)', flexShrink: 0 }}>To check</span>}
                {fresh && <span style={{ padding: '4px 10px', borderRadius: 99, fontSize: 11.5, fontWeight: 800, background: 'var(--org-solid)', color: 'var(--org-on-solid)', flexShrink: 0 }}>New</span>}
              </div>
            </motion.button>
          )
        })}
      </div>
      </div>
      {wide && <div key={openId || 'empty'} style={{ position: 'sticky', top: 12, minWidth: 0, maxHeight: 'max(340px, calc(100dvh - 220px))', overflowY: 'auto' }}>
        {detail || (!loading && filtered.length > 0 && (
          <div style={{ ...CARD, display: 'grid', justifyItems: 'center', alignContent: 'center', gap: 12, minHeight: 278, padding: 24, textAlign: 'center' }}>
            <span style={{ padding: 15, borderRadius: 18, display: 'inline-flex', background: 'var(--org-a05)', color: 'var(--org-ink)' }}><Icon name="mail" size={26} /></span>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>Select a reply to read it here</h2>
          </div>
        ))}
      </div>}
      </div>
    </div>
  )
}
