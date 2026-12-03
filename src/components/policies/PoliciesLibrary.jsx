import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import OverlayPortal from '../shared/OverlayPortal'
import Icon from '../../lib/icons'
import {
  POLICY_CATEGORIES, POLICY_ACCEPT, categoryOf, canManagePolicies, checkPolicyFile, titleFromFileName,
  loadPolicies, savePolicy, deletePolicy, openPolicy, reviewState, readStatus,
  defaultReviewDate, ukDate,
} from '../../lib/policies'

// Policies & procedures: the organisation's own documents in one place.
// Everyone reads what is meant for them (volunteers see only the "everyone"
// ones); owners, admins and managers add, replace and retire them, choose the
// safeguarding policy, and can see who has read the current version.

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18 }
const quietBtn = {
  minHeight: 44, padding: '0 14px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)',
  color: 'var(--text)', fontSize: 13.5, fontWeight: 750, cursor: 'pointer', fontFamily: 'inherit',
  display: 'inline-flex', alignItems: 'center', gap: 7,
}
const solidBtn = { ...quietBtn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontWeight: 800 }

export default function PoliciesLibrary({ org, userRole, userId }) {
  const mobile = useIsMobile()
  const manage = canManagePolicies(userRole)
  const [policies, setPolicies] = useState(null)
  const [members, setMembers] = useState([])
  const [reads, setReads] = useState([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // { policy?, preset? }
  const [readersOf, setReadersOf] = useState(null)

  const load = useCallback(async () => {
    if (!org?.id) return
    try {
      setPolicies(await loadPolicies(org.id))
      setError('')
    } catch (e) {
      setPolicies([]); setError('Policies couldn\'t load. Check your connection and refresh.')
    }
    if (manage) {
      const [{ data: people }, { data: readRows }] = await Promise.all([
        supabase.from('user_profiles').select('id, full_name, role, status').eq('org_id', org.id),
        supabase.from('org_policy_reads').select('policy_id, user_id, read_at').eq('org_id', org.id),
      ])
      setMembers((people || []).filter(p => p.status !== 'suspended' && p.role !== 'parent'))
      setReads(readRows || [])
    }
  }, [org?.id, manage])
  useEffect(() => { load() }, [load])

  const safeguarding = (policies || []).find(p => p.is_safeguarding_policy) || null
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (policies || []).filter(p => !q || [p.title, p.summary, categoryOf(p.category).label, p.file_name].some(v => (v || '').toLowerCase().includes(q)))
    return POLICY_CATEGORIES.map(c => ({ ...c, items: list.filter(p => (categoryOf(p.category).key === c.key)) })).filter(g => g.items.length)
  }, [policies, query])
  const dueCount = (policies || []).filter(p => reviewState(p)).length

  const brand = orgBrand(org)
  const btn = heroButtons(brand, { minHeight: 44, padding: '0 18px', borderRadius: 12, border: '1px solid transparent', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 8 })
  const flash = msg => { setNotice(msg); setTimeout(() => setNotice(''), 3200) }
  const open = async p => { if (!(await openPolicy(p))) flash('That document couldn\'t be opened. Try again.') }

  return (
    <div style={{ padding: mobile ? 12 : '22px 28px 40px', maxWidth: 1100, margin: '0 auto', width: '100%', boxSizing: 'border-box' }}>
      <OrgPageHero
        org={org}
        mobile={mobile}
        title="Policies & procedures"
        subtitle="Every policy your team works to, in one place. Staff and volunteers can open them from anywhere in the app."
        label="Library"
        detail={policies ? `${policies.length} document${policies.length === 1 ? '' : 's'}${dueCount ? ` · ${dueCount} to review` : ''}` : 'Loading…'}
        actions={manage ? (
          <button type="button" style={btn.main} onClick={() => setEditing({})}>
            <Icon name="add" /> Add a policy
          </button>
        ) : null}
      />

      {notice && <div role="status" style={{ ...card, padding: '12px 16px', marginBottom: 14, background: 'var(--ok-bg)', borderColor: 'var(--ok-border, var(--border))', color: 'var(--ok-text)', fontWeight: 700, fontSize: 14 }}>{notice}</div>}
      {error && <div role="alert" style={{ ...card, padding: '12px 16px', marginBottom: 14, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontWeight: 700, fontSize: 14 }}>{error}</div>}

      <SafeguardingCard
        policy={safeguarding}
        loading={!policies}
        manage={manage}
        mobile={mobile}
        onOpen={() => open(safeguarding)}
        onAdd={() => setEditing({ preset: { category: 'safeguarding', is_safeguarding_policy: true } })}
        onReplace={() => setEditing({ policy: safeguarding })}
      />

      {policies && policies.length > 3 && (
        <label style={{ display: 'block', margin: '4px 0 16px' }}>
          <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>Search policies</span>
          <input
            type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search policies"
            style={{ width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '0 14px', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }}
          />
        </label>
      )}

      {policies && policies.length === 0 && (
        <div style={{ ...card, padding: mobile ? 20 : 28, textAlign: 'center' }}>
          <div aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 16, margin: '0 auto 12px', display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', fontSize: 22 }}><Icon name="📄" /></div>
          <h2 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 800, color: 'var(--text)' }}>No policies yet</h2>
          <p style={{ margin: '0 auto', maxWidth: 440, fontSize: 14, lineHeight: 1.55, color: 'var(--text3)' }}>
            {manage
              ? 'Add the documents your team works to: health and safety, data protection, behaviour, complaints and the rest. PDF or Word, up to 20MB each.'
              : 'Your organisation hasn\'t added any policies yet. Ask a manager if you need one.'}
          </p>
        </div>
      )}
      {policies && policies.length > 0 && groups.length === 0 && (
        <p style={{ fontSize: 14, color: 'var(--text3)', textAlign: 'center', padding: 20 }}>Nothing matches “{query}”.</p>
      )}

      {groups.map(group => (
        <section key={group.key} aria-labelledby={`pol-${group.key}`} style={{ marginBottom: 18 }}>
          <h2 id={`pol-${group.key}`} style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px', fontSize: 12.5, fontWeight: 850, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--text3)' }}>
            <span aria-hidden="true"><Icon name={group.icon} /></span>{group.label}
          </h2>
          <div style={{ ...card, overflow: 'hidden' }}>
            {group.items.map((p, i) => (
              <PolicyRow
                key={p.id} policy={p} first={i === 0} mobile={mobile} manage={manage}
                status={manage ? readStatus(p, members, reads) : null}
                onOpen={() => open(p)}
                onEdit={() => setEditing({ policy: p })}
                onReaders={() => setReadersOf(p)}
              />
            ))}
          </div>
        </section>
      ))}

      {editing && (
        <PolicyEditor
          org={org}
          policy={editing.policy}
          preset={editing.preset}
          hasSafeguarding={!!safeguarding}
          mobile={mobile}
          onClose={() => setEditing(null)}
          onSaved={msg => { setEditing(null); flash(msg); load() }}
        />
      )}
      {readersOf && (
        <ReadersSheet policy={readersOf} status={readStatus(readersOf, members, reads)} mobile={mobile} onClose={() => setReadersOf(null)} />
      )}
    </div>
  )
}

function SafeguardingCard({ policy, loading, manage, mobile, onOpen, onAdd, onReplace }) {
  if (loading) return <div style={{ ...card, height: 96, marginBottom: 18, opacity: 0.5 }} aria-hidden="true" />
  const review = policy ? reviewState(policy) : null
  return (
    <section aria-label="Safeguarding policy" style={{
      ...card, marginBottom: 20, padding: mobile ? 16 : 20, display: 'flex', alignItems: mobile ? 'flex-start' : 'center', gap: 14,
      flexDirection: mobile ? 'column' : 'row',
      borderColor: policy ? 'var(--border)' : 'var(--danger-border)',
      background: policy ? 'linear-gradient(135deg, var(--org-a10), var(--surface) 70%)' : 'var(--danger-bg)',
    }}>
      <span aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 14, flexShrink: 0, display: 'grid', placeItems: 'center', fontSize: 21, background: policy ? 'var(--org-solid, var(--org-primary))' : 'var(--surface)', color: policy ? 'var(--org-on-solid, #fff)' : 'var(--danger-text)' }}><Icon name="🛡️" /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 850, letterSpacing: 0.6, textTransform: 'uppercase', color: policy ? 'var(--org-ink)' : 'var(--danger-text)' }}>Safeguarding policy</div>
        {policy ? <>
          <div style={{ fontSize: 17, fontWeight: 850, color: 'var(--text)', marginTop: 2, overflowWrap: 'anywhere' }}>{policy.title}</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 3 }}>
            Every member of staff and every volunteer can open this.
            {policy.version_label ? ` Version ${policy.version_label}.` : ''}
            {policy.review_due ? ` Next review ${ukDate(policy.review_due)}.` : ''}
          </div>
          {review && <ReviewBadge review={review} style={{ marginTop: 8 }} />}
        </> : <>
          <div style={{ fontSize: 17, fontWeight: 850, color: 'var(--text)', marginTop: 2 }}>Not added yet</div>
          <div style={{ fontSize: 13.5, color: 'var(--text2)', marginTop: 3, lineHeight: 1.5 }}>
            {manage
              ? 'Upload your safeguarding policy so every member of staff and every volunteer can read it, including from the volunteer portal.'
              : 'Your organisation hasn\'t added its safeguarding policy yet. Ask your safeguarding lead or a manager for a copy.'}
          </div>
        </>}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: mobile ? '100%' : undefined }}>
        {policy && <button type="button" style={{ ...solidBtn, flex: mobile ? 1 : undefined, justifyContent: 'center' }} onClick={onOpen}>Open <Icon name="→" /></button>}
        {policy && manage && <button type="button" style={{ ...quietBtn, flex: mobile ? 1 : undefined, justifyContent: 'center' }} onClick={onReplace}>Update</button>}
        {!policy && manage && <button type="button" style={{ ...solidBtn, flex: mobile ? 1 : undefined, justifyContent: 'center' }} onClick={onAdd}><Icon name="⬆️" /> Upload safeguarding policy</button>}
      </div>
    </section>
  )
}

function ReviewBadge({ review, style }) {
  const overdue = review.kind === 'overdue'
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 9px', borderRadius: 99, fontSize: 12, fontWeight: 800, background: overdue ? 'var(--danger-bg)' : 'var(--warn-bg)', color: overdue ? 'var(--danger-text)' : 'var(--warn-text)', ...style }}>
    <Icon name="⏰" /> {review.label}
  </span>
}

function PolicyRow({ policy, first, mobile, manage, status, onOpen, onEdit, onReaders }) {
  const review = reviewState(policy)
  const meta = [
    policy.version_label && `Version ${policy.version_label}`,
    policy.approved_on && `Approved ${ukDate(policy.approved_on)}`,
    policy.review_due && !review && `Review ${ukDate(policy.review_due)}`,
  ].filter(Boolean).join(' · ')
  return (
    <div style={{ display: 'flex', alignItems: mobile ? 'stretch' : 'center', gap: 12, padding: mobile ? 14 : '14px 18px', borderTop: first ? 'none' : '1px solid var(--border-soft, var(--border))', flexDirection: mobile ? 'column' : 'row' }}>
      <button type="button" onClick={onOpen} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 12, background: 'none', border: 'none', padding: 0, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: 'var(--text)', minHeight: 44 }}>
        <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', fontSize: 17 }}><Icon name={policy.file_type?.startsWith('image/') ? '🖼️' : '📄'} /></span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 15, fontWeight: 800, overflowWrap: 'anywhere' }}>{policy.title}</span>
            {policy.is_safeguarding_policy && <Chip tone="org">Safeguarding policy</Chip>}
            {policy.audience === 'staff' && <Chip>Staff only</Chip>}
            {review && <ReviewBadge review={review} />}
          </span>
          {policy.summary && <span style={{ display: 'block', fontSize: 13, color: 'var(--text2)', marginTop: 3, lineHeight: 1.45 }}>{policy.summary}</span>}
          {meta && <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', marginTop: 3 }}>{meta}</span>}
        </span>
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
        {manage && status && (
          <button type="button" onClick={onReaders} style={{ ...quietBtn, fontSize: 12.5, minHeight: 40 }} aria-label={`Read by ${status.read.length} of ${status.total}. See who`}>
            <Icon name="👁️" /> {status.read.length} of {status.total} read
          </button>
        )}
        <button type="button" onClick={onOpen} style={{ ...quietBtn, minHeight: 40 }} aria-label={`Open ${policy.title}`}>Open</button>
        {manage && <button type="button" onClick={onEdit} style={{ ...quietBtn, minHeight: 40 }} aria-label={`Edit ${policy.title}`}><Icon name="✏️" /> Edit</button>}
      </div>
    </div>
  )
}

function Chip({ children, tone }) {
  return <span style={{ padding: '2px 8px', borderRadius: 99, fontSize: 11.5, fontWeight: 800, background: tone === 'org' ? 'var(--org-a10)' : 'var(--surface2)', color: tone === 'org' ? 'var(--org-ink)' : 'var(--text2)', border: tone === 'org' ? 'none' : '1px solid var(--border)' }}>{children}</span>
}

function Dialog({ title, onClose, mobile, children, labelId }) {
  const ref = useRef(null)
  useEffect(() => {
    const prev = document.activeElement
    ref.current?.querySelector('input, select, textarea, button')?.focus()
    const onKey = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); try { prev?.focus() } catch (e) { /* gone */ } }
  }, [onClose])
  return (
    <OverlayPortal>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,23,42,0.45)', display: 'flex', alignItems: mobile ? 'flex-end' : 'center', justifyContent: 'center', padding: mobile ? 0 : 20 }}>
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelId} onClick={e => e.stopPropagation()} style={{
          background: 'var(--surface)', color: 'var(--text)', width: '100%', maxWidth: 560, maxHeight: mobile ? '92dvh' : '88vh', overflowY: 'auto',
          borderRadius: mobile ? '22px 22px 0 0' : 22, padding: mobile ? '18px 16px calc(18px + env(safe-area-inset-bottom, 0px))' : 24, boxSizing: 'border-box',
          boxShadow: '0 30px 80px -30px rgba(15,23,42,0.6)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
            <h2 id={labelId} style={{ margin: 0, fontSize: 19, fontWeight: 850 }}>{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, borderRadius: 12, border: 'none', background: 'var(--surface2)', color: 'var(--text2)', cursor: 'pointer' }}><Icon name="✕" /></button>
          </div>
          {children}
        </div>
      </div>
    </OverlayPortal>
  )
}

const label = { display: 'block', fontSize: 13, fontWeight: 800, color: 'var(--text2)', marginBottom: 6 }
const input = { width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface2)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }

export function PolicyEditor({ org, policy, preset = {}, hasSafeguarding, mobile, onClose, onSaved }) {
  const isNew = !policy
  const [file, setFile] = useState(null)
  const [fields, setFields] = useState(() => ({
    title: policy?.title || '',
    category: policy?.category || preset.category || 'other',
    audience: policy?.audience || 'everyone',
    is_safeguarding_policy: policy?.is_safeguarding_policy || !!preset.is_safeguarding_policy,
    version_label: policy?.version_label || '',
    approved_on: policy?.approved_on || '',
    review_due: policy?.review_due || (isNew ? defaultReviewDate() : ''),
    summary: policy?.summary || '',
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const set = (k, v) => setFields(f => ({ ...f, [k]: v }))

  const pick = f => {
    setError('')
    const problem = f && checkPolicyFile(f)
    if (problem) { setError(problem); setFile(null); return }
    setFile(f || null)
    if (f && !fields.title.trim()) set('title', titleFromFileName(f.name))
  }

  const save = async e => {
    e.preventDefault()
    if (isNew && !file) { setError('Choose the document to upload.'); return }
    if (!fields.title.trim()) { setError('Give the policy a name.'); return }
    setBusy(true); setError('')
    try {
      await savePolicy({ orgId: org.id, policy, fields: { ...fields, approved_on: fields.approved_on || null, review_due: fields.review_due || null }, file })
      onSaved(isNew ? `${fields.title.trim()} added` : 'Saved')
    } catch (err) { setError(err.message); setBusy(false) }
  }

  const remove = async () => {
    setBusy(true); setError('')
    try { await deletePolicy(policy); onSaved(`${policy.title} removed`) } catch (err) { setError(err.message); setBusy(false) }
  }

  const sg = fields.is_safeguarding_policy
  return (
    <Dialog title={isNew ? (sg ? 'Upload your safeguarding policy' : 'Add a policy') : `Edit ${policy.title}`} onClose={onClose} mobile={mobile} labelId="policy-editor-title">
      <form onSubmit={save}>
        <div style={{ marginBottom: 14 }}>
          <span style={label}>{isNew ? 'Document' : 'Replace the document (optional)'}</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, border: '1.5px dashed var(--border)', background: 'var(--surface2)', cursor: 'pointer' }}>
            <input type="file" accept={POLICY_ACCEPT} onChange={e => pick(e.target.files?.[0])} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} aria-label={isNew ? 'Choose a document' : 'Choose a new version'} />
            <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', flexShrink: 0 }}><Icon name="⬆️" /></span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14.5, fontWeight: 800, overflowWrap: 'anywhere' }}>{file ? file.name : (policy ? policy.file_name : 'Choose a file')}</span>
              <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)' }}>{file ? 'Ready to upload' : 'PDF or Word, up to 20MB'}</span>
            </span>
          </label>
          {!isNew && file && <p style={{ margin: '6px 0 0', fontSize: 12.5, color: 'var(--text3)' }}>Everyone will need to read the new version: the read count starts again.</p>}
        </div>

        <div style={{ marginBottom: 14 }}>
          <label htmlFor="pol-title" style={label}>Name</label>
          <input id="pol-title" style={input} value={fields.title} maxLength={160} onChange={e => set('title', e.target.value)} placeholder="e.g. Health and safety policy" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: mobile ? '1fr' : '1fr 1fr', gap: 12, marginBottom: 14 }}>
          <div>
            <label htmlFor="pol-cat" style={label}>Type</label>
            <select id="pol-cat" style={input} value={fields.category} onChange={e => set('category', e.target.value)}>
              {POLICY_CATEGORIES.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="pol-ver" style={label}>Version (optional)</label>
            <input id="pol-ver" style={input} value={fields.version_label} maxLength={40} onChange={e => set('version_label', e.target.value)} placeholder="e.g. 3 or Sept 2026" />
          </div>
        </div>

        <fieldset style={{ border: 'none', padding: 0, margin: '0 0 14px' }}>
          <legend style={label}>Who can read it</legend>
          {[['everyone', 'Everyone', 'Staff and volunteers'], ['staff', 'Staff only', 'Volunteers won\'t see it']].map(([v, t, d]) => (
            <label key={v} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, marginBottom: 6, border: `1.5px solid ${fields.audience === v ? 'var(--org-primary)' : 'var(--border)'}`, background: fields.audience === v ? 'var(--org-a10)' : 'transparent', cursor: sg ? 'not-allowed' : 'pointer', opacity: sg && v === 'staff' ? 0.5 : 1 }}>
              <input type="radio" name="pol-aud" value={v} checked={fields.audience === v} disabled={sg && v === 'staff'} onChange={() => set('audience', v)} style={{ width: 18, height: 18, accentColor: 'var(--org-primary)' }} />
              <span><span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>{t}</span><span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)' }}>{d}</span></span>
            </label>
          ))}
        </fieldset>

        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 12px', borderRadius: 12, marginBottom: 14, border: `1.5px solid ${sg ? 'var(--org-primary)' : 'var(--border)'}`, background: sg ? 'var(--org-a10)' : 'transparent', cursor: 'pointer' }}>
          <input type="checkbox" checked={sg} onChange={e => { set('is_safeguarding_policy', e.target.checked); if (e.target.checked) { set('audience', 'everyone'); if (fields.category === 'other') set('category', 'safeguarding') } }} style={{ width: 18, height: 18, marginTop: 1, accentColor: 'var(--org-primary)' }} />
          <span>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 800 }}>This is our safeguarding policy</span>
            <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.45 }}>
              Staff open it from the Safeguarding Hub, and volunteers from their portal.
              {hasSafeguarding && !policy?.is_safeguarding_policy ? ' It replaces the one chosen now, which stays in the library.' : ''}
            </span>
          </span>
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
          <div>
            <label htmlFor="pol-approved" style={label}>Approved on</label>
            <input id="pol-approved" type="date" style={input} value={fields.approved_on || ''} onChange={e => set('approved_on', e.target.value)} />
          </div>
          <div>
            <label htmlFor="pol-review" style={label}>Next review</label>
            <input id="pol-review" type="date" style={input} value={fields.review_due || ''} onChange={e => set('review_due', e.target.value)} />
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <label htmlFor="pol-summary" style={label}>What it covers (optional)</label>
          <textarea id="pol-summary" style={{ ...input, minHeight: 72, resize: 'vertical' }} maxLength={600} value={fields.summary} onChange={e => set('summary', e.target.value)} placeholder="One or two lines, so people know whether it's the one they need." />
        </div>

        {error && <div role="alert" style={{ padding: '10px 12px', borderRadius: 12, marginBottom: 12, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13.5, fontWeight: 700 }}>{error}</div>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          {!isNew ? (confirmDelete ? (
            <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: 'var(--danger-text)', fontWeight: 700 }}>Remove it for everyone?</span>
              <button type="button" disabled={busy} onClick={remove} style={{ ...quietBtn, borderColor: 'var(--danger-border)', color: 'var(--danger-text)' }}>Yes, remove</button>
              <button type="button" onClick={() => setConfirmDelete(false)} style={quietBtn}>Keep it</button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} style={{ ...quietBtn, color: 'var(--danger-text)' }}><Icon name="🗑️" /> Remove</button>
          )) : <span />}
          <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
            <button type="button" onClick={onClose} style={quietBtn}>Cancel</button>
            <button type="submit" disabled={busy} style={{ ...solidBtn, opacity: busy ? 0.7 : 1 }}>{busy ? 'Saving…' : isNew ? 'Upload' : 'Save'}</button>
          </span>
        </div>
      </form>
    </Dialog>
  )
}

function ReadersSheet({ policy, status, mobile, onClose }) {
  return (
    <Dialog title={`Who has read ${policy.title}`} onClose={onClose} mobile={mobile} labelId="policy-readers-title">
      <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.5 }}>
        {status.read.length} of {status.total} {policy.audience === 'staff' ? 'staff' : 'people'} have opened the current version{policy.file_updated_at ? `, added ${ukDate(policy.file_updated_at)}` : ''}.
      </p>
      {[['Not read yet', status.notRead, false], ['Read', status.read, true]].map(([title, list, done]) => list.length > 0 && (
        <section key={title} style={{ marginBottom: 14 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 12.5, fontWeight: 850, letterSpacing: 0.6, textTransform: 'uppercase', color: done ? 'var(--ok-text)' : 'var(--warn-text)' }}>{title} · {list.length}</h3>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {list.map(m => (
              <li key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '9px 0', borderBottom: '1px solid var(--border-soft, var(--border))', fontSize: 14 }}>
                <span style={{ fontWeight: 700 }}>{m.full_name || 'Unnamed'} <span style={{ fontWeight: 500, color: 'var(--text3)', textTransform: 'capitalize' }}>· {m.role}</span></span>
                {done && <span style={{ color: 'var(--text3)', fontSize: 13 }}>{ukDate(m.read_at)}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Dialog>
  )
}

