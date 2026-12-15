import React, { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import Orbit from '../orbit/Orbit'
import { FIX_STEP, launchTitle, whenLabel } from '../../lib/launchCheck'
import { riskChipTarget } from '../riskassessments/SessionRiskRow'

// Orbit's pre-launch check: the card on the Calendar that walks through the
// next few sessions, and the checklist at the top of a session's sheet. Both
// read the same checks (lib/launchCheck.js), so the card never says "ready"
// while the sheet lists something missing.

const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, boxShadow: '0 1px 2px #0F172A0d' }
const stepButton = { width: 44, height: 44, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 22, lineHeight: 1, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'inherit', flexShrink: 0 }
const primaryButton = { minHeight: 44, padding: '0 18px', borderRadius: 12, border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 800, background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', whiteSpace: 'nowrap' }

/**
 * Where fixing a check leads: the part of the planner that holds it, or the
 * assessment itself on Risk Assessments. Null when this person cannot edit the
 * plan and there is nowhere useful to send them.
 */
export function fixTarget(check, session, { canPlan, canRisk = true, assessment } = {}) {
  if (check.key === 'risk') {
    if (!canPlan && !canRisk) return null
    return riskChipTarget(session, assessment && typeof assessment === 'object' ? assessment : null, { canPlan })
  }
  return canPlan ? ['planner', { editSessionId: session.id, editStep: FIX_STEP[check.key] }] : null
}

const ACTION = { lead: 'Choose', team: 'Add staff', people: 'Add', place: 'Add', capacity: 'Check' }
const actionFor = check => (check.key === 'risk' ? check.label.split(' ')[0] : ACTION[check.key] || 'Fix')

function Mark({ ok, size = 18 }) {
  return (
    <span aria-hidden="true" style={{
      width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'inline-grid', placeItems: 'center',
      fontSize: size * 0.6, fontWeight: 900, lineHeight: 1,
      background: ok ? 'var(--ok-text, #17724C)' : 'var(--warn-text, #92400E)', color: 'var(--surface, #fff)',
    }}>{ok ? '✓' : '!'}</span>
  )
}

function Chip({ check, onFix, big = false }) {
  const tone = check.ok
    ? { background: 'var(--ok-bg, var(--surface2))', color: 'var(--ok-text)', border: '1px solid transparent' }
    : { background: 'var(--warn-bg)', color: 'var(--warn-text)', border: '1px solid var(--warn-border, transparent)' }
  const style = { display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, padding: '4px 10px 4px 6px', borderRadius: 99, fontSize: 12.5, fontWeight: 750, fontFamily: 'inherit', maxWidth: '100%', ...tone }
  const text = <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{check.label}</span>
  if (check.ok || !onFix) return <span style={style}><Mark ok={check.ok} size={16} />{text}</span>
  return (
    // 44px on a phone, the app's smallest tap target; a mouse manages with 36.
    <button type="button" onClick={() => onFix(check)} style={{ ...style, cursor: 'pointer', minHeight: big ? 44 : 36 }} aria-label={`${check.label}. Sort it in the planner`}>
      <Mark ok={false} size={16} />{text}<span aria-hidden="true" style={{ opacity: .7 }}>›</span>
    </button>
  )
}

/**
 * The Calendar card. `items` are { session, checks, summary } for the next
 * few sessions, soonest first; `index` is the one showing.
 */
export function LaunchCard({ items, index, onStep, today, terms, mobile, onOpen, onFix, canFix = () => true }) {
  const item = items[index]
  if (!item) return null
  const { session: s, checks, summary } = item
  const first = index === 0
  const title = launchTitle(summary, { first, session: terms.session })
  const eyebrow = `${first ? 'Next up' : 'Coming up'} · ${whenLabel(s, today)}`
  const stepper = items.length > 1 && (
    <div role="group" aria-label={`Upcoming ${terms.sessions}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <button type="button" aria-label={`Previous ${terms.session}`} disabled={index === 0} onClick={() => onStep(index - 1)} style={{ ...stepButton, opacity: index === 0 ? .4 : 1, cursor: index === 0 ? 'default' : 'pointer' }}>‹</button>
      <span style={{ minWidth: 44, textAlign: 'center', fontSize: 12.5, fontWeight: 800, color: 'var(--text3)', fontVariantNumeric: 'tabular-nums' }}>{index + 1} of {items.length}</span>
      <button type="button" aria-label={`Next ${terms.session}`} disabled={index === items.length - 1} onClick={() => onStep(index + 1)} style={{ ...stepButton, opacity: index === items.length - 1 ? .4 : 1, cursor: index === items.length - 1 ? 'default' : 'pointer' }}>›</button>
    </div>
  )
  const open = <button type="button" onClick={() => onOpen(s)} style={{ ...primaryButton, flex: mobile ? 1 : undefined }}>{summary.ready ? 'Open it' : 'Get it ready'}</button>

  return (
    <section aria-label="Launch check" style={{ ...card, padding: mobile ? 14 : '14px 16px', marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: mobile ? 'flex-start' : 'center', gap: mobile ? 12 : 16 }}>
        {/* Keyed on the session so Orbit re-enters as you step through. */}
        <Orbit key={s.id} mood={summary.mood} size={mobile ? 48 : 60} bob />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div aria-live="polite">
            <div style={{ fontSize: 11, fontWeight: 850, letterSpacing: .8, textTransform: 'uppercase', color: 'var(--org-ink)' }}>{eyebrow}</div>
            <div style={{ fontSize: mobile ? 15 : 16.5, fontWeight: 850, color: 'var(--text)', lineHeight: 1.3, marginTop: 2 }}>{title}</div>
            <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 1, overflowWrap: 'anywhere' }}>{s.title || `Untitled ${terms.session}`}</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
            {checks.map(c => <Chip key={c.key} check={c} big={mobile} onFix={onFix && canFix(c, s) ? check => onFix(check, s) : null} />)}
          </div>
        </div>
        {!mobile && <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>{stepper}{open}</div>}
      </div>
      {mobile && <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>{stepper}{open}</div>}
    </section>
  )
}

/** The checklist at the top of a session's sheet. */
export function LaunchChecklist({ checks, summary, terms, onFix, canFix = () => true }) {
  const open = checks.filter(c => !c.ok)
  const fixable = open.some(c => onFix && canFix(c))
  return (
    <section aria-label="Ready for launch?" style={{ borderRadius: 14, border: `1px solid ${summary.ready ? 'var(--ok-border, var(--border))' : 'var(--border)'}`, background: summary.ready ? 'var(--ok-bg, var(--surface2))' : 'var(--surface2)', padding: 12, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <Orbit mood={summary.ready ? 'celebrating-face' : summary.mood} size={40} />
        <div style={{ minWidth: 0 }}>
          <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 850, color: summary.ready ? 'var(--ok-text)' : 'var(--text)' }}>{summary.ready ? 'Ready for launch' : launchTitle(summary, { first: false })}</h3>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>
            {summary.ready ? `Everything Orbit checks before a ${terms.session} is in place.` : fixable ? 'Sort each one where it lives.' : `Whoever plans your ${terms.sessions} can sort these.`}
          </div>
        </div>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
        {[...open, ...checks.filter(c => c.ok)].map(c => (
          <li key={c.key} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 48, padding: '4px 4px 4px 6px', borderRadius: 10, background: c.ok ? 'transparent' : 'var(--surface)' }}>
            <Mark ok={c.ok} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: c.ok ? 650 : 800, color: c.ok ? 'var(--text2)' : 'var(--text)', overflowWrap: 'anywhere' }}>{c.label}</span>
            {!c.ok && onFix && canFix(c) && (
              <button type="button" onClick={() => onFix(c)} style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }}>
                {actionFor(c)} →
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The leader's name, for "Led by …". Uses a name already loaded when there is one. */
export function useLeadName(leadId, known) {
  const [name, setName] = useState(known || '')
  useEffect(() => {
    if (known) { setName(known); return undefined }
    if (!leadId) { setName(''); return undefined }
    let cancelled = false
    Promise.resolve(supabase.from('user_profiles').select('full_name').eq('id', leadId).maybeSingle())
      .then(({ data }) => { if (!cancelled) setName(data?.full_name || '') })
      .catch(() => {})
    return () => { cancelled = true }
  }, [leadId, known])
  return name
}
