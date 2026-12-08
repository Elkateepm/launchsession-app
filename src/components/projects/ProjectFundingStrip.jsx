import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'

// Funding visibility on a project: campaigns raising for it and grants
// awarded to it, with restricted labels. RLS decides who sees anything —
// members without fundraising access simply get no rows and no strip.
export default function ProjectFundingStrip({ org, projectId, onNavigate }) {
  const [campaigns, setCampaigns] = useState([])
  const [awards, setAwards] = useState([])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const [{ data: c }, { data: a }] = await Promise.all([
        supabase.from('fundraising_campaigns').select('id, name, raised, target_amount, restricted_fund_label, status').eq('org_id', org.id).eq('linked_project_id', projectId),
        supabase.from('grant_applications').select('id, custom_name, stage, amount_awarded, restricted_fund_label, grants(name, funder_name)').eq('org_id', org.id).eq('project_id', projectId),
      ])
      if (cancelled) return
      setCampaigns(c || [])
      setAwards((a || []).filter(x => x.stage === 'awarded'))
    })()
    return () => { cancelled = true }
  }, [org.id, projectId])

  if (!campaigns.length && !awards.length) return null

  const money = (n) => `£${Number(n || 0).toLocaleString('en-GB', { maximumFractionDigits: 0 })}`
  const awardedTotal = awards.reduce((s, a) => s + Number(a.amount_awarded || 0), 0)

  return (
    <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '16px 18px', marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 900, color: 'var(--text)', flex: 1 }}>Funding for this project</h2>
        {onNavigate && (
          <button type="button" onClick={() => onNavigate('fundraising')}
            style={{ minHeight: 40, padding: '8px 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' }}>
            Open Fundraising
          </button>
        )}
      </div>
      {campaigns.map(c => {
        const pct = c.target_amount ? Math.min(100, Math.round((Number(c.raised || 0) / Number(c.target_amount)) * 100)) : null
        return (
          <div key={c.id} style={{ padding: '10px 0', borderTop: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 13.5 }}>
              <span style={{ flex: 1, minWidth: 160, fontWeight: 700, color: 'var(--text)' }}>{c.name}</span>
              <span style={{ color: 'var(--text2)' }}>{money(c.raised)}{c.target_amount ? ` of ${money(c.target_amount)}` : ''}</span>
              {c.restricted_fund_label && <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 800, background: 'var(--warn-bg)', color: 'var(--warn-text)' }}>Restricted: {c.restricted_fund_label}</span>}
            </div>
            {pct != null && (
              <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-hover)', marginTop: 8, overflow: 'hidden' }} role="img" aria-label={`${pct}% of target`}>
                <div style={{ width: `${pct}%`, height: '100%', background: 'var(--org-solid, #1B9AAA)' }} />
              </div>
            )}
          </div>
        )
      })}
      {awards.map(a => (
        <div key={a.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--border)', fontSize: 13.5 }}>
          <span style={{ flex: 1, minWidth: 160, fontWeight: 700, color: 'var(--text)' }}>{a.grants?.name || a.custom_name || 'Grant'}{a.grants?.funder_name ? ` · ${a.grants.funder_name}` : ''}</span>
          <span style={{ color: 'var(--ok-text)', fontWeight: 800 }}>Awarded {money(a.amount_awarded)}</span>
          {a.restricted_fund_label && <span style={{ padding: '2px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 800, background: 'var(--warn-bg)', color: 'var(--warn-text)' }}>Restricted: {a.restricted_fund_label}</span>}
        </div>
      ))}
      {awards.length > 0 && <div style={{ fontSize: 12.5, color: 'var(--text-faint)', marginTop: 6 }}>Total grant income for this project: {money(awardedTotal)}</div>}
    </div>
  )
}
