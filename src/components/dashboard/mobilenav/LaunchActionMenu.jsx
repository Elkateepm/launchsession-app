import React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import QuickActionItem from './QuickActionItem'
import {
  CalendarPlusIcon, QrCodeIcon, FileTextIcon, ShieldAlertIcon, HeartHandshakeIcon,
  CreditCardIcon, BandageIcon, MessageIcon, ClipboardCheckIcon, ChevronRightIcon,
} from './icons'

// The Launch sheet: what you need right now, in the order you need it.
//
// It used to lead with "New session" even mid-session, and safety was one
// red row at the bottom, so a grazed knee became either a safeguarding
// report or a paper note. Now the sheet reorders by the moment:
//
//   context strip  names the session(s) these actions belong to, with a
//                  Change button when more than one is live
//   big button     the job of the moment — open the register, sign out
//                  whoever is left, or start a session on a quiet day
//   groups         what else belongs to this moment
//   safety pair    Log an injury (amber, accident book) beside Report
//                  incident (red, safeguarding) — never similar rows,
//                  never one hiding the other
//
// The scrim stops above the bar so the bar and its badges stay visible
// and tappable while the sheet is open.
export default function LaunchActionMenu({
  open, onClose, actions, reducedMotion,
  context = null, onChangeContext = null,
  bigAction = null,
  safety = null,
  picker = null,
  barHeight = 69,
}) {
  const fadeTransition = reducedMotion ? { duration: 0.12 } : { type: 'spring', stiffness: 420, damping: 34 }

  const enriched = (actions || []).map(a => ({ ...ACTION_META[a.key], ...a }))
  const grouped = []
  enriched.forEach(a => {
    const name = a.group || 'Quick actions'
    const existing = grouped.find(g => g.name === name)
    if (existing) existing.items.push(a)
    else grouped.push({ name, items: [a] })
  })
  grouped.sort((a, b) => {
    const ai = GROUP_ORDER.indexOf(a.name)
    const bi = GROUP_ORDER.indexOf(b.name)
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
  })

  let rowIndex = 0
  const rowMotion = () => {
    const i = rowIndex++
    if (reducedMotion) return {}
    return {
      initial: { opacity: 0, y: 8 },
      animate: { opacity: 1, y: 0 },
      transition: { delay: 0.03 + i * 0.025, type: 'spring', stiffness: 480, damping: 34 },
    }
  }

  const groupLabel = {
    fontSize: 11, fontWeight: 800, letterSpacing: 0.9, textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.55)', padding: '10px 4px 2px',
  }

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="launch-scrim"
            aria-hidden="true"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0.1 } : { duration: 0.18 }}
            style={{
              position: 'fixed', left: 0, right: 0, top: 0,
              // Stops above the bar: the bar stays lit and tappable.
              bottom: `calc(${barHeight}px + env(safe-area-inset-bottom, 0px))`,
              zIndex: 940,
              background: 'rgba(4,10,20,0.55)',
              backdropFilter: 'blur(2px)', WebkitBackdropFilter: 'blur(2px)',
            }}
          />
          <motion.div
            key="launch-sheet"
            role="menu"
            aria-label="Quick actions"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 26 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 18 }}
            transition={fadeTransition}
            style={{
              position: 'fixed', left: 10, right: 10,
              // Clears the raised Launch disc.
              bottom: `calc(${barHeight + 14}px + env(safe-area-inset-bottom, 0px))`,
              zIndex: 950,
              maxHeight: 'calc(100dvh - 150px)', overflowY: 'auto',
              WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain',
              background: 'var(--org-sidebar, #0a1e2e)',
              border: '1px solid rgba(255,255,255,0.10)',
              borderRadius: 22,
              boxShadow: '0 18px 50px rgba(0,0,0,0.45)',
              padding: '8px 12px 14px',
            }}
          >
            <div aria-hidden="true" style={{
              width: 38, height: 4, borderRadius: 99, margin: '2px auto 10px',
              background: 'rgba(255,255,255,0.28)',
            }} />

            {picker || (
              <>
                {context && (
                  <motion.div {...rowMotion()} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '10px 12px', borderRadius: 14,
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}>
                    <span aria-hidden="true" style={{
                      width: 9, height: 9, borderRadius: 99, flexShrink: 0,
                      background: context.live ? '#22C55E' : 'rgba(255,255,255,0.35)',
                      boxShadow: context.live ? '0 0 0 3px rgba(34,197,94,0.22)' : 'none',
                    }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: '#fff', lineHeight: 1.3 }}>
                        {context.title}
                      </span>
                      {context.sub && (
                        <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'rgba(255,255,255,0.66)', marginTop: 1 }}>
                          {context.sub}
                        </span>
                      )}
                    </span>
                    {context.canChange && onChangeContext && (
                      <button
                        onClick={onChangeContext}
                        style={{
                          minHeight: 44, padding: '8px 14px', borderRadius: 99, flexShrink: 0,
                          border: '1px solid rgba(255,255,255,0.24)', background: 'transparent',
                          color: '#fff', fontSize: 12.5, fontWeight: 800, fontFamily: 'inherit',
                          cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
                        }}
                      >
                        Change
                      </button>
                    )}
                  </motion.div>
                )}

                {bigAction && (
                  <motion.button
                    {...rowMotion()}
                    onClick={bigAction.onClick}
                    whileTap={reducedMotion ? undefined : { scale: 0.985 }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 11, width: '100%',
                      minHeight: 58, marginTop: 10, padding: '12px 14px', textAlign: 'left',
                      borderRadius: 16, border: 'none', cursor: 'pointer', fontFamily: 'inherit',
                      background: 'var(--org-solid, #33475c)', color: 'var(--org-on-solid, #fff)',
                      WebkitTapHighlightColor: 'transparent',
                    }}
                  >
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 15.5, fontWeight: 900, lineHeight: 1.25 }}>
                        {bigAction.label}
                      </span>
                      {bigAction.hint && (
                        <span style={{ display: 'block', fontSize: 12, fontWeight: 650, opacity: 0.85, marginTop: 2 }}>
                          {bigAction.hint}
                        </span>
                      )}
                    </span>
                    <ChevronRightIcon width={18} height={18} style={{ flexShrink: 0, opacity: 0.8 }} />
                  </motion.button>
                )}

                {grouped.map(group => (
                  <div key={group.name}>
                    <div style={groupLabel}>{group.name}</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {group.items.map(a => (
                        <motion.div key={a.key} {...rowMotion()}>
                          <QuickActionItem
                            icon={a.icon}
                            label={a.label}
                            hint={a.hint}
                            variant={a.emphasis === 'danger' ? 'danger' : 'default'}
                            onClick={a.onClick}
                          />
                        </motion.div>
                      ))}
                    </div>
                  </div>
                ))}

                {safety && (safety.onLogInjury || safety.onReportIncident) && (
                  <div>
                    <div style={groupLabel}>Safety — pick the right one</div>
                    <div style={{ display: 'grid', gridTemplateColumns: safety.onLogInjury && safety.onReportIncident ? '1fr 1fr' : '1fr', gap: 8 }}>
                      {safety.onLogInjury && (
                        <motion.button
                          {...rowMotion()}
                          onClick={safety.onLogInjury}
                          whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                          style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 7,
                            minHeight: 92, padding: '13px 13px 12px', textAlign: 'left',
                            borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit',
                            border: '1px solid rgba(217,119,6,0.45)', background: 'rgba(217,119,6,0.16)',
                            WebkitTapHighlightColor: 'transparent',
                          }}
                        >
                          <BandageIcon width={22} height={22} style={{ color: '#FBBF24' }} />
                          <span style={{ fontSize: 14.5, fontWeight: 900, color: '#fff', lineHeight: 1.2 }}>Log an injury</span>
                          <span style={{ fontSize: 11.5, fontWeight: 650, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                            Accident book · cuts, falls, first aid given
                          </span>
                        </motion.button>
                      )}
                      {safety.onReportIncident && (
                        <motion.button
                          {...rowMotion()}
                          onClick={safety.onReportIncident}
                          whileTap={reducedMotion ? undefined : { scale: 0.98 }}
                          style={{
                            display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 7,
                            minHeight: 92, padding: '13px 13px 12px', textAlign: 'left',
                            borderRadius: 16, cursor: 'pointer', fontFamily: 'inherit',
                            border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.14)',
                            WebkitTapHighlightColor: 'transparent',
                          }}
                        >
                          <ShieldAlertIcon width={22} height={22} style={{ color: '#FCA5A5' }} />
                          <span style={{ fontSize: 14.5, fontWeight: 900, color: '#fff', lineHeight: 1.2 }}>Report incident</span>
                          <span style={{ fontSize: 11.5, fontWeight: 650, color: 'rgba(255,255,255,0.72)', lineHeight: 1.4 }}>
                            Safeguarding · a concern, disclosure or serious behaviour
                          </span>
                        </motion.button>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.58)', lineHeight: 1.45, padding: '8px 4px 0' }}>
                      Hurt and you're worried how it happened? Log the injury first, then report the incident — they link to each other.
                    </div>
                    {safety.onViewAccidentBook && (
                      <button
                        onClick={safety.onViewAccidentBook}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6, minHeight: 44,
                          marginTop: 2, padding: '8px 4px', border: 'none', background: 'transparent',
                          color: 'rgba(255,255,255,0.88)', fontSize: 13, fontWeight: 800,
                          fontFamily: 'inherit', cursor: 'pointer', WebkitTapHighlightColor: 'transparent',
                        }}
                      >
                        View accident book
                        <ChevronRightIcon width={15} height={15} style={{ opacity: 0.7 }} />
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

// Editorial group order: what belongs to the moment first, admin last.
const GROUP_ORDER = ['In this session', 'Wrap up', 'Bring people in', 'Create', 'Money & admin', 'Admin', 'Quick actions']

const ACTION_META = {
  newSession: { icon: CalendarPlusIcon, group: 'Create' },
  signUpQR: { icon: QrCodeIcon, group: 'Bring people in' },
  addVolunteer: { icon: HeartHandshakeIcon, group: 'Bring people in' },
  payments: { icon: CreditCardIcon, group: 'Money & admin' },
  createForm: { icon: FileTextIcon, group: 'Money & admin' },
  messageFamilies: { icon: MessageIcon, group: 'In this session' },
  reviewSession: { icon: ClipboardCheckIcon, group: 'Wrap up' },
}
