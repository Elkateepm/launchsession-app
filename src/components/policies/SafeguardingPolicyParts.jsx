import React, { useRef, useState } from 'react'
import Icon from '../../lib/icons'
import { useSafeguardingPolicy } from './useSafeguardingPolicy'
import { openPolicy, savePolicy, checkPolicyFile, titleFromFileName, defaultReviewDate, POLICY_ACCEPT, ukDate } from '../../lib/policies'

// The organisation's chosen safeguarding policy, wherever it is offered:
// the Safeguarding Hub, Settings and the volunteer portal all read the same
// row from the Policies library.

// "Read our safeguarding policy", or nothing while there isn't one.
export function SafeguardingPolicyButton({ orgId, style, label = 'Read our safeguarding policy', fallback = null }) {
  const { policy, loading } = useSafeguardingPolicy(orgId)
  const [failed, setFailed] = useState(false)
  if (loading) return null
  if (!policy) return fallback
  const open = async () => { setFailed(!(await openPolicy(policy))) }
  return <>
    <button type="button" onClick={open} style={style}><Icon name="📄" /> {label}</button>
    {failed && <div role="alert" style={{ fontSize: 12.5, color: 'var(--danger-text)', marginTop: 4 }}>It couldn't be opened. Try again.</div>}
  </>
}

// Upload, replace or open the safeguarding policy in one card. Used in
// Settings → Safeguarding; the full library is one tap away.
export function SafeguardingPolicySetting({ org, onOpenLibrary }) {
  const { policy, loading, reload } = useSafeguardingPolicy(org?.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const inputRef = useRef(null)

  const upload = async file => {
    if (!file) return
    const problem = checkPolicyFile(file)
    if (problem) { setError(problem); return }
    setBusy(true); setError(''); setDone('')
    try {
      await savePolicy({
        orgId: org.id,
        policy,
        fields: policy
          ? { is_safeguarding_policy: true }
          : { title: titleFromFileName(file.name) || 'Safeguarding policy', category: 'safeguarding', is_safeguarding_policy: true, audience: 'everyone', review_due: defaultReviewDate() },
        file,
      })
      setDone(policy ? 'New version uploaded. Staff and volunteers now see it.' : 'Uploaded. Staff and volunteers can now open it.')
      await reload()
    } catch (e) { setError(e.message) }
    setBusy(false)
    if (inputRef.current) inputRef.current.value = ''
  }

  const btn = { minHeight: 44, padding: '0 16px', borderRadius: 10, fontSize: 13.5, fontWeight: 800, cursor: busy ? 'default' : 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 7 }
  if (loading) return <div style={{ height: 80 }} aria-hidden="true" />
  return (
    <div>
      {policy ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 12, padding: '12px 14px', border: '1px solid var(--border)', background: 'var(--surface2)', marginBottom: 12 }}>
          <span aria-hidden="true" style={{ width: 40, height: 40, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', flexShrink: 0 }}><Icon name="🛡️" /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{policy.title}</div>
            <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>Added {ukDate(policy.file_updated_at)}{policy.review_due ? ` · review ${ukDate(policy.review_due)}` : ''}</div>
          </div>
          <button type="button" onClick={() => openPolicy(policy)} style={{ ...btn, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>Open <Icon name="↗" /></button>
        </div>
      ) : (
        <div style={{ borderRadius: 12, padding: '14px 16px', marginBottom: 12, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 13.5, lineHeight: 1.5, fontWeight: 600 }}>
          No safeguarding policy yet. Once you upload it, every member of staff and every volunteer can open it, including from the volunteer portal.
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <label style={{ ...btn, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', opacity: busy ? 0.7 : 1 }}>
          <Icon name="⬆️" /> {busy ? 'Uploading…' : policy ? 'Upload a new version' : 'Upload safeguarding policy'}
          <input ref={inputRef} type="file" accept={POLICY_ACCEPT} disabled={busy} onChange={e => upload(e.target.files?.[0])} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
        </label>
        {onOpenLibrary && <button type="button" onClick={onOpenLibrary} style={{ ...btn, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)' }}>All policies <Icon name="→" /></button>}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 8 }}>PDF or Word, up to 20MB. It lives in Office → Policies with your other policies.</div>
      {error && <div role="alert" style={{ marginTop: 8, fontSize: 13, color: 'var(--danger-text)', fontWeight: 700 }}>{error}</div>}
      {done && <div role="status" style={{ marginTop: 8, fontSize: 13, color: 'var(--ok-text)', fontWeight: 700 }}>{done}</div>}
    </div>
  )
}
