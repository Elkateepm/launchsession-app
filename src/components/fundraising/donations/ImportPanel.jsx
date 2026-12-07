import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { LS } from '../fundraisingShared'
import { IMPORT_FIELDS, IMPORT_TEMPLATE, guessMapping, normaliseRow, parseCsv, previewRows } from '../../../lib/csvImport'
import { todayInLondon } from '../../../lib/today'
import StepUpConfirm from '../StepUpConfirm'
import OrbitIcon from '../../orbit/OrbitIcon'

const btn = { minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
const ghost = { ...btn, background: 'var(--surface)', color: 'var(--text)', border: '1.5px solid var(--border)', fontWeight: 700 }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 16, marginBottom: 12 }
const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }
const pill = (bg, color) => ({ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 800, background: bg, color })

// Bring past donations in from a spreadsheet. The preview classifies every
// row (New / Duplicate / Invalid) before anything is written; the server
// re-checks on import and the whole batch can be undone until a gift in it
// has been thanked or claimed.
export default function ImportPanel({ org, campaigns = [], donations = [], supporters = [], caps, onChanged }) {
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState([])
  const [rawRows, setRawRows] = useState([])
  const [mapping, setMapping] = useState({})
  const [campaignId, setCampaignId] = useState('')
  const [batches, setBatches] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [stepUp, setStepUp] = useState(null)

  const loadBatches = useCallback(async () => {
    const { data } = await supabase.from('fundraising_import_batches').select('*').eq('org_id', org.id).order('created_at', { ascending: false }).limit(10)
    setBatches(data || [])
  }, [org.id])
  useEffect(() => { loadBatches() }, [loadBatches])

  const existing = useMemo(() => {
    const emailById = {}
    supporters.forEach(s => { emailById[s.id] = s.email || '' })
    return donations.map(d => ({ ...d, supporter_email: emailById[d.supporter_id] || '' }))
  }, [donations, supporters])

  const preview = useMemo(() => {
    if (!rawRows.length) return []
    const rows = rawRows.map(cells => normaliseRow(cells, mapping))
    return previewRows(rows, existing, todayInLondon())
  }, [rawRows, mapping, existing])

  const counts = useMemo(() => ({
    new: preview.filter(p => p.state === 'new').length,
    duplicate: preview.filter(p => p.state === 'duplicate').length,
    invalid: preview.filter(p => p.state === 'invalid').length,
  }), [preview])

  const onFile = async (file) => {
    setError(''); setNotice('')
    if (!file) return
    const text = await file.text()
    const parsed = parseCsv(text)
    if (!parsed.headers.length || !parsed.rows.length) { setError('That file has no data rows. Use the template to see the expected shape.'); return }
    setFileName(file.name)
    setHeaders(parsed.headers)
    setRawRows(parsed.rows)
    setMapping(guessMapping(parsed.headers))
  }

  const downloadTemplate = () => {
    const blob = new Blob([IMPORT_TEMPLATE], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'launchsession-donations-import.csv'; a.click()
    URL.revokeObjectURL(url)
  }

  const runImport = async () => {
    setBusy(true); setError(''); setNotice('')
    const rows = preview.filter(p => p.state === 'new').map(p => p.row)
    if (!campaignId) { setError('Choose a campaign for these gifts first.'); return }
    const { data, error: err } = await supabase.rpc('import_fundraising_donations', {
      p_file_name: fileName, p_campaign_id: campaignId, p_rows: rows,
    })
    setBusy(false)
    if (err) { setError(err.message); return }
    setNotice(`Imported ${data.imported} donation${data.imported === 1 ? '' : 's'} (${data.duplicates} duplicates skipped, ${data.invalid} invalid). Imported Gift Aid starts as declaration-needed.`)
    setRawRows([]); setHeaders([]); setFileName('')
    await loadBatches()
    if (onChanged) await onChanged()
  }

  const undo = (batch) => setStepUp({
    title: 'Undo this import?',
    body: `This removes the ${batch.imported_count} donation${batch.imported_count === 1 ? '' : 's'} from “${batch.file_name || 'the file'}”. It cannot be done once a gift has been thanked, claimed or refunded.`,
    confirmLabel: 'Undo import',
    action: async () => {
      const { data, error: err } = await supabase.rpc('undo_fundraising_import', { p_batch_id: batch.id })
      if (err) throw err
      setNotice(`Import undone — ${data.removed} donations removed.`)
      await loadBatches()
      if (onChanged) await onChanged()
    },
  })

  if (!caps.donor_details) return null

  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <OrbitIcon name="checklist" size={30} />
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: 'var(--text)', flex: 1 }}>Import donations (CSV)</h3>
        <button type="button" style={ghost} onClick={downloadTemplate}>Download template</button>
      </div>
      <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)', margin: '10px 0 0' }}>
        Bring in gifts recorded elsewhere. Every row is checked first — duplicates (same donor, date, amount and reference) are skipped, and imported Gift Aid starts as declaration-needed because a spreadsheet cannot carry a valid declaration.
      </p>
      {error && <div role="alert" style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginTop: 12 }}>{error}</div>}
      {notice && <div role="status" style={{ background: 'var(--ok-bg)', color: 'var(--ok-text)', borderRadius: 10, padding: '10px 12px', fontSize: 13.5, marginTop: 12 }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(240px,100%),1fr))', gap: 10, marginTop: 14 }}>
        <div>
          <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>CSV file</label>
          <input type="file" accept=".csv,text/csv" style={field} onChange={e => onFile(e.target.files?.[0])} aria-label="CSV file" />
        </div>
        <div>
          <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>Campaign for these gifts</label>
          <select style={field} value={campaignId} onChange={e => setCampaignId(e.target.value)} aria-label="Campaign for imported gifts">
            <option value="">Choose a campaign…</option>
            {campaigns.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {!campaigns.length && <div style={{ fontSize: 12.5, color: 'var(--warn-text)', marginTop: 6 }}>Create a campaign first — every gift belongs to one (a “General giving” campaign works).</div>}
        </div>
      </div>

      {headers.length > 0 && (
        <>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', marginTop: 16 }}>Match your columns</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 10, marginTop: 8 }}>
            {IMPORT_FIELDS.map(f => (
              <div key={f.key}>
                <label style={{ display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>{f.label}{f.required ? ' *' : ''}</label>
                <select style={field} value={mapping[f.key] ?? -1} aria-label={`Column for ${f.label}`}
                  onChange={e => setMapping(m => ({ ...m, [f.key]: Number(e.target.value) }))}>
                  <option value={-1}>Not in file</option>
                  {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
            <span style={pill('var(--ok-bg)', 'var(--ok-text)')}>{counts.new} new</span>
            <span style={pill('var(--warn-bg)', 'var(--warn-text)')}>{counts.duplicate} duplicates</span>
            <span style={pill('var(--danger-bg)', 'var(--danger-text)')}>{counts.invalid} invalid</span>
          </div>

          <div style={{ maxHeight: 260, overflowY: 'auto', marginTop: 10, border: '1px solid var(--border)', borderRadius: 10 }}>
            {preview.slice(0, 50).map((p, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', padding: '8px 12px', borderTop: i ? '1px solid var(--border)' : 'none', fontSize: 13.5 }}>
                <span style={{ flex: 1, minWidth: 160, color: 'var(--text)' }}>{p.row.donor_name || p.row.email || '—'} · £{Number(p.row.amount || 0).toFixed(2)} · {p.row.date || '—'}</span>
                {p.state === 'new' && <span style={pill('var(--ok-bg)', 'var(--ok-text)')}>New</span>}
                {p.state === 'duplicate' && <span style={pill('var(--warn-bg)', 'var(--warn-text)')}>Duplicate</span>}
                {p.state === 'invalid' && <span style={pill('var(--danger-bg)', 'var(--danger-text)')}>{p.problem}</span>}
              </div>
            ))}
            {preview.length > 50 && <div style={{ padding: '8px 12px', fontSize: 12.5, color: 'var(--text-faint)' }}>Showing first 50 of {preview.length} rows.</div>}
          </div>

          <button type="button" style={{ ...btn, marginTop: 14 }} disabled={busy || counts.new === 0 || !campaignId} onClick={runImport}>
            {busy ? 'Importing…' : `Import ${counts.new} donation${counts.new === 1 ? '' : 's'}`}
          </button>
        </>
      )}

      {batches.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Recent imports</div>
          {batches.map(b => (
            <div key={b.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', padding: '9px 0', borderTop: '1px solid var(--border)', fontSize: 13.5 }}>
              <span style={{ flex: 1, minWidth: 180, color: 'var(--text)' }}>{b.file_name || 'Import'} · {b.imported_count} imported · {b.duplicate_count} duplicates</span>
              {b.status === 'undone'
                ? <span style={pill('var(--surface-hover)', 'var(--text2)')}>Undone</span>
                : <button type="button" style={ghost} onClick={() => undo(b)}>Undo</button>}
            </div>
          ))}
        </div>
      )}

      {stepUp && <StepUpConfirm title={stepUp.title} body={stepUp.body} confirmLabel={stepUp.confirmLabel} onClose={() => setStepUp(null)} onConfirm={stepUp.action} />}
    </div>
  )
}
