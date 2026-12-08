import React, { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { useTerms } from '../../context/OrgContext'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import OverlayPortal from '../shared/OverlayPortal'
import { BTN, BTN_BRAND } from './FormsLibrary'

// A step-by-step tutorial for Forms, opened from "How Forms works" on the page.
//
// Each step says what a part of Forms is for, how to do the job in the words
// on the buttons, and has a "Show me" that closes the tutorial on the right
// tab. The little pictures are drawn, not screenshots, so they never show a
// real organisation's forms and do not go stale when a colour changes.
//
// Every button named here was checked against Forms.jsx, FormsLibrary.jsx,
// FormBuilder.jsx, FormsOverview.jsx and SessionFeedbackSheet.jsx on
// 8 Dec 2026. When one of those changes its wording, change the step too.

export const TUTORIAL_SEEN_KEY = 'ls-forms-tutorial-seen'
export const tutorialSeen = () => { try { return window.localStorage.getItem(TUTORIAL_SEEN_KEY) === '1' } catch (e) { return true } }
const markSeen = () => { try { window.localStorage.setItem(TUTORIAL_SEEN_KEY, '1') } catch (e) { /* private mode */ } }

// ─── the pictures ────────────────────────────────────────────────────

const Bar = ({ w = '70%', h = 8, c = 'var(--border)', r = 99, style }) => (
  <span aria-hidden="true" style={{ display: 'block', width: w, height: h, borderRadius: r, background: c, ...style }} />
)
const Chip = ({ children, on, color }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 9, fontSize: 11.5, fontWeight: 800, whiteSpace: 'nowrap', background: on ? 'var(--surface)' : 'transparent', color: on ? (color || 'var(--text)') : 'var(--text3)', boxShadow: on ? '0 1px 3px rgba(15,23,42,0.14)' : 'none' }}>{children}</span>
)
const Frame = ({ children }) => (
  <div aria-hidden="true" style={{ borderRadius: 16, background: 'var(--surface-hover)', padding: 14, minHeight: 150, display: 'grid', alignContent: 'center', gap: 10, overflow: 'hidden' }}>{children}</div>
)
const MiniCard = ({ color, title, children }) => (
  <div style={{ borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)', overflow: 'hidden' }}>
    <div style={{ padding: '7px 10px', background: color, color: '#fff', fontSize: 12, fontWeight: 800 }}>{title}</div>
    <div style={{ padding: 10, display: 'grid', gap: 7 }}>{children}</div>
  </div>
)
const MiniBtn = ({ children, brand }) => (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 9px', borderRadius: 8, fontSize: 11, fontWeight: 800, border: brand ? 'none' : '1px solid var(--border)', background: brand ? 'var(--org-solid)' : 'var(--surface)', color: brand ? 'var(--org-on-solid)' : 'var(--text2, var(--text))' }}>{children}</span>
)

const PICTURES = {
  tabs: () => (
    <Frame>
      <div style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 11, background: 'var(--border-soft, var(--border))', width: 'fit-content', maxWidth: '100%', flexWrap: 'wrap' }}>
        <Chip on>Forms</Chip><Chip>Feedback</Chip><Chip>Replies</Chip><Chip>Ready-made</Chip>
      </div>
      <Bar w="55%" /><Bar w="80%" c="var(--border-soft, var(--border))" /><Bar w="65%" c="var(--border-soft, var(--border))" />
    </Frame>
  ),
  make: () => (
    <Frame>
      <div style={{ justifySelf: 'end' }}><MiniBtn brand>+ New form ▾</MiniBtn></div>
      <div style={{ borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)', padding: 8, display: 'grid', gap: 6, width: '82%', justifySelf: 'end' }}>
        {['Blank form', 'From a ready-made form', 'Copy one of your forms'].map((t, i) => (
          <span key={t} style={{ fontSize: 12, fontWeight: i === 1 ? 900 : 700, color: i === 1 ? 'var(--org-ink, var(--text))' : 'var(--text2, var(--text))', padding: '4px 6px', borderRadius: 7, background: i === 1 ? 'var(--org-a05, var(--surface-hover))' : 'transparent' }}>{t}</span>
        ))}
      </div>
    </Frame>
  ),
  share: () => (
    <Frame>
      <MiniCard color="#2563EB" title="Summer trip consent">
        <Bar w="75%" />
        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}><MiniBtn>Replies</MiniBtn><MiniBtn brand>Share</MiniBtn><MiniBtn>Edit</MiniBtn><MiniBtn>More</MiniBtn></div>
      </MiniCard>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'center' }}><MiniBtn>🔗 Copy link</MiniBtn><MiniBtn>✉️ Email it</MiniBtn><MiniBtn>💬 WhatsApp it</MiniBtn><MiniBtn>📱 QR code</MiniBtn></div>
    </Frame>
  ),
  replies: () => (
    <Frame>
      <div style={{ display: 'flex', gap: 3, padding: 3, borderRadius: 11, background: 'var(--border-soft, var(--border))', width: 'fit-content' }}>
        <Chip>All</Chip><Chip on>New 3</Chip><Chip>To check</Chip>
      </div>
      {[['Jordan’s parent', true], ['Amira’s parent', true], ['Sam (staff)', false]].map(([n, isNew]) => (
        <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 10px', borderRadius: 10, background: 'var(--surface)', border: '1px solid var(--border)' }}>
          {isNew && <span style={{ width: 8, height: 8, borderRadius: 99, background: 'var(--org-solid)' }} />}
          <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', flex: 1 }}>{n}</span>
          <Bar w={50} h={6} />
        </div>
      ))}
    </Frame>
  ),
  tidy: () => (
    <Frame>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, padding: 10, borderRadius: 12, background: withAlpha('#B45309', '1F') }}>
        <span style={{ width: 26, height: 26, borderRadius: 8, background: '#B45309', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 13 }}><Icon name="templates" /></span>
        <span style={{ flex: 1, fontSize: 12, fontWeight: 800, color: 'var(--text)' }}>2 forms called “Trip consent”</span>
        <MiniBtn>Compare</MiniBtn>
      </div>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}><MiniBtn>All 9</MiniBtn><MiniBtn>Live 7</MiniBtn><MiniBtn>Drafts 1</MiniBtn><MiniBtn>Archived 1</MiniBtn></div>
    </Frame>
  ),
  feedback: () => (
    <Frame>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)' }}>
        <span style={{ fontSize: 26 }}>🙂</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 12.5, fontWeight: 900, color: 'var(--text)' }}>Friday Youth Night</span>
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text3)' }}>8/10 · Great · 7 replies</span>
        </span>
      </div>
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'center' }}><MiniBtn brand>📤 Ask how it went</MiniBtn><MiniBtn>📱 QR code</MiniBtn></div>
    </Frame>
  ),
}

// ─── the steps ───────────────────────────────────────────────────────

/** The tutorial's steps for this person. Someone who cannot make forms is not taught to. */
export function tutorialSteps({ isAdmin, terms }) {
  const s = terms.session
  return [
    {
      key: 'tabs', color: '#2563EB', icon: 'forms', title: 'Four parts, one row of tabs',
      lead: 'Everything in Forms sits under the tabs at the top.',
      points: [
        '**Forms**: your own forms, and anything that needs you.',
        `**Feedback**: how each ${s} went, and the questions people are asked.`,
        '**Replies**: everything people have sent, newest first.',
        isAdmin && '**Ready-made**: forms you can start from.',
      ],
      go: { section: 'forms', label: 'Show me Forms' },
    },
    isAdmin && {
      key: 'make', color: '#0F766E', icon: 'templates', title: 'Make a form',
      lead: 'Start from a ready-made form for a head start. There are consent, sign-up, medical and feedback forms ready to edit.',
      points: [
        'Press **New form**, then **From a ready-made form** or **Blank form**.',
        'Add, change or reorder the questions. Your draft saves as you go.',
        'Press **Publish Form** when it is ready. Nobody can fill in a draft.',
        'Say why you are asking, and make a question required only when you truly need the answer.',
      ],
      go: { section: 'templates', label: 'Show me ready-made forms' },
    },
    {
      key: 'share', color: '#7C3AED', icon: '🔗', title: 'Share it',
      lead: 'A live form has a link. People fill it in on their phone, without an account.',
      points: [
        'Press **Share** on the form.',
        '**Copy link** to paste it anywhere, **Email it**, **WhatsApp it**, or show the **QR code** at the door.',
        isAdmin ? '**More** → **Preview** shows it exactly as parents will see it.' : 'Only live forms can be shared. A draft waits for an admin to publish it.',
      ],
      go: { section: 'forms', label: 'Show me my forms' },
    },
    {
      key: 'replies', color: '#0369A1', icon: '📬', title: 'Read the replies',
      lead: 'New replies are marked, and the Replies tab shows how many are waiting.',
      points: [
        'Open **Replies**, or press **Replies** on a form to see only its answers.',
        `Use **New** for what you have not read, and filter by form or by ${s}.`,
        '**To check** gathers replies that mention medical needs, medication or withdrawn consent. Read those first.',
        isAdmin ? 'Admins read every reply. To let someone else, open **More** on the form → **Who can read replies**.' : 'You see replies to the forms an admin has let you read.',
      ],
      go: { section: 'replies', label: 'Show me Replies' },
    },
    isAdmin && {
      key: 'tidy', color: '#B45309', icon: '✅', title: 'Keep the list tidy',
      lead: 'Needs you, at the top of Forms, lists what is waiting: new replies, forms closing soon, drafts, and two forms with the same name.',
      points: [
        'Find a form by name, or narrow the list by **Live**, **Drafts**, **Archived** or type.',
        'When a form is finished with, **More** → **Archive** keeps its replies but takes it off the list.',
        '**More** → **Make a copy** is the quickest way to run the same form again.',
        'Two live forms with one name confuse people. **Compare** shows both so you can keep one.',
      ],
      go: { section: 'forms', label: 'Show me Needs you' },
    },
    {
      key: 'feedback', color: '#BE185D', icon: '⭐', title: `Ask how a ${s} went`,
      lead: `Feedback shows every ${s} that has run, with a mood score from the replies and the lead's reflection.`,
      points: [
        `At the end of a ${s}, put up its **QR code**: anyone there answers in three taps.`,
        `Afterwards, press **Ask how it went** and choose the team, ${terms.people}, parents and carers or volunteers. Send by **Email** or **WhatsApp**, or **Copy link**.`,
        `Replies land on that ${s}'s review. The same short form is used every time, so these forms stay out of your list.`,
        isAdmin && `Change what each group is asked under **What people are asked**, at the bottom of Feedback.`,
      ],
      go: { section: 'reviews', label: 'Show me Feedback' },
    },
  ].filter(Boolean).map(step => ({ ...step, points: step.points.filter(Boolean) }))
}

// **bold** inside a step, the same convention as the help centre.
function Rich({ text }) {
  return String(text).split(/(\*\*[^*]+\*\*)/).map((part, i) =>
    part.startsWith('**') ? <strong key={i} style={{ color: 'var(--text)', fontWeight: 800 }}>{part.slice(2, -2)}</strong> : <React.Fragment key={i}>{part}</React.Fragment>)
}

export default function FormsTutorial({ isAdmin, onClose, onGo }) {
  const terms = useTerms()
  const isMobile = useIsMobile()
  const steps = tutorialSteps({ isAdmin, terms })
  const [i, setI] = useState(0)
  const [dir, setDir] = useState(1)
  const step = steps[i]
  const last = i === steps.length - 1
  const headingRef = useRef(null)
  const Picture = PICTURES[step.key]

  useEffect(() => { markSeen() }, [])
  useEffect(() => { headingRef.current?.focus() }, [i])
  useEffect(() => {
    const onKey = e => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') { setDir(1); setI(n => Math.min(n + 1, steps.length - 1)) }
      if (e.key === 'ArrowLeft') { setDir(-1); setI(n => Math.max(n - 1, 0)) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, steps.length])

  const move = d => { setDir(d); setI(n => Math.min(Math.max(n + d, 0), steps.length - 1)) }

  return (
    <OverlayPortal>
      <MotionConfig reducedMotion="user">
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? 0 : 16 }}>
          <motion.div role="dialog" aria-modal="true" aria-labelledby="forms-tutorial-title" onClick={e => e.stopPropagation()}
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            style={{ width: '100%', maxWidth: 640, maxHeight: isMobile ? '92vh' : '88vh', overflowY: 'auto', background: 'var(--surface)', borderRadius: isMobile ? '22px 22px 0 0' : 22, boxShadow: '0 40px 100px -20px rgba(15,23,42,0.45)', boxSizing: 'border-box', padding: isMobile ? 18 : 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
              <span id="forms-tutorial-title" style={{ flex: 1, fontSize: 13, fontWeight: 800, color: 'var(--text3)', letterSpacing: 0.3, textTransform: 'uppercase' }}>How Forms works · {i + 1} of {steps.length}</span>
              <button type="button" onClick={onClose} aria-label="Close the tutorial" style={{ ...BTN, minHeight: 40, width: 40, padding: 0 }}>×</button>
            </div>

            <div role="tablist" aria-label="Tutorial steps" style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
              {steps.map((s, n) => (
                <button key={s.key} type="button" role="tab" aria-selected={n === i} aria-label={`Step ${n + 1}: ${s.title}`} onClick={() => { setDir(n > i ? 1 : -1); setI(n) }}
                  style={{ flex: 1, height: 6, minHeight: 6, padding: 0, border: 'none', borderRadius: 99, cursor: 'pointer', background: n <= i ? s.color : 'var(--border)', transition: 'background 200ms ease' }} />
              ))}
            </div>

            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.div key={step.key} custom={dir}
                initial={{ opacity: 0, x: dir * 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * -28 }} transition={{ duration: 0.2 }}
                style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(0, 1fr) 230px', gap: 18, alignItems: 'start' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: 'grid', placeItems: 'center', background: step.color, color: '#fff', fontSize: 18 }}><Icon name={step.icon} /></span>
                    <h2 ref={headingRef} tabIndex={-1} style={{ margin: 0, fontSize: isMobile ? 20 : 22, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.3, outline: 'none' }}>{step.title}</h2>
                  </div>
                  <p style={{ margin: '0 0 12px', fontSize: 14.5, lineHeight: 1.55, color: 'var(--text2, var(--text))' }}>{step.lead}</p>
                  <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 7, fontSize: 13.5, lineHeight: 1.55, color: 'var(--text2, var(--text3))' }}>
                    {step.points.map(p => <li key={p}><Rich text={p} /></li>)}
                  </ol>
                </div>
                {Picture && <Picture />}
              </motion.div>
            </AnimatePresence>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 22, alignItems: 'center' }}>
              <button type="button" onClick={() => { onGo(step.go.section); onClose() }} style={{ ...BTN, flex: isMobile ? '1 1 100%' : '0 0 auto' }}>{step.go.label}</button>
              <span style={{ flex: 1 }} />
              {i > 0 && <button type="button" onClick={() => move(-1)} style={{ ...BTN, flex: isMobile ? 1 : '0 0 auto' }}>Back</button>}
              {last
                ? <button type="button" onClick={onClose} style={{ ...BTN_BRAND, flex: isMobile ? 1 : '0 0 auto' }}>Done</button>
                : <button type="button" onClick={() => move(1)} style={{ ...BTN_BRAND, flex: isMobile ? 1 : '0 0 auto' }}>Next</button>}
            </div>
          </motion.div>
        </div>
      </MotionConfig>
    </OverlayPortal>
  )
}
