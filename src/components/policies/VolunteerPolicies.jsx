import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Icon from '../../lib/icons'
import { loadPolicies, openPolicy, categoryOf, ukDate } from '../../lib/policies'
import { glassCard } from '../volunteers/vp_shared'

// The volunteer portal's Policies section: the organisation's safeguarding
// policy first, then every other policy meant for volunteers. Opening one
// records that you read it, and a new version shows as "Updated".
export default function VolunteerPolicies({ org, user }) {
  const [policies, setPolicies] = useState(null)
  const [reads, setReads] = useState({})
  const [failed, setFailed] = useState('')

  useEffect(() => {
    let cancelled = false
    if (!org?.id) return undefined
    loadPolicies(org.id).then(list => { if (!cancelled) setPolicies(list) }).catch(() => { if (!cancelled) setPolicies([]) })
    if (user?.id) {
      supabase.from('org_policy_reads').select('policy_id, read_at').eq('user_id', user.id)
        .then(({ data }) => { if (!cancelled) setReads(Object.fromEntries((data || []).map(r => [r.policy_id, r.read_at]))) })
    }
    return () => { cancelled = true }
  }, [org?.id, user?.id])

  const open = async p => {
    setFailed('')
    if (await openPolicy(p)) setReads(r => ({ ...r, [p.id]: new Date().toISOString() }))
    else setFailed(p.id)
  }

  if (!policies) return <div style={{ textAlign: 'center', padding: 30, color: 'var(--text-faint)' }}>Loading…</div>
  const safeguarding = policies.find(p => p.is_safeguarding_policy)
  const rest = policies.filter(p => !p.is_safeguarding_policy)
  const stateOf = p => {
    const at = reads[p.id]
    if (!at) return { text: 'Not read yet', tone: 'var(--warn-text)' }
    if (new Date(at) < new Date(p.file_updated_at)) return { text: 'Updated since you read it', tone: 'var(--warn-text)' }
    return { text: `Read ${ukDate(at)}`, tone: 'var(--ok-text)' }
  }

  return (
    <div>
      <section aria-label="Safeguarding policy" style={{ ...glassCard({ padding: 16, marginBottom: 14 }) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', fontSize: 19, flexShrink: 0, background: 'var(--org-a10)', color: 'var(--org-ink)' }}><Icon name="🛡️" /></span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 900, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--text3)' }}>Safeguarding policy</div>
            <div style={{ fontSize: 15.5, fontWeight: 850, color: 'var(--text)', overflowWrap: 'anywhere' }}>{safeguarding ? safeguarding.title : 'Not added yet'}</div>
            {safeguarding
              ? <div style={{ fontSize: 12.5, fontWeight: 700, color: stateOf(safeguarding).tone, marginTop: 2 }}>{stateOf(safeguarding).text}</div>
              : <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2, lineHeight: 1.45 }}>{org?.name || 'Your organisation'} hasn't added it yet. Ask your session lead for a copy.</div>}
          </div>
        </div>
        {safeguarding && (
          <button type="button" onClick={() => open(safeguarding)} style={{ marginTop: 12, width: '100%', minHeight: 48, borderRadius: 14, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontWeight: 800, fontSize: 14.5, cursor: 'pointer', fontFamily: 'inherit' }}>
            Read the safeguarding policy
          </button>
        )}
        {failed && failed === safeguarding?.id && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: 'var(--danger-text)' }}>It couldn't be opened. Try again.</div>}
      </section>

      {rest.length > 0 && (
        <section aria-labelledby="vp-policies-head">
          <h2 id="vp-policies-head" style={{ margin: '0 0 8px', fontSize: 12.5, fontWeight: 900, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.6 }}>Our other policies</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {rest.map(p => {
              const st = stateOf(p)
              return (
                <button key={p.id} type="button" onClick={() => open(p)} style={{ ...glassCard({ padding: 13 }), display: 'flex', alignItems: 'center', gap: 12, minHeight: 56, width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', border: '1px solid var(--border)' }}>
                  <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, display: 'grid', placeItems: 'center', flexShrink: 0, background: 'var(--surface2)', color: 'var(--text2)' }}><Icon name={categoryOf(p.category).icon} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{p.title}</span>
                    <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: st.tone }}>{failed === p.id ? 'Couldn\'t open. Try again' : st.text}</span>
                  </span>
                  <span aria-hidden="true" style={{ color: 'var(--text3)' }}><Icon name="→" /></span>
                </button>
              )
            })}
          </div>
        </section>
      )}
    </div>
  )
}
