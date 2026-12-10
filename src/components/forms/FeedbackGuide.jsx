import React, { useState } from 'react'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { CARD, BTN, BTN_BRAND } from './FormsLibrary'
import { AUDIENCES, sessionFormFor } from './sessionFeedback'
import { QUICK_TEMPLATE } from '../../lib/quickReview'

// Forms → Feedback, the parts around the reviews: how asking works, what good
// feedback looks like, and the questions each group is asked.
//
// The forms behind "Ask how it went" and the Quick review QR are not in Your
// forms (sessionFeedback.js isSessionForm), so this is where their questions
// are seen and changed.

const SEEN_KEY = 'ls-feedback-guide-closed'
const readClosed = () => { try { return window.localStorage.getItem(SEEN_KEY) === '1' } catch (e) { return false } }
const saveClosed = v => { try { window.localStorage.setItem(SEEN_KEY, v ? '1' : '0') } catch (e) { /* private mode */ } }

const STEPS = [
  { icon: '📱', color: '#0D9488', title: 'At the end: Quick review', body: t => `Put the QR code up as the ${t.session} finishes. Anyone there can give feedback without signing in.` },
  { icon: '📤', color: '#7C3AED', title: 'After: Ask how it went', body: t => `Send a short form to the team, volunteers, parents or ${t.people} by email, WhatsApp, link or QR code.` },
  { icon: '📊', color: '#2563EB', title: 'Replies land on the review', body: t => `Each reply is kept with that ${t.session}, so its review fills in and the mood line moves.` },
  { icon: '📝', color: '#B45309', title: 'The lead reflects', body: () => 'The lead writes what went well and what to change. It sits beside everyone else’s view.' },
]

const TIPS = [
  'Ask on the day or the day after. Replies drop off fast after that.',
  'Keep it short. Two or three questions get far more answers than ten.',
  'Ask everyone, not only the people you expect to be positive.',
  'Children are reached through their parent or carer’s email or phone.',
  'Read the replies with the team and say what you changed because of them.',
  'Anything that worries you about a child’s safety goes to your safeguarding lead, not just into a review.',
]

/** How session feedback works, in four steps and a few tips. Closes, and stays closed. */
export function FeedbackGuide({ isMobile }) {
  const terms = useTerms()
  const [closed, setClosed] = useState(readClosed)
  const toggle = () => setClosed(c => { saveClosed(!c); return !c })
  return (
    <section aria-labelledby="feedback-guide" style={{ ...CARD, padding: isMobile ? 14 : 18, marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <h2 id="feedback-guide" style={{ margin: 0, flex: '1 1 220px', fontSize: 16, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.2 }}>
          How {terms.session} feedback works
        </h2>
        {/* The questions sit below the reviews; this gets there in one tap. */}
        <button type="button" onClick={() => document.getElementById('feedback-forms')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} style={{ ...BTN, minHeight: 40 }}>
          <Icon name="forms" /> {isMobile ? 'Questions' : 'What people are asked'}
        </button>
        <button type="button" onClick={toggle} aria-expanded={!closed} style={{ ...BTN, minHeight: 40 }}>{closed ? 'Show' : 'Hide'}</button>
      </div>
      {!closed && (
        <>
          <ol style={{ listStyle: 'none', margin: '14px 0 0', padding: 0, display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 210px), 1fr))' }}>
            {STEPS.map((step, i) => (
              <li key={step.title} style={{ display: 'flex', gap: 11, padding: 12, borderRadius: 14, background: withAlpha(step.color, '14') }}>
                <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, display: 'grid', placeItems: 'center', background: step.color, color: '#fff', fontSize: 16 }}><Icon name={step.icon} /></span>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{i + 1}. {step.title}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--text2, var(--text3))', lineHeight: 1.5, marginTop: 3 }}>{step.body(terms)}</span>
                </span>
              </li>
            ))}
          </ol>
          <h3 style={{ margin: '16px 0 6px', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>Getting useful feedback</h3>
          <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.7, color: 'var(--text2, var(--text3))', columns: isMobile ? 1 : 2, columnGap: 28 }}>
            {TIPS.map(t => <li key={t} style={{ breakInside: 'avoid' }}>{t}</li>)}
          </ul>
        </>
      )}
    </section>
  )
}

const GROUPS = [
  ...AUDIENCES.map(a => ({ key: a.key, label: a.label, hint: a.hint, color: a.color, icon: a.icon, template: a.template })),
  { key: 'quick', label: () => 'Quick review QR', hint: 'Feedback from anyone who was there', color: '#0D9488', icon: '📱', template: QUICK_TEMPLATE },
]

/**
 * The form each group is asked, one each and used for every session. Made the
 * first time someone asks; until then the ready-made questions are shown.
 */
export function FeedbackForms({ forms, replyCount = () => 0, isAdmin, onEdit, onPreview }) {
  const terms = useTerms()
  const [open, setOpen] = useState(null)
  return (
    <section aria-labelledby="feedback-forms" style={{ marginTop: 26 }}>
      <h2 id="feedback-forms" style={{ margin: '0 2px 4px', fontSize: 17, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.2 }}>What people are asked</h2>
      <p style={{ margin: '0 2px 12px', fontSize: 13, color: 'var(--text3)', lineHeight: 1.5 }}>
        One short form per group, used again for every {terms.session}. They are kept here, not in Your forms.
      </p>
      <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))' }}>
        {GROUPS.map(g => {
          const form = sessionFormFor(g.key, forms)
          const fields = form?.fields || g.template?.fields || []
          const live = form && (form.status || (form.is_active ? 'active' : 'draft')) === 'active'
          const label = g.label(terms)
          const n = form ? replyCount(form) : 0
          const expanded = open === g.key
          return (
            <div key={g.key} style={{ ...CARD, padding: 14, display: 'flex', flexDirection: 'column', gap: 9 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 11, flexShrink: 0, display: 'grid', placeItems: 'center', background: g.color, color: '#fff', fontSize: 16 }}><Icon name={g.icon} /></span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>{label}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>{g.hint}</div>
                </div>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text2, var(--text3))' }}>
                {form
                  ? <>{form.name} · {fields.length} question{fields.length === 1 ? '' : 's'} · {n} {n === 1 ? 'reply' : 'replies'}{!live && ' · switched off'}</>
                  : g.key === 'quick'
                    ? `Made the first time you open a ${terms.session}'s QR code.`
                    : `Not used yet. Made the first time you ask ${label.toLowerCase()} how a ${terms.session} went.`}
              </div>
              {expanded && fields.length > 0 && (
                <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.6, color: 'var(--text2, var(--text3))' }}>
                  {fields.map((f, i) => <li key={f.id || i}>{f.label}</li>)}
                </ol>
              )}
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto' }}>
                {fields.length > 0 && (
                  <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : g.key)} style={{ ...BTN, minHeight: 40, flex: '1 1 auto' }}>
                    {expanded ? 'Hide questions' : 'See questions'}
                  </button>
                )}
                {form && live && onPreview && <button type="button" onClick={() => onPreview(form)} aria-label={`Preview the ${label} form`} style={{ ...BTN, minHeight: 40, flex: '1 1 auto' }}><Icon name="👁" /> Preview</button>}
                {form && isAdmin && onEdit && <button type="button" onClick={() => onEdit(form)} aria-label={`Change the ${label} questions`} style={{ ...BTN_BRAND, minHeight: 40, flex: '1 1 auto' }}><Icon name="✏️" /> Change questions</button>}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
