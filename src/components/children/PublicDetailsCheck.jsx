import React, { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { CHECK_FIELDS, CHECK_SECTIONS, tokenFromPath } from '../../lib/detailsCheck'
import { GENDERS, ETHNICITY_GROUPS, RELIGIONS, YEAR_GROUPS, ANSWERS, CONSENTS } from '../../lib/youngPersonFields'

// /update-details/<token>: the form a family opens from a details-check
// email. It arrives filled in with what the organisation holds. Whatever they
// send goes to staff to accept; nothing on the record changes from here. The
// token is the only key: no sign-in, nothing about the person in the address.

const isHex = v => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v)
const inp = { width: '100%', boxSizing: 'border-box', minHeight: 46, padding: '11px 13px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 15, fontFamily: 'inherit', outline: 'none', background: 'var(--surface)', color: 'var(--text)' }
const area = { ...inp, minHeight: 72, resize: 'vertical' }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: '18px 18px 8px', marginBottom: 14 }
const CONSENT_WORDS = Object.fromEntries(CONSENTS)
const BOOL_KEYS = new Set(CHECK_FIELDS.filter(f => f.kind === 'bool').map(f => f.key))
const LONG = new Set(['allergies', 'medical_notes', 'medication_details', 'sen', 'behaviour_plan_notes'])

function Shell({ org, children }) {
  const primary = isHex(org?.primary_color) ? org.primary_color : '#1B9AAA'
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--bg, #F6F8FC)', '--dc-accent': primary }}>
      <div style={{ background: `linear-gradient(135deg, ${primary}, ${isHex(org?.secondary_color) ? org.secondary_color : primary})`, padding: '26px 20px 22px', textAlign: 'center' }}>
        {org?.logo_url && <img src={org.logo_url} alt="" style={{ maxHeight: 52, maxWidth: 180, objectFit: 'contain', background: '#fff', borderRadius: 12, padding: '6px 10px', marginBottom: 10 }} />}
        <div style={{ fontSize: 20, fontWeight: 900, color: '#fff' }}>{org?.name || 'Details check'}</div>
      </div>
      <main style={{ maxWidth: 620, margin: '0 auto', padding: '18px 16px 40px' }}>{children}</main>
    </div>
  )
}

function Message({ org, icon, title, children }) {
  return (
    <Shell org={org}>
      <div style={{ ...card, textAlign: 'center', padding: '30px 22px' }}>
        <div style={{ fontSize: 40 }} aria-hidden="true">{icon}</div>
        <h1 style={{ fontSize: 21, fontWeight: 900, color: 'var(--text)', margin: '10px 0 8px' }}>{title}</h1>
        <p style={{ fontSize: 14.5, color: 'var(--text2)', lineHeight: 1.6, margin: 0 }}>{children}</p>
      </div>
    </Shell>
  )
}

function Choice({ label, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', border: '1.5px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
      {ANSWERS.map(([k, l], i) => {
        const on = value === k
        return (
          <button key={k} type="button" role="radio" aria-checked={on} onClick={() => onChange(on ? '' : k)}
            style={{ flex: 1, minHeight: 44, border: 'none', borderLeft: i ? '1px solid var(--border)' : 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, background: on ? 'var(--dc-accent)' : 'var(--surface)', color: on ? '#fff' : 'var(--text2)' }}>
            {k === 'not_sure' ? 'Not sure' : l}
          </button>
        )
      })}
    </div>
  )
}

function YesNo({ label, value, onChange }) {
  return (
    <button type="button" role="switch" aria-checked={value} onClick={() => onChange(!value)}
      style={{ width: '100%', minHeight: 48, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderRadius: 10, border: `1.5px solid ${value ? 'var(--dc-accent)' : 'var(--border)'}`, background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 600, textAlign: 'left' }}>
      <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 13, background: value ? 'var(--dc-accent)' : 'transparent', color: '#fff', border: value ? 'none' : '1.5px solid var(--border)' }}>{value ? '✓' : ''}</span>
      {label}
    </button>
  )
}

function Select({ label, value, onChange, options }) {
  const list = value && !options.includes(value) ? [...options, value] : options
  return (
    <select aria-label={label} value={value || ''} onChange={e => onChange(e.target.value)} style={{ ...inp, appearance: 'auto' }}>
      <option value="">Choose…</option>
      {list.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  )
}

const ETHNICITIES = [...ETHNICITY_GROUPS.flatMap(([, l]) => l), 'Prefer not to say']

export default function PublicDetailsCheck({ token: tokenProp }) {
  const token = useMemo(() => tokenProp || tokenFromPath(window.location.pathname), [tokenProp])
  const [data, setData] = useState(null)
  const [person, setPerson] = useState({})
  const [consents, setConsents] = useState({})
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) { setData({ state: 'invalid' }); return }
    supabase.rpc('get_details_check', { p_token: token }).then(({ data: d, error: e }) => {
      if (e || !d) { setData({ state: 'error' }); return }
      setData(d)
      if (d.state === 'open') {
        // Blanks become '' and unset ticks false, so every control is controlled.
        setPerson(Object.fromEntries(Object.entries(d.person || {}).map(([k, v]) => [k, BOOL_KEYS.has(k) ? v === true : (v ?? '')])))
        setConsents(Object.fromEntries(CONSENTS.map(([k]) => [k, d.consents?.[k] === true])))
      }
    })
  }, [token])

  if (!data) return <Shell org={null}><div style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>Loading…</div></Shell>
  if (data.state === 'invalid' || data.state === 'error') return <Message org={data.org} icon="🔗" title="This link doesn't work">Please check you opened the whole link from the email, or ask the organisation to send a new one.</Message>
  if (data.state === 'expired') return <Message org={data.org} icon="⏳" title="This link has expired">Please ask {data.org?.name || 'the organisation'} to send a new one.</Message>
  if (data.state === 'done' || done) {
    return (
      <Message org={data.org} icon="✅" title="Thank you">
        {done === 'submitted'
          ? `Your changes have gone to ${data.org?.name || 'the organisation'}. They will check them and update the record.`
          : `${data.org?.name || 'The organisation'} now knows the details are up to date. You can close this page.`}
      </Message>
    )
  }

  const adult = data.adult === true
  const name = (person.first_name || '').trim()
  const set = (k, v) => setPerson(p => ({ ...p, [k]: v }))

  const send = async (unchanged = false) => {
    if (sending) return
    if (!name) { setError('A first name is needed.'); return }
    setSending(true); setError('')
    const { data: r, error: e } = await supabase.rpc('submit_details_check', {
      p_token: token, p_person: unchanged ? data.person : person, p_consents: unchanged ? data.consents || {} : consents,
    })
    setSending(false)
    if (e) { setError(e.message || 'That did not send. Please try again.'); return }
    setDone(r === 'submitted' ? 'submitted' : 'confirmed')
    window.scrollTo?.(0, 0)
  }

  const field = f => {
    const label = adult && f.adultLabel ? f.adultLabel : f.label
    if (f.kind === 'consent' || (adult && f.childOnly)) return null
    if (f.kind === 'bool') return <div key={f.key} style={{ marginBottom: 10 }}><YesNo label={label} value={!!person[f.key]} onChange={v => set(f.key, v)} /></div>
    if (f.key === 'medication_details' && !person.takes_medication) return null
    if (f.key === 'behaviour_plan_notes' && !person.has_behaviour_plan) return null
    let control
    if (f.kind === 'answer') control = <Choice label={label} value={person[f.key]} onChange={v => set(f.key, v)} />
    else if (f.key === 'gender') control = <Select label={label} value={person.gender} onChange={v => set('gender', v)} options={GENDERS} />
    else if (f.key === 'ethnicity') control = <Select label={label} value={person.ethnicity} onChange={v => set('ethnicity', v)} options={ETHNICITIES} />
    else if (f.key === 'religion') control = <Select label={label} value={person.religion} onChange={v => set('religion', v)} options={RELIGIONS} />
    else if (f.key === 'year_group') control = <Select label={label} value={person.year_group} onChange={v => set('year_group', v)} options={YEAR_GROUPS} />
    else if (LONG.has(f.key)) control = <textarea aria-label={label} style={area} value={person[f.key] || ''} onChange={e => set(f.key, e.target.value)} />
    else control = (
      <input aria-label={label} style={{ ...inp, ...(f.kind === 'postcode' ? { textTransform: 'uppercase' } : {}) }}
        type={f.kind === 'date' ? 'date' : f.kind === 'email' ? 'email' : /phone/.test(f.key) ? 'tel' : 'text'}
        value={person[f.key] || ''} onChange={e => set(f.key, e.target.value)} />
    )
    return (
      <label key={f.key} style={{ display: 'block', marginBottom: 14 }}>
        <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginBottom: 5 }}>{label}</span>
        {control}
      </label>
    )
  }

  return (
    <Shell org={data.org}>
      <div style={{ ...card, paddingBottom: 18 }}>
        <h1 style={{ fontSize: 21, fontWeight: 900, color: 'var(--text)', margin: '0 0 6px' }}>{adult || !name ? 'Are these details still right?' : `Are ${name}'s details still right?`}</h1>
        <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.6, margin: '0 0 14px' }}>
          This is what {data.org?.name || 'the organisation'} holds. Change anything that is out of date and press Send. {data.org?.name || 'They'} will check any changes before saving them.
        </p>
        <button type="button" onClick={() => send(true)} disabled={sending}
          style={{ width: '100%', minHeight: 50, borderRadius: 12, border: '1.5px solid var(--dc-accent)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
          ✓ Everything is correct
        </button>
      </div>

      {CHECK_SECTIONS.map(([id, title]) => (
        <section key={id} style={card} aria-labelledby={`dc-${id}`}>
          <h2 id={`dc-${id}`} style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', margin: '0 0 14px' }}>{id === 'contact' && !adult ? 'Parent or carer and emergency contact' : title}</h2>
          {CHECK_FIELDS.filter(f => f.section === id).map(field)}
          {id === 'consents' && CONSENTS.map(([k]) => (
            <div key={k} style={{ marginBottom: 10 }}>
              <YesNo label={`I agree to: ${CONSENT_WORDS[k]}`} value={!!consents[k]} onChange={v => setConsents(c => ({ ...c, [k]: v }))} />
            </div>
          ))}
        </section>
      ))}

      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '10px 12px', marginBottom: 12 }}>{error}</div>}
      <button type="button" onClick={() => send(false)} disabled={sending}
        style={{ width: '100%', minHeight: 52, borderRadius: 12, border: 'none', background: 'var(--dc-accent)', color: '#fff', fontSize: 15.5, fontWeight: 800, cursor: sending ? 'default' : 'pointer', opacity: sending ? 0.6 : 1, fontFamily: 'inherit' }}>
        {sending ? 'Sending…' : 'Send'}
      </button>
      <p style={{ fontSize: 12, color: 'var(--text3)', textAlign: 'center', marginTop: 12, lineHeight: 1.5 }}>This link works once. Please don't share it: it opens these details.</p>
    </Shell>
  )
}
