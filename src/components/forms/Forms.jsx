import React, { useState, useEffect, useCallback, useRef } from 'react'
import { MotionConfig } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { ResponseInbox } from './FormsOverview'
import FormsLibrary, { BTN_BRAND } from './FormsLibrary'
import { WhatsAppFormSheet } from './WhatsAppSend'
import SessionFeedbackSheet from './SessionFeedbackSheet'
import { SESSION_TEMPLATES, askedBySession, sessionsThatRan, libraryForms } from './sessionFeedback'
import { FeedbackGuide, FeedbackForms } from './FeedbackGuide'
import FormsTutorial, { tutorialSeen } from './FormsTutorial'
import FormPreviewSheet from './FormPreviewSheet'
import { formLink } from './FormsLibrary'
import { londonDate } from '../../lib/sessionPhase'
import { replyStats } from './formsRules'
import { mergeTemplates } from './formTemplates'
import { useVetting, localiseDeep } from '../../lib/jurisdiction'
import NewFormBuilder, { CHILD_TAG } from './FormBuilder'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import SessionReviews from './SessionReviews'
import QuickReviewSheet from './QuickReview'
import { buildReviews, reviewPulse } from './reviewRules'
import { useTerms } from '../../context/OrgContext'
import SessionReport from '../reports/SessionReport'
import FeedbackReport from '../reports/FeedbackReport'


const CATEGORIES = [
  { key: 'all',          label: 'All',          icon: '✨' },
  { key: 'after',        label: 'After a session', icon: '💬' },
  { key: 'youth',        label: 'Youth Work',   icon: '🧒' },
  { key: 'parents',      label: 'Parents',      icon: '👪' },
  { key: 'safeguarding', label: 'Safeguarding', icon: '🛡️' },
  { key: 'volunteers',   label: 'Volunteers',   icon: '❤️' },
  { key: 'staff',        label: 'Staff',        icon: '🧑‍💼' },
  { key: 'trips',        label: 'Trips',        icon: '🚌' },
  { key: 'organisation', label: 'Organisation', icon: '🏢' },
]

const CATEGORY_COLOR = {
  after: '#7C3AED', youth: '#2563EB', parents: '#BE185D', safeguarding: '#DC2626',
  volunteers: '#B45309', staff: '#4338CA', trips: '#0F766E', organisation: '#047857',
}

// Tags an imported form may keep. The list no longer groups by tag (see
// formsLibrary.js for why); this only stops an import writing a stray value.
const TAG_OPTIONS = [CHILD_TAG, 'Registration', 'Consent', 'Application', 'Survey', 'Report', 'Request', 'Other']

const BASE_TEMPLATES = [
  // ── YOUTH ──
  { name: 'Youth Registration', icon: '📋', category: 'youth', desc: 'Collect participant information for new members', fields: [
    { type: 'text', label: 'Child First Name', required: true },
    { type: 'text', label: 'Child Last Name', required: true },
    { type: 'date', label: 'Date of Birth', required: true },
    { type: 'text', label: 'Parent / Guardian Name', required: true },
    { type: 'email', label: 'Parent Email', required: true },
    { type: 'phone', label: 'Parent Phone', required: true },
    { type: 'textarea', label: 'Medical Info / Allergies' },
    { type: 'checkbox', label: 'I agree to the programme terms and conditions', required: true },
  ]},
  { name: 'Attendance Check-in', icon: '✅', category: 'youth', desc: 'Quick daily sign-in form for sessions', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'select', label: 'Group', options: ['Red', 'Blue', 'Green', 'Yellow'] },
    { type: 'checkbox', label: 'Present today', required: true },
  ]},
  { name: 'Holiday Club Registration', icon: '🏖️', category: 'youth', desc: 'Sign up for holiday programme sessions', fields: [
    { type: 'text', label: 'Child Full Name', required: true },
    { type: 'date', label: 'Date of Birth', required: true },
    { type: 'select', label: 'Weeks Attending', options: ['Week 1', 'Week 2', 'Week 3', 'All weeks'] },
    { type: 'textarea', label: 'Dietary Requirements or Allergies' },
    { type: 'checkbox', label: 'I consent to my child attending', required: true },
  ]},
  { name: 'Youth Voice Survey', icon: '🗣️', category: 'youth', desc: 'Give young people a say in programme decisions', fields: [
    { type: 'text', label: 'Name (optional)' },
    { type: 'textarea', label: 'What do you enjoy most about sessions?' },
    { type: 'textarea', label: 'What would you like to see more of?' },
    { type: 'select', label: 'How do you feel coming here?', options: ['Excited', 'Happy', 'Okay', 'Nervous', 'Unsure'] },
  ]},
  { name: 'Wellbeing Check', icon: '💛', category: 'youth', desc: 'Quick mood and wellbeing check-in', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'select', label: 'How are you feeling today?', options: ['😊 Happy', '🙂 Settled', '😐 Quiet', '😟 Worried', '😢 Upset'] },
    { type: 'textarea', label: 'Anything you want to tell us?' },
  ]},
  { name: 'Session Reflection', icon: '⭐', category: 'youth', desc: 'Gather feedback from participants after a session', fields: [
    { type: 'text', label: 'Name (optional)' },
    { type: 'select', label: 'How would you rate today?', options: ['⭐ Needs Improvement', '⭐⭐ OK', '⭐⭐⭐ Good', '⭐⭐⭐⭐ Great', '⭐⭐⭐⭐⭐ Outstanding!'] },
    { type: 'textarea', label: 'What did you enjoy most?' },
    { type: 'textarea', label: 'What could we do better?' },
  ]},
  { name: 'Goal Setting', icon: '🎯', category: 'youth', desc: 'Record personal development goals with a young person', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'textarea', label: 'What would you like to achieve?', required: true },
    { type: 'date', label: 'Review Date' },
    { type: 'textarea', label: 'Support Needed' },
  ]},

  // ── PARENTS ──
  { name: 'Trip Consent Form', icon: '🚌', category: 'parents', desc: 'Permission slip for events & trips', fields: [
    { type: 'text', label: 'Child Full Name', required: true },
    { type: 'text', label: 'Parent / Guardian Name', required: true },
    { type: 'phone', label: 'Emergency Contact Number', required: true },
    { type: 'textarea', label: 'Medical Information or Allergies' },
    { type: 'checkbox', label: 'I consent to my child attending this trip or event', required: true },
    { type: 'checkbox', label: 'I consent to photos being taken of my child' },
  ]},
  { name: 'Photography Consent', icon: '📷', category: 'parents', desc: 'Permission to use photos/video in marketing', fields: [
    { type: 'text', label: 'Child Full Name', required: true },
    { type: 'text', label: 'Parent / Guardian Name', required: true },
    { type: 'checkbox', label: 'I consent to photos being taken', required: true },
    { type: 'checkbox', label: 'I consent to photos being used on social media' },
    { type: 'checkbox', label: 'I consent to photos being used in printed materials' },
  ]},
  { name: 'Medical Consent', icon: '🏥', category: 'parents', desc: 'Consent for medical treatment and medication', fields: [
    { type: 'text', label: 'Child Full Name', required: true },
    { type: 'textarea', label: 'Known Medical Conditions' },
    { type: 'textarea', label: 'Current Medication' },
    { type: 'checkbox', label: 'I consent to emergency medical treatment if required', required: true },
    { type: 'checkbox', label: 'I consent to staff administering prescribed medication' },
  ]},
  { name: 'Emergency Contacts', icon: '📞', category: 'parents', desc: 'Collect up-to-date emergency contact details', fields: [
    { type: 'text', label: 'Child Full Name', required: true },
    { type: 'text', label: 'Primary Contact Name', required: true },
    { type: 'phone', label: 'Primary Contact Number', required: true },
    { type: 'text', label: 'Secondary Contact Name' },
    { type: 'phone', label: 'Secondary Contact Number' },
  ]},
  { name: 'Late Collection Notice', icon: '⏰', category: 'parents', desc: 'Record who is authorised to collect a child late', fields: [
    { type: 'text', label: 'Child Full Name', required: true },
    { type: 'text', label: 'Name of Person Collecting', required: true },
    { type: 'text', label: 'Relationship to Child', required: true },
    { type: 'date', label: 'Date' },
  ]},
  { name: 'Parent Feedback', icon: '💬', category: 'parents', desc: 'Gather feedback from parents and carers', fields: [
    { type: 'text', label: 'Parent Name (optional)' },
    { type: 'select', label: 'Overall satisfaction', options: ['⭐ Poor', '⭐⭐ Fair', '⭐⭐⭐ Good', '⭐⭐⭐⭐ Very Good', '⭐⭐⭐⭐⭐ Excellent'] },
    { type: 'textarea', label: 'What is going well?' },
    { type: 'textarea', label: 'What could be improved?' },
  ]},

  // ── SAFEGUARDING ──
  { name: 'Cause For Concern', icon: '🚨', category: 'safeguarding', desc: 'Report a safeguarding concern about a child', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'text', label: 'Reported By', required: true },
    { type: 'date', label: 'Date of Concern', required: true },
    { type: 'textarea', label: 'Description of Concern', required: true },
    { type: 'textarea', label: 'Action Taken' },
  ]},
  { name: 'Incident Report', icon: '⚠️', category: 'safeguarding', desc: 'Record accidents and incidents', fields: [
    { type: 'text', label: 'Person Involved', required: true },
    { type: 'date', label: 'Date of Incident', required: true },
    { type: 'text', label: 'Location', required: true },
    { type: 'select', label: 'Severity', required: true, options: ['Minor', 'Moderate', 'Serious', 'Critical'] },
    { type: 'textarea', label: 'Description of What Happened', required: true },
    { type: 'textarea', label: 'Action Taken', required: true },
    { type: 'text', label: 'Staff Member Reporting', required: true },
  ]},
  { name: 'Body Map Record', icon: '🩹', category: 'safeguarding', desc: 'Record and describe visible marks or injuries', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'date', label: 'Date Observed', required: true },
    { type: 'textarea', label: 'Description and Location of Mark/Injury', required: true },
    { type: 'text', label: 'Observed By', required: true },
  ]},
  { name: 'Missing Child Report', icon: '🔍', category: 'safeguarding', desc: 'Record details when a child cannot be located', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'date', label: 'Date' },
    { type: 'text', label: 'Time Last Seen', required: true },
    { type: 'textarea', label: 'Actions Taken', required: true },
    { type: 'checkbox', label: 'Police were contacted' },
  ]},
  { name: 'Risk Assessment', icon: '📐', category: 'safeguarding', desc: 'Document session risk assessments', fields: [
    { type: 'text', label: 'Activity or Session Name', required: true },
    { type: 'date', label: 'Assessment Date', required: true },
    { type: 'text', label: 'Assessor Name', required: true },
    { type: 'textarea', label: 'Identified Hazards', required: true },
    { type: 'textarea', label: 'Control Measures in Place', required: true },
    { type: 'select', label: 'Overall Risk Level', options: ['Low', 'Medium', 'High', 'Very High'] },
  ]},
  { name: 'First Aid Record', icon: '🩺', category: 'safeguarding', desc: 'Log first aid given during a session', fields: [
    { type: 'text', label: 'Child Name', required: true },
    { type: 'date', label: 'Date' },
    { type: 'textarea', label: 'Nature of Injury/Illness', required: true },
    { type: 'textarea', label: 'Treatment Given', required: true },
    { type: 'checkbox', label: 'Parent was notified' },
  ]},

  // ── VOLUNTEERS ──
  { name: 'Volunteer Application', icon: '❤️', category: 'volunteers', desc: 'Onboard new volunteers', fields: [
    { type: 'text', label: 'Full Name', required: true },
    { type: 'email', label: 'Email Address', required: true },
    { type: 'phone', label: 'Phone Number', required: true },
    { type: 'textarea', label: 'Why do you want to volunteer with us?' },
    { type: 'textarea', label: 'Relevant skills or experience' },
    { type: 'select', label: 'Availability', options: ['Weekdays', 'Weekends', 'Both', 'Flexible'] },
    { type: 'checkbox', label: 'I agree to a DBS check if required', required: true },
  ]},
  { name: 'Volunteer Availability', icon: '📅', category: 'volunteers', desc: 'Collect weekly availability from volunteers', fields: [
    { type: 'text', label: 'Volunteer Name', required: true },
    { type: 'checkbox', label: 'Monday' }, { type: 'checkbox', label: 'Tuesday' },
    { type: 'checkbox', label: 'Wednesday' }, { type: 'checkbox', label: 'Thursday' },
    { type: 'checkbox', label: 'Friday' }, { type: 'checkbox', label: 'Weekend' },
  ]},
  { name: 'Reference Request', icon: '📩', category: 'volunteers', desc: 'Request a character reference for a volunteer', fields: [
    { type: 'text', label: 'Referee Name', required: true },
    { type: 'text', label: 'Relationship to Applicant', required: true },
    { type: 'textarea', label: 'How long have you known the applicant?' },
    { type: 'textarea', label: 'Comments on suitability to work with young people', required: true },
  ]},
  { name: 'Volunteer Review', icon: '📊', category: 'volunteers', desc: 'Periodic performance review for volunteers', fields: [
    { type: 'text', label: 'Volunteer Name', required: true },
    { type: 'date', label: 'Review Date', required: true },
    { type: 'textarea', label: 'Strengths' },
    { type: 'textarea', label: 'Areas for Development' },
    { type: 'select', label: 'Overall Rating', options: ['Needs Support', 'Good', 'Excellent'] },
  ]},
  { name: 'Volunteer Exit Form', icon: '👋', category: 'volunteers', desc: 'Capture feedback when a volunteer leaves', fields: [
    { type: 'text', label: 'Volunteer Name', required: true },
    { type: 'date', label: 'Last Day' },
    { type: 'textarea', label: 'Reason for Leaving' },
    { type: 'textarea', label: 'Feedback for the Organisation' },
  ]},

  // ── STAFF ──
  { name: 'Annual Leave Request', icon: '🏖️', category: 'staff', desc: 'Request time off', fields: [
    { type: 'text', label: 'Staff Name', required: true },
    { type: 'date', label: 'Start Date', required: true },
    { type: 'date', label: 'End Date', required: true },
    { type: 'textarea', label: 'Reason (optional)' },
  ]},
  { name: 'Supervision Notes', icon: '🗒️', category: 'staff', desc: 'Record 1:1 supervision meeting notes', fields: [
    { type: 'text', label: 'Staff Member', required: true },
    { type: 'date', label: 'Meeting Date', required: true },
    { type: 'textarea', label: 'Key Discussion Points', required: true },
    { type: 'textarea', label: 'Actions Agreed' },
  ]},
  { name: 'Staff Appraisal', icon: '📈', category: 'staff', desc: 'Annual staff performance appraisal', fields: [
    { type: 'text', label: 'Staff Name', required: true },
    { type: 'date', label: 'Appraisal Date', required: true },
    { type: 'textarea', label: 'Achievements This Year' },
    { type: 'textarea', label: 'Goals for Next Year' },
    { type: 'select', label: 'Overall Performance', options: ['Needs Improvement', 'Good', 'Very Good', 'Outstanding'] },
  ]},
  { name: 'Expenses Claim', icon: '🧾', category: 'staff', desc: 'Submit expenses for reimbursement', fields: [
    { type: 'text', label: 'Name', required: true },
    { type: 'date', label: 'Date of Expense', required: true },
    { type: 'text', label: 'Description', required: true },
    { type: 'number', label: 'Amount (£)', required: true },
  ]},

  // ── TRIPS ──
  { name: 'Trip Risk Assessment', icon: '🗺️', category: 'trips', desc: 'Assess risks for an upcoming trip', fields: [
    { type: 'text', label: 'Trip Destination', required: true },
    { type: 'date', label: 'Trip Date', required: true },
    { type: 'textarea', label: 'Identified Risks', required: true },
    { type: 'textarea', label: 'Control Measures', required: true },
    { type: 'text', label: 'Ratio of Staff to Children' },
  ]},
  { name: 'Trip Head Count', icon: '🔢', category: 'trips', desc: 'Track head counts throughout a trip', fields: [
    { type: 'text', label: 'Trip Name', required: true },
    { type: 'text', label: 'Checkpoint (e.g. Departure, Arrival)', required: true },
    { type: 'number', label: 'Expected Number', required: true },
    { type: 'number', label: 'Actual Count', required: true },
  ]},
  { name: 'Packing Checklist', icon: '🎒', category: 'trips', desc: 'What to bring for a trip or residential', fields: [
    { type: 'checkbox', label: 'Packed lunch' }, { type: 'checkbox', label: 'Water bottle' },
    { type: 'checkbox', label: 'Waterproof coat' }, { type: 'checkbox', label: 'Sun cream' },
    { type: 'checkbox', label: 'Medication (if needed)' },
  ]},
  { name: 'Trip Reflection', icon: '📝', category: 'trips', desc: 'Debrief and reflect after a trip', fields: [
    { type: 'text', label: 'Trip Name', required: true },
    { type: 'textarea', label: 'What went well?' },
    { type: 'textarea', label: 'What would we change next time?' },
    { type: 'checkbox', label: 'Any incidents to log?' },
  ]},

  // ── ORGANISATION ──
  { name: 'Room Booking Request', icon: '🚪', category: 'organisation', desc: 'Request use of a room or facility', fields: [
    { type: 'text', label: 'Requested By', required: true },
    { type: 'date', label: 'Date Needed', required: true },
    { type: 'text', label: 'Room / Facility', required: true },
    { type: 'textarea', label: 'Purpose' },
  ]},
  { name: 'Visitor Sign-in', icon: '🪪', category: 'organisation', desc: 'Log visitors to the building', fields: [
    { type: 'text', label: 'Visitor Name', required: true },
    { type: 'text', label: 'Organisation / Reason for Visit', required: true },
    { type: 'text', label: 'Host / Contact', required: true },
    { type: 'checkbox', label: 'ID checked' },
  ]},
  { name: 'GDPR Data Request', icon: '🔒', category: 'organisation', desc: 'Handle subject access or deletion requests', fields: [
    { type: 'text', label: 'Requester Name', required: true },
    { type: 'email', label: 'Email', required: true },
    { type: 'select', label: 'Request Type', options: ['Access my data', 'Correct my data', 'Delete my data'] },
    { type: 'textarea', label: 'Additional Details' },
  ]},
  { name: 'Donation Form', icon: '💷', category: 'organisation', desc: 'Record a donation to the organisation', fields: [
    { type: 'text', label: 'Donor Name', required: true },
    { type: 'number', label: 'Amount (£)', required: true },
    { type: 'checkbox', label: 'Gift Aid eligible' },
    { type: 'textarea', label: 'Notes' },
  ]},
]

// Built-in set plus the expanded library, deduped on name.
const TEMPLATES = mergeTemplates([...SESSION_TEMPLATES, ...BASE_TEMPLATES])

export function EmailFormModal({ form, primary, onClose, recipients }) {
  const withEmail = (recipients || []).filter(r => r.email)
  const withoutEmail = (recipients || []).filter(r => !r.email)
  const [input, setInput] = useState(() => withEmail.map(r => r.email).join('\n'))
  const [sending, setSending] = useState(false)
  const [result, setResult] = useState(null) // { sent, failed } | { error }

  const handleSend = async () => {
    const emails = input.split(/[,\n]/).map(e => e.trim()).filter(Boolean)
    if (emails.length === 0) return
    setSending(true)
    setResult(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/send-form-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session?.access_token}` },
        body: JSON.stringify({ form_id: form.id, emails }),
      })
      const data = await res.json()
      if (!res.ok) { setResult({ error: data?.error || 'Failed to send' }); setSending(false); return }
      setResult({ sent: data.sent, failed: data.failed || [] })
    } catch (e) {
      setResult({ error: 'Network error — please try again' })
    }
    setSending(false)
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 440, boxShadow: '0 24px 70px -20px rgba(15,23,42,0.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}><Icon name="✉️" /> Email this form</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--text3)', cursor: 'pointer', padding: 4 }}>×</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 16 }}>{form.name}</div>

        {recipients && recipients.length > 0 && (
          <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--info-bg)', border: '1px solid var(--info-border)', marginBottom: 14 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0369A1' }}>
              Pre-filled with {withEmail.length} of {recipients.length} invited {recipients.length === 1 ? "child's" : "children's"} parent email{withEmail.length === 1 ? '' : 's'}
            </div>
            {withoutEmail.length > 0 && (
              <div style={{ fontSize: 11.5, color: '#0369A1', marginTop: 4 }}>
                No email on file for: {withoutEmail.map(r => r.name).join(', ')} — add one from their profile in Children.
              </div>
            )}
          </div>
        )}

        <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', display: 'block', marginBottom: 6, letterSpacing: 0.4 }}>RECIPIENT EMAIL(S)</label>
        <textarea
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="parent1@example.com, parent2@example.com"
          rows={3}
          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 13, fontFamily: 'inherit', outline: 'none', resize: 'vertical' }}
        />
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6, marginBottom: 16 }}>Separate multiple addresses with commas or new lines.</div>

        {result?.error && <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13, fontWeight: 600, marginBottom: 14 }}>{result.error}</div>}
        {result && !result.error && (
          <div style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', color: 'var(--ok-text)', fontSize: 13, fontWeight: 600, marginBottom: 14 }}>
            Sent to {result.sent} recipient{result.sent !== 1 ? 's' : ''}{result.failed?.length ? ` — failed for: ${result.failed.join(', ')}` : ''}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onClose} style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2, #475569)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Close</button>
          <button onClick={handleSend} disabled={sending || !input.trim()}
            style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: sending || !input.trim() ? 'var(--text-faint)' : primary, color: '#fff', fontWeight: 800, fontSize: 13, cursor: sending || !input.trim() ? 'default' : 'pointer' }}>
            {sending ? 'Sending...' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  )
}

function AccessModal({ form, staff, currentUserId, primary, onClose, onSave }) {
  const [mode, setMode] = useState(form.submission_view_mode || 'admins')
  const [selected, setSelected] = useState(new Set(form.submission_viewer_ids || []))
  const [search, setSearch] = useState('')

  const admins = staff.filter(s => s.role === 'admin' || s.role === 'owner')
  const others = staff
    .filter(s => s.role !== 'admin' && s.role !== 'owner')
    .filter(s => !search.trim() || (s.full_name || '').toLowerCase().includes(search.trim().toLowerCase()))

  const toggle = (id) => setSelected(prev => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 460, maxHeight: '85vh', overflowY: 'auto', boxShadow: '0 24px 70px -20px rgba(15,23,42,0.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}><Icon name="🔒" /> Who can view submissions</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--text3)', cursor: 'pointer', padding: 4 }}>×</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 18 }}>{form.name}</div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${mode === 'admins' ? primary : 'var(--border)'}`, cursor: 'pointer', background: mode === 'admins' ? 'var(--org-a05)' : 'var(--surface)' }}>
            <input type="radio" checked={mode === 'admins'} onChange={() => setMode('admins')} style={{ marginTop: 3 }} />
            <div>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)' }}>Admins only</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>The safest default. Only people with the Admin role can see who filled this in.</div>
            </div>
          </label>
          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${mode === 'custom' ? primary : 'var(--border)'}`, cursor: 'pointer', background: mode === 'custom' ? 'var(--org-a05)' : 'var(--surface)' }}>
            <input type="radio" checked={mode === 'custom'} onChange={() => setMode('custom')} style={{ marginTop: 3 }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 800, fontSize: 13.5, color: 'var(--text)' }}>Admins + specific people</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>Choose exactly who else can see responses to this form.</div>
            </div>
          </label>
        </div>

        {mode === 'custom' && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 14, padding: 14, marginBottom: 8 }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search your team…"
              style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 9, border: '1.5px solid var(--border)', fontSize: 13, outline: 'none', marginBottom: 10 }}
            />
            <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text3)', letterSpacing: 0.4, marginBottom: 6 }}>ALWAYS INCLUDED</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {admins.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text3)' }}>No admins found</div>
              ) : admins.map(a => (
                <span key={a.id} style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2, #475569)', background: 'var(--bg)', padding: '5px 10px', borderRadius: 99 }}>{a.full_name}{a.id === currentUserId ? ' (you)' : ''}</span>
              ))}
            </div>
            <div style={{ fontSize: 10.5, fontWeight: 800, color: 'var(--text3)', letterSpacing: 0.4, marginBottom: 6 }}>ALSO ALLOW</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 220, overflowY: 'auto' }}>
              {others.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text3)', padding: '8px 0' }}>No matching team members</div>
              ) : others.map(person => (
                <label key={person.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', borderRadius: 9, cursor: 'pointer' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--surface2)'} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <input type="checkbox" checked={selected.has(person.id)} onChange={() => toggle(person.id)} />
                  <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 600 }}>{person.full_name || 'Unnamed'}</span>
                  {person.role && <span style={{ fontSize: 10.5, color: 'var(--text3)', textTransform: 'capitalize' }}>· {person.role}</span>}
                </label>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button onClick={onClose} style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2, #475569)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
          <button onClick={() => onSave(mode, mode === 'custom' ? Array.from(selected) : [])}
            style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: primary, color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}

function ImportFormModal({ onClose, onImport }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const handleImport = async () => {
    let parsed
    try { parsed = JSON.parse(text) } catch (e) { setError('That doesn\'t look like valid JSON.'); return }
    if (!parsed?.name || !Array.isArray(parsed.fields)) { setError('Needs at least a "name" and a "fields" array.'); return }
    setError(''); setSaving(true)
    await onImport({ name: parsed.name, description: parsed.description || '', tag: parsed.tag, fields: parsed.fields })
    setSaving(false)
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 480, boxShadow: '0 24px 70px -20px rgba(15,23,42,0.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}><Icon name="📥" /> Import a form</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--text3)', cursor: 'pointer', padding: 4 }}>×</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 14 }}>Paste form JSON — <code style={{ fontSize: 11, background: 'var(--bg)', padding: '1px 5px', borderRadius: 4 }}>{'{ name, description, fields: [{ type, label, required }] }'}</code></div>
        <textarea value={text} onChange={e => setText(e.target.value)} rows={8} placeholder='{"name": "Trip Consent", "fields": [{"type":"text","label":"Child Name","required":true}]}'
          style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 12.5, fontFamily: 'monospace', outline: 'none', resize: 'vertical' }} />
        {error && <div style={{ marginTop: 10, padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger-text)', fontSize: 13, fontWeight: 600 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
          <button onClick={onClose} style={{ padding: '10px 18px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2, #475569)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
          <button onClick={handleImport} disabled={saving || !text.trim()}
            style={{ padding: '10px 20px', borderRadius: 10, border: 'none', background: saving || !text.trim() ? 'var(--text-faint)' : 'var(--org-primary)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: saving || !text.trim() ? 'default' : 'pointer' }}>
            {saving ? 'Importing...' : 'Import as draft'}
          </button>
        </div>
      </div>
    </div>
  )
}

function DuplicatePickerModal({ forms, onClose, onDuplicate }) {
  const [busyId, setBusyId] = useState(null)
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 20, padding: 22, width: '100%', maxWidth: 440, maxHeight: '70vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 70px -20px rgba(15,23,42,0.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}><Icon name="📋" /> Duplicate a form</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--text3)', cursor: 'pointer', padding: 4 }}>×</button>
        </div>
        <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {forms.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 24, color: 'var(--text3)', fontSize: 13 }}>No forms to duplicate yet.</div>
          ) : forms.map(f => (
            <div key={f.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--border-soft)' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                <div style={{ fontSize: 11, color: 'var(--text3)' }}>{(f.fields || []).length} fields</div>
              </div>
              <button onClick={async () => { setBusyId(f.id); await onDuplicate(f); setBusyId(null) }} disabled={busyId === f.id}
                style={{ padding: '7px 14px', borderRadius: 9, border: 'none', background: busyId === f.id ? 'var(--text-faint)' : 'var(--org-primary)', color: '#fff', fontSize: 12, fontWeight: 800, cursor: busyId === f.id ? 'default' : 'pointer', whiteSpace: 'nowrap' }}>
                {busyId === f.id ? 'Copying…' : 'Duplicate'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// "New form" offers every way in as a labelled list: blank, ready-made, a copy
// of one you have, or an import. Two of those used to be a "Quick actions"
// panel that repeated the Templates tab.
function NewFormMenu({ onBlank, onTemplates, onCopy, onImport, fullWidth }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const onKey = e => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  const items = [
    ['Blank form', 'Start from nothing', onBlank],
    ['From a ready-made form', 'Consent, sign-ups, feedback and more', onTemplates],
    ['Copy one of your forms', 'Start from a form you already use', onCopy],
    ['Import a form file', 'Paste a form saved as JSON', onImport],
  ]
  return (
    <div ref={ref} style={{ position: 'relative', width: fullWidth ? '100%' : undefined }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}
        style={{ ...BTN_BRAND, minHeight: 46, padding: '0 18px', fontSize: 14, fontWeight: 800, width: fullWidth ? '100%' : undefined }}>
        <Icon name="➕" /> New form <Icon name="▾" />
      </button>
      {open && (
        <div role="menu" aria-label="New form" style={{ position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 40, width: fullWidth ? '100%' : 290, boxSizing: 'border-box', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 5, boxShadow: '0 18px 40px -16px rgba(15,23,42,0.35)' }}>
          {items.map(([label, hint, run]) => (
            <button key={label} type="button" role="menuitem" onClick={() => { setOpen(false); run() }}
              style={{ display: 'block', width: '100%', minHeight: 52, padding: '8px 12px', border: 'none', borderRadius: 10, background: 'transparent', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface-hover)' }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{label}</span>
              <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>{hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// The parts of Forms as one row of labelled tabs. They were four large cards
// with a line under each, which read as more content rather than the way
// around the page.
function SectionTabs({ sections, current, onPick, isMobile }) {
  return (
    <div role="tablist" aria-label="Parts of Forms"
      style={{ display: isMobile ? 'grid' : 'flex', gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))`, gap: 4, padding: 4, borderRadius: 14, background: 'var(--surface-hover)', marginBottom: 20, maxWidth: '100%', boxSizing: 'border-box', width: isMobile ? '100%' : 'fit-content' }}>
      {sections.map(t => {
        const on = current === t.key
        return (
          <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => onPick(t.key)}
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: isMobile ? 5 : 8, minHeight: 44, minWidth: 0, padding: isMobile ? '0 4px' : '0 16px', borderRadius: 11, border: 'none', cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap',
              fontSize: isMobile ? 13 : 14, fontWeight: 800, background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--text)' : 'var(--text3)', boxShadow: on ? '0 1px 4px rgba(15,23,42,0.14)' : 'none', transition: 'background 160ms ease, color 160ms ease',
            }}>
            {!isMobile && <span aria-hidden="true" style={{ color: on ? t.color : 'inherit', display: 'inline-flex' }}><Icon name={t.icon} /></span>}
            {t.label}
            {t.badge > 0 && (
              <span aria-label={`${t.badge} new`} style={{ minWidth: 20, height: 20, padding: '0 6px', boxSizing: 'border-box', borderRadius: 99, fontSize: 11, fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'var(--org-solid)', color: 'var(--org-on-solid)' }}>{t.badge}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export default function Forms({ org, session, isAdmin, askAbout, onNavigate, initialSection }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const vet = useVetting()
  // Ready-made questions say PVG/AccessNI, not DBS, outside England and Wales.
  const templates = React.useMemo(() => localiseDeep(TEMPLATES, vet), [vet])
  const authUserId = session?.user?.id
  const [forms, setForms] = useState([])
  const [submissions, setSubmissions] = useState([])
  const [staff, setStaff] = useState([])
  const [sessions, setSessions] = useState([])
  const [sent, setSent] = useState([]) // session_forms rows
  const [reflections, setReflections] = useState([]) // session_reflections, for Reviews
  const [quickFor, setQuickFor] = useState(null) // session whose Quick review QR is open
  const [reportFor, setReportFor] = useState(null) // session whose full report is open
  const [feedbackReport, setFeedbackReport] = useState(null) // { formId, sessionId } while the branded download is open
  const [reviewOpen, setReviewOpen] = useState(null) // { id, token }: a review to open in Reviews
  const [asking, setAsking] = useState(null) // { session } while "Ask how it went" is open
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState('list') // 'list' | 'builder'
  const [selectedForm, setSelectedForm] = useState(null)
  // Forms is where people land, because finding a form is the commonest job
  // here and what needs doing now sits at the top of it.
  const [section, setSection] = useState(initialSection?.section === 'reviews' ? 'reviews' : 'forms') // forms | reviews | replies | templates
  // Sent here from elsewhere (Home's Quick review) to a section, each time.
  useEffect(() => { if (initialSection?.section === 'reviews') setSection('reviews') }, [initialSection])
  // Each way into Replies (a row's button, the strip, the side panel) says what
  // to show; `n` remounts the inbox so a second visit starts from that, not
  // from wherever the last one was left.
  const [replyTarget, setReplyTarget] = useState({ filter: 'all', formId: null, openId: null, n: 0 })
  const [templateSearch, setTemplateSearch] = useState('')
  const [templateCategory, setTemplateCategory] = useState('all')
  const [emailModalFor, setEmailModalFor] = useState(null)
  const [whatsappFor, setWhatsappFor] = useState(null)
  const setUpWhatsapp = isAdmin && onNavigate ? () => onNavigate('settings', { section: 'integrations' }) : undefined
  const [showImport, setShowImport] = useState(false)
  const [showDuplicatePicker, setShowDuplicatePicker] = useState(false)
  const [accessModalFor, setAccessModalFor] = useState(null)
  const [previewFor, setPreviewFor] = useState(null)
  const [tutorial, setTutorial] = useState(false)
  // Offered once, until it has been opened or waved away on this device.
  const [offerTutorial, setOfferTutorial] = useState(() => !tutorialSeen())
  const dismissTutorialOffer = () => { setOfferTutorial(false); try { window.localStorage.setItem('ls-forms-tutorial-seen', '1') } catch (e) { /* private mode */ } }
  // Session feedback forms live on Feedback, not in the library (sessionFeedback.js).
  const library = React.useMemo(() => libraryForms(forms), [forms])
  const primary = org?.primary_color || '#1B9AAA'

  const canViewSubmissions = useCallback(form =>
    isAdmin || (form.submission_view_mode === 'custom' && (form.submission_viewer_ids || []).includes(authUserId)),
  [isAdmin, authUserId])

  const saveSubmissionAccess = async (form, mode, viewerIds) => {
    const { error } = await supabase.from('org_forms')
      .update({ submission_view_mode: mode, submission_viewer_ids: viewerIds })
      .eq('id', form.id)
    if (error) { window.alert('Could not update access: ' + error.message); return }
    setForms(f => f.map(x => x.id === form.id ? { ...x, submission_view_mode: mode, submission_viewer_ids: viewerIds } : x))
    setAccessModalFor(null)
  }

  // `quiet` refreshes counts after replies are read without flashing the
  // whole list back to "Loading".
  const load = useCallback(async (quiet) => {
    if (quiet !== true) setLoading(true)
    const [{ data: formRows }, { data: subRows }, { data: staffRows }, { data: sessionRows }, { data: sentRows }, { data: reflRows }] = await Promise.all([
      supabase.from('org_forms').select('*').eq('org_id', org.id).order('updated_at', { ascending: false }),
      // '*' because session_id only exists once its migration has run, and naming
      // a missing column would empty the page.
      supabase.from('form_submissions').select('*').eq('org_id', org.id).order('created_at', { ascending: false }).limit(3000),
      supabase.from('user_profiles').select('id, full_name, role').eq('org_id', org.id),
      supabase.from('sessions').select('id, title, session_date, end_date, start_time, end_time, status, session_type, cancelled_at, closed_at, lead_staff_id')
        .eq('org_id', org.id).lte('session_date', londonDate()).order('session_date', { ascending: false }).limit(300),
      supabase.from('session_forms').select('session_id, form_id, created_at').eq('org_id', org.id).order('created_at', { ascending: false }).limit(1000),
      // Optional: someone without the planner module reads none, and Reviews
      // then shows replies without the lead's reflection.
      Promise.resolve(supabase.from('session_reflections')
        .select('session_id, overall_rating, engagement_rating, inclusion_rating, what_went_well, what_could_improve, participant_voice, would_repeat')
        .eq('org_id', org.id).order('created_at', { ascending: false }).limit(500))
        .then(r => (r.error ? { data: [] } : r), () => ({ data: [] })),
    ])
    setForms(formRows || [])
    setSubmissions(subRows || [])
    setStaff(staffRows || [])
    setSessions(sessionRows || [])
    setSent(sentRows || [])
    setReflections(reflRows || [])
    setLoading(false)
  }, [org.id])

  useEffect(() => { load() }, [load])
  const refreshQuietly = useCallback(() => load(true), [load])

  // Sent here from a session's own menu: open on that session, once it has loaded.
  const askedFor = useRef(null)
  useEffect(() => {
    if (!askAbout || loading || askedFor.current === askAbout.token) return
    askedFor.current = askAbout.token
    const target = sessions.find(s => s.id === askAbout.id)
    const audience = askAbout.audience || null
    if (target) { setAsking({ session: target, audience }); return }
    supabase.from('sessions').select('*').eq('org_id', org.id).eq('id', askAbout.id).maybeSingle()
      .then(({ data }) => { setAsking({ session: data || null, audience }) })
  }, [askAbout, loading, sessions, org.id])

  const ranSessions = React.useMemo(() => sessionsThatRan(sessions), [sessions])
  const asked = React.useMemo(() => askedBySession({ sessions, forms, sent, submissions, canView: canViewSubmissions }), [sessions, forms, sent, submissions, canViewSubmissions])
  const reviews = React.useMemo(() => {
    const visible = new Set(forms.filter(canViewSubmissions).map(f => f.id))
    return buildReviews({ sessions: ranSessions, forms, submissions: submissions.filter(s => visible.has(s.form_id)), reflections, asked })
  }, [ranSessions, forms, submissions, reflections, asked, canViewSubmissions])
  const openReview = useCallback(s => { setReviewOpen({ id: s.id, token: Date.now() }); setSection('reviews') }, [])
  const noteSent = useCallback(row => setSent(list => [row, ...list.filter(r => r.session_id !== row.session_id || r.form_id !== row.form_id)]), [])

  const deleteForm = async (form) => {
    if (!window.confirm(`Delete "${form.name}"? All submissions will be lost, and it will be detached from any sessions it's linked to.`)) return
    const { error } = await supabase.from('org_forms').delete().eq('id', form.id)
    if (error) { window.alert('Could not delete this form: ' + error.message); return }
    setForms(f => f.filter(x => x.id !== form.id))
  }

  const setFormStatus = async (form, status) => {
    const is_active = status === 'active'
    const { error } = await supabase.from('org_forms').update({ status, is_active, updated_at: new Date().toISOString(), updated_by: authUserId || null }).eq('id', form.id)
    if (error) { window.alert('Could not update this form: ' + error.message); return }
    setForms(f => f.map(x => x.id === form.id ? { ...x, status, is_active, updated_at: new Date().toISOString(), updated_by: authUserId } : x))
  }

  const duplicateForm = async (form) => {
    const { data, error } = await supabase.from('org_forms').insert({
      org_id: org.id, name: `${form.name} (Copy)`, description: form.description, fields: form.fields,
      tag: form.tag || 'Other', visibility: form.visibility || 'public', status: 'draft', is_active: false,
      updated_by: authUserId || null,
    }).select().single()
    if (error) { window.alert('Could not copy this form: ' + error.message); return }
    if (data) setForms(f => [data, ...f])
    setShowDuplicatePicker(false)
  }

  const importForm = async (parsed) => {
    const { data } = await supabase.from('org_forms').insert({
      org_id: org.id, name: parsed.name, description: parsed.description,
      fields: parsed.fields.map((f, i) => ({ ...f, id: Date.now() + i })),
      tag: TAG_OPTIONS.includes(parsed.tag) ? parsed.tag : 'Other', visibility: 'public', status: 'draft', is_active: false,
      updated_by: authUserId || null,
    }).select().single()
    if (data) setForms(f => [data, ...f])
    setShowImport(false)
  }

  const filteredTemplates = templates.filter(t => {
    const matchCategory = templateCategory === 'all' || t.category === templateCategory
    const matchSearch = !templateSearch.trim() || `${t.name} ${t.desc}`.toLowerCase().includes(templateSearch.trim().toLowerCase())
    return matchCategory && matchSearch
  })

  const applyTemplate = (t) => {
    setSelectedForm({ name: t.name, description: t.desc, purpose: t.purpose || null, tag: 'Registration', fields: t.fields.map((f, i) => ({ ...f, id: Date.now() + i })) })
    setView('builder')
  }

  const openForEdit = (form) => { setSelectedForm({ ...form, fields: form.fields || [] }); setView('builder') }
  const openBlank = () => { setSelectedForm(null); setView('builder') }
  const openReplies = ({ filter = 'all', formId = null, sessionId = null, openId = null } = {}) => {
    setReplyTarget(t => ({ filter, formId, sessionId, openId, n: t.n + 1 }))
    setSection('replies')
  }

  // Only replies this person may read count towards the Replies badge.
  const stats = React.useMemo(() => replyStats(submissions), [submissions])
  const unreadCount = forms.filter(canViewSubmissions).reduce((n, f) => n + (stats[f.id]?.unread || 0), 0)

  if (view === 'builder') return (
    <NewFormBuilder
      org={org}
      initial={selectedForm}
      // Autosave writes directly; this fires on publish, so the list is fresh
      // and the user lands back where they started.
      onSave={() => { load(); setView('list'); setSelectedForm(null) }}
      onSaved={load}
      onCancel={() => { setView('list'); setSelectedForm(null) }}
    />
  )

  const pulse = reviewPulse(reviews)
  const toAsk = pulse.toAsk || 0
  const sections = [
    { key: 'forms', label: 'Forms', icon: 'forms', color: '#2563EB' },
    { key: 'reviews', label: 'Feedback', icon: '⭐', color: '#7C3AED', badge: toAsk },
    // Hidden from someone who may read no replies: it could only ever be empty.
    (isAdmin || forms.some(canViewSubmissions)) && { key: 'replies', label: 'Replies', icon: '📬', color: '#0369A1', badge: unreadCount },
    isAdmin && { key: 'templates', label: 'Ready-made', icon: 'templates', color: '#0F766E' },
  ].filter(Boolean)

  return (
    <MotionConfig reducedMotion="user">
    <div style={{ background: 'var(--bg)', minHeight: '100%', padding: isMobile ? 16 : 24, boxSizing: 'border-box' }}>

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 14, marginBottom: 18 }}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: isMobile ? 24 : 28, fontWeight: 800, color: 'var(--text)', letterSpacing: -0.6, margin: 0 }}>Forms</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text3)', margin: '4px 0 0', lineHeight: 1.5 }}>Make and share forms, read replies, and see how your {terms.sessions} went.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', width: isMobile ? '100%' : 'auto' }}>
        <button type="button" onClick={() => { setTutorial(true); setOfferTutorial(false) }}
          style={{ minHeight: 46, padding: '0 16px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, flex: isMobile ? '1 1 100%' : '0 0 auto' }}>
          <Icon name="help" /> How Forms works
        </button>
        {(isAdmin || forms.some(canViewSubmissions)) && (
          <button type="button" onClick={() => setFeedbackReport({})}
            style={{ minHeight: 46, padding: '0 16px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 800, fontFamily: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, flex: isMobile ? '1 1 100%' : '0 0 auto' }}>
            <Icon name="⬇" /> Download feedback
          </button>
        )}
        {isAdmin && (
          <NewFormMenu
            fullWidth={isMobile}
            onBlank={openBlank}
            onTemplates={() => setSection('templates')}
            onCopy={() => setShowDuplicatePicker(true)}
            onImport={() => setShowImport(true)}
          />
        )}
        </div>
      </div>

      {offerTutorial && (
        <div role="note" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 12px 12px 16px', borderRadius: 14, marginBottom: 16, background: 'var(--org-a05, var(--surface-hover))', border: '1px solid var(--border)' }}>
          <span style={{ flex: '1 1 240px', fontSize: 14, fontWeight: 700, color: 'var(--text)', lineHeight: 1.45 }}>New to Forms? A short tutorial shows how to make, share and read forms, and ask how {terms.sessions} went.</span>
          <button type="button" onClick={() => { setTutorial(true); setOfferTutorial(false) }} style={{ ...BTN_BRAND, minHeight: 44 }}>Start the tutorial</button>
          <button type="button" onClick={dismissTutorialOffer} style={{ minHeight: 44, padding: '0 14px', borderRadius: 11, border: 'none', background: 'transparent', color: 'var(--text3)', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>Not now</button>
        </div>
      )}

      <SectionTabs sections={sections} current={section} isMobile={isMobile}
        onPick={key => (key === 'replies' ? openReplies() : setSection(key))} />

      {section === 'forms' && (
        <FormsLibrary
          org={org}
          forms={library}
          allForms={forms}
          submissions={submissions}
          staff={staff}
          loading={loading}
          isAdmin={isAdmin}
          canViewSubmissions={canViewSubmissions}
          onCreate={openBlank}
          onTemplates={() => setSection('templates')}
          onEdit={openForEdit}
          onReplies={openReplies}
          onEmail={setEmailModalFor}
          onWhatsApp={setWhatsappFor}
          onSetStatus={setFormStatus}
          onDuplicate={duplicateForm}
          onDelete={deleteForm}
          onAccess={setAccessModalFor}
        />
      )}

      {section === 'reviews' && <FeedbackGuide isMobile={isMobile} />}
      {section === 'reviews' && (
        <SessionReviews
          reviews={reviews}
          forms={forms}
          loading={loading}
          openId={reviewOpen}
          onAsk={s => setAsking({ session: s })}
          onQuick={setQuickFor}
          onReport={s => setReportFor(s)}
          onReflect={onNavigate && (id => onNavigate('planner', { reflectSessionId: id }))}
          onReplies={s => openReplies({ sessionId: s.id })}
        />
      )}
      {section === 'reviews' && !loading && (
        <FeedbackForms forms={forms} isAdmin={isAdmin}
          replyCount={f => (canViewSubmissions(f) ? stats[f.id]?.total || 0 : 0)}
          onEdit={openForEdit} onPreview={setPreviewFor} />
      )}

      {section === 'replies' && (
        <ResponseInbox
          key={replyTarget.n}
          org={org}
          forms={forms.filter(canViewSubmissions)}
          sessions={sessions}
          initialFilter={replyTarget.filter}
          initialFormId={replyTarget.formId}
          initialSessionId={replyTarget.sessionId}
          initialOpenId={replyTarget.openId}
          onChanged={refreshQuietly}
          onDownload={setFeedbackReport}
        />
      )}

      {section === 'templates' && isAdmin && (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 16, padding: isMobile ? 16 : 20 }}>
          <div style={{ fontSize: 13.5, color: 'var(--text3)', marginBottom: 12, lineHeight: 1.5 }}>Pick one to open it in the editor as a new draft. Nothing is shared until you publish it.</div>
          <div style={{ position: 'relative', marginBottom: 14 }}>
            <span aria-hidden="true" style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', fontSize: 14, color: 'var(--text3)' }}><Icon name="🔍" /></span>
            <input type="search" aria-label="Search ready-made forms" value={templateSearch} onChange={e => setTemplateSearch(e.target.value)} placeholder="Search ready-made forms"
              style={{ width: '100%', minHeight: 46, boxSizing: 'border-box', padding: '0 14px 0 38px', borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontFamily: 'inherit', outline: 'none' }} />
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {CATEGORIES.map(c => (
              <button key={c.key} type="button" aria-pressed={templateCategory === c.key} onClick={() => setTemplateCategory(c.key)}
                style={{ minHeight: 40, padding: '0 15px', borderRadius: 99, border: 'none', background: templateCategory === c.key ? 'var(--org-solid)' : 'var(--border-soft)', color: templateCategory === c.key ? 'var(--org-on-solid)' : 'var(--text3)', fontSize: 12.5, fontWeight: templateCategory === c.key ? 800 : 600, cursor: 'pointer', whiteSpace: 'nowrap', fontFamily: 'inherit' }}>
                {c.icon} {c.label}
              </button>
            ))}
          </div>
          {filteredTemplates.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--text3)', fontSize: 13 }}>No ready-made forms match "{templateSearch}"</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(230px, 1fr))', gap: 12 }}>
              {filteredTemplates.map(t => {
                const color = CATEGORY_COLOR[t.category] || primary
                return (
                  <button key={t.name} type="button" onClick={() => applyTemplate(t)}
                    style={{ padding: 16, borderRadius: 16, border: 'none', background: withAlpha(color, '1F'), cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit' }}>
                    <div style={{ width: 34, height: 34, borderRadius: 10, background: color, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, marginBottom: 10 }}><Icon name={t.icon} /></div>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>{t.name}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text2, var(--text3))', lineHeight: 1.45, marginBottom: 10 }}>{t.desc}</div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2, var(--text))' }}>{t.fields.length} questions</div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {asking && (
        <SessionFeedbackSheet
          org={org}
          userId={authUserId}
          isAdmin={isAdmin}
          forms={forms}
          sessions={ranSessions}
          asked={asked}
          sent={sent}
          initialSession={asking.session}
          initialAudience={asking.audience}
          onClose={() => setAsking(null)}
          onFormCreated={form => setForms(list => [form, ...list.filter(x => x.id !== form.id)])}
          onSent={noteSent}
          onSetUpWhatsapp={setUpWhatsapp}
          onReflect={onNavigate && (id => { setAsking(null); onNavigate('planner', { reflectSessionId: id }) })}
        />
      )}
      {quickFor && (
        <QuickReviewSheet org={org} session={quickFor} userId={authUserId}
          onClose={() => { setQuickFor(null); refreshQuietly() }}
          onOpenReviews={openReview} />
      )}
      {reportFor && (
        <SessionReport org={org} sessionId={reportFor.id} onClose={() => setReportFor(null)}
          onReflect={onNavigate && (sess => { setReportFor(null); onNavigate('planner', { reflectSessionId: sess.id }) })} />
      )}
      {feedbackReport && (
        <FeedbackReport org={org}
          forms={forms.filter(canViewSubmissions)}
          submissions={submissions}
          sessions={sessions}
          reflections={reflections}
          initialFormId={feedbackReport.formId}
          initialSessionId={feedbackReport.sessionId}
          onClose={() => setFeedbackReport(null)} />
      )}
      {tutorial && <FormsTutorial isAdmin={isAdmin} onClose={() => setTutorial(false)} onGo={key => (key === 'replies' ? openReplies() : setSection(key))} />}
      {previewFor && <FormPreviewSheet url={formLink(org, previewFor)} title={previewFor.name} onClose={() => setPreviewFor(null)} />}
      {whatsappFor && <WhatsAppFormSheet org={org} form={whatsappFor} onClose={() => setWhatsappFor(null)} onSetUp={setUpWhatsapp} />}
      {emailModalFor && (
        <EmailFormModal form={emailModalFor} primary={primary} onClose={() => setEmailModalFor(null)} />
      )}
      {showImport && (
        <ImportFormModal onClose={() => setShowImport(false)} onImport={importForm} />
      )}
      {showDuplicatePicker && (
        <DuplicatePickerModal forms={library} onClose={() => setShowDuplicatePicker(false)} onDuplicate={duplicateForm} />
      )}
      {accessModalFor && (
        <AccessModal
          form={accessModalFor}
          staff={staff}
          currentUserId={authUserId}
          primary={primary}
          onClose={() => setAccessModalFor(null)}
          onSave={(mode, viewerIds) => saveSubmissionAccess(accessModalFor, mode, viewerIds)}
        />
      )}
    </div>
    </MotionConfig>
  )
}
