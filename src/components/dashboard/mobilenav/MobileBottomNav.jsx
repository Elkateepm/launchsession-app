import React, { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import MobileNavItem from './MobileNavItem'
import { useKeyboardOffset } from '../../../hooks/useKeyboardOffset'
import LaunchActionButton from './LaunchActionButton'
import LaunchActionMenu from './LaunchActionMenu'
import SessionPicker from './SessionPicker'
import { contextStrip, defaultSession } from './bottomBarModel'
import {
  HouseIcon, ClipboardIcon, PeopleIcon, MoreDotsIcon, CalendarPlusIcon, CalendarIcon, HeartHandshakeIcon,
} from './icons'

// The dock's destinations are chosen from nav data (see mobileNav.js), which
// names its icons semantically because the sidebar draws them from a different
// set. This maps those names onto the dock's own line icons.
const DOCK_ICONS = {
  sessions: CalendarPlusIcon,
  registers: ClipboardIcon,
  children: PeopleIcon,
  calendar: CalendarIcon,
  volunteers: HeartHandshakeIcon,
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  )
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const handler = () => setReduced(mq.matches)
    mq.addEventListener ? mq.addEventListener('change', handler) : mq.addListener(handler)
    return () => (mq.removeEventListener ? mq.removeEventListener('change', handler) : mq.removeListener(handler))
  }, [])
  return reduced
}

export const BAR_HEIGHT = 58

// The mobile bottom bar: five equal slots anchored flush to the screen
// edge — Home, Sessions, Launch, Registers, More — keeping the order and
// places staff already have in their thumbs, and fixing the signal
// instead of the structure:
//
//   • badges only for things needing you (red) or live state (green,
//     summarised), and never without a matching item on the destination
//   • Launch carries the organisation's logo, label beneath
//   • the sheet reorders by the moment (quiet / live / just ended)
//   • at two or more live sessions, anything that writes to a session
//     asks which one first — the picker is forced, the default only
//     marked, so nothing silently targets the wrong session
export default function MobileBottomNav({
  tab,
  onNavigate,          // = handleSetTab from Dashboard
  destinations = [],   // the two flanking slots, already access-filtered
  badges = {},         // badgeKey -> count (More roll-up items)
  dockBadges = {},     // { home, sessions, registers } -> { tone, label } | null
  moreBadge = 0,       // everything waiting behind the More sheet, summed
  org = null,
  terms = {},
  moment = 'quiet',
  liveSessions = [],
  endedSession = null,
  nextSession = null,
  stillSignedIn = 0,
  onOpenMore,           // opens the existing "More" sheet
  onNewSession,
  onPayments,
  onCreateForm,
  onReportIncident,
  onAddVolunteer,
  onScanQR,
  onOpenRegister,       // (session) => open that session's register
  onLogInjury,          // (session | null) => existing injury form, pre-filled
  onMessageFamilies,    // (session) => broadcast sheet for that session
  onReviewSession,      // (session) => reflection for that session
  onViewAccidentBook,   // () => More → Safety → Accident book
  canLogInjury = false,
  canMessage = false,
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [pickerAction, setPickerAction] = useState(null)
  const [contextId, setContextId] = useState(null)
  const [toast, setToast] = useState('')
  const reducedMotion = usePrefersReducedMotion()
  const keyboardOffset = useKeyboardOffset()

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 2600)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => { if (!menuOpen) setPickerAction(null) }, [menuOpen])

  // Escape closes the sheet, same as tapping the scrim.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = e => { if (e.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  const handleScanQR = () => {
    if (onScanQR) { onScanQR(); return }
    setToast('QR codes are not available right now')
  }

  const [left, right] = destinations
  const dockTabs = ['home', ...destinations.map(d => d.tab)]

  const fallback = useMemo(() => defaultSession(liveSessions), [liveSessions])
  const context = liveSessions.find(s => s.id === contextId) || fallback

  const closeAnd = fn => (...args) => { setMenuOpen(false); setPickerAction(null); fn && fn(...args) }

  // Writing actions ask first when more than one session is live. One
  // live session is named in the strip, which is confirmation enough.
  const withSession = (action, fn, { ended = false } = {}) => () => {
    if (liveSessions.length > 1) { setPickerAction(action); setMenuOpen(true); return }
    if (liveSessions.length === 1) { closeAnd(fn)(liveSessions[0]); return }
    if (ended && endedSession) { closeAnd(fn)(endedSession); return }
    closeAnd(fn)(null)
  }

  const logInjury = withSession('injury', onLogInjury, { ended: true })
  const messageFamilies = withSession('message', onMessageFamilies, { ended: true })

  const pickerTitles = {
    register: 'Open which register?',
    injury: 'Log an injury for which session?',
    message: 'Message families from which session?',
    context: 'Which session are you working on?',
  }
  const pickerPick = (session) => {
    if (pickerAction === 'context') {
      setContextId(session?.id || null)
      setPickerAction(null)
      return
    }
    const fn = { register: onOpenRegister, injury: onLogInjury, message: onMessageFamilies }[pickerAction]
    closeAnd(fn)(session)
  }

  const strip = contextStrip(
    { moment, live: liveSessions, context, next: nextSession, ended: endedSession, stillSignedIn, terms },
  )

  const bigAction = moment === 'live' && context
    ? {
        label: `Open register — ${context.title || 'Untitled session'}`,
        hint: [context.venueName || context.location,
          context.total ? `${context.signedIn || 0} of ${context.total} signed in` : `${context.signedIn || 0} signed in`,
          !context.registerTaken && 'register not taken yet'].filter(Boolean).join(' · '),
        onClick: closeAnd(() => onOpenRegister && onOpenRegister(context)),
      }
    : moment === 'ended' && endedSession && stillSignedIn > 0
      ? {
          label: `Sign out remaining ${stillSignedIn}`,
          hint: `${endedSession.title || 'Session'} · register still open`,
          onClick: closeAnd(() => onOpenRegister && onOpenRegister(endedSession)),
        }
      : moment === 'ended' && endedSession && onReviewSession
        ? {
            label: 'Review this session',
            hint: `${endedSession.title || 'Session'} · one minute`,
            onClick: closeAnd(() => onReviewSession(endedSession)),
          }
        : {
            label: `New ${terms.session || 'session'}`,
            hint: nextSession ? undefined : 'Nothing live right now',
            onClick: closeAnd(onNewSession),
          }

  const actions = []
  if (moment === 'live') {
    if (canMessage) actions.push({ key: 'messageFamilies', label: 'Message families', hint: liveSessions.length > 1 ? 'Pick the session first' : context?.title, group: 'In this session', onClick: messageFamilies })
    actions.push({ key: 'signUpQR', label: 'Sign-up QR', group: 'In this session', onClick: closeAnd(handleScanQR) })
    actions.push({ key: 'newSession', label: `New ${terms.session || 'session'}`, group: 'Create', onClick: closeAnd(onNewSession) })
    actions.push({ key: 'addVolunteer', label: 'Add volunteer', group: 'Create', onClick: closeAnd(onAddVolunteer) })
  } else if (moment === 'ended') {
    if (stillSignedIn > 0 && onReviewSession) {
      actions.push({ key: 'reviewSession', label: 'Review this session', hint: 'One minute', group: 'Wrap up', onClick: closeAnd(() => onReviewSession(endedSession)) })
    }
    if (canMessage) actions.push({ key: 'messageFamilies', label: 'Message families', group: 'Wrap up', onClick: messageFamilies })
    actions.push({ key: 'signUpQR', label: 'Sign-up QR', group: 'Bring people in', onClick: closeAnd(handleScanQR) })
    actions.push({ key: 'newSession', label: `New ${terms.session || 'session'}`, group: 'Create', onClick: closeAnd(onNewSession) })
  } else {
    actions.push({ key: 'signUpQR', label: 'Sign-up QR', group: 'Bring people in', onClick: closeAnd(handleScanQR) })
    actions.push({ key: 'addVolunteer', label: 'Add volunteer', group: 'Bring people in', onClick: closeAnd(onAddVolunteer) })
  }
  actions.push({ key: 'payments', label: 'Payments', group: 'Money & admin', onClick: closeAnd(onPayments) })
  actions.push({ key: 'createForm', label: 'Create form', group: 'Money & admin', onClick: closeAnd(onCreateForm) })

  const destinationBadge = (d) => {
    if (!d) return undefined
    if (d.tab === 'planner') return dockBadges.sessions || undefined
    if (d.tab === 'registers') return dockBadges.registers || undefined
    return d.badgeKey ? badges[d.badgeKey] : undefined
  }

  const destinationTap = (d) => () => {
    // Registers never guesses: one live opens it, several ask, and a
    // register left open after the end is the job the badge counted.
    if (d.tab === 'registers' && onOpenRegister) {
      if (liveSessions.length > 1) { setPickerAction('register'); setMenuOpen(true); return }
      if (liveSessions.length === 1) { onOpenRegister(liveSessions[0]); return }
      if (endedSession && stillSignedIn > 0) { onOpenRegister(endedSession); return }
    }
    onNavigate(d.tab)
  }

  const renderDestination = (d, FallbackIcon) => d && (
    <MobileNavItem
      icon={DOCK_ICONS[d.icon] || FallbackIcon}
      label={d.label}
      active={tab === d.tab}
      onClick={destinationTap(d)}
      badge={destinationBadge(d)}
    />
  )

  return (
    <>
      <motion.div
        role="navigation"
        aria-label="Primary"
        initial={reducedMotion ? false : { y: 90 }}
        animate={{ y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 32, delay: 0.05 }}
        style={{
          position: 'fixed', left: 0, right: 0, bottom: keyboardOffset,
          // Flush to the screen edge, solid organisation navy, hairline
          // separator. No gradient, no floating card: the bar is part of
          // the phone, not a widget pasted over the app.
          background: 'var(--org-sidebar, #0a1e2e)',
          borderTop: '1px solid rgba(255,255,255,0.10)',
          boxShadow: '0 -6px 24px rgba(0,0,0,0.28)',
          paddingBottom: keyboardOffset ? 0 : 'env(safe-area-inset-bottom, 0px)',
          zIndex: 9999,
        }}
      >
        <div
          style={{
            height: BAR_HEIGHT,
            display: 'grid',
            // Five equal slots when both flanking destinations exist; a
            // pared-back organisation fills fewer and the rest stay equal.
            gridTemplateColumns: [
              'minmax(0,1fr)',
              left && 'minmax(0,1fr)',
              'minmax(0,1fr)',
              right && 'minmax(0,1fr)',
              'minmax(0,1fr)',
            ].filter(Boolean).join(' '),
            alignItems: 'stretch',
            padding: '0 4px',
            maxWidth: 480,
            margin: '0 auto',
          }}
        >
          <MobileNavItem
            icon={HouseIcon}
            label="Home"
            active={tab === 'home'}
            onClick={() => onNavigate('home')}
            badge={dockBadges.home || undefined}
          />
          {renderDestination(left, ClipboardIcon)}

          <LaunchActionButton
            open={menuOpen}
            onClick={() => setMenuOpen(v => !v)}
            reducedMotion={reducedMotion}
            logoUrl={org?.logo_url || org?.icon_url || null} logoPadding={org?.logo_padding ?? 6}
          />

          {renderDestination(right, PeopleIcon)}
          {/* More highlights whenever you are somewhere the dock cannot show,
              so the bar always tells you where you are. */}
          <MobileNavItem
            icon={MoreDotsIcon}
            label="More"
            active={!dockTabs.includes(tab)}
            onClick={onOpenMore}
            badge={moreBadge}
          />
        </div>
      </motion.div>

      <LaunchActionMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        actions={actions}
        reducedMotion={reducedMotion}
        barHeight={BAR_HEIGHT}
        context={{ ...strip, live: moment === 'live' }}
        onChangeContext={() => setPickerAction('context')}
        bigAction={bigAction}
        safety={{
          onLogInjury: canLogInjury ? logInjury : null,
          onReportIncident: closeAnd(onReportIncident),
          onViewAccidentBook: onViewAccidentBook ? closeAnd(onViewAccidentBook) : null,
        }}
        picker={pickerAction ? (
          <SessionPicker
            title={pickerTitles[pickerAction]}
            sessions={liveSessions}
            defaultId={context?.id || null}
            onPick={pickerPick}
            onBack={() => setPickerAction(null)}
            allowGeneral={pickerAction === 'injury'}
            terms={terms}
          />
        ) : null}
      />

      <AnimatePresence>
      {toast && (
        <motion.div
          role="status"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.96 }}
          transition={{ type: 'spring', stiffness: 460, damping: 32 }}
          style={{
            position: 'fixed', left: '50%', transform: 'translateX(-50%)',
            bottom: keyboardOffset ? keyboardOffset + BAR_HEIGHT + 12 : `calc(${BAR_HEIGHT + 12}px + env(safe-area-inset-bottom, 0px))`,
            zIndex: 10003,
            background: '#111827', color: '#fff', padding: '9px 16px', borderRadius: 10,
            fontSize: 12.5, fontWeight: 700, boxShadow: '0 8px 24px rgba(0,0,0,0.3)', whiteSpace: 'nowrap',
          }}
        >
          {toast}
        </motion.div>
      )}
      </AnimatePresence>
    </>
  )
}
