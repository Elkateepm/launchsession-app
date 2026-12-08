import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { supabase } from '../../lib/supabase'
import { format } from 'date-fns'
import { LS, IconGlyph } from './fundraisingShared'
import { todayInLondon } from '../../lib/today'

const DEFAULT_DOCS = [
  { name: 'Governing document', category: 'constitution' },
  { name: 'Latest annual accounts', category: 'accounts' },
  { name: 'Safeguarding policy', category: 'safeguarding' },
  { name: 'Insurance certificate', category: 'insurance' },
  { name: 'Recent bank statement', category: 'bank' },
  { name: 'Risk assessment', category: 'policies' },
  { name: 'Trustee / committee list', category: 'trustees' },
  { name: 'Most recent impact report', category: 'impact_report' },
]

const BUCKET = 'fundraising-documents'
const MAX_BYTES = 20 * 1024 * 1024

function docState(d, today) {
  const hasSource = !!(d.storage_path || d.linked_policy_id || d.linked_staff_document_id)
  if (d.expires_at && d.expires_at < today) return { key: 'expired', label: 'Expired', color: 'var(--danger-text)', bg: 'var(--danger-bg)', ready: false }
  const soon = d.expires_at && (new Date(d.expires_at) - new Date(today)) / 86400000 <= 60
  const reviewDue = d.review_at && d.review_at <= today
  if (hasSource && (soon || reviewDue)) return { key: 'expiring_soon', label: reviewDue ? 'Review due' : 'Expiring soon', color: 'var(--warn-text)', bg: 'var(--warn-bg)', ready: true }
  if (hasSource) return { key: 'have', label: 'Ready', color: 'var(--ok-text)', bg: 'var(--ok-bg)', ready: true }
  return { key: 'missing', label: 'Missing', color: LS.muted, bg: 'var(--surface2)', ready: false }
}

// The grant document pack: real private files, or live links to the
// Policies library / HR documents so an application always sends the
// current version. Files live in the private fundraising-documents bucket
// and open through short-lived signed URLs.
export default function DocumentVault({ org, isAdmin }) {
  const [docs, setDocs] = useState([])
  const [policies, setPolicies] = useState([])
  const [staffDocs, setStaffDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [showAdd, setShowAdd] = useState(false)
  const [newDoc, setNewDoc] = useState({ name: '', category: 'other' })
  const [openId, setOpenId] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const uploadTarget = useRef(null)
  const today = todayInLondon()

  const load = useCallback(async () => {
    setLoading(true)
    const [{ data }, { data: pol }, { data: sd }] = await Promise.all([
      supabase.from('fundraising_documents').select('*, org_policies(title, file_path, review_due), staff_documents(title, storage_path, expiry_date)').eq('org_id', org.id).order('created_at'),
      supabase.from('org_policies').select('id, title, category, review_due').eq('org_id', org.id).order('title'),
      supabase.from('staff_documents').select('id, title, document_type, expiry_date').eq('org_id', org.id).is('archived_at', null).order('title'),
    ])
    if ((data || []).length === 0 && isAdmin) {
      const { data: seeded } = await supabase.from('fundraising_documents').insert(DEFAULT_DOCS.map(d => ({ ...d, org_id: org.id, status: 'missing' }))).select()
      setDocs(seeded || [])
    } else {
      setDocs(data || [])
    }
    setPolicies(pol || [])
    setStaffDocs(sd || [])
    setLoading(false)
  }, [org.id, isAdmin])

  useEffect(() => { load() }, [load])

  const patch = async (id, fields) => {
    const { error: err } = await supabase.from('fundraising_documents').update({ ...fields, updated_at: new Date().toISOString() }).eq('id', id)
    if (err) { setError(err.message); return false }
    await load()
    return true
  }

  const upload = async (file) => {
    const doc = uploadTarget.current
    if (!file || !doc) return
    if (file.size > MAX_BYTES) { setError('That file is over 20MB. Save it as a PDF, or make it smaller.'); return }
    setBusy(`upload-${doc.id}`); setError('')
    const safe = (file.name || 'document').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-120) || 'document'
    const path = `${org.id}/${doc.id}/${safe}`
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: true })
    if (upErr) { setError(upErr.message); setBusy(''); return }
    await patch(doc.id, { storage_path: path, file_name: file.name, file_size: file.size, mime_type: file.type || null, linked_policy_id: null, linked_staff_document_id: null, status: 'have' })
    setBusy('')
  }

  const open = async (d) => {
    setError('')
    const win = window.open('', '_blank')
    let bucket = BUCKET
    let path = d.storage_path
    if (d.linked_policy_id) { bucket = 'org-policies'; path = d.org_policies?.file_path }
    if (d.linked_staff_document_id) { bucket = 'hr-documents'; path = d.staff_documents?.storage_path }
    if (!path) { win?.close(); setError('That document has no file to open yet.'); return }
    const { data, error: err } = await supabase.storage.from(bucket).createSignedUrl(path, 300)
    if (err || !data?.signedUrl) { win?.close(); setError('That document could not be opened. It may have been moved or you may not have access.'); return }
    if (win) { win.opener = null; win.location.href = data.signedUrl } else window.location.assign(data.signedUrl)
  }

  const removeFile = async (d) => {
    setBusy(`remove-${d.id}`)
    if (d.storage_path) await supabase.storage.from(BUCKET).remove([d.storage_path])
    await patch(d.id, { storage_path: null, file_name: null, file_size: null, mime_type: null, linked_policy_id: null, linked_staff_document_id: null, status: 'missing' })
    setBusy('')
  }

  const addDoc = async () => {
    if (!newDoc.name.trim()) return
    const { error: err } = await supabase.from('fundraising_documents').insert({ ...newDoc, name: newDoc.name.trim(), org_id: org.id, status: 'missing' })
    if (err) { setError(err.message); return }
    setNewDoc({ name: '', category: 'other' }); setShowAdd(false)
    await load()
  }

  const removeDoc = async (d) => {
    if (d.storage_path) await supabase.storage.from(BUCKET).remove([d.storage_path])
    await supabase.from('fundraising_documents').delete().eq('id', d.id)
    await load()
  }

  const states = useMemo(() => docs.map(d => ({ d, state: docState(d, today) })), [docs, today])
  const readyCount = states.filter(s => s.state.ready).length
  const pct = docs.length ? Math.round((readyCount / docs.length) * 100) : 0

  const inp = { padding: '9px 12px', borderRadius: 10, border: `1.5px solid ${LS.lavenderBorder}`, fontSize: 13, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)', color: 'var(--text)', minHeight: 44, boxSizing: 'border-box' }
  const smallBtn = { minHeight: 44, padding: '9px 14px', borderRadius: 10, border: `1.5px solid ${LS.lavenderBorder}`, background: 'var(--surface)', color: LS.purpleDark, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }

  if (loading) return <div style={{ textAlign: 'center', padding: 40, color: LS.muted }}>Loading…</div>

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 18, marginBottom: 22, padding: '18px 20px', background: LS.softGradient, border: `1px solid ${LS.lavenderBorder}`, borderRadius: 18 }}>
        <div style={{ width: 54, height: 54, borderRadius: 999, background: `conic-gradient(${LS.purple} ${pct}%, #fff 0)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <div style={{ width: 42, height: 42, borderRadius: 999, background: 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 800, color: LS.text }}>{pct}%</div>
        </div>
        <div>
          <div style={{ fontSize: 14, color: LS.text, fontWeight: 700 }}>{readyCount} of {docs.length} documents ready</div>
          <div style={{ fontSize: 12, color: LS.muted, marginTop: 2 }}>Upload a file, or link the live Policies/HR document so applications always send the current version.</div>
        </div>
      </div>

      {error && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginBottom: 14 }}>{error}</div>}

      <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.odt,.rtf,.txt,.png,.jpg,.jpeg" style={{ display: 'none' }} aria-label="Upload document file"
        onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} />

      <div style={{ background: 'var(--surface)', border: `1px solid ${LS.border}`, borderRadius: 16, padding: '4px 18px', marginBottom: 18 }}>
        {states.map(({ d, state }, i) => {
          const sourceLabel = d.storage_path ? (d.file_name || 'Uploaded file')
            : d.linked_policy_id ? `Linked policy: ${d.org_policies?.title || 'Policy'}`
            : d.linked_staff_document_id ? `Linked HR document: ${d.staff_documents?.title || 'Document'}`
            : 'No file yet'
          return (
            <div key={d.id} style={{ padding: '14px 0', borderBottom: i === docs.length - 1 ? 'none' : `1px solid ${LS.border}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, background: state.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <IconGlyph name="doc" color={state.color} size={15} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: LS.text }}>{d.name}</div>
                  <div style={{ fontSize: 11.5, color: LS.muted, marginTop: 1 }}>
                    {sourceLabel}
                    {d.owner_name ? ` · Owner: ${d.owner_name}` : ''}
                    {d.expires_at ? ` · Expires ${format(new Date(d.expires_at), 'd MMM yyyy')}` : ''}
                    {d.review_at ? ` · Review ${format(new Date(d.review_at), 'd MMM yyyy')}` : ''}
                  </div>
                </div>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: state.color, background: state.bg, borderRadius: 20, padding: '5px 12px', flexShrink: 0 }}>{state.label}</span>
                {(d.storage_path || d.linked_policy_id || d.linked_staff_document_id) && (
                  <button type="button" style={smallBtn} onClick={() => open(d)}>Open</button>
                )}
                {isAdmin && (
                  <button type="button" style={smallBtn} onClick={() => setOpenId(openId === d.id ? null : d.id)}>{openId === d.id ? 'Close' : 'Manage'}</button>
                )}
              </div>

              {isAdmin && openId === d.id && (
                <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))', gap: 10 }}>
                  <button type="button" style={smallBtn} disabled={busy === `upload-${d.id}`}
                    onClick={() => { uploadTarget.current = d; fileRef.current?.click() }}>
                    {busy === `upload-${d.id}` ? 'Uploading…' : d.storage_path ? 'Replace file' : 'Upload file'}
                  </button>
                  <select style={inp} value={d.linked_policy_id || ''} aria-label="Link a policy"
                    onChange={e => patch(d.id, { linked_policy_id: e.target.value || null, linked_staff_document_id: null, storage_path: null, file_name: null, status: e.target.value ? 'have' : 'missing' })}>
                    <option value="">Link a policy…</option>
                    {policies.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </select>
                  <select style={inp} value={d.linked_staff_document_id || ''} aria-label="Link an HR document"
                    onChange={e => patch(d.id, { linked_staff_document_id: e.target.value || null, linked_policy_id: null, storage_path: null, file_name: null, status: e.target.value ? 'have' : 'missing' })}>
                    <option value="">Link an HR document…</option>
                    {staffDocs.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
                  </select>
                  <input style={inp} placeholder="Owner (e.g. Treasurer)" defaultValue={d.owner_name || ''} aria-label="Document owner"
                    onBlur={e => { if ((e.target.value || '') !== (d.owner_name || '')) patch(d.id, { owner_name: e.target.value.trim() || null }) }} />
                  <label style={{ fontSize: 12, color: LS.muted }}>Expires
                    <input type="date" style={{ ...inp, width: '100%' }} value={d.expires_at || ''} aria-label="Expiry date"
                      onChange={e => patch(d.id, { expires_at: e.target.value || null })} />
                  </label>
                  <label style={{ fontSize: 12, color: LS.muted }}>Review by
                    <input type="date" style={{ ...inp, width: '100%' }} value={d.review_at || ''} aria-label="Review date"
                      onChange={e => patch(d.id, { review_at: e.target.value || null })} />
                  </label>
                  {(d.storage_path || d.linked_policy_id || d.linked_staff_document_id) && (
                    <button type="button" style={smallBtn} disabled={busy === `remove-${d.id}`} onClick={() => removeFile(d)}>Remove file/link</button>
                  )}
                  <button type="button" style={{ ...smallBtn, color: 'var(--danger-text)' }} onClick={() => removeDoc(d)}>Delete from pack</button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {isAdmin && (showAdd ? (
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={newDoc.name} onChange={e => setNewDoc(n => ({ ...n, name: e.target.value }))} placeholder="Document name" style={{ ...inp, flex: 1 }} aria-label="New document name" />
          <button type="button" onClick={addDoc} style={{ padding: '9px 18px', borderRadius: 10, border: 'none', background: LS.gradient, color: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', minHeight: 44 }}>Add</button>
          <button type="button" onClick={() => setShowAdd(false)} style={{ padding: '9px 16px', borderRadius: 10, border: `1.5px solid ${LS.lavenderBorder}`, background: 'var(--surface)', color: LS.muted, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', minHeight: 44 }}>Cancel</button>
        </div>
      ) : (
        <button type="button" onClick={() => setShowAdd(true)} style={{
          display: 'flex', alignItems: 'center', gap: 7, padding: '9px 18px', borderRadius: 10, minHeight: 44,
          border: `1.5px solid ${LS.lavenderBorder}`, background: 'var(--surface)', color: LS.purpleDark, fontWeight: 700, fontSize: 12.5, cursor: 'pointer',
        }}>
          <IconGlyph name="plus" color={LS.purpleDark} size={13} /> Add document
        </button>
      ))}
    </div>
  )
}
