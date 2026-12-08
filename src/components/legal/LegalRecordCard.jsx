import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { LEGAL_DOCS, formatLegalVersion } from '../../lib/legalVersions'

// Settings → Billing: which versions of the Terms and DPA this organisation
// has accepted, when and by whom, with links to read them and every earlier
// version. Owners and admins only (the caller decides); the RPC also hides
// who accepted from anyone else.
export default function LegalRecordCard({ fetchStatus = defaultFetch }) {
  const [status, setStatus] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    fetchStatus().then(s => { if (live) setStatus(s) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [fetchStatus])

  const docs = status?.documents || []
  return (
    <section aria-labelledby="ls-legal-record" style={{
      marginTop: 20, background: 'var(--surface, #fff)', border: '1px solid var(--border)',
      borderRadius: 16, padding: '18px 20px',
    }}>
      <h3 id="ls-legal-record" style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Agreements</h3>
      <p style={{ margin: '0 0 12px', fontSize: 13.5, lineHeight: 1.55, color: 'var(--text3)' }}>
        The terms your organisation has agreed with LaunchSession, including how we look after
        young people's records for you.
      </p>
      {failed && <div style={{ fontSize: 13, color: 'var(--text3)' }}>This could not be loaded. Try again later.</div>}
      {!failed && !status && <div style={{ fontSize: 13, color: 'var(--text3)' }}>Loading…</div>}
      {docs.map(d => (
        <div key={d.document} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', padding: '10px 0', borderTop: '1px solid var(--border)', flexWrap: 'wrap' }}>
          <a href={LEGAL_DOCS[d.document]?.href || d.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            {LEGAL_DOCS[d.document]?.title || d.document} <span style={{ color: 'var(--text3)', fontWeight: 600 }}>· {formatLegalVersion(d.version)}</span>
          </a>
          <span style={{ fontSize: 12.5, color: d.accepted ? 'var(--text3)' : '#B45309', fontWeight: 600 }}>
            {d.accepted
              ? `Accepted ${formatLegalVersion(String(d.accepted_at || '').slice(0, 10))}${d.accepted_by_name ? ` by ${d.accepted_by_name}` : ''}`
              : 'Not yet accepted: you will be asked when you next open LaunchSession'}
          </span>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 10, fontSize: 13 }}>
        {['privacy', 'subprocessors', 'safeguarding', 'legal'].map(k => (
          <a key={k} href={LEGAL_DOCS[k].href} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--org-primary, #1B9AAA)', fontWeight: 700 }}>{LEGAL_DOCS[k].title}</a>
        ))}
      </div>
    </section>
  )
}

async function defaultFetch() {
  const { data, error } = await supabase.rpc('org_legal_status')
  if (error) throw error
  return data
}
