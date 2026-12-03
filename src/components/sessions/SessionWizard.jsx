import React, { useState, useEffect, useMemo, useRef } from 'react'
import { format, addDays, parseISO } from 'date-fns'
import { supabase } from '../../lib/supabase'
import { useIsMobile, useBreakpoint } from '../../hooks/useIsMobile'
import { motion, AnimatePresence } from 'framer-motion'
import { EmailFormModal } from '../forms/Forms'
import { WhatsAppFormSheet } from '../forms/WhatsAppSend'
import FormBuilder from '../forms/FormBuilder'
import { GroupsQuickSetupModal } from '../registers/Registers'
import Icon from '../../lib/icons'
import { createPortal } from 'react-dom'
import { useTerms } from '../../context/OrgContext'
import { londonDate } from '../../lib/sessionPhase'
import { flowButton } from './SessionSheet'
import { withAlpha } from '../../lib/withAlpha'
import { rankAssessments, templateForSession, riskStateLabel } from '../../lib/riskMatch'
import { riskScore, riskRating } from '../riskassessments/ra_shared'

// ─── CONSTANTS ──────────────────────────────────────────────────

const WIZARD_TYPES = [
  { key: 'activity',    label: 'Regular Session',  icon: '🏃', color: 'var(--org-primary, #1B9AAA)' },
  { key: 'trip',        label: 'Trip',              icon: '🚌', color: '#F59E0B' },
  { key: 'workshop',     label: 'Workshop',          icon: '🛠️', color: '#0EA5E9' },
  { key: 'mentoring',    label: 'Mentoring',         icon: '🤝', color: '#EC4899' },
  { key: 'sports',       label: 'Sports Event',      icon: '⚽', color: 'var(--ok-text)' },
  { key: 'residential',  label: 'Residential',       icon: '🏕️', color: 'var(--ok-text)' },
  { key: 'theatre',      label: 'Theatre Visit',     icon: '🎭', color: 'var(--violet-text)' },
  { key: 'competition',  label: 'Competition',       icon: '🏆', color: 'var(--warn-text)' },
  { key: 'community',    label: 'Community Event',   icon: '🎉', color: '#DB2777' },
  { key: 'celebration',  label: 'Celebration',       icon: '🎊', color: '#E11D48' },
  { key: 'training',     label: 'Training',          icon: '📚', color: 'var(--info-text)' },
  { key: 'custom',       label: 'Custom Session',    icon: '✨', color: 'var(--org-primary, #1B9AAA)' },
]

// Session types that show up in the Events & Trips centre rather than the plain Session Planner list.
// (Same underlying `sessions` row either way — this is purely a UI grouping, not a separate table.)
export const EVENT_TYPE_KEYS = ['trip', 'sports', 'residential', 'theatre', 'competition', 'community', 'celebration', 'workshop', 'training', 'custom']
export const EVENT_TYPE_META = Object.fromEntries(WIZARD_TYPES.map(t => [t.key, t]))

// Fields/requirements a type turns on by default when first selected
export const TYPE_PRESETS = {
  trip: {
    transport_required: true, consent_required: true, packed_lunch: true,
    emergency_contact_sheet_required: true, risk_assessment_required: true,
    venue_confirmation_required: true,
  },
  residential: {
    transport_required: true, consent_required: true, medical_check_required: true,
    emergency_contact_sheet_required: true, risk_assessment_required: true,
    collection_permissions_required: true, safeguarding_lead_required: true,
  },
  theatre: { consent_required: true, venue_confirmation_required: true, transport_required: true },
  competition: { risk_assessment_required: true, consent_required: true, transport_required: true },
  celebration: { venue_confirmation_required: true },
  training: { reflection_required: false },
  community: { risk_assessment_required: true, venue_confirmation_required: true },
}

// What the Details step will not continue without, paired with the label the
// field actually carries so the footer can name them. The check used to be an
// inline chain of &&, which meant Continue could grey out with nothing on
// screen explaining why -- on a phone the offending field is usually scrolled
// out of view by the time you reach the button.
const DETAIL_REQUIREMENTS = [
  ['title', 'Session title'],
  ['session_date', 'Date'],
  ['start_time', 'Start time'],
  ['end_time', 'End time'],
  ['location', 'Location'],
  ['max_capacity', 'Capacity'],
  ['lead_staff_id', 'Session lead'],
]

const OUTCOME_AREAS = ['Confidence', 'Wellbeing', 'Engagement', 'Skills', 'Relationships', 'Physical Activity']

const REQUIREMENT_TOGGLES = [
  { group: 'Safeguarding', items: [
    { key: 'risk_assessment_required', label: 'Risk assessment required' },
    { key: 'consent_required', label: 'Consent required' },
    { key: 'medical_check_required', label: 'Medical information check' },
    { key: 'collection_permissions_required', label: 'Collection permissions required' },
    { key: 'sign_out_required', label: 'Sign-out required' },
    { key: 'safeguarding_lead_required', label: 'Safeguarding lead required' },
  ]},
  { group: 'Operational', items: [
    { key: 'transport_required', label: 'Transport required' },
    { key: 'equipment_required', label: 'Equipment required' },
    { key: 'packed_lunch', label: 'Packed lunch required' },
    { key: 'medication_support_required', label: 'Medication support required' },
    { key: 'venue_confirmation_required', label: 'Venue confirmation required' },
    { key: 'emergency_contact_sheet_required', label: 'Emergency contact sheet required' },
    { key: 'reflection_required', label: 'Reflection required after session' },
  ]},
]

const emptyForm = () => ({
  session_type: 'activity',
  title: '', session_date: format(addDays(parseISO(londonDate()), 1), 'yyyy-MM-dd'),
  end_date: format(addDays(parseISO(londonDate()), 1), 'yyyy-MM-dd'),
  start_time: '09:00', end_time: '11:00',
  location: '', venue_id: null, description: '', max_capacity: '', age_range: '',
  internal_notes: '', meeting_point: '', colour: '#1B9AAA',
  bubbles: [],
  participant_mode: 'group', child_ids: [], allow_walk_ins: false,
  lead_staff_id: '', supporting_staff_ids: [], min_staff: '', staff_ratio: '',
  volunteer_slots: [],
  risk_assessment_required: false, consent_required: false, medical_check_required: false,
  collection_permissions_required: false, sign_out_required: true, safeguarding_lead_required: false,
  transport_required: false, equipment_required: false, packed_lunch: false,
  medication_support_required: false, venue_confirmation_required: false,
  emergency_contact_sheet_required: false, reflection_required: true,
  form_ids: [], outcome_areas: [],
  pending_risk_assessment_id: null,
})

// ─── SHARED STYLES ──────────────────────────────────────────────

// The planner's own accent is the organisation's colour. It was LaunchSession
// purple (#6D5DF6), the last purple on an otherwise branded screen, and as text
// it fell just short of contrast (4.4:1 on the + Add buttons, 4.16:1 on the
// PREVIEW pill). Fills use the brand colour; text uses its ink shade, which
// brandColors keeps readable on light backgrounds whatever the brand.
const ACCENT = 'var(--org-primary, #1B9AAA)'
const ACCENT_INK = 'var(--org-ink, #0F6B76)'
const ON_ACCENT = 'var(--org-on-primary, #fff)'
// Browser-default checkboxes are 13px. Bigger boxes inside 44px rows, so a
// thumb can hit them on a phone.
const CHECKBOX = { width: 20, height: 20, margin: 0, flexShrink: 0, accentColor: ACCENT, cursor: 'inherit' }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: 20, marginBottom: 16 }
const inp = { width: '100%', minWidth: 0, padding: '10px 12px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 16, minHeight: 44, boxSizing: 'border-box', background: 'var(--surface)', color: 'var(--text)' }
const label = { fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', display: 'block', marginBottom: 5 }

function SectionHeader({ icon, title, subtitle, color = ACCENT }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 18 }}>
      <motion.div
        initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 22 }}
        style={{ width: 38, height: 38, borderRadius: 11, background: `linear-gradient(135deg, ${withAlpha(color, '26')}, ${withAlpha(color, '0D')})`, boxShadow: `0 2px 8px ${withAlpha(color, '22')}, inset 0 0 0 1px ${withAlpha(color, '22')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17, flexShrink: 0 }}><Icon name={icon} /></motion.div>
      <div>
        <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{title}</div>
        {subtitle && <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 1 }}>{subtitle}</div>}
      </div>
    </div>
  )
}

function Toggle({ value, onChange, label: text }) {
  return <button type="button" role="switch" aria-checked={!!value} onClick={() => onChange(!value)} style={{ display: 'flex', width: '100%', minHeight: 52, alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '10px 0', border: 0, borderBottom: '1px solid var(--border)', background: 'none', cursor: 'pointer', textAlign: 'left' }}><span style={{ fontSize: 14, color: 'var(--text2)' }}>{text}</span><span style={{ width: 42, height: 24, borderRadius: 12, background: value ? 'var(--org-primary, #1B9AAA)' : 'var(--text-faint)', position: 'relative', flexShrink: 0 }}><span style={{ position: 'absolute', top: 3, left: value ? 21 : 3, width: 18, height: 18, borderRadius: '50%', background: 'var(--surface)' }} /></span></button>
}

// Finished steps were #16A34A, 3.29:1 as 11px text on white. The step names
// use ink shades that pass 4.5:1; the circles keep white ticks on a darker
// green.
function StepDot({ n, active, done, label: text, onClick, compact, color = ACCENT }) {
  const size = compact ? 28 : 34
  return (
    <motion.button
      onClick={onClick}
      disabled={!done && !active}
      whileTap={done || active ? { scale: 0.9 } : {}}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: compact ? 5 : 8, background: 'none', border: 'none',
        cursor: done || active ? 'pointer' : 'default', position: 'relative', zIndex: 1, flex: '1 1 0', minWidth: 0,
      }}>
      <motion.div
        animate={{
          scale: active ? 1.12 : 1,
          backgroundColor: active ? color : done ? '#15803D' : 'var(--surface)',
          boxShadow: active ? `0 0 0 5px ${withAlpha(color, '22')}, 0 4px 10px ${withAlpha(color, '40')}` : '0 0 0 0px transparent',
        }}
        transition={{ type: 'spring', stiffness: 400, damping: 26 }}
        style={{
          width: size, height: size, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: compact ? 12 : 14, fontWeight: 800, color: active || done ? '#fff' : 'var(--text3)',
          border: active || done ? 'none' : '1.5px solid var(--border)', flexShrink: 0,
        }}>
        <AnimatePresence mode="wait" initial={false}>
          {done && !active ? (
            <motion.span key="check" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 20 }}><Icon name="✓" /></motion.span>
          ) : (
            <motion.span key="num" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ duration: 0.15 }}>{n}</motion.span>
          )}
        </AnimatePresence>
      </motion.div>
      <span style={{ fontSize: compact ? 9.5 : 11, fontWeight: 700, color: active ? ACCENT_INK : done ? 'var(--ok-text)' : 'var(--text3)', textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%', transition: 'color 0.25s ease' }}>{text}</span>
    </motion.button>
  )
}

// ─── LIVE SUMMARY PANEL ─────────────────────────────────────────

function LiveSummary({ form, leadName, expectedCount }) {
  const initials = (leadName || '').split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <div style={{ ...card, position: 'sticky', top: 0, marginBottom: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
        <span style={{ fontSize: 15 }}>📶</span>
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>Live Summary</div>
      </div>

      <span style={{ display: 'inline-block', fontSize: 10, fontWeight: 800, letterSpacing: 0.5, color: ACCENT_INK, background: `${withAlpha(ACCENT, '15')}`, borderRadius: 99, padding: '3px 10px', marginBottom: 10 }}>PREVIEW</span>

      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--text)', marginBottom: 12 }}>
        {form.title || 'Untitled session'}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text2)' }}>
          <span style={{ width: 16, textAlign: 'center' }}><Icon name="📅" /></span>
          {form.session_date ? format(new Date(form.session_date), 'EEEE d MMMM') : '—'}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text2)' }}>
          <span style={{ width: 16, textAlign: 'center' }}><Icon name="🕐" /></span>
          {form.start_time || '--:--'} – {form.end_time || '--:--'}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text2)' }}>
          <span style={{ width: 16, textAlign: 'center' }}><Icon name="📍" /></span>
          {form.location || 'No location set'}
        </div>
      </div>

      {leadName && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border)', marginBottom: 12 }}>
          <div style={{ width: 26, height: 26, borderRadius: '50%', background: ACCENT, color: ON_ACCENT, fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{initials || '?'}</div>
          <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>Led by <strong style={{ color: 'var(--text)' }}>{leadName}</strong></div>
        </div>
      )}

      {form.max_capacity && (
        <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 12 }}>
          {expectedCount} expected · Capacity {form.max_capacity} · {Math.max(0, form.max_capacity - expectedCount)} spaces left
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, background: `${withAlpha(ACCENT, '0C')}`, border: `1px solid ${withAlpha(ACCENT, '25')}`, borderRadius: 12, padding: '10px 12px' }}>
        <span style={{ fontSize: 13 }}>ℹ️</span>
        <div style={{ fontSize: 11.5, color: 'var(--text2)', lineHeight: 1.5 }}>
          This is a preview of your session. Complete the remaining steps to publish and share.
        </div>
      </div>
    </div>
  )
}

// ─── STEP 1: TYPE ───────────────────────────────────────────────

function StepType({ form, setForm, templates, appliedTemplateId, onApplyTemplate }) {
  const isMobile = useIsMobile()
  const choose = (key) => {
    const preset = TYPE_PRESETS[key] || {}
    setForm(f => ({ ...f, session_type: key, ...preset }))
  }
  return (
    <div style={card}>
      {templates && templates.length > 0 && (
        <div style={{ marginBottom: 22, paddingBottom: 20, borderBottom: '1px solid var(--border)' }}>
          <SectionHeader icon="🗂️" title="Start from a template" subtitle="Pick one to prefill this session, or skip and start from scratch" color={ACCENT} />
          <div style={{ display: 'flex', gap: 10, overflowX: 'auto', overflowY: 'hidden', paddingBottom: 4, paddingTop: 6, WebkitOverflowScrolling: 'touch' }}>
            {templates.map(t => {
              const active = appliedTemplateId === t.id
              return (
                <motion.button
                  key={t.id}
                  onClick={() => onApplyTemplate(t)}
                  whileHover={{ y: -2, boxShadow: `0 8px 18px ${withAlpha(ACCENT, '25')}` }}
                  whileTap={{ scale: 0.96 }}
                  animate={{ borderColor: active ? ACCENT : 'var(--border)', background: active ? `linear-gradient(150deg, ${withAlpha(ACCENT, '1C')}, ${withAlpha(ACCENT, '08')})` : 'var(--surface)' }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  style={{
                    flexShrink: 0, minWidth: 150, textAlign: 'left', padding: '12px 14px', borderRadius: 12, cursor: 'pointer',
                    borderWidth: active ? 2 : 1.5, borderStyle: 'solid', position: 'relative',
                  }}>
                  <AnimatePresence>
                    {active && (
                      <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                        style={{ position: 'absolute', top: -4, right: -4, width: 18, height: 18, borderRadius: '50%', background: ACCENT, color: ON_ACCENT, fontSize: 10, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 2px 6px ${withAlpha(ACCENT, '66')}` }}><Icon name="✓" /></motion.div>
                    )}
                  </AnimatePresence>
                  <div style={{ fontSize: 20, marginBottom: 6 }}>{t.icon || '📋'}</div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.name}</div>
                  {t.start_time && t.end_time && (
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{t.start_time.slice(0, 5)}–{t.end_time.slice(0, 5)}</div>
                  )}
                </motion.button>
              )
            })}
          </div>
        </div>
      )}
      <SectionHeader icon="🏃" title="What kind of session is this?" subtitle="This sets sensible defaults you can adjust later" color={ACCENT} />
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(140px, 1fr))', gap: isMobile ? 8 : 12, minWidth: 0 }}>
        {WIZARD_TYPES.map(t => {
          const active = form.session_type === t.key
          return (
            <motion.button
              key={t.key}
              onClick={() => choose(t.key)}
              whileHover={{ y: -3, boxShadow: `0 10px 20px ${withAlpha(t.color, '30')}` }}
              whileTap={{ scale: 0.94 }}
              animate={{
                borderColor: active ? t.color : 'var(--border)',
                background: active ? `linear-gradient(150deg, ${withAlpha(t.color, '1C')}, ${withAlpha(t.color, '08')})` : 'var(--surface)',
                scale: active ? 1.02 : 1,
                boxShadow: active ? `0 6px 16px ${withAlpha(t.color, '30')}` : '0 0 0 0 transparent',
              }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              style={{
                padding: isMobile ? '14px 6px' : '20px 12px', borderRadius: isMobile ? 12 : 14, cursor: 'pointer', textAlign: 'center',
                borderWidth: active ? 2 : 1.5, borderStyle: 'solid', position: 'relative',
              }}>
              <AnimatePresence>
                {active && (
                  <motion.div initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                    style={{ position: 'absolute', top: -6, right: -6, width: 18, height: 18, borderRadius: '50%', background: t.color, color: t.color === ACCENT ? ON_ACCENT : '#fff', fontSize: 10, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 2px 6px ${withAlpha(t.color, '66')}` }}><Icon name="✓" /></motion.div>
                )}
              </AnimatePresence>
              <motion.div animate={{ scale: active ? 1.08 : 1 }} transition={{ type: 'spring', stiffness: 400, damping: 20 }} style={{ fontSize: isMobile ? 22 : 28, marginBottom: isMobile ? 6 : 8 }}><Icon name={t.icon} /></motion.div>
              <div style={{ fontSize: isMobile ? 11.5 : 13, fontWeight: 700, color: active ? (t.color === ACCENT ? ACCENT_INK : t.color) : 'var(--text)', lineHeight: 1.25, transition: 'color 0.18s' }}>{t.label}</div>
            </motion.button>
          )
        })}
      </div>
      <AnimatePresence mode="wait">
        {TYPE_PRESETS[form.session_type] && (
          <motion.div
            key={form.session_type}
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            style={{ overflow: 'hidden' }}
          >
            <div style={{ fontSize: 12.5, color: 'var(--text3)', background: 'rgba(27,154,170,0.06)', borderRadius: 10, padding: '10px 14px' }}>
              ℹ️ We've turned on the requirements that usually apply to this type of session — you can adjust them in step 4.
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ─── STEP 2: DETAILS ────────────────────────────────────────────

// Compliance shown at the point of assignment rather than only in HR: the
// moment someone is put on a session is when a lapsed DBS actually matters.
// States come from compliance_state_for() in the database, so this and the HR
// screens cannot disagree.
const COMPLIANCE_FLAG = {
  expired:  { label: 'Checks expired', color: 'var(--danger-text)' },
  expiring: { label: 'Checks expiring', color: 'var(--warn-text)' },
}

function StepDetails({ form, setForm, staff, org }) {
  const [venues, setVenues] = useState([])
  const [useCustomLocation, setUseCustomLocation] = useState(false)

  useEffect(() => {
    if (!org?.id) return
    supabase.from('venues').select('*').eq('org_id', org.id).eq('is_active', true).order('name')
      .then(({ data }) => setVenues(data || []))
  }, [org?.id])

  // If this session already has a saved location that doesn't match any
  // venue (e.g. an old free-text entry, or a one-off spot), default to the
  // custom text field so we don't silently blank out what was already there.
  useEffect(() => {
    if (venues.length && form.location && !form.venue_id) {
      const matches = venues.some(v => v.name === form.location)
      if (!matches) setUseCustomLocation(true)
    }
  }, [venues]) // eslint-disable-line react-hooks/exhaustive-deps
  const isMobile = useIsMobile()
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const onStartTimeChange = (v) => {
    setForm(f => {
      const [h, m] = v.split(':').map(Number)
      const endMins = h * 60 + m + 120
      const endTime = `${String(Math.floor(endMins / 60) % 24).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`
      return { ...f, start_time: v, end_time: f._endTouched ? f.end_time : endTime }
    })
  }

  return (
    <>
      <div style={card}>
        <SectionHeader icon="📅" title="Session Details" subtitle="When is your session taking place?" color="#2563EB" />
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12, marginBottom: 14 }}>
          <label style={{ display: 'block' }}><span style={label}>Session title *</span><input style={inp} value={form.title} onChange={e => set('title', e.target.value)} placeholder="e.g. Football Skills Session" /></label>
          <label style={{ display: 'block' }}><span style={label}>Date *</span><input type="date" style={inp} value={form.session_date} onChange={e => set('session_date', e.target.value)} /></label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
          <label style={{ display: 'block' }}><span style={label}>Start time *</span><input type="time" style={inp} value={form.start_time} onChange={e => onStartTimeChange(e.target.value)} /></label>
          <label style={{ display: 'block' }}><span style={label}>End time *</span><input type="time" style={inp} value={form.end_time} onChange={e => setForm(f => ({ ...f, end_time: e.target.value, _endTouched: true }))} /></label>
        </div>
      </div>

      <div style={card}>
        <SectionHeader icon="📍" title="Location & Capacity" subtitle="Where will your session take place?" color="#F59E0B" />
        <div style={{ marginBottom: 14 }}>
          <label htmlFor="sw-location" style={label}>Location / Venue *</label>
          {venues.length > 0 && !useCustomLocation ? (
            <>
              <select id="sw-location" style={inp} value={form.venue_id || ''} onChange={e => {
                const v = venues.find(x => x.id === e.target.value)
                setForm(f => ({ ...f, venue_id: e.target.value || null, location: v ? v.name : '', meeting_point: v?.default_meeting_point || f.meeting_point }))
              }}>
                <option value="">— Select a venue —</option>
                {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              <button type="button" onClick={() => { setUseCustomLocation(true); setForm(f => ({ ...f, venue_id: null })) }}
                style={{ background: 'none', border: 'none', color: ACCENT_INK, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '6px 0 0', textAlign: 'left' }}>
                📍 Use a one-off location instead
              </button>
            </>
          ) : (
            <>
              <input id="sw-location" style={inp} value={form.location} onChange={e => set('location', e.target.value)} placeholder="e.g. Cassiobury Park" />
              {venues.length > 0 && (
                <button type="button" onClick={() => setUseCustomLocation(false)}
                  style={{ background: 'none', border: 'none', color: ACCENT_INK, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '6px 0 0', textAlign: 'left' }}>
                  Choose a saved venue instead
                </button>
              )}
            </>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
          <label style={{ display: 'block' }}><span style={label}>Meeting point</span><input style={inp} value={form.meeting_point} onChange={e => set('meeting_point', e.target.value)} placeholder="e.g. Main entrance" /></label>
          <div>
            <label htmlFor="sw-capacity" style={label}>Capacity *</label>
            <div style={{ position: 'relative' }}>
              <input id="sw-capacity" type="number" style={{ ...inp, paddingRight: 34 }} value={form.max_capacity} onChange={e => set('max_capacity', e.target.value)} placeholder="e.g. 24" />
              <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontSize: 13, opacity: 0.4, pointerEvents: 'none' }}><Icon name="👥" /></span>
            </div>
          </div>
        </div>
      </div>

      <div style={card}>
        <SectionHeader icon="🧑‍💼" title="Session Lead" subtitle="Who is running this session?" color="#EC4899" />
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12 }}>
          <div>
            <label htmlFor="sw-lead" style={label}>Session lead *</label>
            <select id="sw-lead" style={inp} value={form.lead_staff_id} onChange={e => set('lead_staff_id', e.target.value)}>
              <option value="">— Select lead —</option>
              {staff.filter(s => s.assignable).map(s => (
                <option key={s.id} value={s.id}>
                  {s.full_name}{s.compliance === 'expired' ? ' — checks expired' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="sw-age-range" style={label}>Age range</label>
            <input id="sw-age-range" style={inp} value={form.age_range} onChange={e => set('age_range', e.target.value)} placeholder="e.g. 8-12" />
          </div>
        </div>
      </div>

      <div style={card}>
        <SectionHeader icon="🧭" title="Purpose & plan" subtitle="Give delivery staff a clear intention to reflect against afterwards" color="var(--text3)" />
        <div style={{ marginBottom: 14 }}>
          <label htmlFor="sw-purpose" style={label}>What is this session trying to achieve?</label>
          <textarea id="sw-purpose" style={{ ...inp, minHeight: 80, resize: 'vertical' }} value={form.description} onChange={e => set('description', e.target.value)} placeholder="Describe the purpose, planned approach and what a successful session should look like." />
        </div>
        <div>
          <label htmlFor="sw-internal-notes" style={label}>Internal notes <span style={{ fontWeight: 400, color: 'var(--text3)' }}>(staff only, not shown to parents)</span></label>
          <textarea id="sw-internal-notes" style={{ ...inp, minHeight: 50, resize: 'vertical' }} value={form.internal_notes} onChange={e => set('internal_notes', e.target.value)} />
        </div>
      </div>
    </>
  )
}

// ─── STEP 3: PEOPLE ─────────────────────────────────────────────

function StepPeople({ form, setForm, staff, children, expectedCount, bubbleDefs, org, onGroupsChanged }) {
  const isMobile = useIsMobile()
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const staffCount = (form.lead_staff_id ? 1 : 0) + form.supporting_staff_ids.length
  const minStaffUnmet = form.min_staff && staffCount < parseInt(form.min_staff, 10)
  const [showGroupsModal, setShowGroupsModal] = useState(false)

  const toggleChild = (id) => set('child_ids', form.child_ids.includes(id) ? form.child_ids.filter(x => x !== id) : [...form.child_ids, id])
  // Organisations bring hundreds of young people with them; an unfiltered
  // list of 276 checkboxes is not a way to pick eight of them.
  const terms = useTerms()
  const [childSearch, setChildSearch] = useState('')
  const shownChildren = useMemo(() => {
    const q = childSearch.trim().toLowerCase()
    if (!q) return children
    return children.filter(c => `${c.first_name} ${c.last_name} ${c.group_name || ''}`.toLowerCase().includes(q))
  }, [children, childSearch])
  const allShownPicked = shownChildren.length > 0 && shownChildren.every(c => form.child_ids.includes(c.id))
  const toggleAllShown = () => {
    const ids = shownChildren.map(c => c.id)
    set('child_ids', allShownPicked ? form.child_ids.filter(id => !ids.includes(id)) : [...new Set([...form.child_ids, ...ids])])
  }
  const toggleSupport = (id) => set('supporting_staff_ids', form.supporting_staff_ids.includes(id) ? form.supporting_staff_ids.filter(x => x !== id) : [...form.supporting_staff_ids, id])

  const addVolunteerSlot = () => set('volunteer_slots', [...form.volunteer_slots, { role: '', spaces_required: 1 }])
  const updateSlot = (i, patch) => set('volunteer_slots', form.volunteer_slots.map((s, idx) => idx === i ? { ...s, ...patch } : s))
  const removeSlot = (i) => set('volunteer_slots', form.volunteer_slots.filter((_, idx) => idx !== i))

  return (
    <>
      <div style={card}>
        <SectionHeader icon="🧒" title="Young People" subtitle="Who is this session for?" color="#16A34A" />
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
          {[
            ['group', 'Add a delivery group'],
            ['individual', 'Select individuals'],
            ['walk_ins', 'Leave open for walk-ins'],
            ['later', 'Add attendees later'],
          ].map(([key, txt]) => (
            <button key={key} aria-pressed={form.participant_mode === key} onClick={() => set('participant_mode', key)} style={{
              minHeight: 44, padding: '9px 16px', borderRadius: 99, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
              border: form.participant_mode === key ? `2px solid ${ACCENT}` : '1.5px solid var(--border)',
              background: form.participant_mode === key ? withAlpha(ACCENT, '14') : 'var(--surface)', color: 'var(--text)',
            }}>{txt}</button>
          ))}
        </div>
        {form.participant_mode === 'group' && (
          <div style={{ marginBottom: 14 }}>
            <label style={label}>Delivery group(s)</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 2 }}>
              {(bubbleDefs || []).map(b => {
                const active = form.bubbles.includes(b.label)
                return (
                  <button key={b.key} onClick={() => set('bubbles', active ? form.bubbles.filter(x => x !== b.label) : [...form.bubbles, b.label])}
                    style={{ minHeight: 44, padding: '7px 14px', borderRadius: 99, border: active ? `2px solid ${b.color}` : '1.5px solid var(--border)', background: active ? `${withAlpha(b.color, '18')}` : 'var(--surface)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', color: 'var(--text)' }}>
                    {b.label}
                  </button>
                )
              })}
              <button onClick={() => setShowGroupsModal(true)}
                style={{ minHeight: 44, padding: '7px 14px', borderRadius: 99, border: `1.5px dashed ${withAlpha(ACCENT, '60')}`, background: `${withAlpha(ACCENT, '0A')}`, fontSize: 12.5, fontWeight: 700, color: ACCENT_INK, cursor: 'pointer' }}>
                + Add group
              </button>
            </div>
          </div>
        )}
        {form.participant_mode === 'individual' && (
          <div>
            {children.length > 8 && (
              <div style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
                <input type="search" value={childSearch} onChange={e => setChildSearch(e.target.value)} placeholder="Search by name or group"
                  aria-label={`Search ${terms.people}`} style={{ flex: 1, minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 16 }} />
                <button type="button" onClick={toggleAllShown} disabled={!shownChildren.length}
                  style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {allShownPicked ? 'Clear shown' : childSearch.trim() ? `Select ${shownChildren.length} shown` : 'Select all'}
                </button>
              </div>
            )}
            <div style={{ maxHeight: 260, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: 8 }}>
              {shownChildren.map(c => (
                <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '6px 8px', cursor: 'pointer', fontSize: 13 }}>
                  <input type="checkbox" style={CHECKBOX} checked={form.child_ids.includes(c.id)} onChange={() => toggleChild(c.id)} />
                  {c.first_name} {c.last_name}
                  {c.group_name && <span style={{ color: 'var(--text3)', fontSize: 11 }}>({c.group_name})</span>}
                </label>
              ))}
              {shownChildren.length === 0 && <div style={{ padding: 10, fontSize: 12.5, color: 'var(--text3)' }}>{children.length ? 'Nobody matches that search.' : `No ${terms.people} added yet.`}</div>}
            </div>
          </div>
        )}
        {form.participant_mode === 'walk_ins' && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13 }}>
            <input type="checkbox" style={CHECKBOX} checked={form.allow_walk_ins} onChange={e => set('allow_walk_ins', e.target.checked)} /> Allow walk-in sign-ups on the day
          </label>
        )}
        <div style={{ marginTop: 12, fontSize: 12.5, fontWeight: 700, color: 'var(--text2)' }}>
          {expectedCount} expected{form.max_capacity ? ` · Capacity ${form.max_capacity} · ${Math.max(0, form.max_capacity - expectedCount)} spaces remaining` : ''}
        </div>
      </div>

      <div id="session-wizard-staff" style={{ ...card, scrollMarginTop: 16 }}>
        <SectionHeader icon="🧑‍💼" title="Staff" subtitle="Who's running the session?" color="#0EA5E9" />
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <label style={{ display: 'block' }}><span style={label}>Minimum staff required</span><input type="number" style={inp} value={form.min_staff} onChange={e => set('min_staff', e.target.value)} /></label>
          <label style={{ display: 'block' }}><span style={label}>Staff-to-child ratio</span><input style={inp} value={form.staff_ratio} onChange={e => set('staff_ratio', e.target.value)} placeholder="e.g. 1:8" /></label>
        </div>
        <label style={label}>Supporting staff</label>
        <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: 8, marginBottom: 10 }}>
          {staff.filter(s => !s.assignable || s.id !== form.lead_staff_id).map((s, i) => {
            const flag = COMPLIANCE_FLAG[s.compliance]
            return (
              <label key={s.id || `hr-${i}`} title={s.assignable ? undefined : 'Needs a LaunchSession account before they can be assigned'}
                style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '6px 8px',
                         cursor: s.assignable ? 'pointer' : 'not-allowed', fontSize: 13,
                         opacity: s.assignable ? 1 : 0.55 }}>
                <input type="checkbox" style={CHECKBOX} disabled={!s.assignable}
                  checked={s.assignable && form.supporting_staff_ids.includes(s.id)}
                  onChange={() => s.assignable && toggleSupport(s.id)} />
                <span>{s.full_name}</span>
                {s.job_title && <span style={{ color: 'var(--text3)', fontSize: 11.5 }}>{s.job_title}</span>}
                {flag && <span style={{ fontSize: 11, fontWeight: 700, color: flag.color }}>{flag.label}</span>}
                {s.on_leave_today && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--violet-text)' }}>On leave</span>}
                {!s.assignable && <span style={{ fontSize: 11, color: 'var(--text3)', marginLeft: 'auto' }}>No account yet</span>}
              </label>
            )
          })}
        </div>
        {minStaffUnmet && (
          <div style={{ background: 'var(--warn-bg)', border: '1.5px solid #F5D000', borderRadius: 10, padding: '10px 14px', fontSize: 12.5, color: 'var(--warn-text)', fontWeight: 700 }}>
            ⚠ Minimum staffing is not yet met — {form.min_staff} required · {staffCount} assigned
          </div>
        )}
      </div>

      <div style={card}>
        <SectionHeader icon="❤️" title="Volunteers" subtitle="Open up volunteer roles for this session" color="#EF4444" />
        {form.volunteer_slots.map((slot, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8, alignItems: 'center' }}>
            <input style={{ ...inp, flex: 1 }} value={slot.role} onChange={e => updateSlot(i, { role: e.target.value })} placeholder="Role e.g. General helper" />
            <input type="number" style={{ ...inp, width: 90 }} value={slot.spaces_required} onChange={e => updateSlot(i, { spaces_required: e.target.value })} placeholder="Spaces" />
            <button onClick={() => removeSlot(i)} style={{ background: 'var(--danger-bg)', border: 'none', borderRadius: 8, width: 32, height: 32, cursor: 'pointer', color: '#C00' }}>×</button>
          </div>
        ))}
        <button onClick={addVolunteerSlot} style={{ minHeight: 44, padding: '9px 16px', borderRadius: 10, border: '1.5px dashed var(--border)', background: 'var(--surface)', fontSize: 12.5, fontWeight: 700, color: ACCENT_INK, cursor: 'pointer' }}>
          + Add volunteer role
        </button>
      </div>

      {showGroupsModal && (
        <GroupsQuickSetupModal org={org} initialGroups={(bubbleDefs || []).map(b => ({ id: b.key, label: b.label, color: b.color }))} onClose={() => setShowGroupsModal(false)}
          onSaved={() => { setShowGroupsModal(false); if (onGroupsChanged) onGroupsChanged() }} />
      )}
    </>
  )
}

// ─── STEP 4: REQUIREMENTS ───────────────────────────────────────

function StepRequirements({ form, setForm, orgForms, org, onFormCreated, expectedChildren }) {
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const toggleForm = (id) => set('form_ids', form.form_ids.includes(id) ? form.form_ids.filter(x => x !== id) : [...form.form_ids, id])
  const toggleOutcome = (a) => set('outcome_areas', form.outcome_areas.includes(a) ? form.outcome_areas.filter(x => x !== a) : [...form.outcome_areas, a])
  const [showFormBuilder, setShowFormBuilder] = useState(false)
  const [emailFormFor, setEmailFormFor] = useState(null)
  const [whatsappFormFor, setWhatsappFormFor] = useState(null)
  const primary = org?.primary_color || '#1B9AAA'

  const handleCreateForm = async (created) => {
    if (!org?.id || !created?.id) { setShowFormBuilder(false); return }
    // Re-read rather than trusting the builder's in-memory copy, so the wizard
    // holds exactly what was stored.
    const { data } = await supabase.from('org_forms')
      .select('*').eq('id', created.id).eq('org_id', org.id).maybeSingle()
    const row = data || created
    if (onFormCreated) onFormCreated(row)
    set('form_ids', [...form.form_ids, row.id])
    setShowFormBuilder(false)
  }

  if (showFormBuilder) {
    return <FormBuilder org={org} initial={null} onSave={handleCreateForm} onCancel={() => setShowFormBuilder(false)} />
  }

  return (
    <>
      {REQUIREMENT_TOGGLES.map(group => (
        <div key={group.group} style={card}>
          <SectionHeader icon={group.group === 'Safeguarding' ? '🛡️' : '⚙️'} title={group.group} color={group.group === 'Safeguarding' ? '#DC2626' : 'var(--text3)'} />
          {group.items.map(item => (
            <Toggle key={item.key} value={form[item.key]} onChange={v => set(item.key, v)} label={item.label} />
          ))}
        </div>
      ))}

      {form.risk_assessment_required && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 12, border: '1.5px solid var(--warn-border)', background: 'var(--warn-bg)', marginBottom: 16, fontSize: 12.5, color: 'var(--warn-text)', fontWeight: 600 }}>
          <span style={{ fontSize: 15 }}><Icon name="🛡️" /></span>
          <span>The next step lets you attach an existing risk assessment or create one for this session.</span>
        </div>
      )}

      <div style={card}>
        <SectionHeader icon="📎" title="Attach Forms" subtitle="Consent, registration, or info forms parents will need for this session" color="#7C3AED" />
        {orgForms.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 12 }}>No active forms in your form library yet.</div>
        ) : orgForms.map(f => {
          const checked = form.form_ids.includes(f.id)
          return (
            <div key={f.id} style={{ padding: '7px 0', borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, cursor: 'pointer', fontSize: 13, flex: 1 }}>
                  <input type="checkbox" style={CHECKBOX} checked={checked} onChange={() => toggleForm(f.id)} /> {f.name}
                </label>
                {checked && (
                  <button onClick={() => setEmailFormFor(f)} title="Email this form to invited parents"
                    style={{ minHeight: 44, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 11.5, fontWeight: 700, color: ACCENT_INK, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    ✉️ Email parents
                  </button>
                )}
                {checked && expectedChildren?.length > 0 && (
                  <button onClick={() => setWhatsappFormFor(f)} title="Send this form to invited parents on WhatsApp"
                    style={{ minHeight: 44, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 11.5, fontWeight: 700, color: ACCENT_INK, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    WhatsApp parents
                  </button>
                )}
              </div>
              {checked && expectedChildren && expectedChildren.length > 0 && (
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4, paddingLeft: 26 }}>
                  {expectedChildren.filter(c => c.parent_email).length} of {expectedChildren.length} invited {expectedChildren.length === 1 ? 'child has' : 'children have'} an email on file
                </div>
              )}
            </div>
          )
        })}
        <button onClick={() => setShowFormBuilder(true)}
          style={{ marginTop: 12, minHeight: 44, padding: '9px 16px', borderRadius: 10, border: `1.5px dashed ${withAlpha(ACCENT, '60')}`, background: `${withAlpha(ACCENT, '0A')}`, fontSize: 12.5, fontWeight: 700, color: ACCENT_INK, cursor: 'pointer' }}>
          + Create new form
        </button>
      </div>

      <div style={card}>
        <SectionHeader icon="🎯" title="What should change?" subtitle="Choose intended outcomes now; staff will record which were observed after delivery" color="#059669" />
        <div style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--ok-text)', padding: '10px 12px', background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', borderRadius: 10, marginBottom: 12 }}>
          Selected outcomes become evidence prompts in the session reflection and feed the Session Learning Report.
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {OUTCOME_AREAS.map(a => {
            const active = form.outcome_areas.includes(a)
            return (
              <button key={a} aria-pressed={active} onClick={() => toggleOutcome(a)} style={{
                minHeight: 44, padding: '8px 14px', borderRadius: 99, fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
                border: active ? `2px solid ${ACCENT}` : '1.5px solid var(--border)',
                background: active ? withAlpha(ACCENT, '14') : 'var(--surface)', color: 'var(--text)',
              }}>{a}</button>
            )
          })}
        </div>
      </div>

      {whatsappFormFor && (
        <WhatsAppFormSheet org={org} form={whatsappFormFor} onClose={() => setWhatsappFormFor(null)}
          recipients={expectedChildren.map(c => ({ name: `${c.first_name} ${c.last_name}`, phone: c.parent_phone }))} />
      )}
      {emailFormFor && (
        <EmailFormModal
          form={emailFormFor}
          primary={primary}
          onClose={() => setEmailFormFor(null)}
          recipients={(expectedChildren || []).map(c => ({ name: `${c.first_name} ${c.last_name}`, email: c.parent_email }))}
        />
      )}
    </>
  )
}

// ─── RISK ASSESSMENT (attach existing / create new) ──────────────

// The session-creation RPC already accepted p_pending_risk_assessment_id and
// did the right thing with it (links via risk_assessment_sessions and writes a
// risk_assessment_audit 'attached' entry) -- the wizard was just hardcoding
// null, so ticking "risk assessment required" produced a session with an
// outstanding task and no way to satisfy it without leaving the wizard.

const RA_STATE_TONE = {
  ready: { bg: 'var(--ok-bg)', color: 'var(--ok-text)', border: 'var(--ok-border)' },
  review: { bg: 'var(--warn-bg)', color: 'var(--warn-text)', border: 'var(--warn-border)' },
  action: { bg: 'var(--danger-bg)', color: 'var(--danger-text)', border: 'var(--danger-border)' },
  draft: { bg: 'var(--surface2)', color: 'var(--text2)', border: 'var(--border)' },
}

function RaStateChip({ ra }) {
  const { state, short } = riskStateLabel(ra)
  const tone = RA_STATE_TONE[state] || RA_STATE_TONE.draft
  return <span style={{ fontSize: 11, fontWeight: 800, borderRadius: 99, padding: '3px 9px', background: tone.bg, border: `1px solid ${tone.border}`, color: tone.color, flexShrink: 0, whiteSpace: 'nowrap' }}>{short}</span>
}

// Attach the right assessment, or start a real one.
//
// The library is ranked for this session -- same kind of activity, same
// place, shared words in the name -- so the likely one is at the top with
// its state on show (ready, draft, needs review). A new assessment starts
// from the template for this kind of session, so it has real hazards and
// suggested controls to check instead of two free-text boxes that left most
// assessments as permanent drafts.
function RiskAssessmentPicker({ form, setForm, org, riskAssessments, onCreated, showBuilder, setShowBuilder, standalone, authUserId }) {
  const terms = useTerms()
  const [name, setName] = useState('')
  const [location, setLocation] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)

  const attached = riskAssessments.find(r => r.id === form.pending_risk_assessment_id) || null
  const template = templateForSession(form.session_type)
  const { list, best } = rankAssessments(riskAssessments, { session_type: form.session_type, title: form.title, location: form.location })
  const q = search.trim().toLowerCase()
  const filtered = q ? list.filter(r => `${r.name} ${r.activity_type || ''} ${r.location || ''}`.toLowerCase().includes(q)) : list
  const shown = showAll || q ? filtered : filtered.slice(0, 4)

  const openBuilder = () => {
    setName(n => n || form.title || '')
    setLocation(l => l || form.location || '')
    setErr('')
    setShowBuilder(true)
  }

  const handleSave = async () => {
    if (!name.trim() || !org?.id) return
    setSaving(true); setErr('')
    const top = template.hazards.reduce((m, h) => Math.max(m, riskScore(h.likelihood, h.severity)), 0)
    const { data, error } = await supabase.from('risk_assessments').insert({
      org_id: org.id,
      name: name.trim(),
      activity_type: template.activity_type,
      location: location.trim() || null,
      summary: template.summary,
      risk_score: top,
      risk_rating: riskRating(top),
      status: 'draft',
      is_template: false,
      created_by: authUserId || null,
      owner_id: authUserId || null,
    }).select('id, name, activity_type, location, status, risk_rating, next_review_date, review_date, manager_approved_at, approval_required, archived, created_at, updated_at').single()
    if (error || !data) { setSaving(false); setErr('Could not create the risk assessment. Please try again.'); return }
    const { error: hazardError } = await supabase.from('risk_assessment_hazards').insert(
      template.hazards.map((h, i) => ({ ...h, assessment_id: data.id, org_id: org.id, sort_order: i })))
    setSaving(false)
    if (onCreated) onCreated(data)
    // Held on the form and attached by the RPC when the session is created --
    // creating the link now would orphan it if the wizard is abandoned.
    setForm(f => ({ ...f, pending_risk_assessment_id: data.id }))
    setShowBuilder(false)
    if (hazardError) setErr('The assessment was created, but its starter hazards could not be added. Add them in Risk Assessments.')
  }

  const standaloneHeader = standalone ? (
    <div style={{
      borderRadius: 18, padding: 20, marginBottom: 16, position: 'relative', overflow: 'hidden',
      background: 'linear-gradient(135deg, rgba(220,38,38,0.10), rgba(220,38,38,0.03))',
      border: '1px solid rgba(220,38,38,0.22)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{ width: 42, height: 42, borderRadius: 13, flexShrink: 0, background: 'linear-gradient(135deg,#DC2626,#EF4444)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, color: '#fff', boxShadow: '0 4px 14px -4px rgba(220,38,38,0.6)' }}><Icon name="🛡️" /></div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.3 }}>Risk assessment</div>
          <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
            {attached
              ? `Attached. It is linked to this ${terms.session} when you publish.`
              : `This ${terms.session} needs one. Pick the best match, or start one from a template.`}
          </div>
        </div>
      </div>
    </div>
  ) : null

  if (showBuilder) {
    return (
      <>
      {standaloneHeader}
      <div style={{ ...card, borderColor: 'var(--danger-border)' }}>
        <SectionHeader icon="🛡️" title="New risk assessment"
          subtitle={`Starts with ${template.hazards.length} common hazards for ${template.name.toLowerCase()}, each with suggested controls. Check them and add the emergency plan before the day.`} color="#DC2626" />
        <label style={{ display: 'block', marginBottom: 12 }}><span style={label}>Name</span><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Day trip to the coast" style={inp} /></label>
        <label style={{ display: 'block', marginBottom: 14 }}><span style={label}>Where</span><input value={location} onChange={e => setLocation(e.target.value)} placeholder="Venue or destination" style={inp} /></label>
        <div style={{ borderRadius: 12, background: 'var(--surface2)', padding: '12px 14px', marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)', marginBottom: 8 }}>Hazards it starts with</div>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
            {template.hazards.slice(0, 4).map(h => <li key={h.hazard} style={{ display: 'flex', gap: 8, fontSize: 13, color: 'var(--text)' }}><span aria-hidden="true" style={{ color: 'var(--ok-text)', fontWeight: 900 }}>✓</span>{h.hazard}</li>)}
            {template.hazards.length > 4 && <li style={{ fontSize: 12.5, color: 'var(--text3)', paddingLeft: 18 }}>+{template.hazards.length - 4} more</li>}
          </ul>
        </div>
        {err && <div role="alert" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '9px 12px', fontSize: 12.5, fontWeight: 600, color: 'var(--danger-text)', marginBottom: 12 }}>{err}</div>}
        <div style={{ display: 'flex', gap: 8 }}>
          {riskAssessments.length > 0 && <button onClick={() => setShowBuilder(false)} style={{ flex: 1, minHeight: 44, borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13.5, cursor: 'pointer' }}>Back to the list</button>}
          <button onClick={handleSave} disabled={!name.trim() || saving}
            style={{ flex: 1, minHeight: 44, borderRadius: 10, border: 'none', background: (!name.trim() || saving) ? 'var(--border)' : 'linear-gradient(135deg,#B91C1C,#DC2626)', color: '#fff', fontWeight: 800, fontSize: 13.5, cursor: (!name.trim() || saving) ? 'not-allowed' : 'pointer' }}>
            {saving ? 'Creating…' : 'Create and attach'}
          </button>
        </div>
      </div>
      </>
    )
  }

  return (
    <>
      {standaloneHeader}
    <div style={{ ...card, borderColor: attached ? 'var(--ok-border)' : 'var(--danger-border)' }}>
      <SectionHeader icon="🛡️" title={attached ? 'Attached' : 'Choose a risk assessment'}
        subtitle={attached ? `Linked to this ${terms.session} when you publish.` : `Best match for this ${terms.session} first.`}
        color="#DC2626" />

      {attached ? (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, border: '1.5px solid var(--ok-border)', background: 'var(--ok-bg)' }}>
            <span style={{ fontSize: 18, color: 'var(--ok-text)' }}><Icon name="✅" /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{attached.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{[attached.activity_type, attached.location].filter(Boolean).join(' · ') || 'No detail set'}</div>
            </div>
            <RaStateChip ra={attached} />
            <button onClick={() => setForm(f => ({ ...f, pending_risk_assessment_id: null }))}
              style={{ minHeight: 44, padding: '0 12px', borderRadius: 9, border: '1.5px solid var(--border)', background: 'var(--surface)', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', cursor: 'pointer' }}>
              Change
            </button>
          </div>
          {riskStateLabel(attached).state === 'draft' && (
            <p style={{ margin: '10px 0 0', fontSize: 12.5, lineHeight: 1.5, color: 'var(--warn-text)' }}>Still a draft. After publishing, open it from the {terms.session} card or Risk Assessments to check the hazards and add the emergency plan.</p>
          )}
          {err && <p role="alert" style={{ margin: '10px 0 0', fontSize: 12.5, color: 'var(--danger-text)' }}>{err}</p>}
        </>
      ) : (
        <>
          {riskAssessments.length > 4 && (
            <input aria-label="Search risk assessments" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search assessments…" style={{ ...inp, marginBottom: 10 }} />
          )}
          {riskAssessments.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 12 }}>No risk assessments in your library yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              {shown.map(ra => (
                <button key={ra.id} onClick={() => setForm(f => ({ ...f, pending_risk_assessment_id: ra.id }))}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '10px 12px', borderRadius: 12, border: `1.5px solid ${best && best.id === ra.id ? 'var(--org-a35, var(--border))' : 'var(--border)'}`, background: best && best.id === ra.id ? 'var(--org-a05, var(--surface))' : 'var(--surface)', cursor: 'pointer', textAlign: 'left', width: '100%', fontFamily: 'inherit' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', overflowWrap: 'anywhere' }}>{ra.name}</span>
                      {best && best.id === ra.id && <span style={{ fontSize: 10.5, fontWeight: 900, letterSpacing: .3, textTransform: 'uppercase', color: 'var(--org-ink, var(--text2))' }}>Best match</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>{[ra.activity_type, ra.location].filter(Boolean).join(' · ') || 'No detail set'}</div>
                  </div>
                  <RaStateChip ra={ra} />
                </button>
              ))}
              {filtered.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--text3)', padding: '8px 0' }}>No assessments match that search.</div>}
              {!q && filtered.length > 4 && !showAll && (
                <button onClick={() => setShowAll(true)} style={{ minHeight: 44, border: 'none', background: 'none', color: 'var(--org-ink, var(--text2))', fontSize: 13, fontWeight: 800, cursor: 'pointer' }}>Show all {filtered.length}</button>
              )}
            </div>
          )}
          <button onClick={openBuilder}
            style={{ width: '100%', minHeight: 48, borderRadius: 12, border: '1.5px dashed var(--danger-border)', background: 'var(--danger-bg)', fontSize: 13.5, fontWeight: 800, color: 'var(--danger-text)', cursor: 'pointer' }}>
            + Start a new one from a template
          </button>
        </>
      )}
    </div>
    {standalone && !attached && (
      <div style={{ fontSize: 12.5, color: 'var(--text3)', textAlign: 'center', marginTop: -4 }}>
        You can continue without one. Review will flag it as outstanding.
      </div>
    )}
    </>
  )
}

// The dedicated Risk step. Owns the builder toggle so the choice between
// attaching and creating survives moving within the step, and opens straight
// into the create form when there is nothing to attach -- showing an empty
// list and making someone press "create" first is a wasted click.
function StepRisk({ form, setForm, org, riskAssessments, onCreated, authUserId }) {
  const reusable = riskAssessments || []
  const [showBuilder, setShowBuilder] = useState(reusable.length === 0 && !form.pending_risk_assessment_id)

  // The list loads after mount, so the initial guess above can be made on an
  // empty array. Correct it once, and only while nothing is chosen yet.
  const decided = useRef(false)
  useEffect(() => {
    if (decided.current) return
    if (reusable.length > 0) { decided.current = true; setShowBuilder(false) }
  }, [reusable.length])

  return (
    <RiskAssessmentPicker
      form={form} setForm={setForm} org={org}
      riskAssessments={reusable}
      onCreated={onCreated}
      authUserId={authUserId}
      showBuilder={showBuilder} setShowBuilder={setShowBuilder}
      standalone
    />
  )
}

// ─── STEP 5: REVIEW ─────────────────────────────────────────────

function ReadinessRow({ ok, label: text, severity = 'warn' }) {
  const tone = ok
    ? { icon: '✓', color: 'var(--ok-text)', bg: 'var(--ok-bg)', border: 'var(--ok-border)' }
    : severity === 'blocker'
      ? { icon: '!', color: 'var(--danger-text)', bg: 'var(--danger-bg)', border: 'var(--danger-border)' }
      : { icon: '!', color: 'var(--warn-text)', bg: 'var(--warn-bg)', border: 'var(--warn-border)' }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid var(--border)' }}>
      <span style={{ width: 20, height: 20, borderRadius: 6, flexShrink: 0, background: tone.bg, border: `1px solid ${tone.border}`, color: tone.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 900 }}><Icon name={tone.icon} /></span>
      <span style={{ fontSize: 13, color: ok ? 'var(--text2)' : tone.color, fontWeight: ok ? 500 : 700 }}>{text}</span>
    </div>
  )
}

function ReviewFact({ label: l, value, wide }) {
  return (
    <div style={{ gridColumn: wide ? '1 / -1' : 'auto', minWidth: 0 }}>
      <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 3 }}>{l}</div>
      <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value || '—'}</div>
    </div>
  )
}

function StepReview({ form, staff, expectedCount, primary, riskAssessments = [], typeColor }) {
  const terms = useTerms()
  const isMobile = useIsMobile()
  const leadName = staff.find(s => s.id === form.lead_staff_id)?.full_name
  const staffCount = (form.lead_staff_id ? 1 : 0) + form.supporting_staff_ids.length
  const volunteerSpaces = form.volunteer_slots.reduce((s, v) => s + (parseInt(v.spaces_required, 10) || 0), 0)
  const attachedRa = riskAssessments.find(r => r.id === form.pending_risk_assessment_id) || null
  const accent = typeColor || primary

  // Everyone actually going on this session, so a lapsed check is caught here
  // rather than discovered on the day.
  const assigned = staff.filter(s =>
    s.id && (s.id === form.lead_staff_id || form.supporting_staff_ids.includes(s.id)))
  const expiredStaff  = assigned.filter(s => s.compliance === 'expired')
  const expiringStaff = assigned.filter(s => s.compliance === 'expiring')
  const onLeaveStaff  = assigned.filter(s => s.on_leave_today)

  const checks = [
    { ok: !!form.lead_staff_id, label: form.lead_staff_id ? 'Lead staff assigned' : 'No lead staff assigned', severity: 'blocker' },
    // A blocker, not a warning: running a session with someone whose DBS or
    // safeguarding training has lapsed is the thing the compliance data exists
    // to prevent, and burying it in a soft warning defeats the point.
    {
      ok: expiredStaff.length === 0,
      label: expiredStaff.length === 0
        ? 'All assigned staff have current checks'
        : `Checks expired — ${expiredStaff.map(s => s.full_name).join(', ')}`,
      severity: 'blocker',
    },
    {
      ok: expiringStaff.length === 0,
      label: expiringStaff.length === 0
        ? 'No checks expiring soon'
        : `Checks expiring within 30 days — ${expiringStaff.map(s => s.full_name).join(', ')}`,
    },
    {
      ok: onLeaveStaff.length === 0,
      label: onLeaveStaff.length === 0
        ? 'No assigned staff on leave'
        : `On leave — ${onLeaveStaff.map(s => s.full_name).join(', ')}`,
    },
    { ok: !form.venue_confirmation_required || !!form.location, label: 'Venue confirmed' },
    { ok: volunteerSpaces === 0, label: volunteerSpaces === 0 ? 'No volunteer spaces to fill' : `${volunteerSpaces} volunteer space${volunteerSpaces === 1 ? '' : 's'} still to fill` },
    // Now reflects what was actually attached in the wizard rather than
    // always reporting "incomplete" whenever the requirement was ticked.
    {
      ok: !form.risk_assessment_required || !!attachedRa,
      label: !form.risk_assessment_required
        ? 'No risk assessment required'
        : attachedRa ? `Risk assessment attached — ${attachedRa.name}` : 'Risk assessment required but none attached',
      severity: 'blocker',
    },
    ...(attachedRa && riskStateLabel(attachedRa).state !== 'ready' ? [{
      ok: false,
      label: riskStateLabel(attachedRa).state === 'draft'
        ? 'Risk assessment is still a draft: finish it before the day'
        : `Risk assessment ${riskStateLabel(attachedRa).label.toLowerCase()}`,
    }] : []),
    { ok: !form.consent_required || form.form_ids.length > 0, label: form.consent_required && form.form_ids.length === 0 ? 'Consent required but no form attached' : 'Consent form attached' },
    { ok: !form.min_staff || staffCount >= parseInt(form.min_staff, 10), label: form.min_staff && staffCount < parseInt(form.min_staff, 10) ? `Minimum staffing not met (${staffCount} of ${form.min_staff})` : 'Minimum staffing met' },
  ]
  const outstanding = checks.filter(c => !c.ok)
  const blockers = outstanding.filter(c => c.severity === 'blocker').length

  return (
    <>
      {/* Hero summary */}
      <div style={{
        borderRadius: 18, padding: 22, marginBottom: 16, position: 'relative', overflow: 'hidden',
        background: `linear-gradient(135deg, ${withAlpha(accent, '1A')}, ${withAlpha(accent, '08')})`,
        border: `1px solid ${withAlpha(accent, '33')}`,
        boxShadow: `0 1px 0 rgba(255,255,255,0.5) inset, 0 18px 40px -24px ${withAlpha(accent, '66')}`,
      }}>
        <div style={{ position: 'absolute', top: -50, right: -30, width: 180, height: 180, borderRadius: '50%', background: `radial-gradient(circle, ${withAlpha(accent, '22')}, transparent 70%)`, pointerEvents: 'none' }} />
        <div style={{ position: 'relative' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--org-ink)', background: `${withAlpha(accent, '1F')}`, border: `1px solid ${withAlpha(accent, '33')}`, borderRadius: 99, padding: '3px 10px' }}>
              {(form.session_type || 'session').replace(/_/g, ' ')}
            </span>
            {outstanding.length === 0 ? (
              <span style={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6, color: 'var(--ok-text)', background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', borderRadius: 99, padding: '3px 10px' }}>Ready to publish</span>
            ) : (
              <button type="button" onClick={() => document.getElementById('session-readiness')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} title="See what's left to do" style={{ cursor: 'pointer', font: 'inherit', textAlign: 'left', fontSize: 10.5, fontWeight: 800, textTransform: 'none', letterSpacing: 0, color: blockers ? 'var(--danger-text)' : 'var(--warn-text)', background: blockers ? 'var(--danger-bg)' : 'var(--warn-bg)', border: `1px solid ${blockers ? 'var(--danger-border)' : 'var(--warn-border)'}`, borderRadius: 99, padding: '3px 10px' }}>
                {outstanding.length === 1 ? outstanding[0].label : `${outstanding.length} to resolve`} ↓
              </button>
            )}
          </div>
          <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.5, lineHeight: 1.15, marginBottom: 6 }}>
            {form.title || 'Untitled session'}
          </div>
          <div style={{ fontSize: 13.5, color: 'var(--text2)', fontWeight: 600 }}>
            {form.session_date && format(parseISO(form.session_date), 'EEEE d MMMM yyyy')}
            {form.start_time ? ` · ${form.start_time.slice(0, 5)}–${(form.end_time || '').slice(0, 5)}` : ''}
          </div>
          {form.location && <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 2 }}><Icon name="📍" /> {form.location}</div>}

          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))', gap: 10, marginTop: 16 }}>
            {[
              { v: expectedCount, l: terms.People },
              { v: staffCount, l: 'Staff' },
              { v: volunteerSpaces, l: 'Volunteer spaces' },
              { v: form.max_capacity || '—', l: 'Capacity' },
            ].map(m => (
              <div key={m.l} style={{ flex: '1 1 90px', minWidth: 0, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, padding: '10px 12px' }}>
                <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)', lineHeight: 1.1 }}>{m.v}</div>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text3)', lineHeight: 1.5, marginTop: 4 }}>{m.l}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={card}>
        <SectionHeader icon="📋" title="Details" color={ACCENT} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 14 }}>
          <ReviewFact label="Lead staff" value={leadName} />
          <ReviewFact label="Supporting staff" value={form.supporting_staff_ids.length || '—'} />
          <ReviewFact label="Min staff" value={form.min_staff || '—'} />
          <ReviewFact label="Staff ratio" value={form.staff_ratio || '—'} />
          <ReviewFact label="Age range" value={form.age_range || '—'} />
          <ReviewFact label="Walk-ins" value={form.allow_walk_ins ? 'Allowed' : 'Not allowed'} />
          {form.meeting_point && <ReviewFact label="Meeting point" value={form.meeting_point} wide />}
        </div>
      </div>

      {(form.form_ids.length > 0 || form.outcome_areas.length > 0 || attachedRa) && (
        <div style={card}>
          <SectionHeader icon="📎" title="Attached" color="#7C3AED" />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
            {attachedRa && (
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 99, padding: '5px 12px' }}><Icon name="🛡️" /> {attachedRa.name}</span>
            )}
            {form.form_ids.length > 0 && (
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--violet-text)', background: 'rgba(124,58,237,0.08)', border: '1px solid rgba(124,58,237,0.25)', borderRadius: 99, padding: '5px 12px' }}>
                📎 {form.form_ids.length} form{form.form_ids.length === 1 ? '' : 's'}
              </span>
            )}
            {form.outcome_areas.map(a => (
              <span key={a} style={{ fontSize: 12, fontWeight: 700, color: 'var(--ok-text)', background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', borderRadius: 99, padding: '5px 12px' }}><Icon name="🎯" /> {a}</span>
            ))}
          </div>
        </div>
      )}

      <div id="session-readiness" style={{ ...card, scrollMarginTop: 16, borderColor: outstanding.length === 0 ? 'var(--ok-border)' : (blockers ? 'var(--danger-border)' : 'var(--warn-border)') }}>
        <SectionHeader icon={outstanding.length === 0 ? '✅' : '⚠️'} title="Readiness"
          subtitle={outstanding.length === 0 ? 'Everything checks out.' : `${outstanding.length} item${outstanding.length === 1 ? '' : 's'} to resolve — you can still publish and finish these later.`}
          color={outstanding.length === 0 ? '#16A34A' : (blockers ? '#DC2626' : '#D97706')} />
        {checks.map((c, i) => <ReadinessRow key={i} {...c} />)}
      </div>
    </>
  )
}

// ─── MAIN WIZARD ────────────────────────────────────────────────

// Map a session_templates row onto the wizard's form field shape
function templateToFormPatch(t) {
  if (!t) return {}
  const fields = [
    'session_type', 'title', 'location', 'venue_id', 'description', 'max_capacity', 'age_range',
    'meeting_point', 'colour', 'bubbles', 'start_time', 'end_time', 'min_staff', 'staff_ratio',
    'allow_walk_ins', 'packed_lunch', 'consent_required', 'risk_assessment_required',
    'medical_check_required', 'collection_permissions_required', 'sign_out_required',
    'safeguarding_lead_required', 'transport_required', 'equipment_required',
    'medication_support_required', 'venue_confirmation_required', 'emergency_contact_sheet_required',
    'reflection_required',
  ]
  const patch = {}
  fields.forEach(k => { if (t[k] !== null && t[k] !== undefined) patch[k] = t[k] })
  return patch
}

// Maps a saved session row back into wizard form state, for edit mode.
// Only covers columns that live on the sessions table itself — the
// relational parts (supporting staff, participants, volunteer slots,
// forms, outcomes) are loaded separately in the component so they can be
// merged in once fetched.
const sessionToForm = (s) => ({
  session_type: s.session_type || 'activity',
  title: s.title || '',
  session_date: s.session_date || '',
  end_date: s.end_date || s.session_date || '',
  start_time: s.start_time || '',
  end_time: s.end_time || '',
  location: s.location || '',
  venue_id: s.venue_id || null,
  description: s.description || '',
  max_capacity: s.max_capacity != null ? String(s.max_capacity) : '',
  age_range: s.age_range || '',
  internal_notes: s.internal_notes || '',
  meeting_point: s.meeting_point || '',
  colour: s.colour || '#1B9AAA',
  bubbles: s.bubbles || [],
  participant_mode: (s.bubbles && s.bubbles.length) ? 'group' : s.allow_walk_ins ? 'walk_ins' : 'individual',
  allow_walk_ins: !!s.allow_walk_ins,
  lead_staff_id: s.lead_staff_id || '',
  min_staff: s.min_staff != null ? String(s.min_staff) : '',
  staff_ratio: s.staff_ratio || '',
  risk_assessment_required: !!s.risk_assessment_required,
  consent_required: !!s.consent_required,
  medical_check_required: !!s.medical_check_required,
  collection_permissions_required: !!s.collection_permissions_required,
  sign_out_required: !!s.sign_out_required,
  safeguarding_lead_required: !!s.safeguarding_lead_required,
  transport_required: !!s.transport_required,
  equipment_required: !!s.equipment_required,
  packed_lunch: !!s.packed_lunch,
  medication_support_required: !!s.medication_support_required,
  venue_confirmation_required: !!s.venue_confirmation_required,
  emergency_contact_sheet_required: !!s.emergency_contact_sheet_required,
  reflection_required: !!s.reflection_required,
})

export default function SessionWizard({ org, session, bubbleDefs, onCancel, onPublished, onNavigate, initialType, initialTemplate, initialPlan, editSession, initialStep }) {
  const isMobile = useIsMobile()
  const { isTablet, isDesktop } = useBreakpoint()
  // Sidebar only earns its keep once there's real width to spare (iPad landscape / desktop).
  // On phones and iPad portrait it would crush the main column, so those get a focused single-column flow.
  const showSidebar = isDesktop
  const compact = isMobile || isTablet
  const terms = useTerms()
  const isEditing = !!editSession?.id
  const editingDraft = isEditing && editSession.status === 'draft'
  const [saveAs, setSaveAs] = useState('ready')
  const bodyRef = useRef(null), headingRef = useRef(null)
  const screen = content => compact ? createPortal(content, document.body) : content
  useEffect(() => {
    if (!compact) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = before }
  }, [compact])
  const draftKey = `ls_session_draft_${org?.id}`
  const [step, setStep] = useState(1)
  const [form, setForm] = useState(() => {
    // Edit mode deliberately ignores both the saved draft and any template:
    // those exist to speed up creating a *new* session, and restoring
    // either here would silently overwrite the real session being edited.
    if (editSession?.id) return { ...emptyForm(), ...sessionToForm(editSession) }
    if (initialPlan) return { ...emptyForm(), ...sessionToForm(initialPlan) }
    if (initialTemplate) return { ...emptyForm(), ...templateToFormPatch(initialTemplate) }
    try {
      const saved = localStorage.getItem(draftKey)
      if (saved) return { ...emptyForm(), ...JSON.parse(saved) }
    } catch (e) {}
    const base = emptyForm()
    if (initialType) return { ...base, session_type: initialType, ...(TYPE_PRESETS[initialType] || {}) }
    return base
  })
  const [staff, setStaff] = useState([])
  const [children, setChildren] = useState([])
  const [orgForms, setOrgForms] = useState([])
  const [riskAssessments, setRiskAssessments] = useState([])
  const [templates, setTemplates] = useState([])
  const [appliedTemplateId, setAppliedTemplateId] = useState(initialTemplate?.id || null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null) // { session, publishedAs }
  const [lastSaved, setLastSaved] = useState(null)

  const primary = org?.primary_color || '#1B9AAA'
  const typeColor = primary

  const applyTemplate = (t) => {
    setForm(f => ({ ...f, ...templateToFormPatch(t) }))
    setAppliedTemplateId(t.id)
  }

  useEffect(() => {
    if (!org?.id) return
    // session_assignable_staff() rather than user_profiles: HR can hold staff
    // with no login (sessional coaches, bank staff, anyone not yet signed up)
    // and reading user_profiles made those people invisible to rostering.
    // The RPC returns a compliance STATE only, never the underlying DBS or
    // training dates, so this is safe for staff-role planners as well as admins.
    supabase.rpc('session_assignable_staff')
      .then(({ data, error }) => {
        if (error) { console.warn('Staff list failed:', error.message); setStaff([]); return }
        setStaff((data || [])
          .filter(s => s.is_active)
          // id stays the account id: sessions.lead_staff_id references
          // user_profiles and session_staff.user_id references auth.users, so
          // someone with no account genuinely cannot be stored against a
          // session. They are listed, but not selectable, with the reason shown.
          .map(s => ({
            id: s.user_id,
            full_name: s.full_name,
            job_title: s.job_title,
            assignable: !!s.user_id,
            compliance: s.compliance,
            on_leave_today: s.on_leave_today,
          }))
          .sort((a, b) => (b.assignable - a.assignable) || a.full_name.localeCompare(b.full_name)))
      })
    supabase.from('children').select('id, first_name, last_name, group_name, parent_email, parent_phone').eq('org_id', org.id).eq('active', true)
      .then(({ data }) => setChildren(data || []))
    supabase.from('org_forms').select('id, name').eq('org_id', org.id).eq('is_active', true)
      .then(({ data }) => setOrgForms(data || []))
    supabase.from('session_templates').select('*').eq('org_id', org.id).order('use_count', { ascending: false })
      .then(({ data }) => setTemplates(data || []))
    // Reusable assessments only: archived ones are retired, and templates are
    // the starting point for a new assessment rather than something you attach
    // to a session directly.
    supabase.from('risk_assessments')
      .select('id, name, activity_type, location, status, risk_rating, next_review_date, review_date, manager_approved_at, approval_required, archived, is_template, created_at, updated_at')
      .eq('org_id', org.id).eq('archived', false).eq('is_template', false)
      .order('created_at', { ascending: false })
      .then(({ data }) => setRiskAssessments(data || []))
  }, [org?.id])

  // Default lead to current user once staff list loads, if not already set
  useEffect(() => {
    if (!form.lead_staff_id && session?.user?.id && staff.some(s => s.id === session.user.id)) {
      setForm(f => ({ ...f, lead_staff_id: session.user.id }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staff])

  // Autosave draft to localStorage (debounced). Skipped entirely in edit
  // mode — the draft slot belongs to new-session creation, and writing an
  // existing session into it would clobber any half-finished new session
  // and then reappear as a "draft" the next time someone creates one.
  const saveTimer = useRef(null)
  useEffect(() => {
    if (isEditing || done) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify(form))
        setLastSaved(new Date())
      } catch (e) {}
    }, 800)
    return () => clearTimeout(saveTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, isEditing, done])

  // In edit mode the relational parts of a session live in their own
  // tables, so pull them in and merge into the form once loaded —
  // otherwise the People/Requirements steps would render as empty and a
  // save would look like the user had deliberately cleared them.
  useEffect(() => {
    if (!editSession?.id) return
    let cancelled = false
    ;(async () => {
      const [staffRes, attRes, volRes, formRes, outcomeRes] = await Promise.all([
        supabase.from('session_staff').select('user_id, role, volunteer_id').eq('session_id', editSession.id),
        supabase.from('attendance').select('child_id').eq('session_id', editSession.id),
        supabase.from('session_volunteer_slots').select('role, spaces_required').eq('session_id', editSession.id),
        supabase.from('session_forms').select('form_id').eq('session_id', editSession.id),
        supabase.from('session_outcomes').select('area').eq('session_id', editSession.id),
      ])
      if (cancelled) return
      setForm(f => ({
        ...f,
        supporting_staff_ids: (staffRes.data || []).filter(r => r.user_id && !r.volunteer_id && r.role !== 'volunteer' && r.user_id !== editSession.lead_staff_id).map(r => r.user_id),
        child_ids: (attRes.data || []).map(r => r.child_id).filter(Boolean),
        volunteer_slots: (volRes.data || []).map(r => ({ role: r.role, spaces_required: String(r.spaces_required ?? 1) })),
        form_ids: (formRes.data || []).map(r => r.form_id).filter(Boolean),
        outcome_areas: (outcomeRes.data || []).map(r => r.area).filter(Boolean),
      }))
    })()
    return () => { cancelled = true }
  }, [editSession?.id, editSession?.lead_staff_id])

  const expectedCount = useMemo(() => {
    if (form.participant_mode === 'group') {
      return children.filter(c => form.bubbles.includes(c.group_name)).length
    }
    if (form.participant_mode === 'individual') return form.child_ids.length
    return 0
  }, [form.participant_mode, form.bubbles, form.child_ids, children])

  // The actual list of expected children (not just a count) — used to prefill
  // "email the consent form to invited parents" with their addresses.
  const expectedChildren = useMemo(() => {
    if (form.participant_mode === 'group') return children.filter(c => form.bubbles.includes(c.group_name))
    if (form.participant_mode === 'individual') return children.filter(c => form.child_ids.includes(c.id))
    return []
  }, [form.participant_mode, form.bubbles, form.child_ids, children])

  // Steps are derived rather than a fixed list, because ticking "risk
  // assessment required" inserts a dedicated Risk step between Requirements
  // and Review. Everything downstream keys off STEP_DEFS rather than a hard
  // number, so nothing has to know whether that step is present.
  const STEP_DEFS = useMemo(() => {
    const defs = [
      { key: 'type', label: 'Type' },
      { key: 'details', label: 'Details' },
      { key: 'people', label: 'People' },
      { key: 'requirements', label: 'Requirements' },
    ]
    if (form.risk_assessment_required) defs.push({ key: 'risk', label: 'Risk' })
    defs.push({ key: 'review', label: 'Review' })
    return defs
  }, [form.risk_assessment_required])

  const STEPS = STEP_DEFS.map(s => s.label)
  const totalSteps = STEP_DEFS.length
  const stepKey = STEP_DEFS[step - 1]?.key
  useEffect(() => { if (bodyRef.current) bodyRef.current.scrollTop = 0; headingRef.current?.focus({ preventScroll: true }) }, [step])
  const isLastStep = step >= totalSteps

  // An edit link can name the step to open on, by key, so "Add staff" on a
  // Home card lands on People and a missing risk assessment on Risk. Done
  // once: after that the wizard is the user's to move through. People opens
  // scrolled to its Staff section, since Young People sits above it.
  const jumpedToStep = useRef(false)
  useEffect(() => {
    if (jumpedToStep.current || !initialStep) return
    jumpedToStep.current = true
    const index = STEP_DEFS.findIndex(s => s.key === initialStep)
    if (index < 0) return
    setStep(index + 1)
    if (initialStep === 'people') {
      setTimeout(() => document.getElementById('session-wizard-staff')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 120)
    }
  }, [initialStep, STEP_DEFS])

  // Turning the requirement back off removes a step. If that happened while
  // standing on or past it, step would point past the end and the wizard would
  // render a blank body with no way forward.
  useEffect(() => {
    if (step > totalSteps) setStep(totalSteps)
  }, [step, totalSteps])

  const missingDetails = stepKey === 'details'
    ? DETAIL_REQUIREMENTS.filter(([field]) => !form[field]).map(([, fieldLabel]) => fieldLabel)
    : []

  const canContinue = () => {
    if (stepKey === 'details') return missingDetails.length === 0
    return true
  }

  const clearDraft = () => { try { localStorage.removeItem(draftKey) } catch (e) {} }

  const publish = async (status) => {
    setSaving(true)
    setError('')
    try {

    if (isEditing) {
      const sessionPatch = {
        title: form.title,
        session_date: form.session_date,
        end_date: form.end_date || form.session_date,
        start_time: form.start_time,
        end_time: form.end_time,
        location: form.location,
        session_type: form.session_type,
        description: form.description || null,
        max_capacity: form.max_capacity ? parseInt(form.max_capacity, 10) : null,
        bubbles: form.participant_mode === 'group' && form.bubbles.length ? form.bubbles : null,
        allow_walk_ins: form.participant_mode === 'walk_ins' ? form.allow_walk_ins : false,
        packed_lunch: form.packed_lunch,
        meeting_point: form.meeting_point || null,
        consent_required: form.consent_required,
        age_range: form.age_range || null,
        internal_notes: form.internal_notes || null,
        colour: form.colour || null,
        lead_staff_id: form.lead_staff_id || null,
        min_staff: form.min_staff ? parseInt(form.min_staff, 10) : null,
        staff_ratio: form.staff_ratio || null,
        risk_assessment_required: form.risk_assessment_required,
        medical_check_required: form.medical_check_required,
        collection_permissions_required: form.collection_permissions_required,
        sign_out_required: form.sign_out_required,
        safeguarding_lead_required: form.safeguarding_lead_required,
        transport_required: form.transport_required,
        equipment_required: form.equipment_required,
        medication_support_required: form.medication_support_required,
        venue_confirmation_required: form.venue_confirmation_required,
        emergency_contact_sheet_required: form.emergency_contact_sheet_required,
        reflection_required: form.reflection_required,
        venue_id: form.venue_id || null,
      }
      // Only move status when the person explicitly chose a new one from
      // the footer — otherwise editing a live/completed session would
      // silently reset it back to scheduled.
      if (status) sessionPatch.status = status

      const { error: upErr } = await supabase.from('sessions').update(sessionPatch).eq('org_id', org.id).eq('id', editSession.id)
      if (upErr) { setError(upErr.message); setSaving(false); return }

      const sid = editSession.id
      const orgId = org?.id

      // Participants: add newly-selected children, and remove only those
      // still sitting at "expected". Anyone already signed in, signed out
      // or marked absent is left alone — their attendance is a real
      // record of what happened and must not be destroyed by an edit.
      const desiredChildIds = form.participant_mode === 'group'
        ? children.filter(c => form.bubbles.includes(c.group_name)).map(c => c.id)
        : form.participant_mode === 'individual' ? form.child_ids : []
      const { data: existingAtt } = await supabase.from('attendance').select('id, child_id, status').eq('session_id', sid)
      const existingIds = (existingAtt || []).map(r => r.child_id)
      const toAdd = desiredChildIds.filter(id => !existingIds.includes(id))
      const removableIds = (existingAtt || [])
        .filter(r => !desiredChildIds.includes(r.child_id) && (r.status === 'expected' || !r.status))
        .map(r => r.id)
      if (toAdd.length) {
        await supabase.from('attendance').insert(toAdd.map(cid => ({ org_id: orgId, session_id: sid, child_id: cid, status: 'expected' })))
      }
      if (removableIds.length) {
        await supabase.from('attendance').delete().in('id', removableIds)
      }

      // Supporting staff: session_staff rows carry real sign-in/sign-out
      // records, so this only removes rows for staff who were dropped AND
      // have no attendance history. Anyone who actually turned up keeps
      // their row. Volunteer rows (volunteer_id set, or role 'volunteer')
      // are managed by the Volunteers tool and never touched here.
      const { data: existingStaff } = await supabase.from('session_staff').select('id, user_id, role, volunteer_id, attended, signed_in_at').eq('session_id', sid)
      const staffRows = (existingStaff || []).filter(r => r.user_id && !r.volunteer_id && r.role !== 'volunteer')
      const keptStaffIds = staffRows.map(r => r.user_id)
      const staffToAdd = form.supporting_staff_ids.filter(uid => !keptStaffIds.includes(uid) && uid !== form.lead_staff_id)
      const staffToRemove = staffRows
        .filter(r => !form.supporting_staff_ids.includes(r.user_id) && r.user_id !== form.lead_staff_id && !r.signed_in_at && r.attended !== true)
        .map(r => r.id)
      if (staffToAdd.length) {
        await supabase.from('session_staff').insert(staffToAdd.map(uid => ({ org_id: orgId, session_id: sid, user_id: uid, role: 'staff' })))
      }
      if (staffToRemove.length) {
        await supabase.from('session_staff').delete().in('id', staffToRemove)
      }

      await supabase.from('session_volunteer_slots').delete().eq('session_id', sid)
      if (form.volunteer_slots.length) {
        await supabase.from('session_volunteer_slots').insert(form.volunteer_slots.map(v => ({ org_id: orgId, session_id: sid, role: v.role, spaces_required: parseInt(v.spaces_required, 10) || 1 })))
      }

      await supabase.from('session_forms').delete().eq('session_id', sid)
      if (form.form_ids.length) {
        await supabase.from('session_forms').insert(form.form_ids.map(fid => ({ org_id: orgId, session_id: sid, form_id: fid })))
      }

      await supabase.from('session_outcomes').delete().eq('session_id', sid)
      if (form.outcome_areas.length) {
        await supabase.from('session_outcomes').insert(form.outcome_areas.map(a => ({ org_id: orgId, session_id: sid, area: a })))
      }

      setSaving(false)
      // notify_session_created_or_edited tells the staff booked on a session
      // (in the app, and by push where they allow it) when its date, time or
      // place changes; say so, so nobody texts the team as well, or forgets to.
      const WHEN_WHERE = ['session_date', 'end_date', 'start_time', 'end_time', 'location', 'meeting_point']
      const norm = (k, v) => { const t = String(v ?? '').trim(); return k.endsWith('_time') ? t.slice(0, 5) : t }
      const movedFields = WHEN_WHERE.filter(k => k in sessionPatch && norm(k, sessionPatch[k]) !== norm(k, editSession[k]))
      const bookedStaff = new Set([form.lead_staff_id, ...form.supporting_staff_ids].filter(Boolean)).size
      setDone({ session: { ...editSession, ...sessionPatch }, publishedAs: status || (editSession.status === 'draft' ? 'draft' : 'edited'), moved: movedFields.length > 0, bookedStaff })
      if (onPublished) onPublished({ ...editSession, ...sessionPatch })
      return
    }

    const { data, error: err } = await supabase.rpc('create_session_with_dependencies', {
      p_title: form.title,
      p_session_date: form.session_date,
      p_end_date: form.end_date || form.session_date,
      p_start_time: form.start_time,
      p_end_time: form.end_time,
      p_location: form.location,
      p_session_type: form.session_type,
      p_description: form.description || null,
      p_max_capacity: form.max_capacity ? parseInt(form.max_capacity, 10) : null,
      p_status: status,
      p_bubbles: form.participant_mode === 'group' && form.bubbles.length ? form.bubbles : null,
      p_child_ids: form.participant_mode === 'individual' && form.child_ids.length ? form.child_ids : null,
      p_allow_walk_ins: form.participant_mode === 'walk_ins' ? form.allow_walk_ins : false,
      p_packed_lunch: form.packed_lunch,
      p_meeting_point: form.meeting_point || null,
      p_consent_required: form.consent_required,
      p_rotation_slots: null,
      p_age_range: form.age_range || null,
      p_internal_notes: form.internal_notes || null,
      p_colour: form.colour || null,
      p_lead_staff_id: form.lead_staff_id || null,
      p_supporting_staff_ids: form.supporting_staff_ids.length ? form.supporting_staff_ids : null,
      p_min_staff: form.min_staff ? parseInt(form.min_staff, 10) : null,
      p_staff_ratio: form.staff_ratio || null,
      p_volunteer_slots: form.volunteer_slots.length ? form.volunteer_slots.map(v => ({ role: v.role, spaces_required: parseInt(v.spaces_required, 10) || 1 })) : null,
      p_risk_assessment_required: form.risk_assessment_required,
      p_medical_check_required: form.medical_check_required,
      p_collection_permissions_required: form.collection_permissions_required,
      p_sign_out_required: form.sign_out_required,
      p_safeguarding_lead_required: form.safeguarding_lead_required,
      p_transport_required: form.transport_required,
      p_equipment_required: form.equipment_required,
      p_medication_support_required: form.medication_support_required,
      p_venue_confirmation_required: form.venue_confirmation_required,
      p_emergency_contact_sheet_required: form.emergency_contact_sheet_required,
      p_reflection_required: form.reflection_required,
      p_form_ids: form.form_ids.length ? form.form_ids : null,
      p_outcome_areas: form.outcome_areas.length ? form.outcome_areas : null,
      p_pending_risk_assessment_id: form.pending_risk_assessment_id || null,
      p_venue_id: form.venue_id || null,
    })
    setSaving(false)
    if (err) { setError(err.message); return }
    clearDraft()
    if (appliedTemplateId) {
      supabase.from('session_templates').update({ use_count: (templates.find(t => t.id === appliedTemplateId)?.use_count || 0) + 1, last_used_at: new Date().toISOString() }).eq('id', appliedTemplateId).then(() => {})
    }
    setDone({ session: data.session, publishedAs: status })
    if (onPublished) onPublished(data.session)
    } catch (err) { setError(err.message || 'Could not save. Please try again.') }
    finally { setSaving(false) }
  }

  const closeWizard = () => {
    if (!isEditing && !done) { try { localStorage.setItem(draftKey, JSON.stringify(form)) } catch {} }
    onCancel()
  }
  if (done) {
    const draft = done.publishedAs === 'draft'
    const label = done.publishedAs === 'edited' ? 'Changes saved' : draft ? 'Draft saved' : done.publishedAs === 'scheduled' ? `${terms.Session} scheduled` : `${terms.Session} published`
    return screen(<div style={{ ...(compact ? { position: 'fixed', inset: 0, zIndex: 10700, overflowY: 'auto' } : { minHeight: '100%' }), background: 'var(--surface2)', display: 'grid', placeItems: 'center', padding: 24, boxSizing: 'border-box' }}><div style={{ width: '100%', maxWidth: 460, textAlign: 'center' }}><div style={{ fontSize: 32, color: 'var(--org-ink)' }}>✓</div><h1 style={{ fontSize: 28, color: 'var(--text)' }}>{label}</h1><p style={{ color: 'var(--text3)', lineHeight: 1.6 }}><strong>{done.session.title}</strong>{draft ? ' is in Drafts. Come back when you are ready to finish planning.' : done.publishedAs === 'edited' && done.moved ? (done.bookedStaff ? ` is saved. The ${done.bookedStaff === 1 ? 'staff member' : `${done.bookedStaff} staff`} booked on it ${done.bookedStaff === 1 ? 'has' : 'have'} been told about the new time or place in LaunchSession.` : ' is saved. Nobody is booked on it yet, so nobody needed telling.') : ' is saved.'}</p><div style={{ display: 'grid', gap: 10, marginTop: 24 }}>{(() => {
      // The register is the next step only on the day itself; for anything
      // later, going back to the plan is.
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
      const isToday = done.session.session_date === today
      const registerBtn = !draft && onNavigate && <button key="reg" onClick={() => onNavigate('registers', { sessionId: done.session.id, returnTo: 'planner' })} style={isToday ? { ...flowButton, background: primary, color: '#fff', borderColor: primary } : flowButton}>{isToday ? 'Open register →' : 'View register'}</button>
      const backBtn = <button key="back" onClick={onCancel} style={!isToday || draft ? { ...flowButton, background: primary, color: '#fff', borderColor: primary } : flowButton}>Back to {terms.sessions}</button>
      return isToday ? [registerBtn, backBtn] : [backBtn, registerBtn]
    })()}{!draft && onNavigate && (() => {
      const ra = riskAssessments.find(r => r.id === form.pending_risk_assessment_id)
      if (form.risk_assessment_required && !ra) return <button onClick={() => onNavigate('risk_assessments')} style={flowButton}>Add a risk assessment</button>
      if (ra && riskStateLabel(ra).state !== 'ready') return <button onClick={() => onNavigate('risk_assessments', { openAssessmentId: ra.id })} style={flowButton}>Finish the risk assessment</button>
      return null
    })()}</div></div></div>)
  }
  return screen(<div style={{ ...(compact ? { position: 'fixed', inset: 0, zIndex: 10700, height: '100dvh' } : { height: '100%', minHeight: 600 }), overflow: 'hidden', display: 'flex', flexDirection: 'column', background: 'var(--surface2)', color: 'var(--text)' }}>
    <header style={{ padding: compact ? '12px 16px' : '20px 28px', paddingTop: compact ? 'max(12px, env(safe-area-inset-top))' : 20, borderBottom: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}><div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'space-between', marginBottom: 12 }}><h1 ref={headingRef} tabIndex={-1} style={{ fontSize: compact ? 19 : 23, margin: 0, outline: 'none' }}>{isEditing ? 'Edit' : 'New'} {terms.session}</h1><button onClick={closeWizard} disabled={saving} style={{ ...flowButton, border: 0, color: 'var(--text3)' }}>Close</button></div>
      {compact ? <><div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, marginBottom: 10, fontSize: 13 }}><strong>{STEP_DEFS[step - 1]?.label}</strong><span style={{ color: 'var(--text3)' }}>Step {step} of {totalSteps}</span></div><div role="progressbar" aria-label="Planning progress" aria-valuenow={step} aria-valuemin={1} aria-valuemax={totalSteps} style={{ height: 4, background: 'var(--surface3)', borderRadius: 8 }}><div style={{ width: `${step / totalSteps * 100}%`, height: '100%', borderRadius: 8, background: primary }} /></div></> : <div style={{ display: 'flex', gap: 8 }}>{STEPS.map((name, i) => <StepDot key={name} n={i + 1} label={name} active={step === i + 1} done={step > i + 1} onClick={() => step > i + 1 && setStep(i + 1)} compact={false} color={primary} />)}</div>}
    </header>
    <div ref={bodyRef} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: compact ? 16 : 28 }}><div style={{ display: 'grid', alignItems: 'start', gridTemplateColumns: showSidebar ? 'minmax(0, 1fr) 280px' : 'minmax(0, 1fr)', gap: 24, maxWidth: 1140, margin: '0 auto' }}><div style={{ minWidth: 0 }}>
      {stepKey === 'type' && <StepType form={form} setForm={setForm} templates={templates} appliedTemplateId={appliedTemplateId} onApplyTemplate={applyTemplate} />}
      {stepKey === 'details' && <StepDetails form={form} setForm={setForm} staff={staff} org={org} />}
      {stepKey === 'people' && <StepPeople form={form} setForm={setForm} staff={staff} children={children} expectedCount={expectedCount} bubbleDefs={bubbleDefs} org={org} />}
      {stepKey === 'requirements' && <StepRequirements form={form} setForm={setForm} orgForms={orgForms} org={org} onFormCreated={f => setOrgForms(prev => [...prev, f])} expectedChildren={expectedChildren} />}
      {stepKey === 'risk' && <StepRisk form={form} setForm={setForm} org={org} riskAssessments={riskAssessments} authUserId={session?.user?.id} onCreated={ra => setRiskAssessments(prev => [ra, ...prev])} />}
      {stepKey === 'review' && <><div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>{STEP_DEFS.filter(s => !['review', 'type'].includes(s.key)).map(s => <button key={s.key} onClick={() => setStep(STEP_DEFS.findIndex(item => item.key === s.key) + 1)} style={{ ...flowButton, fontSize: 12 }}>Change {s.label.toLowerCase()}</button>)}</div><StepReview form={form} staff={staff} expectedCount={expectedCount} primary={primary} riskAssessments={riskAssessments} typeColor={typeColor} /></>}
    </div>{showSidebar && <LiveSummary form={form} leadName={staff.find(s => s.id === form.lead_staff_id)?.full_name} expectedCount={expectedCount} />}</div></div>
    <footer style={{ padding: compact ? '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))' : '16px 28px', borderTop: '1px solid var(--border)', background: 'var(--surface)', flexShrink: 0 }}>
      {error && <div role="alert" style={{ color: 'var(--danger-text)', fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {missingDetails.length > 0 && <div role="status" style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10 }}>Still needed: {missingDetails.join(', ')}</div>}
      {isLastStep && (!isEditing || editingDraft) && <label style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 13, fontWeight: 700, marginBottom: 10 }}>Save as<select aria-label="Save as" disabled={saving} value={saveAs} onChange={e => setSaveAs(e.target.value)} style={{ ...inp, flex: 1 }}><option value="ready">Published — ready to run</option><option value="scheduled">Scheduled</option><option value="draft">Draft — finish later</option></select></label>}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}><button onClick={() => step === 1 ? closeWizard() : setStep(s => s - 1)} disabled={saving} style={flowButton}>{step === 1 ? 'Cancel' : '← Back'}</button>{!compact && !isEditing && lastSaved && <span style={{ color: 'var(--text3)', fontSize: 12 }}>Draft saved on this device</span>}<button onClick={() => isLastStep ? publish(isEditing && !editingDraft ? null : saveAs) : canContinue() && setStep(s => s + 1)} disabled={saving || !canContinue()} style={{ ...flowButton, background: !canContinue() || saving ? 'var(--text-faint)' : primary, borderColor: 'transparent', color: '#fff', flex: compact ? 1 : undefined }}>{saving ? 'Saving…' : isLastStep ? isEditing && !editingDraft ? 'Save changes' : saveAs === 'draft' ? 'Save draft' : saveAs === 'scheduled' ? `Schedule ${terms.session}` : `Publish ${terms.session}` : 'Continue →'}</button></div>
    </footer>
  </div>)
}
