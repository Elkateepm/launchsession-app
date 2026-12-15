// The session reflection, shared by the planner and Home's post-session
// review. One row per session (session_reflections), written by the quick
// one-page version or the full stepped version; both write the same row, and
// a draft on this device survives until it saves. Follow-up actions go to
// session_follow_up_actions. It lives here, rather than in SessionPlanner,
// so Home can open the same modal without the planner.
import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import SessionSheet from './SessionSheet'
import { loadDraft, saveDraft, clearDraft, pruneDrafts } from '../../lib/reflectionDraft'

function ReflectionField({ i, children }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: Math.min(i * 0.04, 0.3) }}
      style={{ marginBottom: 18 }}
    >
      {children}
    </motion.div>
  )
}

const REFLECT_STEPS = [
  { key: 'rating',   title: 'Quick pulse',     emoji: '⭐' },
  { key: 'evidence', title: 'Change observed', emoji: '🎯' },
  { key: 'learning', title: 'Voice & learning', emoji: '💬' },
  { key: 'people',   title: 'Who showed up',  emoji: '👥' },
  { key: 'actions',  title: 'Next actions',    emoji: '✅' },
  { key: 'wrap',     title: 'Wrap it up',     emoji: '✨' },
]

const RATING_REACTIONS = {
  0: { emoji: '🤔', text: 'Tap a star to rate the session' },
  1: { emoji: '😬', text: "Tough one — let's capture what happened" },
  2: { emoji: '😐', text: 'A mixed session — room to improve' },
  3: { emoji: '🙂', text: 'Solid session overall!' },
  4: { emoji: '😄', text: 'Great session — nice work!' },
  5: { emoji: '🤩', text: 'Brilliant! Absolutely smashed it.' },
}

// An unpicked star must not look picked. Every star was a full yellow emoji,
// so five unpicked stars read as "already 5 out of 5": people filled in the
// rest, never tapped a star, and could not work out why they could not save
// or go on (Livity, 9 Dec 2026). Unpicked stars are now grey.
const starFace = lit => ({ display: 'inline-block', filter: lit ? 'none' : 'grayscale(1)', opacity: lit ? 1 : 0.4, transition: 'filter 0.15s, opacity 0.15s' })

// Shown when someone tries to save or go on without a rating.
function RatingNudge() {
  return (
    <div role="alert" style={{ marginTop: 10, fontSize: 12.5, fontWeight: 700, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '8px 12px' }}>
      Tap a star to say how the session went, 1 to 5. It's the one thing needed to save.
    </div>
  )
}

const nudgeRing = on => (on ? { outline: '2px solid var(--danger-text)', outlineOffset: 6, borderRadius: 14 } : {})

// The one-page reflection: a rating, one thing that worked, one thing to
// change, one follow-up and the safeguarding tick. About a minute on a phone
// at the end of a session. Everything it writes is the same row the full
// reflection writes, so "Add more detail" carries on rather than starting again.
function QuickReflectionBody({ form, set, actions, setActions, primary, secondary, isMobile, error, saving, existing, restored, onStartOver, onMore, onSave, ta, label, hint, setFocused }) {
  const [hover, setHover] = useState(0)
  const [nudge, setNudge] = useState(false)
  const starsRef = React.useRef(null)
  const first = actions[0] || null
  const setAction = patch => setActions(a => (a.length ? a.map((x, i) => (i === 0 ? { ...x, ...patch } : x)) : [{ title: '', owner_id: '', due_date: '', status: 'open', ...patch }]))
  const ready = form.overall_rating > 0
  const shown = hover || form.overall_rating
  return (
    <>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--org-ink)', textTransform: 'uppercase', letterSpacing: 0.5, flex: 1 }}>⚡ Quick reflection · about a minute</span>
        <button onClick={onMore} style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 800, fontSize: 12, cursor: 'pointer', minHeight: 32 }}>Full version →</button>
      </div>
      {restored && <div role="status" style={{ padding: '9px 20px', background: 'var(--org-a05)', borderBottom: '1px solid var(--border)', fontSize: 12, color: 'var(--text2)', display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0 }}>
        <span style={{ flex: 1 }}>Picked up where you left off on this device.</span>
        <button onClick={onStartOver} style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 800, cursor: 'pointer', minHeight: 32 }}>Start over</button>
      </div>}
      <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: isMobile ? 16 : 24, WebkitOverflowScrolling: 'touch' }}>
        {error && <div role="alert" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', borderRadius: 8, padding: '8px 12px', marginBottom: 16, fontSize: 12, fontWeight: 600 }}><Icon name="⚠️" /> {error}</div>}

        <ReflectionField i={0}>
          <label style={label} id="quick-rating">How did it go?</label>
          <div ref={starsRef} role="radiogroup" aria-labelledby="quick-rating" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', ...nudgeRing(nudge && !ready) }}>
            {[1, 2, 3, 4, 5].map(n => {
              const lit = shown >= n
              return (
                <motion.button key={n} role="radio" aria-checked={form.overall_rating === n} aria-label={`${n} out of 5`}
                  whileTap={{ scale: 0.9 }} onMouseEnter={() => setHover(n)} onMouseLeave={() => setHover(0)} onClick={() => { set('overall_rating', n); setNudge(false) }}
                  style={{ width: 48, height: 48, borderRadius: 13, border: `1.5px solid ${lit ? '#F59E0B' : 'var(--border, #E5E7EB)'}`, background: lit ? 'linear-gradient(135deg,var(--warn-bg),#FDE68A)' : 'var(--surface, #fff)', cursor: 'pointer', fontSize: 20 }}><span style={starFace(lit)}>⭐</span></motion.button>
              )
            })}
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)', marginLeft: 4 }}>{shown ? `${RATING_REACTIONS[shown].emoji} ${RATING_REACTIONS[shown].text}` : 'Not rated yet'}</span>
          </div>
          {nudge && !ready && <RatingNudge />}
        </ReflectionField>

        <ReflectionField i={1}>
          <label style={label} htmlFor="quick-well">One thing that went well</label>
          <textarea id="quick-well" style={{ ...ta('qwell'), minHeight: 72 }} onFocus={() => setFocused('qwell')} onBlur={() => setFocused(null)} value={form.what_went_well} onChange={e => set('what_went_well', e.target.value)} placeholder="What is worth doing again?" />
        </ReflectionField>

        <ReflectionField i={2}>
          <label style={label} htmlFor="quick-change">One thing to change</label>
          <textarea id="quick-change" style={{ ...ta('qchange'), minHeight: 72 }} onFocus={() => setFocused('qchange')} onBlur={() => setFocused(null)} value={form.what_could_improve} onChange={e => set('what_could_improve', e.target.value)} placeholder="What would you do differently next time?" />
        </ReflectionField>

        <ReflectionField i={3}>
          <label style={label} htmlFor="quick-action">Anything to follow up? <span style={{ fontWeight: 600, color: 'var(--text3)' }}>(optional)</span></label>
          <div style={hint}>It becomes an action with you as owner, and shows in Needs review until it is done.</div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 160px', gap: 8 }}>
            <input id="quick-action" style={{ ...ta('qaction'), minHeight: 44, height: 44, resize: 'none' }} onFocus={() => setFocused('qaction')} onBlur={() => setFocused(null)} value={first?.title || ''} onChange={e => setAction({ title: e.target.value })} placeholder="e.g. Call home about two missed weeks" />
            <input type="date" aria-label="Follow-up due date" value={first?.due_date || ''} onChange={e => setAction({ due_date: e.target.value })} style={{ ...ta('qdue'), minHeight: 44, height: 44, padding: '6px 9px' }} />
          </div>
          {actions.length > 1 && <div style={{ ...hint, marginTop: 6, marginBottom: 0 }}>+ {actions.length - 1} more in the full version.</div>}
        </ReflectionField>

        <ReflectionField i={4}>
          <label style={label}>Run it again as it was?</label>
          <div style={{ display: 'flex', gap: 8 }}>
            {[{ key: true, text: '👍 Yes' }, { key: false, text: '✏️ With changes' }].map(o => {
              const on = form.would_repeat === o.key
              return <button key={String(o.key)} aria-pressed={on} onClick={() => set('would_repeat', on ? null : o.key)} style={{ flex: 1, minHeight: 44, borderRadius: 11, border: on ? `2px solid ${primary}` : '1px solid var(--border)', background: on ? 'var(--org-a10)' : 'var(--surface)', color: on ? 'var(--org-ink)' : 'var(--text2)', fontWeight: 800, cursor: 'pointer' }}>{o.text}</button>
            })}
          </div>
        </ReflectionField>

        <ReflectionField i={5}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${form.safeguarding_flag ? '#DC2626' : 'var(--border, #E5E7EB)'}`, background: form.safeguarding_flag ? 'var(--danger-bg)' : 'var(--surface2, #F9FAFB)', cursor: 'pointer' }}>
            <input type="checkbox" checked={form.safeguarding_flag} onChange={e => set('safeguarding_flag', e.target.checked)} style={{ width: 18, height: 18, accentColor: 'var(--danger-text)' }} />
            <span>
              <span style={{ display: 'block', fontSize: 13, fontWeight: 700, color: form.safeguarding_flag ? '#DC2626' : 'var(--text, #111)' }}>🛡️ Flag for safeguarding follow-up</span>
              <span style={{ display: 'block', fontSize: 11, color: 'var(--text3, #9CA3AF)' }}>Log the concern itself in the Safeguarding Hub.</span>
            </span>
          </label>
        </ReflectionField>
      </div>
      <div style={{ padding: '14px 20px calc(14px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--border)', display: 'flex', gap: 10, flexShrink: 0, background: 'var(--surface, #fff)' }}>
        <button onClick={onMore} style={{ minHeight: 44, padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface, #fff)', color: 'var(--text2, #374151)', fontWeight: 700, cursor: 'pointer' }}>Add more detail</button>
        <motion.button whileTap={{ scale: 0.97 }} disabled={saving}
          onClick={() => { if (ready) onSave(); else { setNudge(true); starsRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }) } }}
          style={{ minHeight: 44, flex: 1, padding: 12, borderRadius: 12, border: 'none', background: saving ? 'var(--text-faint)' : `linear-gradient(135deg, ${primary}, ${secondary})`, opacity: ready ? 1 : 0.75, color: '#fff', fontWeight: 800, fontSize: 14, cursor: saving ? 'default' : 'pointer' }}>
          {saving ? 'Saving…' : !ready ? 'Rate the session to save' : existing ? 'Update reflection' : 'Save reflection'}
        </motion.button>
      </div>
    </>
  )
}

export default function ReflectionModal({ session, org, onClose, existing, plannedOutcomes = [], existingActions = [], teamMembers = [], onSaved }) {
  const primary = org?.primary_color || '#1B9AAA'
  const secondary = org?.secondary_color || '#7C3AED'
  const isMobile = useIsMobile()
  // A new reflection opens as the one-page quick version; a saved one opens in
  // full, since that is where its detail lives. A draft on this phone wins over
  // both, so a half-written reflection comes back as it was left.
  const [draft] = useState(() => { pruneDrafts(); return loadDraft(org?.id, session?.id, { existingUpdatedAt: existing?.updated_at }) })
  const [mode, setMode] = useState(draft?.mode || (existing ? 'full' : 'quick'))
  const [restored, setRestored] = useState(!!draft)
  const [step, setStep] = useState(0)
  const [direction, setDirection] = useState(1)
  const blankForm = () => ({
    overall_rating: existing?.overall_rating || 0,
    engagement_rating: existing?.engagement_rating || 0,
    inclusion_rating: existing?.inclusion_rating || 0,
    outcomes_observed: existing?.outcomes_observed || [],
    evidence_notes: existing?.evidence_notes || '',
    participant_voice: existing?.participant_voice || '',
    learning_tags: existing?.learning_tags || [],
    what_went_well: existing?.what_went_well || '',
    what_could_improve: existing?.what_could_improve || '',
    attendance_notes: existing?.attendance_notes || '',
    behaviour_notes: existing?.behaviour_notes || '',
    staffing_notes: existing?.staffing_notes || '',
    would_repeat: existing?.would_repeat ?? null,
    safeguarding_flag: existing?.safeguarding_flag || false,
    reflection: existing?.reflection || '',
  })
  const [form, setForm] = useState(() => (draft?.form ? { ...blankForm(), ...draft.form } : blankForm()))
  const [actions, setActions] = useState(() => (draft?.actions ? draft.actions : existingActions.length ? existingActions : []))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [hoverStar, setHoverStar] = useState(0)
  const [focused, setFocused] = useState(null)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  // Keep a draft on this device while writing; it goes once the reflection saves.
  useEffect(() => {
    if (saved || saving) return undefined
    const t = setTimeout(() => saveDraft(org?.id, session?.id, { form, actions, mode }), 400)
    return () => clearTimeout(t)
  }, [form, actions, mode, saved, saving, org?.id, session?.id])

  const startOver = () => {
    clearDraft(org?.id, session?.id)
    setForm(blankForm())
    setActions(existingActions.length ? existingActions : [])
    setRestored(false)
  }

  const goTo = (n) => { setDirection(n > step ? 1 : -1); setStep(Math.max(0, Math.min(REFLECT_STEPS.length - 1, n))) }
  const [ratingNudge, setRatingNudge] = useState(false)
  const goNext = () => { if (step === 0 && !(form.overall_rating > 0)) { setRatingNudge(true); return } goTo(step + 1) }
  const goBack = () => goTo(step - 1)
  const isLast = step === REFLECT_STEPS.length - 1
  const canAdvance = step === 0 ? form.overall_rating > 0 : true

  const handleSave = async () => {
    setSaving(true)
    setError('')
    try {
      const { data: { user } } = await supabase.auth.getUser()
      // An unpicked score is 0 on screen but must be null in the table, whose
      // check only allows 1-5 or nothing.
      const payload = {
        ...form,
        engagement_rating: form.engagement_rating || null,
        inclusion_rating: form.inclusion_rating || null,
        session_id: session.id, org_id: org.id, created_by: user?.id, updated_at: new Date().toISOString(),
      }
      const { data: savedReflection, error: err } = existing
        ? await supabase.from('session_reflections').update(payload).eq('id', existing.id).eq('org_id', org.id).select('id').single()
        : await supabase.from('session_reflections').insert(payload).select('id').single()
      if (err) throw err
      const reflectionId = savedReflection.id
      const keptIds = actions.filter(a => a.id).map(a => a.id)
      const removed = existingActions.filter(a => a.status === 'open' && !keptIds.includes(a.id))
      const removeResults = await Promise.all(removed.map(a => supabase.from('session_follow_up_actions').delete().eq('id', a.id).eq('org_id', org.id)))
      const removeError = removeResults.find(r => r.error)?.error
      if (removeError) throw removeError
      for (const action of actions.filter(a => a.title?.trim())) {
        const actionPayload = {
          org_id: org.id, session_id: session.id, reflection_id: reflectionId,
          title: action.title.trim(), owner_id: action.owner_id || user?.id || null,
          due_date: action.due_date || null, status: action.status || 'open',
          completed_at: action.status === 'completed' ? (action.completed_at || new Date().toISOString()) : null,
          completed_by: action.status === 'completed' ? (action.completed_by || user?.id || null) : null,
          created_by: action.created_by || user?.id || null, updated_at: new Date().toISOString(),
        }
        const actionQuery = action.id
          ? supabase.from('session_follow_up_actions').update(actionPayload).eq('id', action.id).eq('org_id', org.id)
          : supabase.from('session_follow_up_actions').insert(actionPayload)
        const { error: actionError } = await actionQuery
        if (actionError) throw actionError
      }
      clearDraft(org.id, session.id)
      setSaved(true)
      setSaving(false)
    } catch (e) {
      setError(e.message || 'Failed to save reflection')
      setSaving(false)
    }
  }

  const ta = (key) => ({
    width: '100%', boxSizing: 'border-box', padding: '13px 14px', borderRadius: 13,
    border: `1.5px solid ${focused === key ? primary : 'var(--border, #E5E7EB)'}`,
    boxShadow: focused === key ? `0 0 0 4px var(--org-a10)` : 'none',
    fontSize: 14, outline: 'none', fontFamily: 'inherit', resize: 'vertical', minHeight: 90,
    transition: 'border-color 0.15s, box-shadow 0.15s', background: 'var(--surface, #fff)', color: 'var(--text, #111)',
  })
  const label = { fontSize: 13, fontWeight: 800, color: 'var(--text, #111)', display: 'block', marginBottom: 6 }
  const hint = { fontSize: 11.5, color: 'var(--text3, #9CA3AF)', marginBottom: 10, lineHeight: 1.4 }
  const toggleArray = (key, value) => set(key, form[key].includes(value) ? form[key].filter(x => x !== value) : [...form[key], value])
  const addAction = () => setActions(a => [...a, { title: '', owner_id: '', due_date: '', status: 'open' }])
  const updateAction = (i, patch) => setActions(a => a.map((x, n) => n === i ? { ...x, ...patch } : x))
  const scoreRow = (field, title) => (
    <div style={{ marginTop: 18 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}>{title}</div>
      <div style={{ display: 'flex', gap: 7, marginTop: 7 }}>
        {[1,2,3,4,5].map(n => <button key={n} onClick={() => set(field, n)} style={{ width: 42, height: 42, borderRadius: 11, border: form[field] === n ? `2px solid ${primary}` : '1px solid var(--border)', background: form[field] === n ? 'var(--org-a10)' : 'var(--surface)', color: form[field] === n ? 'var(--org-ink)' : 'var(--text3)', fontWeight: 900, cursor: 'pointer' }}>{n}</button>)}
      </div>
    </div>
  )

  const slideVariants = {
    enter: (dir) => ({ opacity: 0, x: dir > 0 ? 40 : -40 }),
    center: { opacity: 1, x: 0 },
    exit: (dir) => ({ opacity: 0, x: dir > 0 ? -40 : 40 }),
  }

  return (
    <SessionSheet title="Reflection" subtitle={session.title} onClose={saved ? () => onSaved() : onClose} busy={saving} bodyStyle={{ padding: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        {saved ? (
          /* ── CELEBRATION SCREEN ── */
          <div style={{ padding: '56px 32px', textAlign: 'center', background: `linear-gradient(160deg, var(--org-a05), ${withAlpha(secondary, '08')})` }}>
            <motion.div initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }} style={{ fontSize: 56, marginBottom: 8 }}>
              {RATING_REACTIONS[form.overall_rating]?.emoji || '🎉'}
            </motion.div>
            <div style={{ fontSize: 20, fontWeight: 900, color: 'var(--text, #111)', fontFamily: 'var(--font-display, sans-serif)' }}>Reflection saved!</div>
            <div style={{ fontSize: 13, color: 'var(--text3, #9CA3AF)', marginTop: 6 }}>Nice work capturing today's session.</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 320, margin: '24px auto 0' }}>
              <motion.button whileTap={{ scale: 0.97 }} onClick={() => onSaved({ report: true })} style={{ minHeight: 48, borderRadius: 12, border: 'none', background: `linear-gradient(135deg, ${primary}, ${secondary})`, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>See the session report →</motion.button>
              <button onClick={() => onSaved()} style={{ minHeight: 44, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface, #fff)', color: 'var(--text2, #374151)', fontWeight: 700, cursor: 'pointer' }}>Done</button>
            </div>
            {org?.logo_url && <img src={org.logo_url} alt={org?.name || ''} style={{ height: 22, maxWidth: 160, objectFit: 'contain', marginTop: 20, opacity: 0.7 }} />}
          </div>
        ) : mode === 'quick' ? (
          <QuickReflectionBody
            form={form} set={set} actions={actions} setActions={setActions}
            primary={primary} secondary={secondary} isMobile={isMobile} error={error}
            saving={saving} existing={existing} restored={restored} onStartOver={startOver}
            onMore={() => { setDirection(1); setStep(0); setMode('full') }} onSave={handleSave}
            ta={ta} label={label} hint={hint} setFocused={setFocused}
          />
        ) : (
          <>
            {restored && <div role="status" style={{ padding: '9px 20px', background: 'var(--org-a05)', borderBottom: '1px solid var(--border)', fontSize: 12, color: 'var(--text2)', display: 'flex', gap: 10, alignItems: 'center' }}>
              <span style={{ flex: 1 }}>Picked up where you left off on this device.</span>
              <button onClick={startOver} style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontWeight: 800, cursor: 'pointer', minHeight: 32 }}>Start over</button>
            </div>}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              {/* Progress dots */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, position: 'relative', zIndex: 1 }}>
                {REFLECT_STEPS.map((s, i) => (
                  <div key={s.key} style={{ flex: 1, height: 5, borderRadius: 99, background: i <= step ? `linear-gradient(90deg, ${primary}, ${secondary})` : 'var(--border, #E5E7EB)', cursor: i < step ? 'pointer' : 'default', transition: 'background 0.25s' }} />
                ))}
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, position: 'relative', zIndex: 1 }}>
                <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--org-ink)', textTransform: 'uppercase', letterSpacing: 0.5 }}>{REFLECT_STEPS[step].emoji} {REFLECT_STEPS[step].title}</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3, #9CA3AF)' }}>Step {step + 1} of {REFLECT_STEPS.length}{!existing && <> · <button onClick={() => setMode('quick')} style={{ border: 'none', background: 'none', padding: 0, color: 'var(--org-ink)', fontWeight: 800, fontSize: 11, cursor: 'pointer' }}>Quick version</button></>}</span>
              </div>
            </div>

            {/* Scrollable step content */}
            <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: isMobile ? 16 : 24, WebkitOverflowScrolling: 'touch', position: 'relative' }}>
              {error && <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', borderRadius: 8, padding: '8px 12px', marginBottom: 16, fontSize: 12, fontWeight: 600 }}><Icon name="⚠️" /> {error}</div>}

              <AnimatePresence mode="wait" custom={direction}>
                <motion.div key={step} custom={direction} variants={slideVariants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.22, ease: 'easeOut' }}>

                  {/* STEP 0 — Rating */}
                  {step === 0 && (
                    <div style={{ textAlign: 'center', paddingTop: 8 }}>
                      <motion.div key={form.overall_rating || hoverStar} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 14 }} style={{ fontSize: 52, marginBottom: 6 }}>
                        {RATING_REACTIONS[hoverStar || form.overall_rating]?.emoji}
                      </motion.div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text, #111)', marginBottom: 22, minHeight: 20 }}>{RATING_REACTIONS[hoverStar || form.overall_rating]?.text}</div>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'center', ...nudgeRing(ratingNudge && !canAdvance) }}>
                        {[1,2,3,4,5].map(n => {
                          const lit = (hoverStar || form.overall_rating) >= n
                          return (
                            <motion.button
                              key={n}
                              whileHover={{ scale: 1.12, y: -3 }} whileTap={{ scale: 0.9 }}
                              onMouseEnter={() => setHoverStar(n)} onMouseLeave={() => setHoverStar(0)}
                              onClick={() => { set('overall_rating', n); setRatingNudge(false) }}
                              aria-label={`${n} out of 5`} aria-pressed={form.overall_rating === n}
                              style={{ width: 52, height: 52, borderRadius: 14, border: `1.5px solid ${lit ? '#F59E0B' : 'var(--border, #E5E7EB)'}`, background: lit ? 'linear-gradient(135deg,var(--warn-bg),#FDE68A)' : 'var(--surface, #fff)', cursor: 'pointer', fontSize: 22, boxShadow: lit ? '0 6px 16px rgba(245,158,11,0.3)' : 'none', transition: 'background 0.15s, box-shadow 0.15s' }}
                            >
                              <span style={starFace(lit)}>⭐</span>
                            </motion.button>
                          )
                        })}
                      </div>
                      {ratingNudge && !canAdvance && <RatingNudge />}
                      {scoreRow('engagement_rating', 'How engaged were young people?')}
                      {scoreRow('inclusion_rating', 'How inclusive did the session feel?')}
                    </div>
                  )}

                  {/* STEP 1 — planned outcomes and evidence */}
                  {step === 1 && (
                    <div>
                      <label style={label}>Which planned outcomes did you observe?</label>
                      <div style={hint}>These come from the session plan. Select only changes you actually saw.</div>
                      {plannedOutcomes.length ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
                        {plannedOutcomes.map(outcome => {
                          const active = form.outcomes_observed.includes(outcome)
                          return <button key={outcome} onClick={() => toggleArray('outcomes_observed', outcome)} style={{ minHeight: 44, padding: '8px 13px', borderRadius: 99, border: active ? `2px solid ${primary}` : '1px solid var(--border)', background: active ? 'var(--org-a10)' : 'var(--surface)', color: active ? 'var(--org-ink)' : 'var(--text2)', fontWeight: 800, cursor: 'pointer' }}>{active ? '✓ ' : ''}{outcome}</button>
                        })}
                      </div> : <div style={{ padding: 12, borderRadius: 11, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', color: 'var(--warn-text)', fontSize: 12, marginBottom: 16 }}>No outcomes were selected when this session was planned. You can still capture evidence below.</div>}
                      <label style={label}>What tells you change happened?</label>
                      <div style={hint}>Record an observable moment, behaviour or piece of work—avoid names unless necessary.</div>
                      <textarea style={{ ...ta('evidence'), minHeight: 120 }} onFocus={() => setFocused('evidence')} onBlur={() => setFocused(null)} value={form.evidence_notes} onChange={e => set('evidence_notes', e.target.value)} placeholder="e.g. Three quieter participants volunteered to lead the final activity..." />
                    </div>
                  )}

                  {/* STEP 2 — participant voice and learning */}
                  {step === 2 && (
                    <div>
                      <ReflectionField i={0}>
                        <label style={label}>Participant voice</label>
                        <div style={hint}>An anonymised quote or short summary of what young people said.</div>
                        <textarea style={ta('voice')} onFocus={() => setFocused('voice')} onBlur={() => setFocused(null)} value={form.participant_voice} onChange={e => set('participant_voice', e.target.value)} placeholder={'e.g. “I normally sit out, but today I joined the whole game.”'} />
                      </ReflectionField>
                      <ReflectionField i={1}>
                        <label style={label}>What worked—and what should change?</label>
                        <textarea style={ta('www')} onFocus={() => setFocused('www')} onBlur={() => setFocused(null)} value={form.what_went_well} onChange={e => set('what_went_well', e.target.value)} placeholder="What is worth repeating?" />
                        <textarea style={{ ...ta('imp'), marginTop: 10 }} onFocus={() => setFocused('imp')} onBlur={() => setFocused(null)} value={form.what_could_improve} onChange={e => set('what_could_improve', e.target.value)} placeholder="What should be adapted next time?" />
                      </ReflectionField>
                      <ReflectionField i={2}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                          {['Strong engagement', 'Inclusive practice', 'Adapt activity', 'Equipment issue', 'Timing issue', 'Staffing insight'].map(tag => <button key={tag} onClick={() => toggleArray('learning_tags', tag)} style={{ minHeight: 40, padding: '7px 11px', borderRadius: 99, border: form.learning_tags.includes(tag) ? `2px solid ${secondary}` : '1px solid var(--border)', background: form.learning_tags.includes(tag) ? `${withAlpha(secondary, '12')}` : 'var(--surface)', color: form.learning_tags.includes(tag) ? secondary : 'var(--text3)', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}>{tag}</button>)}
                        </div>
                      </ReflectionField>
                    </div>
                  )}

                  {/* STEP 3 — People (attendance + behaviour) */}
                  {step === 3 && (
                    <div>
                      <ReflectionField i={0}>
                        <label style={label}>Attendance notes</label>
                        <div style={hint}>Anything worth flagging about who came, who didn't, or patterns to watch.</div>
                        <textarea autoFocus style={ta('att')} onFocus={() => setFocused('att')} onBlur={() => setFocused(null)} value={form.attendance_notes} onChange={e => set('attendance_notes', e.target.value)} placeholder="e.g. Two regulars missing without notice — worth a follow-up call." />
                      </ReflectionField>
                      <ReflectionField i={1}>
                        <label style={label}>Behaviour & group dynamics</label>
                        <div style={hint}>How the group got on together, any friction, standout moments.</div>
                        <textarea style={ta('beh')} onFocus={() => setFocused('beh')} onBlur={() => setFocused(null)} value={form.behaviour_notes} onChange={e => set('behaviour_notes', e.target.value)} placeholder="e.g. A couple of the younger ones needed extra encouragement to join in." />
                      </ReflectionField>
                    </div>
                  )}

                  {/* STEP 4 — accountable follow-up actions */}
                  {step === 4 && (
                    <div>
                      <ReflectionField i={0}>
                        <label style={label}>Turn learning into action</label>
                        <div style={hint}>Give each improvement an owner and date. Open actions appear in Needs Review and Reports.</div>
                        {actions.map((action, i) => <div key={action.id || i} style={{ padding: 11, border: '1px solid var(--border)', borderRadius: 12, marginBottom: 9, background: 'var(--surface2)' }}>
                          <input style={{ ...ta(`action-${i}`), minHeight: 44, height: 44, resize: 'none' }} value={action.title} onChange={e => updateAction(i, { title: e.target.value })} placeholder="e.g. Bring visual instruction cards" />
                          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 8, marginTop: 8 }}>
                            <select value={action.owner_id || ''} onChange={e => updateAction(i, { owner_id: e.target.value })} style={{ ...ta('owner'), minHeight: 42, height: 42, padding: '6px 9px' }}><option value="">Assign to me</option>{teamMembers.map(m => <option key={m.id} value={m.id}>{m.full_name}</option>)}</select>
                            <input type="date" value={action.due_date || ''} onChange={e => updateAction(i, { due_date: e.target.value })} style={{ ...ta('due'), minHeight: 42, height: 42, padding: '6px 9px' }} />
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                            {action.id && <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ok-text)' }}><input type="checkbox" checked={action.status === 'completed'} onChange={e => updateAction(i, { status: e.target.checked ? 'completed' : 'open' })} /> Complete</label>}
                            <button onClick={() => setActions(a => a.filter((_, n) => n !== i))} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--danger-text)', fontWeight: 800, cursor: 'pointer' }}>Remove</button>
                          </div>
                        </div>)}
                        <button onClick={addAction} style={{ minHeight: 44, width: '100%', border: `1.5px dashed ${primary}`, borderRadius: 11, background: 'var(--org-a05)', color: 'var(--org-ink)', fontWeight: 800, cursor: 'pointer' }}>+ Add follow-up action</button>
                      </ReflectionField>
                      <ReflectionField i={1}>
                        <label style={label}>Would you run this session again as-is?</label>
                        <div style={{ display: 'flex', gap: 8, background: 'var(--surface2, #F3F4F6)', borderRadius: 12, padding: 4 }}>
                          {[
                            { key: true, label: '👍 Yes', color: 'var(--ok-text)', bg: 'var(--ok-bg)' },
                            { key: false, label: '👎 Needs changes', color: 'var(--danger-text)', bg: 'var(--danger-bg)' },
                          ].map(opt => {
                            const active = form.would_repeat === opt.key
                            return (
                              <button key={String(opt.key)} onClick={() => set('would_repeat', opt.key)} style={{ position: 'relative', flex: 1, padding: '9px 0', borderRadius: 9, border: 'none', background: 'transparent', color: active ? opt.color : 'var(--text3, #5D6472)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                                {active && (
                                  <motion.div layoutId="repeatPill" transition={{ type: 'spring', stiffness: 400, damping: 32 }} style={{ position: 'absolute', inset: 0, background: opt.bg, borderRadius: 9, border: `1.5px solid ${opt.color}` }} />
                                )}
                                <span style={{ position: 'relative', zIndex: 1 }}>{opt.label}</span>
                              </button>
                            )
                          })}
                        </div>
                      </ReflectionField>
                      <ReflectionField i={2}>
                        <label style={label}>Staffing & volunteer cover</label>
                        <textarea style={ta('staff')} onFocus={() => setFocused('staff')} onBlur={() => setFocused(null)} value={form.staffing_notes} onChange={e => set('staffing_notes', e.target.value)} placeholder="Anything to change about staffing or cover?" />
                      </ReflectionField>
                    </div>
                  )}

                  {/* STEP 5 — Wrap up */}
                  {step === 5 && (
                    <div>
                      <ReflectionField i={0}>
                        <motion.label
                          whileTap={{ scale: 0.99 }}
                          style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${form.safeguarding_flag ? '#DC2626' : 'var(--border, #E5E7EB)'}`, background: form.safeguarding_flag ? 'var(--danger-bg)' : 'var(--surface2, #F9FAFB)', cursor: 'pointer', transition: 'background 0.15s, border-color 0.15s' }}
                        >
                          <input type="checkbox" checked={form.safeguarding_flag} onChange={e => set('safeguarding_flag', e.target.checked)} style={{ width: 16, height: 16, accentColor: 'var(--danger-text)' }} />
                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700, color: form.safeguarding_flag ? '#DC2626' : 'var(--text, #111)' }}><Icon name="🛡️" /> Flag for safeguarding follow-up</div>
                            <div style={{ fontSize: 11, color: 'var(--text3, #9CA3AF)' }}>Tick if anything here needs a safeguarding lead's attention — log the actual concern separately.</div>
                          </div>
                        </motion.label>
                      </ReflectionField>
                      <ReflectionField i={1}>
                        <label style={label}>Anything else?</label>
                        <textarea style={ta('free')} onFocus={() => setFocused('free')} onBlur={() => setFocused(null)} value={form.reflection} onChange={e => set('reflection', e.target.value)} placeholder="Any other thoughts for next time..." />
                      </ReflectionField>
                      <ReflectionField i={2}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, background: `linear-gradient(135deg, var(--org-a05), ${withAlpha(secondary, '08')})`, border: `1px dashed var(--org-a20)` }}>
                          <span style={{ fontSize: 24 }}>{RATING_REACTIONS[form.overall_rating]?.emoji}</span>
                          <div style={{ fontSize: 12, color: 'var(--text3, #5D6472)' }}>You rated this session <strong style={{ color: 'var(--text, #111)' }}>{form.overall_rating}/5</strong>. Ready to save?</div>
                        </div>
                      </ReflectionField>
                    </div>
                  )}

                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer */}
            <div style={{ padding: '16px 20px calc(16px + env(safe-area-inset-bottom, 0px))', borderTop: '1px solid var(--border, var(--border-soft))', display: 'flex', gap: 10, flexShrink: 0, background: 'var(--surface, #fff)' }}>
              {step > 0 && (
                <motion.button whileTap={{ scale: 0.97 }} onClick={goBack} style={{ minHeight: 44, padding: '12px 16px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface, #fff)', color: 'var(--text3, #5D6472)', fontWeight: 700, cursor: 'pointer' }}><Icon name="←" /> Back</motion.button>
              )}
              {!isLast ? (
                <motion.button whileTap={{ scale: 0.97 }} onClick={goNext} style={{ minHeight: 44, flex: 1, padding: 12, borderRadius: 12, border: 'none', background: `linear-gradient(135deg, ${primary}, ${secondary})`, opacity: canAdvance ? 1 : 0.75, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', boxShadow: canAdvance ? `0 8px 20px var(--org-a20)` : 'none' }}>
                  {canAdvance ? 'Next →' : 'Rate the session to go on'}
                </motion.button>
              ) : (
                <motion.button whileTap={{ scale: 0.97 }} onClick={handleSave} disabled={saving} style={{ minHeight: 44, flex: 1, padding: 12, borderRadius: 12, border: 'none', background: saving ? 'var(--text-faint)' : `linear-gradient(135deg, ${primary}, ${secondary})`, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', boxShadow: saving ? 'none' : `0 8px 20px var(--org-a20)` }}>
                  {saving ? 'Saving...' : existing ? '💾 Update Reflection' : '✅ Complete Reflection'}
                </motion.button>
              )}
            </div>
          </>
        )}
    </SessionSheet>
  )
}
