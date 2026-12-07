import React, { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { useHrAttention } from '../../lib/hrAccess'
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import { supabase } from "../../lib/supabase";
import { useIsMobile, useBreakpoint } from "../../hooks/useIsMobile";
import { useRealtimeTable } from "../../lib/useRealtimeTable";
import { useCoalescedReload } from "../../lib/coalescedReload";
import { useOrgSettings } from "../../hooks/useOrgSettings";
import CauseForConcernForm from "../safeguarding/CauseForConcernForm";
import ReportChips from "../incidents/ReportChips";
import ReportShareSheet from "../incidents/ReportShareSheet";
import QuickActionsPanel from './QuickActionsPanel';
import LiveRegister from "../registers/LiveRegister";
import EndSessionFlow from "../registers/EndSessionFlow";
import OverrunRow from './OverrunRow'
import { londonInstant, sessionEndsAt } from '../../lib/volunteerHours'
import PaperRegister from "../registers/PaperRegister";
import AddPeopleToRegister from "../registers/AddPeopleToRegister";
import { InviteParentModal, AddChildQuickModal } from "../children/ChildrenDirectory";
import AddPersonChooser from "../children/AddPersonChooser";
import HandoverRegistration from "../children/HandoverRegistration";
import AddVolunteersToSessionModal from "../volunteers/AddVolunteersToSessionModal";
import { isPushSupported, getNotificationPermission, subscribeToPush } from "../../services/pushNotifications";
import { notifyEvent } from "../../services/notifyEvent";
import { makeModuleLevel, makeHasModule, trialDaysRemaining, planLabel } from '../../lib/moduleAccess'
import { orgBrand, OrgLogo } from '../shared/OrgPageHero'
import { darken } from '../../lib/brandColors'
import { useNow } from '../../hooks/useNow'
import { useTrialClock } from '../../hooks/useTrialClock'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { todayOverview, monthReflectionCount } from './homeOverview'
import GettingStarted from './GettingStarted'
import { DaySpine, GlanceStats, QuickJump, LearningBrief, WeatherStrip, hubHomeKeyframes, CountUp } from './HubHomeSections'
import { RiskRow, useSessionRisk, SessionRiskChip } from '../riskassessments/SessionRiskRow'
import { WeekStrip, NextUpCard, BirthdaysCard, ComingUpCard, ArrivalsCard, PostSessionReviewCard } from './HomeWidgets'
import { postSessionReviewItems, countBySession } from './postSessionReview'
import { AUDIENCES } from '../forms/sessionFeedback'
import QuickReviewSheet from '../forms/QuickReview'
import ReflectionModal from '../sessions/ReflectionModal'
import SessionReport from '../reports/SessionReport'
import AttentionList from './AttentionList'
import { MobileShortcutsBar, BackToTopPill, Reveal, usePrefersReducedMotion } from './MobileHomeNav'
import ActivityShuffle from './ActivityShuffle'
import WeatherSheet from './WeatherSheet'
import Orbit from '../orbit/Orbit'
import OrbitIcon from '../orbit/OrbitIcon'
import RegisterNameSearch from './RegisterNameSearch'
import WalkInComposer from './WalkInComposer'
import { exactNameMatches, walkInRecord } from '../../lib/walkIn'
import { weekStrip, birthdaysSoon, comingUp, weeklyArrivals } from './homeWidgetData'
import { monthAttendance as calcMonthAttendance, reachedThisMonth as calcReachedThisMonth } from './glanceStats'
import { useTerms } from '../../context/OrgContext'
import SignedImg from '../shared/SignedImg'
import OverlayPortal from '../shared/OverlayPortal'
import Icon from '../../lib/icons'
import { carryAssessmentToSession } from '../../lib/sessionRiskAssessment'
import { withAlpha } from '../../lib/withAlpha'
import { todayInLondon } from '../../lib/today'
import { printSheetHtml } from '../../lib/paperRegister'
import { registerIsOpen, startsOnSignIn, openedSession, startSessionOnFirstSignIn, searchRegister, rowAction, undoPatch, bulkSignOutAllowed, collectorCheck } from '../../lib/registerOpening'
import { openRequests, requestUrgency, requestHeadline, requestDetail } from '../../lib/volunteerRequests'

// Participants first: the card is mainly for asking the people who came.
const REVIEW_AUDIENCES = ['young', 'parents', 'volunteers', 'staff'].map(k => AUDIENCES.find(a => a.key === k)).filter(Boolean)


const ANNOUNCEMENT_EMOJIS = ['📣', '🎉', '⭐', '🔥', '💡', '📌', '🚨', '🙌', '❤️', '🏆']

// Section-header actions ("View all registers →", "+ New session", "+ Post
// announcement"). These were bare text buttons at 11px with padding:0, which
// on a phone is a ~14px-tall tap target sitting a few pixels off the screen
// edge. The padding gives them a 44px hit area and the negative margin keeps
// them optically flush with the section heading opposite.
const sectionLinkBtn = (colour) => ({
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  minHeight: 44, padding: '0 6px', margin: '-10px -6px',
  fontSize: 12, fontWeight: 700, color: colour, lineHeight: 1,
  background: 'none', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
})
const RA_RATING_COLORS = {
  low: { bg: 'rgba(34,197,94,0.18)', color: 'var(--ok-text)' },
  medium: { bg: 'rgba(245,158,11,0.18)', color: '#FDE047' },
  high: { bg: 'rgba(239,68,68,0.18)', color: 'var(--danger-text)' },
  critical: { bg: 'rgba(124,58,237,0.2)', color: '#C4B5FD' },
}

// ── LIVE SESSION CARD: dual progress rings ──────────────────────
const RING_R = 22
const RING_C = 2 * Math.PI * RING_R // ≈ 106.8

function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatCountdown(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}m`
  return `${m}:${String(sec).padStart(2, '0')}`
}

// Below this signed-in rate — once everyone's actually been accounted
// for (nobody left as "expected") — the ring reads red as a genuine
// attendance issue rather than just "in progress". Chosen so a handful
// of absences doesn't trip it, but a majority-absent session does.
const ATTENDANCE_LOW_THRESHOLD = 0.5

// Attendance ring — draws in on mount and fires a one-off confetti burst
// the moment everyone expected is signed in, for a still-open session.
// Colour reflects what staff actually need to know, not just "how full is
// the ring": amber while people are still unaccounted for, green once
// everyone's resolved with healthy attendance, red only once resolution
// is complete AND attendance itself is the problem (e.g. mostly absent) —
// so a 0/39 (everyone marked absent) reads unmistakably differently from
// a 39/39 (everyone attended), even though both are "fully resolved".
// `closed` freezes the ring at its final value with no draw-in animation
// and disables the confetti trigger, for historical/closed cards.
function AttendanceRing({ signedIn, total, expected, absent, closed, primary, secondary, onClick }) {
  const fraction = total > 0 ? Math.max(0, Math.min(1, signedIn / total)) : 0
  const offset = RING_C * (1 - fraction)
  const allAccountedFor = (expected ?? 0) === 0
  const lowAttendance = total > 0 && (signedIn / total) < ATTENDANCE_LOW_THRESHOLD
  const ringColour = total === 0 ? 'rgba(255,255,255,0.3)'
    : !allAccountedFor ? '#FBBF24'
    : lowAttendance ? '#F87171'
    : '#4ADE80'

  const isFull = total > 0 && signedIn === total
  const firedRef = useRef(false)
  const [celebrate, setCelebrate] = useState(false)

  useEffect(() => {
    if (closed) return // never celebrate on an already-closed/historical card
    if (isFull && !firedRef.current) {
      firedRef.current = true
      setCelebrate(true)
      const t = setTimeout(() => setCelebrate(false), 900)
      return () => clearTimeout(t)
    }
    if (!isFull) firedRef.current = false
  }, [isFull, closed])

  const confettiColours = ['#4ADE80', primary, secondary, '#FBBF24']

  return (
    <div onClick={onClick} style={{ position: 'relative', width: 60, height: 60, flexShrink: 0, cursor: onClick ? 'pointer' : 'default' }}>
      <svg width="60" height="60" viewBox="0 0 54 54" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="27" cy="27" r={RING_R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        {closed ? (
          <circle cx="27" cy="27" r={RING_R} fill="none" stroke={ringColour} strokeWidth="5" strokeLinecap="round" strokeDasharray={RING_C} strokeDashoffset={offset} />
        ) : (
          <motion.circle
            cx="27" cy="27" r={RING_R} fill="none" stroke={ringColour} strokeWidth="5" strokeLinecap="round"
            strokeDasharray={RING_C}
            initial={{ strokeDashoffset: RING_C }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1.1, ease: [0.16, 0.85, 0.3, 1] }}
          />
        )}
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 900, color: '#fff' }}>
        {signedIn}/{total}
      </div>
      {celebrate && (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}>
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = Math.random() * Math.PI * 2
            const dist = 26 + Math.random() * 36
            return (
              <motion.span
                key={i}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1, rotate: 0 }}
                animate={{ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist - 8, opacity: 0, scale: 0.3, rotate: Math.random() * 360 }}
                transition={{ duration: 0.85, delay: Math.random() * 0.15, ease: [0.2, 0.7, 0.4, 1] }}
                style={{ position: 'absolute', top: '50%', left: '50%', marginTop: -2.5, marginLeft: -2.5, width: 5, height: 5, borderRadius: 1, background: confettiColours[i % confettiColours.length] }}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

// Time ring — counts down to session end while live, to session start
// while upcoming, and settles into a solid tick once the register is
// actually closed (closed_at set — NOT merely "scheduled end time has
// passed", which is a separate "overrun" state handled below since the
// register may still be open and need action). The fill reflects real
// elapsed progress through a fixed, meaningful window (session duration
// while live; time-since-creation-to-start while upcoming), filling
// empty -> full as that window elapses, matching the attendance ring's
// fill language. `kind` distinguishes counting to a start time
// ('start', upcoming) from counting to an end time ('end', live/overrun)
// since they need different colour rules. If no reference window is
// available, the ring stays empty rather than defaulting to misleadingly
// full.
function TimeRing({ kind, target, totalSeconds, isClosed, onClick }) {
  const [remaining, setRemaining] = useState(() => (target ? Math.floor((target.getTime() - Date.now()) / 1000) : 0))

  useEffect(() => {
    if (!target || isClosed) return
    const tick = () => setRemaining(Math.floor((target.getTime() - Date.now()) / 1000))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [target, isClosed])

  if (isClosed) {
    return (
      <div onClick={onClick} style={{ position: 'relative', width: 60, height: 60, flexShrink: 0, cursor: onClick ? 'pointer' : 'default' }}>
        <svg width="60" height="60" viewBox="0 0 54 54" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="27" cy="27" r={RING_R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
          <circle cx="27" cy="27" r={RING_R} fill="none" stroke="var(--text-faint)" strokeWidth="5" strokeLinecap="round" strokeDasharray={RING_C} strokeDashoffset={0} />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 900, color: '#4ADE80' }}><Icon name="✓" /></div>
      </div>
    )
  }

  if (!target) {
    return (
      <div style={{ position: 'relative', width: 60, height: 60, flexShrink: 0 }}>
        <svg width="60" height="60" viewBox="0 0 54 54" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="27" cy="27" r={RING_R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, color: 'rgba(255,255,255,0.4)' }}>–</div>
      </div>
    )
  }

  const total = totalSeconds && totalSeconds > 0 ? totalSeconds : null
  const displayRemaining = Math.max(0, remaining)
  const fraction = total ? Math.max(0, Math.min(1, (total - displayRemaining) / total)) : 0

  // Counting to a start time (upcoming) — unchanged calm amber, caps at
  // zero rather than going negative (a session doesn't "overrun" its own start).
  if (kind === 'start') {
    const offset = RING_C * (1 - fraction)
    return (
      <div onClick={onClick} style={{ position: 'relative', width: 60, height: 60, flexShrink: 0, cursor: onClick ? 'pointer' : 'default' }}>
        <svg width="60" height="60" viewBox="0 0 54 54" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="27" cy="27" r={RING_R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
          <motion.circle
            cx="27" cy="27" r={RING_R} fill="none" stroke="#FBBF24" strokeWidth="5" strokeLinecap="round"
            strokeDasharray={RING_C}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 1, ease: 'linear' }}
          />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 900, color: '#fff' }}>
          {formatCountdown(displayRemaining)}
        </div>
      </div>
    )
  }

  // Counting to an end time (live) — calm blue with plenty of time left,
  // amber in the final 15 minutes, red only once genuinely overrun (past
  // zero) — and once overrun, keeps ticking upward as "+Xm" so staff can
  // see how overdue it is, rather than getting stuck at 0:00.
  const isOverrun = remaining <= 0
  const offset = isOverrun ? 0 : RING_C * (1 - fraction)
  const colour = isOverrun ? '#F87171' : remaining <= 900 ? '#FBBF24' : '#2EC5CE'
  const label = isOverrun ? `+${formatCountdown(Math.abs(remaining))}` : formatCountdown(displayRemaining)

  return (
    <div onClick={onClick} style={{ position: 'relative', width: 60, height: 60, flexShrink: 0, cursor: onClick ? 'pointer' : 'default' }}>
      <svg width="60" height="60" viewBox="0 0 54 54" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="27" cy="27" r={RING_R} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="5" />
        <motion.circle
          cx="27" cy="27" r={RING_R} fill="none" stroke={colour} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={RING_C}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 1, ease: 'linear' }}
        />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: isOverrun ? 10 : 11, fontWeight: 900, color: '#fff' }}>
        {label}
      </div>
    </div>
  )
}

// A young person counts as "late" if they signed in more than this long
// after the scheduled start — long enough that a couple of minutes'
// grace at drop-off doesn't flag everyone as late.
const LATE_ARRIVAL_GRACE_MINUTES = 10

// One definition of "expected", used by every count in this file.
//
// Session creation writes rows with status 'expected', but a row can also
// legitimately end up with no status at all -- an attendance correction back to
// "unmarked" sets it to null, and rows created by other paths don't always set
// it. The register lists anything that isn't signed in / signed out / absent as
// Expected, so the counts have to use the same rule or the tab disagrees with
// the list under it.
function isExpectedStatus(status) {
  return !status || status === 'expected'
}

function AttendanceBreakdownModal({ session, attendance, onClose }) {
  const records = attendance.filter(a => a.session_id === session.id)
  const signedIn = records.filter(r => r.status === 'signed_in' || r.status === 'signed_out').length
  const absent = records.filter(r => r.status === 'absent').length
  // A row with no status is still someone who hasn't been marked yet, so it
  // belongs in Expected. The register lists it that way; counting only the
  // literal 'expected' made the tally disagree with the list beneath it.
  const expected = records.filter(r => isExpectedStatus(r.status)).length
  const startDT = session.start_time ? new Date(`${session.session_date}T${session.start_time}`) : null
  const late = startDT ? records.filter(r => {
    if (r.status !== 'signed_in' && r.status !== 'signed_out') return false
    if (!r.signed_in_at) return false
    return (new Date(r.signed_in_at).getTime() - startDT.getTime()) > LATE_ARRIVAL_GRACE_MINUTES * 60000
  }).length : 0

  const rows = [
    { label: 'Signed in', value: signedIn, color: 'var(--ok-text)' },
    { label: 'Absent', value: absent, color: 'var(--danger-text)' },
    { label: 'Expected', value: expected, color: 'var(--warn-text)' },
    { label: 'Late arrivals', value: late, color: 'var(--violet-text)' },
  ]

  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10400, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 18, padding: 20, width: 300, maxWidth: 'calc(100vw - 40px)', boxShadow: '0 24px 60px rgba(0,0,0,0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Attendance breakdown</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--text-faint)', cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{session.title}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map(r => (
            <div key={r.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--surface2)', borderRadius: 10 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: 'var(--text2)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: r.color, flexShrink: 0 }} />
                {r.label}
              </span>
              <span style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)' }}>{r.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}

function TimeBreakdownModal({ session, onClose }) {
  const startDT = session.start_time ? new Date(`${session.session_date}T${session.start_time}`) : null
  const endDT = session.end_time ? new Date(`${session.end_date || session.session_date}T${session.end_time}`) : null

  const fmtDur = (ms) => {
    const totalMin = Math.max(0, Math.floor(ms / 60000))
    const h = Math.floor(totalMin / 60)
    const m = totalMin % 60
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  }
  const fmtTime = (d) => d ? d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' }) : '—'

  const durationLabel = session.closed_at
    ? 'Total duration'
    : (startDT && new Date() > startDT ? 'Elapsed so far' : 'Time until start')
  const durationValue = session.closed_at && startDT
    ? fmtDur(new Date(session.closed_at).getTime() - startDT.getTime())
    : startDT
    ? (new Date() > startDT ? fmtDur(Date.now() - startDT.getTime()) : fmtDur(startDT.getTime() - Date.now()))
    : '—'

  const rows = [
    { label: 'Start time', value: fmtTime(startDT) },
    { label: 'Scheduled end', value: fmtTime(endDT) },
    { label: durationLabel, value: durationValue },
  ]

  return createPortal(
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 10400, background: 'rgba(15,23,42,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 18, padding: 20, width: 300, maxWidth: 'calc(100vw - 40px)', boxShadow: '0 24px 60px rgba(0,0,0,0.3)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Session timing</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'var(--text-faint)', cursor: 'pointer', lineHeight: 1 }}>×</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{session.title}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rows.map(r => (
            <div key={r.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: 'var(--surface2)', borderRadius: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)' }}>{r.label}</span>
              <span style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)' }}>{r.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}

// ── ANNOUNCEMENTS PANEL ─────────────────────────────────────────
// Staff/admin only — visibility is enforced both here (UI) and via RLS
// (see announcements table policies), so this is defense in depth, not
// the only guard.
// ─── PHOTO CAROUSEL ──────────────────────────────────────────
function AnnouncementsPanel({ orgId, primary, userId }) {
  const [announcements, setAnnouncements] = useState([])
  const [loading, setLoading] = useState(true)
  const [composing, setComposing] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [emoji, setEmoji] = useState(ANNOUNCEMENT_EMOJIS[0])
  const [pinned, setPinned] = useState(false)
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(false)

  const load = React.useCallback(() => {
    if (!orgId) return
    supabase.from('announcements')
      .select('*')
      .eq('org_id', orgId)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error: err }) => {
        if (!err) setAnnouncements(data || [])
        setLoading(false)
      })
  }, [orgId])

  useEffect(() => { load() }, [load])
  useRealtimeTable('announcements', load, { filter: orgId ? `org_id=eq.${orgId}` : undefined, enabled: !!orgId, pollInterval: 15000 })

  const post = async () => {
    if (!title.trim() || !content.trim()) { setError('Add a title and a message.'); return }
    setPosting(true); setError('')
    const { error: err } = await supabase.from('announcements').insert({
      org_id: orgId, title: title.trim(), content: content.trim(), emoji, pinned, created_by: userId,
    })
    if (err) { setError(err.message); setPosting(false); return }
    setTitle(''); setContent(''); setEmoji(ANNOUNCEMENT_EMOJIS[0]); setPinned(false)
    setComposing(false); setPosting(false)
    load()
  }

  const remove = async id => {
    await supabase.from('announcements').delete().eq('id', id)
    load()
  }

  const timeAgo = ts => {
    const diffMs = Date.now() - new Date(ts).getTime()
    const mins = Math.floor(diffMs / 60000)
    if (mins < 1) return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h ago`
    const days = Math.floor(hrs / 24)
    if (days < 7) return `${days}d ago`
    return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  }

  if (loading) return null // avoid a flash of empty state before first load

  const visible = expanded ? announcements : announcements.slice(0, 3)

  // A card like every other Home section, so its link is not sitting on the
  // grey page (where the brand ink fell just short of contrast).
  return (
    <section aria-label="Announcements" style={railPanel}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 800, color: 'var(--text,#111)', margin: 0, fontFamily: 'var(--font-display)', letterSpacing: -0.3 }}>Announcements</h2>
        <button onClick={() => setComposing(c => !c)} style={{ ...sectionLinkBtn('var(--org-ink)'), minHeight: 44, padding: '0 4px' }}>
          {composing ? 'Cancel' : '+ Post announcement'}
        </button>
      </div>

      {composing && (
        <div style={{ background: 'var(--surface2)', border: '1.5px solid var(--border-soft)', borderRadius: 16, padding: 16, marginBottom: 14 }}>
          {error && (
            <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: '#C00', borderRadius: 8, padding: '8px 12px', fontSize: 12, marginBottom: 10, fontWeight: 600 }}>
              {error}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
            {ANNOUNCEMENT_EMOJIS.map(e => (
              <button key={e} onClick={() => setEmoji(e)}
                style={{ fontSize: 18, width: 34, height: 34, borderRadius: 9, border: `1.5px solid ${emoji === e ? primary : 'var(--border)'}`, background: emoji === e ? primary + '15' : 'var(--surface)', cursor: 'pointer' }}>
                {e}
              </button>
            ))}
          </div>

          <input
            value={title} onChange={e => setTitle(e.target.value)} placeholder="Give it a headline..."
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 14, fontWeight: 700, outline: 'none', marginBottom: 8 }}
          />
          <textarea
            value={content} onChange={e => setContent(e.target.value)} placeholder="What's the news? Keep it short and sweet 🎉"
            rows={3}
            style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', fontSize: 13, outline: 'none', marginBottom: 10, fontFamily: 'inherit', resize: 'vertical' }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, color: 'var(--text3)', cursor: 'pointer' }}>
              <input type="checkbox" checked={pinned} onChange={e => setPinned(e.target.checked)} />
              📌 Pin to top
            </label>
            <button onClick={post} disabled={posting} style={{ padding: '9px 20px', borderRadius: 10, border: 'none', background: posting ? 'var(--border)' : primary, color: posting ? 'var(--text-faint)' : 'var(--surface)', fontSize: 13, fontWeight: 800, cursor: posting ? 'default' : 'pointer' }}>
              {posting ? 'Posting...' : 'Post →'}
            </button>
          </div>
        </div>
      )}

      {announcements.length === 0 && !composing ? (
        // One line, not a large empty card: the "+ Post announcement" link
        // above is the action, this only says why the space is empty.
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px dashed var(--border)', borderRadius: 16, padding: '12px 16px', background: 'var(--surface)' }}>
          <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--org-a10)', color: 'var(--org-ink)', fontSize: 16, flexShrink: 0 }}><Icon name="📣" /></span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text, #111)' }}>No announcements yet</div>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>Share news, shout-outs or reminders with your team.</div>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visible.map(a => (
            <div key={a.id} style={{ background: 'var(--surface)', border: '1.5px solid var(--border-soft)', borderRadius: 16, padding: '14px 16px', position: 'relative' }}>
              {a.pinned && (
                <div style={{ position: 'absolute', top: 12, right: 12, fontSize: 11 }}><Icon name="📌" /></div>
              )}
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ fontSize: 22, flexShrink: 0, lineHeight: 1 }}>{a.emoji || '📣'}</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)', marginBottom: 3, paddingRight: a.pinned ? 20 : 0 }}>{a.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.5, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{a.content}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                    <span style={{ fontSize: 11, color: 'var(--text-faint)', fontWeight: 600 }}>{timeAgo(a.created_at)}</span>
                    {a.created_by === userId && (
                      <button onClick={() => remove(a.id)} style={{ fontSize: 11, color: 'var(--danger-text)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: 0 }}>
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
          {announcements.length > 3 && (
            <button onClick={() => setExpanded(e => !e)} style={{ fontSize: 12, fontWeight: 700, color: 'var(--org-ink)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0', textAlign: 'left' }}>
              {expanded ? 'Show less ↑' : `Show ${announcements.length - 3} more →`}
            </button>
          )}
        </div>
      )}
    </section>
  )
}

// ── LIVE SESSION PANEL ─────────────────────────────────────────
const COLLECTION_TYPES_HUB = [
  { key: 'approved_adult', label: 'Approved adult' },
  { key: 'parent_guardian', label: 'Parent or guardian' },
  { key: 'independent', label: 'Leaving independently' },
  { key: 'staff_transport', label: 'Staff transport' },
  { key: 'other', label: 'Other' },
]
const ABSENCE_REASONS_HUB = ['Absent', 'Cancelled', 'Ill', 'Parent notified', 'No reason provided']
const NOTE_TYPES_HUB = [
  { key: 'general', label: 'General note', icon: '📝' },
  { key: 'late_arrival', label: 'Late arrival', icon: '⏰' },
  { key: 'early_collection', label: 'Early collection', icon: '🚪' },
  { key: 'behaviour', label: 'Behaviour note', icon: '⚠️' },
  { key: 'injury', label: 'Injury / first aid', icon: '🩹' },
  { key: 'incident', label: 'Accident or incident', icon: '🚨' },
]
function hubFmtTime(d) { if (!d) return ''; return new Date(d).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' }) }
function hubRequiredRatio(session, org) {
  if (session?.staff_ratio) {
    const m = session.staff_ratio.match(/(\d+)\s*:\s*(\d+)/)
    if (m) return Number(m[2]) / Number(m[1])
  }
  return org?.default_staff_ratio || 8
}

export function ModalEdgeFade({ colour = '#0B1023' }) {
  return (
    <>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 44, background: `linear-gradient(to bottom, ${colour}, transparent)`, pointerEvents: 'none', zIndex: 2 }} />
      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 44, background: `linear-gradient(to top, ${colour}, transparent)`, pointerEvents: 'none', zIndex: 2 }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 32, background: `linear-gradient(to right, ${colour}, transparent)`, pointerEvents: 'none', zIndex: 2 }} />
      <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: 32, background: `linear-gradient(to left, ${colour}, transparent)`, pointerEvents: 'none', zIndex: 2 }} />
    </>
  )
}

// Exported for RegisterSheet: every "Open register" in the app opens this
// same register, not only the session cards on Home.
export function LiveSessionPanel({ sessions, childList, attendance, primary, secondary, orgId, org, authUserId, userRole, reflections, onNavigate, getLiveSessionStats, onViewDetails, onClosed, autoStartKiosk, onAutoKioskHandled, initiallyPaper = false, onPaperSaved, onRegisterClosed }) {
  const isMobile = useIsMobile()
  const terms = useTerms()
  const [activeSession, setActiveSession] = useState(sessions[0])
  // Only staff/admin/owner can close a register — volunteers can sign
  // children in and out, but the register must stay open until a staff
  // member actually closes it. This keeps closure (and the safeguarding
  // sign-off it represents) a deliberate staff action, not something a
  // volunteer can do unsupervised.
  const canCloseRegister = ['admin', 'owner', 'staff'].includes(userRole)
  const [localAttendance, setLocalAttendance] = useState(attendance)
  // Kept for KioskModeOverlay (its own filter chips) even though they're
  // decorative in this panel's own header — removing them from this modal
  // per the simplification below, but not touching Kiosk mode's usage.
  const [bubbleFilter, setBubbleFilter] = useState('all')
  const [showOverflowMenu, setShowOverflowMenu] = useState(false)
  const [showDetailsForClosed, setShowDetailsForClosed] = useState(false)

  // ── Full register state (built in, matching the card's own dark aesthetic) ──
  const [regTab, setRegTab] = useState('expected')
  const [regSearch, setRegSearch] = useState('')
  const [signOutChild, setSignOutChild] = useState(null)
  const [absentChild, setAbsentChild] = useState(null)
  const [walkInOpen, setWalkInOpen] = useState(false)
  const [showAddPeople, setShowAddPeople] = useState(false)
  const [showClosure, setShowClosure] = useState(false)
  const [showNotes, setShowNotes] = useState(false)
  const [showPaper, setShowPaper] = useState(initiallyPaper)
  // { msg, undo? } -- a sign-in, sign-out or absence can be taken back for a
  // few seconds, which is what a mis-tap at a busy door needs.
  const [regToast, setRegToastState] = useState(null)
  const regToastTimer = React.useRef(null)
  const setRegToast = (msg, undo) => {
    clearTimeout(regToastTimer.current)
    if (!msg) { setRegToastState(null); return }
    setRegToastState({ msg, undo })
    regToastTimer.current = setTimeout(() => setRegToastState(null), undo ? 6000 : 3000)
  }
  React.useEffect(() => () => clearTimeout(regToastTimer.current), [])
  // A second tap on the same person while their first save is in flight is
  // ignored, so a double-tap cannot sign someone in twice.
  const pendingRef = React.useRef(new Set())
  const [pendingIds, setPendingIds] = useState(() => new Set())
  // Every local write bumps this; a poll that began before a write is
  // discarded rather than painting stale rows over it.
  const writeSeq = React.useRef(0)
  const { levels: registerAccess } = useModuleAccess()
  const [sessionStaff, setSessionStaff] = useState([])
  const [staffProfiles, setStaffProfiles] = useState({})
  const [sessionNotes, setSessionNotes] = useState([])

  // ── Kiosk mode: full-screen self sign-in, PIN-locked to exit ──
  // PIN is device-local (localStorage), scoped per org, so it survives across
  // sessions on the same tablet/phone without needing a DB migration.
  const kioskPinKey = `ls_kiosk_pin_${orgId}`
  const [kioskMode, setKioskMode] = useState(false)
  const [kioskPinPrompt, setKioskPinPrompt] = useState(null) // 'setup' | 'unlock' | null
  const kioskContainerRef = React.useRef(null)

  const getStoredKioskPin = () => { try { return localStorage.getItem(kioskPinKey) } catch { return null } }

  const requestFullscreenIfSupported = () => {
    const el = kioskContainerRef.current
    const req = el?.requestFullscreen || el?.webkitRequestFullscreen
    if (req) { try { req.call(el).catch?.(() => {}) } catch {} }
  }
  const exitFullscreenIfActive = () => {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {})
    else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen()
  }

  const handleStartKiosk = () => {
    if (!getStoredKioskPin()) { setKioskPinPrompt('setup'); return }
    setKioskMode(true)
    requestFullscreenIfSupported()
  }

  // Kiosk is launched from the dashboard card (outside this modal), which opens
  // the modal and flags a kiosk request. Kiosk state/PIN/fullscreen all live in
  // here, so honour that request once on mount and clear it.
  const autoKioskDone = React.useRef(false)
  React.useEffect(() => {
    if (!autoStartKiosk || autoKioskDone.current) return
    autoKioskDone.current = true
    handleStartKiosk()
    if (onAutoKioskHandled) onAutoKioskHandled()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStartKiosk])
  const handlePinSetupComplete = (pin) => {
    try { localStorage.setItem(kioskPinKey, pin) } catch {}
    setKioskPinPrompt(null)
    setKioskMode(true)
    requestFullscreenIfSupported()
  }
  const handlePinUnlockAttempt = (pin) => {
    if (pin === getStoredKioskPin()) {
      setKioskPinPrompt(null)
      setKioskMode(false)
      exitFullscreenIfActive()
      return true
    }
    return false
  }

  // Warn before an accidental tab close / reload while kiosk is active and unlocked
  React.useEffect(() => {
    if (!kioskMode) return
    const beforeUnload = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', beforeUnload)
    return () => window.removeEventListener('beforeunload', beforeUnload)
  }, [kioskMode])

  const loadRegisterExtras = React.useCallback(async () => {
    if (!activeSession?.id) return
    const [{ data: ssData }, { data: noteData }] = await Promise.all([
      supabase.from('session_staff').select('*').eq('session_id', activeSession.id),
      supabase.from('session_notes').select('*').eq('session_id', activeSession.id).order('created_at', { ascending: false }),
    ])
    setSessionStaff(ssData || [])
    setSessionNotes(noteData || [])
    const staffIds = [...new Set((ssData || []).map(s => s.user_id).filter(Boolean))]
    if (staffIds.length) {
      const { data: profiles } = await supabase.from('user_profiles').select('id, full_name').in('id', staffIds)
      const map = {}
      ;(profiles || []).forEach(p => { map[p.id] = p.full_name })
      setStaffProfiles(map)
    }
  }, [activeSession?.id])

  useEffect(() => { loadRegisterExtras() }, [loadRegisterExtras])

  // Keep local attendance in sync
  React.useEffect(() => { setLocalAttendance(attendance) }, [attendance])
  // Follow the session itself, not the array: callers pass a new [session]
  // on every render, which put a session the first sign-in had just started
  // back to "not started" whenever the parent re-rendered (a phone rotating).
  const givenSession = sessions[0]
  React.useEffect(() => { if (givenSession) setActiveSession(givenSession) }, [givenSession])

  // Closed sessions are historical records — default to the tab that's actually useful.
  React.useEffect(() => {
    if (activeSession?.closed_at) {
      setRegTab(prev => prev === 'expected' ? 'signed_out' : prev)
    }
  }, [activeSession?.id, activeSession?.closed_at])

  // Walk-ins added here are not in childList, which was loaded before they
  // existed, so keep them alongside it or they would not show on the list.
  const [addedPeople, setAddedPeople] = useState([])
  const people = useMemo(() => addedPeople.length
    ? [...childList, ...addedPeople.filter(p => !childList.some(c => c.id === p.id))]
    : childList, [childList, addedPeople])

  const sessionAttendance = localAttendance.filter(a => a.session_id === activeSession?.id)

  // Compute stats straight from this session's attendance rows — session creation
  // (create_session_with_dependencies) already writes one 'expected' row per child
  // targeted by group OR by individual selection, so this is the real roster,
  // not something to re-derive from bubbles on the client.
  const stats = React.useMemo(() => {
    if (!activeSession) return { signedIn: 0, expected: 0, absent: 0, signedOut: 0, percent: 0 }
    const si = sessionAttendance.filter(a => a.status === 'signed_in').length
    const so = sessionAttendance.filter(a => a.status === 'signed_out').length
    const absent = sessionAttendance.filter(a => a.status === 'absent').length
    const expected = sessionAttendance.filter(a => isExpectedStatus(a.status)).length
    const total = sessionAttendance.length
    return { signedIn: si, absent, signedOut: so, expected, percent: total > 0 ? Math.round((si / total) * 100) : 0 }
  }, [activeSession, sessionAttendance])

  const { groups: orgGroups } = useOrgSettings(orgId)
  const getBubbleColor = (groupName) => {
    const name = (groupName || '').trim().toLowerCase()
    const match = (orgGroups || []).find(g => (g.label || '').trim().toLowerCase() === name)
    return match?.color || 'var(--text-faint)'
  }

  // All children with an attendance record for this session — this is the
  // real roster session creation wrote (bubbles, individual selection, or
  // walk-ins added since), not a re-derivation from bubbles alone.
  const targetedChildren = useMemo(() => {
    if (!activeSession) return []
    const ids = new Set(sessionAttendance.map(a => a.child_id))
    return people.filter(c => ids.has(c.id))
  }, [activeSession, sessionAttendance, people])

  // Live group breakdown — union of children targeted by this session's bubbles AND any
  // walk-ins who have an attendance record but weren't in a targeted group. Using attendance
  // alone meant a group selected for the session wouldn't show its pill until someone in that
  // group was actually signed in/expected, even though the session was already configured for it.
  const sessionChildIds = new Set(sessionAttendance.map(a => a.child_id))
  const targetedChildIds = new Set(targetedChildren.map(c => c.id))
  const sessionChildren = people.filter(ch => sessionChildIds.has(ch.id) || targetedChildIds.has(ch.id))
  // Only ever show pills for groups that actually exist in org settings right now —
  // a child's group_name can go stale (group renamed/deleted) without the child
  // record itself being touched, and that shouldn't resurrect a phantom group.
  const configuredGroupLabels = new Map((orgGroups || []).map(g => [(g.label || '').trim().toLowerCase(), g.label]))
  const bubbleGroups = [...new Set(
    sessionChildren
      .map(ch => configuredGroupLabels.get((ch.group_name || '').trim().toLowerCase()))
      .filter(Boolean)
  )]

  // ── Register logic ──────────────────────────────────────────
  const attendanceByChild = useMemo(() => {
    const map = {}
    sessionAttendance.forEach(a => { map[a.child_id] = a })
    return map
  }, [sessionAttendance])

  const regRows = useMemo(() => targetedChildren.map(c => ({ child: c, att: attendanceByChild[c.id] || null })), [targetedChildren, attendanceByChild])

  const regGrouped = useMemo(() => {
    const g = { expected: [], signed_in: [], absent: [], signed_out: [] }
    regRows.forEach(r => {
      const status = r.att?.status
      if (status === 'signed_in') g.signed_in.push(r)
      else if (status === 'absent') g.absent.push(r)
      else if (status === 'signed_out') g.signed_out.push(r)
      else g.expected.push(r)
    })
    return g
  }, [regRows])

  const regSearchFiltered = (list) => {
    const q = regSearch.trim().toLowerCase()
    return list.filter(r => (bubbleFilter === 'all' || configuredGroupLabels.get((r.child.group_name || '').trim().toLowerCase()) === bubbleFilter) && `${r.child.first_name} ${r.child.last_name}`.toLowerCase().includes(q))
  }
  // Typing a name searches every list at once (lib/registerOpening).
  const inBubble = r => bubbleFilter === 'all' || configuredGroupLabels.get((r.child.group_name || '').trim().toLowerCase()) === bubbleFilter
  const searchAll = q => searchRegister(regRows.filter(inBubble), q)
  const findWalkInMatches = query => {
    const available = people.filter(child => !sessionChildIds.has(child.id)).map(child => ({ child, att: null }))
    return searchRegister(available.filter(inBubble), query)
  }

  const handleSearchPick = async ({ child, att }) => {
    const action = rowAction(att)
    if (!registerIsOpen(activeSession) || !action) {
      setRegSearch([child.first_name, child.last_name].filter(Boolean).join(' '))
      return
    }
    if (action === 'sign_out' && org?.collection_recording_required !== false) {
      setSignOutChild(child)
      return
    }
    const saved = action === 'sign_out' ? await handleQuickSignOut(child) : await handleRegSignIn(child)
    if (saved) setRegSearch(current => current === regSearch ? '' : current)
  }

  const showRegToast = (msg, undo) => setRegToast(msg, undo)

  const markPending = (ids, on) => {
    ids.forEach(id => on ? pendingRef.current.add(id) : pendingRef.current.delete(id))
    setPendingIds(new Set(pendingRef.current))
  }

  // The first sign-in starts the session. The database does it too (migration
  // 20261201150000) so a volunteer's first sign-in counts; this shows it at
  // once and, for staff, writes it before that migration is live.
  const startOnFirstSignIn = async () => {
    if (!startsOnSignIn(activeSession)) return
    const nowIso = new Date().toISOString()
    setActiveSession(prev => openedSession(prev, nowIso, authUserId))
    const saved = await startSessionOnFirstSignIn({ supabase, session: activeSession, orgId, userId: authUserId, role: userRole, nowIso })
    if (saved?.opened_at) setActiveSession(prev => (prev?.id === saved.id ? { ...prev, ...saved } : prev))
  }

  // Returns the saved row, or null when nothing was saved (and says so).
  async function upsertAttendance(childId, patch) {
    if (pendingRef.current.has(childId)) return null
    const existing = attendanceByChild[childId]

    // Closed registers are read-only — any correction needs a reason and an audit record.
    if (activeSession?.closed_at) {
      const reason = window.prompt('This register is closed. To make a correction, enter a reason (this will be recorded in the audit log):')
      if (!reason || !reason.trim()) return
      await supabase.from('attendance_corrections').insert({
        org_id: orgId, session_id: activeSession.id, attendance_id: existing?.id || null, child_id: childId,
        previous_status: existing?.status || null, new_status: patch.status || existing?.status || null,
        reason: reason.trim(), corrected_by: authUserId,
      })
    }

    markPending([childId], true)
    writeSeq.current += 1
    try {
      const { data, error } = existing
        ? await supabase.from('attendance').update(patch).eq('org_id', orgId).eq('id', existing.id).select().single()
        : await supabase.from('attendance').insert({ org_id: orgId, session_id: activeSession.id, child_id: childId, ...patch }).select().single()
      if (error || !data) throw error || new Error('Not saved')
      writeSeq.current += 1
      setLocalAttendance(prev => existing ? prev.map(a => a.id === existing.id ? data : a) : [...prev, data])
      return data
    } catch (e) {
      showRegToast(typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'No connection — nothing was saved. Try again when you are back online.'
        : 'Could not save — please try again.')
      return null
    } finally { markPending([childId], false) }
  }

  // Marks someone and offers Undo, which puts back exactly what was there.
  const markWithUndo = async (child, patch, label) => {
    const previous = attendanceByChild[child.id] || null
    const saved = await upsertAttendance(child.id, patch)
    if (!saved) return false
    showRegToast(label, previous ? async () => {
      setRegToast(null)
      const back = await upsertAttendance(child.id, undoPatch(previous))
      if (back) showRegToast(`Undone — ${child.first_name} is back to ${{ expected: 'expected', signed_in: 'signed in', absent: 'absent', signed_out: 'signed out' }[back.status] || back.status}`)
    } : undefined)
    return true
  }

  const handleRegSignIn = async (child) => {
    const now = new Date().toISOString()
    const ok = await markWithUndo(child, { status: 'signed_in', signed_in_at: now, signed_in_by: authUserId, signed_out_at: null, signed_out_by: null, absence_reason: null },
      `${child.first_name} signed in at ${hubFmtTime(now)}`)
    if (ok) await startOnFirstSignIn()
    return ok
  }

  const handleQuickSignOut = async (child) => {
    const now = new Date().toISOString()
    return markWithUndo(child, { status: 'signed_out', signed_out_at: now, signed_out_by: authUserId },
      `${child.first_name} signed out at ${hubFmtTime(now)}`)
  }

  const handleConfirmSignOut = async (form) => {
    const now = new Date().toISOString()
    const child = signOutChild
    const saved = await upsertAttendance(child.id, {
      status: 'signed_out', signed_out_at: now, signed_out_by: authUserId,
      collection_type: form.collection_type, collected_by_name: form.collected_by_name || null,
      collection_note: form.collection_note || null, identity_checked: form.identity_checked,
    })
    if (!saved) return
    showRegToast(`${child.first_name} signed out at ${hubFmtTime(now)}${form.collected_by_name ? ` with ${form.collected_by_name}` : ''}`)
    setSignOutChild(null)
  }

  const handleMarkAbsent = async (reason) => {
    const child = absentChild
    setAbsentChild(null)
    await markWithUndo(child, { status: 'absent', absence_reason: reason }, `${child.first_name} marked absent`)
  }

  // Bulk: one update for everyone chosen, not one request per person.
  const bulkMark = async (people, patch, label) => {
    const rows = people.map(c => attendanceByChild[c.id]).filter(a => a && !pendingRef.current.has(a.child_id))
    if (!rows.length) return 0
    const ids = rows.map(a => a.child_id)
    markPending(ids, true)
    writeSeq.current += 1
    try {
      const { data, error } = await supabase.from('attendance').update(patch)
        .eq('org_id', orgId).eq('session_id', activeSession.id).in('id', rows.map(a => a.id)).select()
      if (error) throw error
      writeSeq.current += 1
      const byId = new Map((data || []).map(a => [a.id, a]))
      setLocalAttendance(prev => prev.map(a => byId.get(a.id) || a))
      showRegToast(label((data || []).length))
      return (data || []).length
    } catch (e) {
      showRegToast('Could not save — nobody was changed. Please try again.')
      return 0
    } finally { markPending(ids, false) }
  }

  const handleBulkSignIn = async (people) => {
    const now = new Date().toISOString()
    const n = await bulkMark(people.filter(c => rowAction(attendanceByChild[c.id]) === 'sign_in'),
      { status: 'signed_in', signed_in_at: now, signed_in_by: authUserId, absence_reason: null },
      count => `${count} signed in at ${hubFmtTime(now)}`)
    if (n) await startOnFirstSignIn()
  }

  const handleBulkSignOut = async (people) => {
    if (!bulkSignOutAllowed(org)) return
    const now = new Date().toISOString()
    await bulkMark(people.filter(c => rowAction(attendanceByChild[c.id]) === 'sign_out'),
      { status: 'signed_out', signed_out_at: now, signed_out_by: authUserId },
      count => `${count} signed out at ${hubFmtTime(now)}`)
  }

  // Another device taking the same register: pick up its marks. Only this
  // session's rows (one indexed read of a few hundred at most), only while
  // the register is open and on screen, and through the coalescer so it can
  // never stack up -- the 30 Nov 2026 outage came from reloads like this.
  const pollRegister = useCoalescedReload(async () => {
    if (!activeSession?.id || activeSession.closed_at) return
    const seq = writeSeq.current
    const [{ data: rows, error }, { data: fresh }] = await Promise.all([
      supabase.from('attendance').select('*').eq('org_id', orgId).eq('session_id', activeSession.id),
      supabase.from('sessions').select('id, opened_at, opened_by, register_opened_at, closed_at, closed_by').eq('org_id', orgId).eq('id', activeSession.id).maybeSingle(),
    ])
    if (error || !rows || seq !== writeSeq.current || pendingRef.current.size) return
    const sid = activeSession.id
    setLocalAttendance(prev => [...prev.filter(a => a.session_id !== sid), ...rows])
    if (fresh) setActiveSession(prev => (prev?.id === fresh.id ? { ...prev, ...fresh } : prev))
  }, 10000)
  React.useEffect(() => {
    if (!activeSession?.id || activeSession.closed_at) return
    const tick = () => { if (typeof document === 'undefined' || document.visibilityState === 'visible') pollRegister() }
    const timer = setInterval(tick, 15000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [activeSession?.id, activeSession?.closed_at, pollRegister])

  const handleStaffSignIn = async (staffRow) => {
    await supabase.from('session_staff').update({ signed_in_at: new Date().toISOString(), signed_out_at: null }).eq('id', staffRow.id)
    loadRegisterExtras()
  }

  const handleStaffSignOut = async (staffRow) => {
    await supabase.from('session_staff').update({ signed_out_at: new Date().toISOString() }).eq('id', staffRow.id)
    loadRegisterExtras()
  }

  const handleAddRegNote = async (noteType, content, childId) => {
    if (!content.trim()) return
    await supabase.from('session_notes').insert({ org_id: orgId, session_id: activeSession.id, child_id: childId || null, note_type: noteType, content: content.trim(), created_by: authUserId })
    loadRegisterExtras()
  }

  const handleRaiseSafeguardingConcern = async (child, summary) => {
    const { data: profile } = await supabase.from('user_profiles').select('full_name').eq('id', authUserId).maybeSingle()
    const childName = child ? `${child.first_name} ${child.last_name}`.trim() : null
    await supabase.from('cause_for_concern').insert({
      org_id: orgId, submitted_by: authUserId, submitter_name: profile?.full_name || 'Team member',
      child_name: childName, child_id: child?.id || null, concern_type: 'other', description: summary,
      date_of_incident: todayInLondon(),
      location: activeSession?.location || 'Not specified',
      session_id: activeSession?.id || null,
      status: 'open', priority: 'medium',
    })
    notifyEvent('SAFEGUARDING_ACTION_REQUIRED')
    showRegToast('Safeguarding concern raised — complete details in Safeguarding.')
    if (onNavigate) onNavigate('safeguarding', { subTab: 'concerns' })
  }

  // Walk-in in one step: a name, then Add, and they are signed in. It writes
  // the same records the old form did (a children row flagged is_walk_in +
  // profile_incomplete, then a signed_in attendance row); details such as an
  // emergency contact come later from their profile. Returns true when done.
  const walkInSaving = React.useRef(false)
  const handleAddWalkIn = async (name) => {
    if (walkInSaving.current || !registerIsOpen(activeSession)) return false
    const same = exactNameMatches(people, name)
    // Someone already on file: sign them in on their own record.
    if (same.length === 1) {
      const child = same[0]
      if (attendanceByChild[child.id]?.status === 'signed_in') { showRegToast(`${child.first_name} is already signed in`); return true }
      return handleRegSignIn(child)
    }
    if (same.length > 1) {
      setRegSearch(name)
      showRegToast(`More than one ${name} — choose the right one from the list.`)
      return false
    }
    walkInSaving.current = true
    try {
      const { data, error } = await supabase.from('children').insert(walkInRecord(orgId, name)).select().single()
      if (error || !data) throw error || new Error('Not saved')
      setAddedPeople(prev => [...prev, data])
      const now = new Date().toISOString()
      const saved = await upsertAttendance(data.id, { status: 'signed_in', signed_in_at: now, signed_in_by: authUserId, signed_out_at: null, signed_out_by: null, absence_reason: null })
      if (!saved) return false
      showRegToast(`${data.first_name} added as a walk-in and signed in at ${hubFmtTime(now)}`)
      await startOnFirstSignIn()
      return true
    } catch (e) {
      showRegToast(typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'No connection — nobody was added. Try again when you are back online.'
        : 'Could not add the walk-in — please try again.')
      return false
    } finally { walkInSaving.current = false }
  }
  // Adding the people expected, from the register's own Add page: one insert
  // of Expected rows, the same rows a planned session writes for its roster.
  const handleAddExpected = async (ids) => {
    const fresh = ids.filter(id => !sessionChildIds.has(id))
    if (!fresh.length) return true
    writeSeq.current += 1
    const { data, error } = await supabase.from('attendance')
      .insert(fresh.map(child_id => ({ org_id: orgId, session_id: activeSession.id, child_id, status: 'expected' }))).select()
    if (error || !data) {
      showRegToast(typeof navigator !== 'undefined' && navigator.onLine === false
        ? 'No connection — nobody was added. Try again when you are back online.'
        : 'Could not add them — please try again.')
      return false
    }
    writeSeq.current += 1
    setLocalAttendance(prev => [...prev, ...data])
    setRegTab('expected')
    showRegToast(`${data.length} added to the register`)
    return true
  }
  // The walk-in box also suggests people already on file, on the list or not.
  const findAnyoneForWalkIn = query => searchRegister(regRows.filter(inBubble), query).concat(findWalkInMatches(query))

  const requiredRatio = hubRequiredRatio(activeSession, org)
  const signedInStaffCount = sessionStaff.filter(s => s.signed_in_at).length || sessionStaff.length
  const currentRatio = signedInStaffCount > 0 ? stats.signedIn / signedInStaffCount : null
  const ratioBreached = currentRatio !== null && signedInStaffCount > 0 && currentRatio > requiredRatio
  const processedCount = regGrouped.signed_in.length + regGrouped.absent.length + regGrouped.signed_out.length

  const [nowTick, setNowTick] = React.useState(() => new Date())
  React.useEffect(() => {
    const interval = setInterval(() => setNowTick(new Date()), 30000) // tick every 30s, enough for a minutes-based display
    return () => clearInterval(interval)
  }, [])

  const endDT = sessionEndsAt(activeSession)
  const isSessionEnded = !!endDT && endDT <= nowTick
  const canUsePaper = (!registerAccess?.registers || registerAccess.registers === 'edit') && (!activeSession?.closed_at || canCloseRegister)
  const registerDate = activeSession?.session_date
    ? new Date(activeSession.session_date + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    : ''

  const activeReflection = (reflections || []).find(r => r.session_id === activeSession?.id) || null
  const hasReflection = !!activeReflection

  // A paper-only register may never have had a live sign-in.
  const sessionStartDT = activeSession?.session_date && activeSession?.start_time ? londonInstant(activeSession.session_date, activeSession.start_time) : null
  const minsToStart = sessionStartDT ? Math.round((sessionStartDT - nowTick) / 60000) : null
  const registerOpen = registerIsOpen(activeSession)
  const sessionPhase = activeSession?.closed_at ? 'closed'
    : isSessionEnded ? 'overrun'
    : !activeSession?.opened_at ? 'upcoming'
    : endDT && endDT - nowTick <= 15 * 60000 ? 'ending' : 'live'

  // A sheet to take the register on paper (no phone, no signal, a busy door).
  const handlePrintSheet = () => {
    setShowOverflowMenu(false)
    const w = window.open('', '_blank')
    if (!w) { showRegToast('Allow pop-ups to print the sheet.'); return }
    w.document.write(printSheetHtml({ session: activeSession, org, brand: orgBrand(org), people: targetedChildren }))
    w.document.close()
  }

  // ── ••• overflow menu actions ──────────────────────────────────
  const [duplicating, setDuplicating] = useState(false)
  const [cancelling, setCancelling] = useState(false)

  const handleDuplicateSession = async () => {
    if (!activeSession || duplicating) return
    setDuplicating(true)
    const copyFields = {
      org_id: orgId, title: `${activeSession.title} (Copy)`, session_date: activeSession.session_date,
      end_date: activeSession.end_date || null, start_time: activeSession.start_time, end_time: activeSession.end_time,
      location: activeSession.location, session_type: activeSession.session_type, description: activeSession.description,
      max_capacity: activeSession.max_capacity, bubbles: activeSession.bubbles, allow_walk_ins: activeSession.allow_walk_ins,
      packed_lunch: activeSession.packed_lunch, meeting_point: activeSession.meeting_point,
      consent_required: activeSession.consent_required, age_range: activeSession.age_range,
      internal_notes: activeSession.internal_notes, colour: activeSession.colour, lead_staff_id: activeSession.lead_staff_id,
      min_staff: activeSession.min_staff, staff_ratio: activeSession.staff_ratio, venue_id: activeSession.venue_id,
      risk_assessment_required: activeSession.risk_assessment_required,
      created_by: authUserId, created_at: new Date().toISOString(),
    }
    const { data: newSession, error } = await supabase.from('sessions').insert(copyFields).select().single()
    if (error || !newSession) { setDuplicating(false); showRegToast('Could not duplicate session'); return }
    // Carry over the same expected roster so the copy doesn't start empty.
    const rows = targetedChildren.map(c => ({ org_id: orgId, session_id: newSession.id, child_id: c.id, status: 'expected' }))
    if (rows.length) await supabase.from('attendance').insert(rows)
    // And the risk assessment, which lives in a join table rather than on the
    // session row -- so copying the columns left every duplicate uncovered.
    await carryAssessmentToSession(activeSession.id, newSession.id, orgId)
    setDuplicating(false)
    setShowOverflowMenu(false)
    showRegToast(`✓ Duplicated as "${copyFields.title}"`)
  }

  const handleCancelSession = async () => {
    if (!activeSession || cancelling) return
    if (!window.confirm(`Cancel "${activeSession.title}"? This can't be undone.`)) return
    setCancelling(true)
    await supabase.from('attendance').delete().eq('session_id', activeSession.id)
    const { error } = await supabase.from('sessions').delete().eq('id', activeSession.id)
    setCancelling(false)
    if (error) { showRegToast('Could not cancel session'); return }
    setShowOverflowMenu(false)
    if (onClosed) onClosed()
  }

  return (
    <div ref={kioskContainerRef} style={{ position: 'relative' }}>
    <div style={{ background: `linear-gradient(160deg, var(--org-a35) 0%, ${withAlpha(secondary, '33')} 45%, transparent 100%), linear-gradient(160deg, #0B1023 0%, #131B33 55%, #0F1729 100%)`, borderRadius: sessionPhase === 'ending' ? '22px 22px 0 0' : 22, overflow: 'hidden', position: 'relative', boxShadow: `0 1px 0 rgba(255,255,255,0.06) inset, 0 24px 60px -20px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.07)`, marginBottom: 0 }}>

      {/* Ambient brand glow, clipped on its own layer: hanging past the
          panel's edge it made the panel scrollable sideways, and focusing the
          walk-in box then slid the whole register off to one side. */}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', top: -60, right: -40, width: 260, height: 200, borderRadius: '50%', background: `radial-gradient(circle, var(--org-a10), transparent 70%)` }} />
        <div style={{ position: 'absolute', bottom: -50, left: -30, width: 220, height: 180, borderRadius: '50%', background: `radial-gradient(circle, ${withAlpha(secondary, '18')}, transparent 70%)` }} />
      </div>

      {/* ═══ HEADER — one row in every state: logo, status and title, ••• ═══ */}
      <div style={{ padding: isMobile ? '16px 14px 14px 16px' : '20px 20px 18px 22px', borderBottom: '1px solid rgba(255,255,255,0.07)', position: 'relative', zIndex: 3, display: 'flex', alignItems: 'flex-start', gap: isMobile ? 12 : 16 }}>
        <OrgLogo org={org} height={isMobile ? 44 : 52} maxWidth={isMobile ? 80 : 104} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <RegisterPhasePill phase={sessionPhase} registerOpen={registerOpen} />
          <h2 style={{ margin: '6px 0 0', fontSize: isMobile ? 19 : 23, lineHeight: 1.2, fontWeight: 900, color: '#fff', letterSpacing: -0.5, fontFamily: 'var(--font-display, sans-serif)', overflowWrap: 'anywhere' }}>{activeSession?.title}</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, lineHeight: 1.4, color: 'rgba(255,255,255,0.72)', fontWeight: 500 }}>
            {registerDate && registerDate + ' · '}{activeSession?.start_time ? String(activeSession.start_time).slice(0, 5) : ''}{activeSession?.end_time ? `–${String(activeSession.end_time).slice(0, 5)}` : ''}
            {activeSession?.location ? ` · ${activeSession.location}` : ''}
          </p>
        </div>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <button onClick={() => setShowOverflowMenu(v => !v)} aria-label="More actions" title="More actions" aria-expanded={showOverflowMenu}
            style={{ width: 44, height: 44, borderRadius: 13, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 15, fontWeight: 900, cursor: 'pointer', backdropFilter: 'blur(6px)' }}>
            •••
          </button>
          {showOverflowMenu && (
            <SessionOverflowMenu
              isClosed={sessionPhase === 'closed'} isUpcoming={sessionPhase === 'upcoming'}
              duplicating={duplicating} cancelling={cancelling}
              onClose={() => setShowOverflowMenu(false)}
              onEdit={() => { setShowOverflowMenu(false); onNavigate && onNavigate('planner', { editSessionId: activeSession.id }) }}
              onViewDetails={() => { setShowOverflowMenu(false); onViewDetails && onViewDetails(activeSession) }}
              onDuplicate={handleDuplicateSession}
              onCancel={handleCancelSession}
              onPaperRegister={canUsePaper ? () => { setShowOverflowMenu(false); setShowPaper(true) } : undefined}
              onPrintSheet={handlePrintSheet}
              addPeopleLabel={`Add ${terms.people}`}
              onAddPeople={() => { setShowOverflowMenu(false); setShowAddPeople(true) }}
            />
          )}
        </div>
      </div>
      {sessionPhase === 'ending' && !canCloseRegister && (
        <div style={{ padding: '10px 22px 0', fontSize: 12, color: 'rgba(255,255,255,0.6)', textAlign: 'center' }}>
          Only a staff member can close this register — it'll stay open until one does.
        </div>
      )}

      {(sessionPhase === 'overrun' || sessionPhase === 'closed') && canUsePaper && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: isMobile ? 14 : '16px 22px', background: 'rgba(255,255,255,.06)', position: 'relative' }}>
          <div style={{ flex: '1 1 230px', color: '#fff' }}>
            <strong style={{ fontSize: 16 }}>Took attendance on paper?</strong>
            <div style={{ marginTop: 4, fontSize: 13, lineHeight: 1.45, color: '#E2E8F0' }}>
              Record arrivals, departures and absences for {registerDate}.
              {activeSession.closed_at ? ' Changes are logged as corrections.' : ' The live controls below use the current time.'}
            </div>
          </div>
          <button type="button" onClick={() => setShowPaper(true)} style={{ width: isMobile ? '100%' : undefined, minHeight: 46, padding: '0 18px', background: '#fff', color: '#111827', border: 0, borderRadius: 11, cursor: 'pointer', font: 'inherit', fontWeight: 800 }}>
            <Icon name="📝" /> Enter from paper
          </button>
        </div>
      )}

      {/* ═══ BODY — content changes entirely based on state ═══ */}
      {sessionPhase === 'closed' ? (
        <ClosedSessionSummary
          session={activeSession} stats={stats} sessionStaff={sessionStaff}
          hasReflection={hasReflection} activeReflection={activeReflection}
          expanded={showDetailsForClosed} onToggleExpanded={() => setShowDetailsForClosed(v => !v)}
          onNavigate={onNavigate}
        >
          <RegisterAndStaffContent
            regTab={regTab} setRegTab={setRegTab} regSearch={regSearch} setRegSearch={setRegSearch}
            regGrouped={regGrouped} regSearchFiltered={regSearchFiltered} stats={stats}
              bubbleGroups={bubbleGroups} bubbleFilter={bubbleFilter} setBubbleFilter={setBubbleFilter}
            configuredGroupLabels={configuredGroupLabels} getBubbleColor={getBubbleColor}
            activeSession={activeSession} isMobile={isMobile}
            onSignIn={handleRegSignIn} onSignOut={(child) => org?.collection_recording_required === false ? handleQuickSignOut(child) : setSignOutChild(child)}
            onAbsent={setAbsentChild}
            searchAll={searchAll} onSearchPick={handleSearchPick} pendingIds={pendingIds}
            onBulkSignIn={handleBulkSignIn} onBulkSignOut={bulkSignOutAllowed(org) ? handleBulkSignOut : undefined}
            sessionStaff={sessionStaff} staffProfiles={staffProfiles} onStaffSignIn={handleStaffSignIn} onStaffSignOut={handleStaffSignOut}
            sessionNotes={sessionNotes} onOpenNotes={() => setShowNotes(true)}
            canCloseRegister={canCloseRegister} onOpenClosure={() => setShowClosure(true)}
            showStatBar={false} terms={terms}
          />
        </ClosedSessionSummary>
      ) : (
        <div style={{ padding: isMobile ? '14px 14px 18px' : '16px 22px 20px' }}>
          {ratioBreached && (
            <div style={{ marginBottom: 14, background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.35)', borderRadius: 12, padding: '10px 14px', fontSize: 12, fontWeight: 700, color: 'var(--danger-text)' }}>
              ⚠ Staff-to-child ratio is currently 1:{currentRatio.toFixed(1)}. Required ratio: 1:{requiredRatio}.
            </div>
          )}

          {/* One register list in every open state, at the same place in the
              tree, so starting the session (often by the first sign-in) does
              not remount it and knock the cursor out of the search box. */}
          {sessionPhase === 'upcoming' && (
            <UpcomingSessionBody
              session={activeSession} minsToStart={minsToStart} registerOpen={registerOpen}
            />
          )}
          {registerOpen && (
            <RegisterAndStaffContent
              regTab={regTab} setRegTab={setRegTab} regSearch={regSearch} setRegSearch={setRegSearch}
              regGrouped={regGrouped} regSearchFiltered={regSearchFiltered} stats={stats}
              bubbleGroups={bubbleGroups} bubbleFilter={bubbleFilter} setBubbleFilter={setBubbleFilter}
              configuredGroupLabels={configuredGroupLabels} getBubbleColor={getBubbleColor}
              activeSession={activeSession} isMobile={isMobile}
              onSignIn={handleRegSignIn} onSignOut={(child) => org?.collection_recording_required === false ? handleQuickSignOut(child) : setSignOutChild(child)}
              onAbsent={setAbsentChild}
              findWalkInMatches={findWalkInMatches}
              walkIn={{ open: walkInOpen, setOpen: setWalkInOpen, onAdd: handleAddWalkIn, findMatches: findAnyoneForWalkIn, onPickExisting: handleSearchPick }}
              onAddPeople={() => setShowAddPeople(true)}
              onOpenProfile={onNavigate ? id => onNavigate('children', { openChildId: id }) : undefined}
              terms={terms}
              searchAll={searchAll} onSearchPick={handleSearchPick} pendingIds={pendingIds}
              onBulkSignIn={handleBulkSignIn} onBulkSignOut={bulkSignOutAllowed(org) ? handleBulkSignOut : undefined}
              onPaperRegister={canUsePaper && !isSessionEnded ? () => setShowPaper(true) : undefined}
              sessionStaff={sessionStaff} staffProfiles={staffProfiles} onStaffSignIn={handleStaffSignIn} onStaffSignOut={handleStaffSignOut}
              sessionNotes={sessionNotes} onOpenNotes={() => setShowNotes(true)}
              canCloseRegister={canCloseRegister} onOpenClosure={() => setShowClosure(true)}
              showStatBar processedCount={processedCount} totalCount={regRows.length}
            />
          )}

          {isSessionEnded && !hasReflection && (
            <button onClick={() => onNavigate('planner', { reflectSessionId: activeSession?.id })}
              style={{ marginTop: 14, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '12px 16px', borderRadius: 12, border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.12)', cursor: 'pointer', textAlign: 'left' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: 18 }}><Icon name="⭐" /></span>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 800, color: '#FCD34D' }}>Complete Reflection</div>
                  <div style={{ fontSize: 11, color: 'rgba(252,211,77,0.75)', marginTop: 1 }}>This session has ended — capture what went well while it's fresh</div>
                </div>
              </div>
              <span style={{ color: '#FCD34D', fontSize: 16 }}><Icon name="→" /></span>
            </button>
          )}
        </div>
      )}

      <style>{`@keyframes pulse-live{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.4;transform:scale(1.6)}}`}</style>
    </div>

    {/* Fixed to the screen, not the panel: the panel clips its overflow,
        so a toast inside it sat below the fold on a phone, with its Undo
        out of reach. */}
    {regToast && createPortal(
      <div role="status" aria-live="polite" style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))', zIndex: 10500, maxWidth: 480, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: 'rgba(15,23,42,0.97)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 14, padding: '6px 6px 6px 14px', minHeight: 52, boxSizing: 'border-box', fontSize: 13, fontWeight: 700, color: '#fff', boxShadow: '0 16px 40px -12px rgba(0,0,0,0.7)' }}>
        <span>{regToast.msg}</span>
        {regToast.undo && (
          <button type="button" onClick={regToast.undo} style={{ minHeight: 44, minWidth: 72, padding: '0 16px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Undo</button>
        )}
      </div>,
      document.body
    )}

    {/* Sticky footer — only for the ending state, stays visible while the register scrolls */}
    {sessionPhase === 'ending' && (
      <div style={{
        position: 'sticky', bottom: 0, zIndex: 2,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap',
        padding: '14px 22px', borderRadius: '0 0 22px 22px',
        background: 'linear-gradient(180deg, rgba(154,52,18,0.92), rgba(124,45,18,0.97))',
        borderTop: '1px solid rgba(249,115,22,0.4)',
        boxShadow: '0 -12px 24px -12px rgba(0,0,0,0.4)',
        backdropFilter: 'blur(8px)',
      }}>
        <div style={{ fontSize: 12.5, color: '#fff', fontWeight: 700 }}>
          Finishing soon.
        </div>
        {canCloseRegister ? (
          <button onClick={() => setShowClosure(true)}
            style={{ padding: '9px 18px', borderRadius: 10, border: 'none', background: 'var(--surface)', color: '#9A3412', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            Review & close session
          </button>
        ) : (
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: 600 }}>Only a staff member can close this register</span>
        )}
      </div>
    )}

    {signOutChild && (
      <HubSignOutSheet child={signOutChild} onClose={() => setSignOutChild(null)} onConfirm={handleConfirmSignOut} identityCheckRequired={!!org?.identity_check_required} />
    )}
    {absentChild && (
      <HubAbsentSheet child={absentChild} onClose={() => setAbsentChild(null)} onMark={handleMarkAbsent} />
    )}
    {showAddPeople && !activeSession?.closed_at && (
      <AddPeopleToRegister people={people} onRegisterIds={sessionChildIds} sessionTitle={activeSession?.title} terms={terms}
        groupOf={child => configuredGroupLabels.get((child.group_name || '').trim().toLowerCase()) || null}
        onClose={() => setShowAddPeople(false)} onAdd={handleAddExpected} />
    )}
    {showNotes && (
      <HubNotesPanel notes={sessionNotes} childList={targetedChildren} onClose={() => setShowNotes(false)} onAdd={handleAddRegNote} onRaiseSafeguarding={handleRaiseSafeguardingConcern} />
    )}
    {showPaper && canUsePaper && (
      <PaperRegister session={activeSession} org={org} orgId={orgId}
        rows={regRows} childList={people}
        onClose={() => setShowPaper(false)}
        onSaved={(saved, sessionPatch, count, added) => {
          writeSeq.current += 1
          const byId = new Map(saved.map(a => [a.id, a]))
          setLocalAttendance(prev => [...prev.map(a => byId.get(a.id) || a), ...saved.filter(a => !prev.some(p => p.id === a.id))])
          if (sessionPatch) setActiveSession(prev => ({ ...prev, ...sessionPatch }))
          if (added.length) setAddedPeople(prev => [...prev, ...added])
          onPaperSaved?.(saved, sessionPatch, added)
          setRegSearch('')
          setBubbleFilter('all')
          if (saved.length) setRegTab(saved[0].status)
          if (activeSession.closed_at) setShowDetailsForClosed(true)
          setShowPaper(false)
          showRegToast(`${count} ${count === 1 ? 'entry' : 'entries'} saved from the paper register`)
        }} />
    )}
    {showClosure && (
      <EndSessionFlow session={activeSession} org={org} authUserId={authUserId} canCloseRegister={canCloseRegister}
        onClose={() => setShowClosure(false)}
        onReview={nextTab => { setShowClosure(false); setRegTab(nextTab); setRegSearch(''); setBubbleFilter('all') }}
        onClosed={saved => { setActiveSession(saved); setShowClosure(false); onRegisterClosed?.(saved) }}
        onReflect={onNavigate ? id => onNavigate('planner', { reflectSessionId: id }) : undefined} />
    )}

    {kioskMode && (
      <KioskModeOverlay
        session={activeSession} org={org} primary={primary} secondary={secondary}
        regTab={regTab} setRegTab={setRegTab} regSearch={regSearch} setRegSearch={setRegSearch}
        regGrouped={regGrouped} regSearchFiltered={regSearchFiltered}
        configuredGroupLabels={configuredGroupLabels} getBubbleColor={getBubbleColor}
        bubbleGroups={bubbleGroups} bubbleFilter={bubbleFilter} setBubbleFilter={setBubbleFilter}
        onSignIn={handleRegSignIn} onSignOut={(child) => org?.collection_recording_required === false ? handleQuickSignOut(child) : setSignOutChild(child)}
        onAbsent={setAbsentChild}
        onRequestExit={() => setKioskPinPrompt('unlock')}
      />
    )}
    {kioskPinPrompt && (
      <KioskPinModal
        mode={kioskPinPrompt}
        onSetupComplete={handlePinSetupComplete}
        onUnlockAttempt={handlePinUnlockAttempt}
        onCancel={() => setKioskPinPrompt(null)}
      />
    )}
    </div>
  )
}

// ── ••• overflow menu: Edit / View details / Duplicate / Cancel ──────────
function SessionOverflowMenu({ isClosed, isUpcoming, duplicating, cancelling, onClose, onEdit, onViewDetails, onDuplicate, onCancel, onPaperRegister, onPrintSheet, onAddPeople, addPeopleLabel }) {
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 4 }} />
      <div style={{
        position: 'absolute', top: '110%', right: 0, zIndex: 5, minWidth: 200,
        background: '#16203D', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 14,
        boxShadow: '0 20px 50px rgba(0,0,0,0.4)', padding: 6, overflow: 'hidden',
      }}>
        {[
          ...(onAddPeople && !isClosed ? [{ label: `👥 ${addPeopleLabel}`, onClick: onAddPeople }] : []),
          ...(onPaperRegister ? [{ label: '📝 Type up a paper register', onClick: onPaperRegister }] : []),
          ...(onPrintSheet && !isClosed ? [{ label: '🖨 Print a paper register', onClick: onPrintSheet }] : []),
          { label: '✏️ Edit session', onClick: onEdit },
          { label: 'ℹ️ View session details', onClick: onViewDetails },
          { label: `⧉ ${duplicating ? 'Duplicating…' : 'Duplicate session'}`, onClick: onDuplicate, disabled: duplicating },
          ...(isUpcoming && !isClosed ? [{ label: `🗑 ${cancelling ? 'Cancelling…' : 'Cancel session'}`, onClick: onCancel, disabled: cancelling, danger: true }] : []),
        ].map((item, i) => (
          <button key={i} onClick={item.onClick} disabled={item.disabled}
            style={{
              display: 'block', width: '100%', minHeight: 44, textAlign: 'left', padding: '10px 12px', borderRadius: 9,
              border: 'none', background: 'transparent', color: item.danger ? 'var(--danger-border)' : 'var(--surface)',
              fontSize: 12.5, fontWeight: 700, cursor: item.disabled ? 'default' : 'pointer', opacity: item.disabled ? 0.5 : 1,
            }}
            onMouseEnter={e => !item.disabled && (e.currentTarget.style.background = 'rgba(255,255,255,0.08)')}
            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
            {item.label}
          </button>
        ))}
      </div>
    </>
  )
}

// Orbit wears his Santa hat from 1 to 26 December (London time, like every
// other date in the app); the rest of the year he waves.
function isChristmasSeason() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: 'numeric', day: 'numeric' }).formatToParts(new Date())
  const month = Number(parts.find(p => p.type === 'month')?.value)
  const day = Number(parts.find(p => p.type === 'day')?.value)
  return month === 12 && day >= 1 && day <= 26
}

// The status pill at the top of the register.
const PHASE_PILLS = {
  closed: { label: 'CLOSED', color: 'var(--text-faint)', bg: 'rgba(148,163,184,0.16)', border: 'rgba(148,163,184,0.35)' },
  overrun: { label: 'OVERRUN · STILL OPEN', color: '#FDE68A', bg: 'rgba(251,191,36,.12)', border: 'rgba(251,191,36,.32)' },
  ending: { label: 'ENDING', color: '#FB923C', bg: 'rgba(249,115,22,0.14)', border: 'rgba(249,115,22,0.35)', pulse: true },
  upcoming: { label: 'UPCOMING', color: '#FBBF24', bg: 'rgba(251,191,36,0.14)', border: 'rgba(251,191,36,0.32)' },
  live: { label: 'LIVE SESSION', color: '#4ADE80', bg: 'rgba(34,197,94,0.14)', border: 'rgba(34,197,94,0.32)', pulse: true },
}
function RegisterPhasePill({ phase, registerOpen }) {
  const p = PHASE_PILLS[phase] || PHASE_PILLS.live
  const label = phase === 'upcoming' && registerOpen ? 'REGISTER OPEN' : p.label
  // Time-critical phases carry Orbit's clock; the dot stays as the fallback.
  const timed = phase === 'overrun' || phase === 'ending' || phase === 'upcoming'
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: p.bg, border: `1px solid ${p.border}`, borderRadius: 99, padding: '3px 10px', fontSize: 10.5, fontWeight: 900, color: p.color, letterSpacing: 0.8 }}>
      {timed
        ? <OrbitIcon name="time" size={15} fallback={<span style={{ width: 6, height: 6, background: p.color, borderRadius: '50%', animation: p.pulse ? 'pulse-live 1.5s infinite' : undefined }}></span>} />
        : <span style={{ width: 6, height: 6, background: p.color, borderRadius: '50%', animation: p.pulse ? 'pulse-live 1.5s infinite' : undefined }}></span>}
      {label}
    </span>
  )
}

// ── UPCOMING state: one line with the countdown and Start ──
function UpcomingSessionBody({ session, minsToStart, registerOpen }) {
  // Null means there is no countdown to show, and the heading falls back to
  // "<session> is due to start now". 'Starting now' was truthy, so once the
  // session reached its start time the heading read "Starts in Starting now".
  const countdownLabel = minsToStart === null || minsToStart <= 0 ? null
    : minsToStart >= 60 ? `${Math.floor(minsToStart / 60)}h ${minsToStart % 60}m` : `${minsToStart}m`

  // The register is already open underneath: no waiting for the start time.
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 12px 12px 14px', marginBottom: 14, borderRadius: 14, background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.22)' }}>
      <div style={{ minWidth: 0, flex: '1 1 180px' }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
          <OrbitIcon name="time" size={22} />
          <span>{countdownLabel ? `Starts in ${countdownLabel}` : `${session?.title} is due to start now`}</span>
        </div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.68)', marginTop: 2, fontWeight: 600, lineHeight: 1.4 }}>
          {registerOpen ? 'Register is open. Signing the first person in starts the session.' : 'This register is closed.'}
        </div>
      </div>
    </div>
  )
}

// ── Shared attendance stat bar + register list + staff panel + notes/close row ──
// Used for the LIVE/ENDING states directly, for CLOSED (read-only, revealed by
// "View session summary"), and for UPCOMING once the register has opened early.
function RegisterAndStaffContent({
  regTab, setRegTab, regSearch, setRegSearch, regGrouped, regSearchFiltered, stats,
  bubbleGroups = [], bubbleFilter = 'all', setBubbleFilter,
  configuredGroupLabels, getBubbleColor, activeSession, isMobile,
  onSignIn, onSignOut, onAbsent,
  searchAll, findWalkInMatches, onSearchPick, walkIn, onAddPeople, onOpenProfile, terms, pendingIds, onBulkSignIn, onBulkSignOut, onPaperRegister,
  sessionStaff, staffProfiles, onStaffSignIn, onStaffSignOut,
  sessionNotes, onOpenNotes, canCloseRegister, onOpenClosure,
  showStatBar = true, processedCount, totalCount, hideHeading,
}) {
  const closed = !!activeSession?.closed_at
  const rosterSize = Object.values(regGrouped).reduce((n, rows) => n + rows.length, 0)
  const canWalkIn = !!walkIn && !closed
  const searching = !!regSearch.trim() && !!searchAll
  const list = searching ? searchAll(regSearch) : regSearchFiltered(regGrouped[regTab] || [])
  // Choosing several people: on Expected you sign them in together; on Signed
  // in you sign them out together, but only where collection is not recorded
  // (onBulkSignOut is not passed otherwise).
  const bulkKind = closed || searching ? null : regTab === 'expected' && onBulkSignIn ? 'sign_in' : regTab === 'signed_in' && onBulkSignOut ? 'sign_out' : null
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState(() => new Set())
  useEffect(() => { setSelecting(false); setPicked(new Set()) }, [regTab, activeSession?.id])
  const selectable = bulkKind ? list.filter(r => rowAction(r.att) === bulkKind) : []
  const pickedRows = selectable.filter(r => picked.has(r.child.id))
  const toggle = id => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const runBulk = async rows => {
    if (!rows.length) return
    const people = rows.map(r => r.child)
    if (bulkKind === 'sign_in') await onBulkSignIn(people)
    else await onBulkSignOut(people)
    setPicked(new Set()); setSelecting(false)
  }
  const btn = { minHeight: 44, padding: isMobile ? '0 11px' : '0 14px', borderRadius: 11, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', flexShrink: 0 }
  const statusText = att => att?.status === 'signed_in' ? `In ${hubFmtTime(att.signed_in_at)}`
    : att?.status === 'signed_out' ? `Out ${hubFmtTime(att.signed_out_at)}${att.collected_by_name ? ` · ${att.collected_by_name}` : ''}`
    : att?.status === 'absent' ? (att.absence_reason || 'Absent') : null

  return (
    <div>
      {showStatBar && (
        <div style={{ marginBottom: 14 }}>
          {/* The four lists, in the order a session runs. */}
          <div role="tablist" aria-label="Register lists" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
            {[
              { key: 'expected',   label: 'Expected',   value: stats.expected,  color: '#60A5FA' },
              { key: 'signed_in',  label: 'Signed in',  value: stats.signedIn,  color: '#4ADE80' },
              { key: 'signed_out', label: 'Signed out', value: stats.signedOut, color: '#C084FC' },
              { key: 'absent',     label: 'Absent',     value: stats.absent,    color: '#F87171' },
            ].map(s => {
              const on = regTab === s.key
              return (
                <button key={s.key} type="button" role="tab" aria-selected={on} onClick={() => setRegTab(s.key)}
                  style={{ minHeight: 52, padding: '6px 2px', borderRadius: 10, border: 'none', background: on ? 'rgba(255,255,255,0.12)' : 'transparent', boxShadow: on ? `inset 0 -2px 0 ${s.color}` : 'none', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1, fontFamily: 'inherit' }}>
                  <span style={{ fontSize: isMobile ? 18 : 20, lineHeight: 1.1, fontWeight: 900, color: on || s.value ? s.color : 'rgba(255,255,255,0.55)', fontFamily: 'var(--font-display, sans-serif)' }}>{s.value}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: on ? '#fff' : 'rgba(255,255,255,0.65)', whiteSpace: 'nowrap' }}>{s.label}</span>
                </button>
              )
            })}
          </div>
          {totalCount != null && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
              <div aria-hidden="true" style={{ flex: 1, height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                <div style={{ width: `${totalCount ? Math.round((processedCount / totalCount) * 100) : 0}%`, height: '100%', borderRadius: 99, background: 'var(--org-solid, #4ADE80)' }} />
              </div>
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', fontWeight: 700, whiteSpace: 'nowrap' }}>{processedCount} of {totalCount} processed</span>
            </div>
          )}
        </div>
      )}

      <div>
        {!hideHeading && !searching && !showStatBar && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {{ expected: 'Expected', signed_in: 'Signed in', absent: 'Absent', signed_out: 'Signed out' }[regTab]}
            </span>
            <span style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.4)' }}>{(regGrouped[regTab] || []).length}</span>
          </div>
        )}
        {bubbleGroups.length > 1 && <select aria-label="Filter register by group" value={bubbleFilter} onChange={e => setBubbleFilter(e.target.value)} style={{ minHeight: 44, width: '100%', marginBottom: 10, padding: 10, borderRadius: 9, color: '#fff', background: '#172033', border: '1px solid rgba(255,255,255,.2)' }}>
          <option value="all">All groups</option>{bubbleGroups.map(group => <option key={group} value={group}>{group}</option>)}
        </select>}
        <RegisterNameSearch key={activeSession?.id}
          value={regSearch} onChange={setRegSearch} rosterMatches={searching ? list : searchAll('')}
          findWalkInMatches={findWalkInMatches} onPick={onSearchPick}
          onWalkIn={canWalkIn ? async () => { if (await walkIn.onAdd(regSearch.trim())) setRegSearch('') } : undefined}
          onClear={regSearch || bubbleFilter !== 'all' ? () => { setRegSearch(''); setBubbleFilter('all') } : undefined}
          pendingIds={pendingIds} closed={closed} isMobile={isMobile}
          trailing={canWalkIn && !walkIn.open ? (
            <button type="button" onClick={() => walkIn.setOpen(true)}
              style={{ ...btn, padding: '0 14px', border: '1px solid rgba(255,255,255,0.22)', background: 'rgba(255,255,255,0.1)', color: '#fff', whiteSpace: 'nowrap' }}>
              + Walk-in
            </button>
          ) : null} />

        {canWalkIn && walkIn.open && (
          <WalkInComposer findMatches={walkIn.findMatches} onAdd={walkIn.onAdd} onPickExisting={walkIn.onPickExisting}
            onDone={() => walkIn.setOpen(false)} pendingIds={pendingIds} terms={terms} isMobile={isMobile} />
        )}

        {bulkKind && selectable.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
            {selecting ? (
              <>
                <button type="button" onClick={() => runBulk(pickedRows)} disabled={!pickedRows.length}
                  style={{ ...btn, flex: 1, border: 'none', background: pickedRows.length ? 'var(--org-solid, #16A34A)' : 'rgba(255,255,255,0.1)', color: pickedRows.length ? 'var(--org-on-solid, #fff)' : 'rgba(255,255,255,0.5)', cursor: pickedRows.length ? 'pointer' : 'default' }}>
                  {bulkKind === 'sign_in' ? 'Sign in' : 'Sign out'} {pickedRows.length || ''} selected
                </button>
                <button type="button" onClick={() => setPicked(pickedRows.length === selectable.length ? new Set() : new Set(selectable.map(r => r.child.id)))}
                  style={{ ...btn, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: '#fff' }}>
                  {pickedRows.length === selectable.length ? 'None' : `All ${selectable.length}`}
                </button>
                <button type="button" onClick={() => { setSelecting(false); setPicked(new Set()) }} style={{ ...btn, border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)' }}>Cancel</button>
              </>
            ) : (
              <button type="button" onClick={() => setSelecting(true)} style={{ ...btn, width: '100%', border: '1px dashed rgba(255,255,255,0.25)', background: 'transparent', color: 'rgba(255,255,255,0.85)' }}>
                {bulkKind === 'sign_in' ? 'Sign in several at once' : 'Sign out several at once'}
              </button>
            )}
          </div>
        )}

        <div style={{ maxHeight: isMobile ? 'none' : 420, overflowY: isMobile ? 'visible' : 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rosterSize === 0 && !searching && !closed && !walkIn?.open ? (
            <div style={{ textAlign: 'center', padding: '22px 14px', borderRadius: 14, border: '1px dashed rgba(255,255,255,0.18)' }}>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#fff' }}>Nobody on this register yet</div>
              <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.65)', marginTop: 4, lineHeight: 1.5 }}>
                {canWalkIn ? 'Use + Walk-in for anyone who turns up' : 'Nobody was added before the register opened'}{onAddPeople ? `, or add the ${terms.people} you expect` : ''}.
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                {onAddPeople && (
                  <button type="button" onClick={onAddPeople} style={{ ...btn, padding: '0 16px', border: '1px solid rgba(255,255,255,0.22)', background: 'transparent', color: '#fff' }}>+ Add {terms.people}</button>
                )}
              </div>
            </div>
          ) : list.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 20, color: 'rgba(255,255,255,0.5)', fontSize: 12.5 }}>
              {searching ? 'Nobody on this register matches.' : `Nobody in this list${bubbleFilter !== 'all' ? ' in this group' : ''}.`}
            </div>
          ) : list.map(({ child, att }) => {
            const initials = `${child.first_name?.[0] || ''}${child.last_name?.[0] || ''}`
            const gColor = getBubbleColor(child.group_name)
            const action = closed ? null : rowAction(att)
            const busy = !!pendingIds?.has(child.id)
            const isPicked = selecting && picked.has(child.id)
            const canPick = selecting && action === bulkKind
            const when = statusText(att)
            return (
              <div key={child.id} onClick={canPick ? () => toggle(child.id) : undefined}
                style={{ display: 'flex', alignItems: 'center', gap: 10, background: isPicked ? 'rgba(74,222,128,0.12)' : 'rgba(255,255,255,0.05)', border: `1px solid ${isPicked ? 'rgba(74,222,128,0.5)' : 'rgba(255,255,255,0.08)'}`, borderRadius: 12, padding: '8px 8px 8px 10px', cursor: canPick ? 'pointer' : 'default', opacity: busy ? 0.6 : 1 }}>
                {canPick && (
                  <input type="checkbox" checked={isPicked} onChange={() => toggle(child.id)} onClick={e => e.stopPropagation()} aria-label={`Select ${child.first_name} ${child.last_name}`} style={{ width: 22, height: 22, flexShrink: 0, accentColor: '#4ADE80' }} />
                )}
                <div style={{ width: isMobile ? 32 : 38, height: isMobile ? 32 : 38, borderRadius: 10, background: gColor + '30', border: `1.5px solid ${withAlpha(gColor, '60')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 900, color: '#fff', flexShrink: 0, overflow: 'hidden' }}>
                  {child.photo_url ? <SignedImg bucket="gallery" src={child.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff', lineHeight: 1.25, ...(isMobile ? { overflowWrap: 'anywhere' } : { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }) }}>
                    {child.first_name} {child.last_name}
                    {child.is_walk_in && child.profile_incomplete && <span style={{ marginLeft: 6, fontSize: 8.5, fontWeight: 800, color: '#FCD34D', background: 'rgba(251,191,36,0.15)', borderRadius: 6, padding: '1px 5px' }}>WALK-IN</span>}
                  </div>
                  <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)', marginTop: 1, ...(isMobile ? {} : { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }) }}>
                    {configuredGroupLabels.get((child.group_name || '').trim().toLowerCase()) || 'Ungrouped'}
                    {when && <span style={{ color: att?.status === 'signed_in' ? '#86EFAC' : att?.status === 'signed_out' ? '#D8B4FE' : '#FCA5A5', fontWeight: 700 }}> · {when}</span>}
                  </div>
                  {(child.allergies || child.medical_notes || child.has_epipen || child.has_asthma) && (
                    <span style={{ fontSize: 8.5, fontWeight: 800, color: 'var(--danger-text)', background: 'rgba(239,68,68,0.15)', borderRadius: 6, padding: '1px 5px', marginTop: 2, display: 'inline-block' }}>⚕ Medical</span>
                  )}
                  {/* A walk-in's details are asked for here, after the door. */}
                  {child.is_walk_in && child.profile_incomplete && onOpenProfile && !selecting && (
                    <div>
                      <button type="button" onClick={() => onOpenProfile(child.id)}
                        style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, margin: '-12px 0 -12px -4px', padding: '0 4px', border: 'none', background: 'transparent', color: '#FCD34D', fontSize: 11.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', textDecoration: 'underline' }}>
                        Add their details
                      </button>
                    </div>
                  )}
                </div>
                {selecting ? null : closed ? (
                  att?.status && <span style={{ fontSize: 10.5, fontWeight: 800, color: 'rgba(255,255,255,0.4)', flexShrink: 0 }}>{{ signed_in: 'Signed in', signed_out: 'Signed out', absent: 'Absent' }[att.status] || ''}</span>
                ) : action === 'sign_out' ? (
                  <button type="button" disabled={busy} onClick={() => onSignOut(child)} style={{ ...btn, border: 'none', background: '#2563EB', color: '#fff' }}>Sign out</button>
                ) : action === 'sign_in' ? (
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    <button type="button" disabled={busy} onClick={() => onSignIn(child)} style={{ ...btn, border: 'none', background: '#16A34A', color: '#fff' }}>Sign in</button>
                    <button type="button" disabled={busy} onClick={() => onAbsent(child)} aria-label={`Mark ${child.first_name} absent`} style={{ ...btn, padding: isMobile ? '0 8px' : '0 10px', fontSize: isMobile ? 12 : 13, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: 'rgba(255,255,255,0.75)' }}>Absent</button>
                  </div>
                ) : searching ? (
                  <span style={{ fontSize: 10.5, fontWeight: 800, color: 'rgba(255,255,255,0.45)', flexShrink: 0, textTransform: 'uppercase', letterSpacing: 0.4 }}>{{ absent: 'Absent', signed_out: 'Gone home' }[att?.status] || ''}</span>
                ) : null}
              </div>
            )
          })}
        </div>

        {sessionStaff.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.5)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>Session team</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {sessionStaff.map(s => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, gap: 8 }}>
                  <span style={{ color: 'rgba(255,255,255,0.75)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{staffProfiles[s.user_id] || 'Team member'} <span style={{ color: 'rgba(255,255,255,0.35)' }}>· {s.role}</span></span>
                  {s.signed_in_at && !s.signed_out_at ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span style={{ color: '#4ADE80', fontWeight: 700, whiteSpace: 'nowrap' }}>In {hubFmtTime(s.signed_in_at)}</span>
                      <button onClick={() => onStaffSignOut(s)} style={{ minHeight: 44, padding: '0 12px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>Sign out</button>
                    </span>
                  ) : s.signed_out_at ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span style={{ color: '#C4B5FD', fontWeight: 700, whiteSpace: 'nowrap' }}>Out {hubFmtTime(s.signed_out_at)}</span>
                      <button onClick={() => onStaffSignIn(s)} style={{ minHeight: 44, padding: '0 12px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>Sign in</button>
                    </span>
                  ) : (
                    <button onClick={() => onStaffSignIn(s)} style={{ minHeight: 44, padding: '0 12px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: 10.5, fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}>Sign in</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button onClick={onOpenNotes} style={{ flex: 1, minHeight: 48, padding: '10px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}><Icon name="📝" /> Notes ({sessionNotes.length})</button>
          {!activeSession?.closed_at && (
            canCloseRegister ? (
              <button onClick={onOpenClosure} style={{ flex: 1.4, minHeight: 48, padding: '10px', borderRadius: 12, border: 'none', background: 'var(--org-solid, #2563EB)', color: 'var(--org-on-solid, #fff)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}><Icon name="🔒" /> Close register</button>
            ) : (
              <span title="Only a staff member can close this register" style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px', borderRadius: 12, border: '1px dashed rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.03)', color: 'rgba(255,255,255,0.7)', fontSize: 12.5, fontWeight: 700, textAlign: 'center' }}><Icon name="🔒" /> Staff close the register</span>
            )
          )}
        </div>
        {onPaperRegister && !selecting && (
          <button type="button" onClick={onPaperRegister} style={{ ...btn, display: 'block', margin: '6px auto 0', border: 'none', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontSize: 12.5, fontWeight: 700, textDecoration: 'underline' }}>
            📝 Enter from paper
          </button>
        )}
      </div>
    </div>
  )
}

// ── CLOSED state: compact summary, register/detail revealed on demand ──
function ClosedSessionSummary({ session, stats, sessionStaff, hasReflection, activeReflection, expanded, onToggleExpanded, onNavigate, children }) {
  const attended = stats.signedIn + stats.signedOut
  const volunteerCount = sessionStaff.filter(s => s.role === 'volunteer').length

  const durationLabel = (() => {
    if (session?.opened_at && session?.closed_at) {
      const mins = Math.round((new Date(session.closed_at) - new Date(session.opened_at)) / 60000)
      if (mins <= 0) return null
      return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ''}`.trim() : `${mins}m`
    }
    if (session?.start_time && session?.end_time) {
      const [sh, sm] = session.start_time.split(':').map(Number)
      const [eh, em] = session.end_time.split(':').map(Number)
      const mins = (eh * 60 + em) - (sh * 60 + sm)
      if (mins <= 0) return null
      return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60 ? `${mins % 60}m` : ''}`.trim() : `${mins}m`
    }
    return null
  })()

  return (
    <div style={{ padding: '18px 22px 20px' }}>
      <div style={{ textAlign: 'center', marginBottom: 16 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: '#fff' }}>Session complete</div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, marginBottom: 16 }}>
        {[
          { label: 'Attended', value: attended, color: '#4ADE80' },
          { label: 'Absent', value: stats.absent, color: '#F87171' },
          { label: 'Volunteers', value: volunteerCount, color: '#C4B5FD' },
          ...(durationLabel ? [{ label: 'Duration', value: durationLabel, color: '#60A5FA' }] : []),
        ].map(item => (
          <div key={item.label} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, padding: '12px 14px', textAlign: 'center' }}>
            <div style={{ fontSize: 19, fontWeight: 900, color: item.color, fontFamily: 'var(--font-display, sans-serif)' }}>{item.value}</div>
            <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.5)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4, marginTop: 2 }}>{item.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: expanded ? 16 : 0 }}>
        <button onClick={onToggleExpanded}
          style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
          {expanded ? '▲ Hide session summary' : '▼ View session summary'}
        </button>
        {!hasReflection ? (
          <button onClick={() => onNavigate('planner', { reflectSessionId: session?.id })}
            style={{ flex: 1, padding: '10px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #F59E0B, #F97316)', color: '#fff', fontSize: 12, fontWeight: 800, cursor: 'pointer' }}>
            ⭐ Add reflection
          </button>
        ) : (
          <button onClick={() => onNavigate('planner', { reflectSessionId: session?.id })}
            style={{ flex: 1, padding: '10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            📝 View reflection
          </button>
        )}
      </div>

      {activeReflection && (
        <div style={{ marginTop: 12, padding: '12px 14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)' }}>
          {activeReflection.overall_rating ? (
            <span style={{ fontSize: 11, color: '#FCD34D', letterSpacing: 1 }}>{'★'.repeat(activeReflection.overall_rating)}{'☆'.repeat(Math.max(0, 5 - activeReflection.overall_rating))}</span>
          ) : null}
          {activeReflection.what_went_well && (
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5, marginTop: 6 }}>
              <span style={{ color: '#4ADE80', fontWeight: 700 }}>Went well: </span>{activeReflection.what_went_well}
            </div>
          )}
          {activeReflection.safeguarding_flag && (
            <div style={{ marginTop: 8, fontSize: 11, color: 'var(--danger-text)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 5 }}><Icon name="🛡️" /> Safeguarding note flagged</div>
          )}
        </div>
      )}

      {expanded && children}
    </div>
  )
}

function KioskModeOverlay({ session, org, primary, secondary, regTab, setRegTab, regSearch, setRegSearch, regGrouped, regSearchFiltered, configuredGroupLabels, getBubbleColor, bubbleGroups, bubbleFilter, setBubbleFilter, onSignIn, onSignOut, onAbsent, onRequestExit }) {
  const list = regSearchFiltered(regGrouped[regTab] || [])
  const tabs = [
    { key: 'expected', label: 'Sign in', count: regGrouped.expected.length },
    { key: 'signed_in', label: 'On site', count: regGrouped.signed_in.length },
    { key: 'signed_out', label: 'Signed out', count: regGrouped.signed_out.length },
    { key: 'absent', label: 'Absent', count: regGrouped.absent.length },
  ]
  return (
    <OverlayPortal>
    <div style={{ position: 'fixed', inset: 0, zIndex: 10500, background: `linear-gradient(160deg, var(--org-a20) 0%, ${withAlpha(secondary, '22')} 45%, transparent 100%), linear-gradient(160deg, #0B1023 0%, #131B33 55%, #0F1729 100%)`, display: 'flex', flexDirection: 'column', WebkitUserSelect: 'none', userSelect: 'none' }}>
      {/* Discreet staff-only exit — small, corner-placed, not obviously a button to a child */}
      <button onClick={onRequestExit} title="Staff exit (PIN required)"
        style={{ position: 'absolute', top: 14, right: 14, width: 38, height: 38, borderRadius: 12, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.55)', fontSize: 15, cursor: 'pointer', zIndex: 2 }}>
        🔒
      </button>

      <div style={{ textAlign: 'center', padding: '28px 24px 16px' }}>
        {org?.logo_url && <img src={org.logo_url} alt="" style={{ width: 56, height: 56, borderRadius: 15, objectFit: 'contain', background: 'var(--logo-backdrop)', padding: 2, marginBottom: 10 }} />}
        <h2 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#fff', letterSpacing: -0.5 }}>{session?.title}</h2>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: 'rgba(255,255,255,0.55)', fontWeight: 600 }}>Tap your name to sign in or out</p>

        {bubbleGroups.length > 0 && (
          <div style={{ display: 'flex', gap: 6, marginTop: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
            {bubbleGroups.map(g => {
              const gColor = getBubbleColor(g)
              const isActive = bubbleFilter === g
              return (
                <button key={g} onClick={() => setBubbleFilter(isActive ? 'all' : g)}
                  style={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.6, color: '#fff', background: isActive ? gColor : gColor + '30', border: `1px solid ${withAlpha(gColor, '90')}`, borderRadius: 99, padding: '7px 16px', cursor: 'pointer' }}>
                  {g}
                </button>
              )
            })}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderTop: '1px solid rgba(255,255,255,0.08)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        {tabs.map(t => (
          <button key={t.key} onClick={() => setRegTab(t.key)}
            style={{ flex: 1, padding: '14px 6px', border: 'none', borderBottom: regTab === t.key ? `3px solid ${primary}` : '3px solid transparent', background: 'none', color: regTab === t.key ? '#fff' : 'rgba(255,255,255,0.45)', fontSize: 14, fontWeight: 800, cursor: 'pointer' }}>
            {t.label} · {t.count}
          </button>
        ))}
      </div>

      <div style={{ padding: '16px 20px 8px' }}>
        <input value={regSearch} onChange={e => setRegSearch(e.target.value)} placeholder="🔍 Search your name..."
          style={{ width: '100%', boxSizing: 'border-box', padding: '14px 16px', borderRadius: 14, border: '1.5px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.07)', color: '#fff', fontSize: 16, outline: 'none' }} />
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 20px 32px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {list.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'rgba(255,255,255,0.4)', fontSize: 14 }}>No one here{regSearch ? ' matching your search' : ''}.</div>
        ) : list.map(({ child, att }) => {
          const initials = `${child.first_name?.[0] || ''}${child.last_name?.[0] || ''}`
          const gColor = getBubbleColor(child.group_name)
          return (
            <div key={child.id} style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 16, padding: 14 }}>
              <div style={{ width: 46, height: 46, borderRadius: 13, background: gColor + '30', border: `1.5px solid ${withAlpha(gColor, '60')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 900, color: '#fff', flexShrink: 0, overflow: 'hidden' }}>
                {child.photo_url ? <SignedImg bucket="gallery" src={child.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 15.5, fontWeight: 800, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{child.first_name} {child.last_name}</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 1 }}>{configuredGroupLabels.get((child.group_name || '').trim().toLowerCase()) || 'Ungrouped'}</div>
              </div>
              {att?.status === 'signed_in' ? (
                <button onClick={() => onSignOut(child)} style={{ padding: '13px 18px', borderRadius: 12, border: 'none', background: '#2563EB', color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', flexShrink: 0 }}>Sign out</button>
              ) : att?.status === 'signed_out' || att?.status === 'absent' ? (
                <span style={{ fontSize: 11.5, fontWeight: 800, color: 'rgba(255,255,255,0.4)', flexShrink: 0 }}>{att.status === 'absent' ? 'Absent' : 'Signed out'}</span>
              ) : (
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button onClick={() => onSignIn(child)} style={{ padding: '13px 18px', borderRadius: 12, border: 'none', background: '#16A34A', color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer' }}>Sign in</button>
                  <button onClick={() => onAbsent(child)} style={{ padding: '13px 14px', borderRadius: 12, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: 'rgba(255,255,255,0.6)', fontSize: 13.5, fontWeight: 800, cursor: 'pointer' }}>Absent</button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
    </OverlayPortal>
  )
}

function KioskPinModal({ mode, onSetupComplete, onUnlockAttempt, onCancel }) {
  const [stage, setStage] = useState('enter') // setup: 'enter' -> 'confirm'
  const [pin, setPin] = useState('')
  const [firstPin, setFirstPin] = useState('')
  const [error, setError] = useState('')

  const isSetup = mode === 'setup'
  const title = isSetup ? (stage === 'enter' ? 'Set a 4-digit exit PIN' : 'Confirm your PIN') : 'Enter staff PIN to exit'
  const subtitle = isSetup
    ? (stage === 'enter' ? "You'll need this PIN to leave kiosk mode." : 'Enter it again to confirm.')
    : 'Only staff should know this PIN.'

  const handleDigit = (d) => {
    if (pin.length >= 4) return
    const next = pin + d
    setPin(next)
    setError('')
    if (next.length === 4) {
      setTimeout(() => submit(next), 120)
    }
  }
  const handleBackspace = () => setPin(p => p.slice(0, -1))

  const submit = (value) => {
    if (isSetup) {
      if (stage === 'enter') {
        setFirstPin(value)
        setPin('')
        setStage('confirm')
        return
      }
      if (value === firstPin) {
        onSetupComplete(value)
      } else {
        setError("PINs didn't match — start again")
        setPin(''); setFirstPin(''); setStage('enter')
      }
      return
    }
    const ok = onUnlockAttempt(value)
    if (!ok) { setError('Incorrect PIN'); setPin('') }
  }

  return (
    <OverlayPortal>
    <div style={{ position: 'fixed', inset: 0, zIndex: 10600, background: 'rgba(6,10,20,0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(4px)' }}>
      <div style={{ width: 320, maxWidth: 'calc(100vw - 32px)', textAlign: 'center' }}>
        <div style={{ fontSize: 17, fontWeight: 900, color: '#fff', marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.5)', marginBottom: 20 }}>{subtitle}</div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 12, marginBottom: 18 }}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} style={{ width: 16, height: 16, borderRadius: '50%', border: '1.5px solid rgba(255,255,255,0.35)', background: i < pin.length ? 'var(--surface)' : 'transparent' }} />
          ))}
        </div>

        {error && <div style={{ fontSize: 12.5, fontWeight: 700, color: '#F87171', marginBottom: 12 }}>{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
          {['1','2','3','4','5','6','7','8','9'].map(d => (
            <button key={d} onClick={() => handleDigit(d)}
              style={{ padding: '16px 0', borderRadius: 14, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 19, fontWeight: 800, cursor: 'pointer' }}>
              {d}
            </button>
          ))}
          <div />
          <button onClick={() => handleDigit('0')}
            style={{ padding: '16px 0', borderRadius: 14, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 19, fontWeight: 800, cursor: 'pointer' }}>
            0
          </button>
          <button onClick={handleBackspace}
            style={{ padding: '16px 0', borderRadius: 14, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.6)', fontSize: 15, fontWeight: 800, cursor: 'pointer' }}>
            ⌫
          </button>
        </div>

        <button onClick={onCancel} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.45)', fontSize: 13, fontWeight: 700, cursor: 'pointer', padding: 8 }}>
          Cancel
        </button>
      </div>
    </div>
    </OverlayPortal>
  )
}

// Risk assessment actions for the selected session.
export function SessionQuickActions({ session, org, orgId, authUserId, onNavigate }) {
  // undefined = loading, null = none, object = found. Shared with the register.
  const [linkedRA, , setLinkedRA] = useSessionRisk(session?.id, orgId)
  const [showRAPicker, setShowRAPicker] = useState(false)
  const [viewingRA, setViewingRA] = useState(false)
  const [raOptions, setRaOptions] = useState([])
  const [raPickerSearch, setRaPickerSearch] = useState('')
  const [raPickerBusy, setRaPickerBusy] = useState(false)
  const [raPickerError, setRaPickerError] = useState('')


  const openRAPicker = async (e) => {
    e.stopPropagation()
    setShowRAPicker(true)
    setRaPickerSearch('')
    setRaPickerError('')
    const { data } = await supabase.from('risk_assessments').select('id, name, activity_type, risk_rating, status')
      .eq('org_id', orgId).eq('archived', false).eq('is_template', false).order('name').limit(50)
    setRaOptions(data || [])
  }

  const saveAttachment = async (assessment) => {
    const { error } = await supabase.from('risk_assessment_sessions').insert({ assessment_id: assessment.id, session_id: session.id, org_id: orgId })
    // A repeated click can reach an already-saved link; confirm it before succeeding.
    if (error?.code === '23505') {
      const { data, error: readError } = await supabase.from('risk_assessment_sessions').select('id')
        .eq('org_id', orgId).eq('session_id', session.id).eq('assessment_id', assessment.id).limit(1)
      if (readError || !data?.length) throw readError || error
    } else if (error) throw error
    if (!error) {
      const { error: auditError } = await supabase.from('risk_assessment_audit').insert({ assessment_id: assessment.id, org_id: orgId, action: 'attached', detail: `Attached to session "${session.title}"`, actor_id: authUserId }).then(result => result, () => ({ error: true }))
      if (auditError) setRaPickerError('Assessment attached, but the activity log could not be saved.')
    }
    setLinkedRA(assessment)
    setShowRAPicker(false)
  }

  const attachExistingRA = async (a) => {
    if (raPickerBusy) return
    setRaPickerBusy(true)
    setRaPickerError('')
    try {
      await saveAttachment(a)
    } catch (error) {
      setRaPickerError(`Could not attach the assessment. ${error.message || 'Please try again.'}`)
    } finally {
      setRaPickerBusy(false)
    }
  }

  const createAndAttachRA = async () => {
    if (raPickerBusy) return
    setRaPickerBusy(true)
    setRaPickerError('')
    let created = null
    try {
      const { data: ra, error } = await supabase.from('risk_assessments').insert({
        org_id: orgId, name: session.title?.trim() || 'Untitled activity', status: 'draft',
        location: session.location || null, venue_id: session.venue_id || null, created_by: authUserId,
      }).select().single()
      if (error) throw error
      created = ra
      // Keep a created draft available for retry if linking fails.
      setRaOptions(options => [ra, ...options.filter(option => option.id !== ra.id)])
      await saveAttachment(ra)
    } catch (error) {
      setRaPickerError(`${created ? 'Draft created, but could not attach it. Select it below to retry.' : 'Could not create the assessment.'} ${error.message || 'Please try again.'}`)
    } finally {
      setRaPickerBusy(false)
    }
  }

  return (
    <>
      <RiskRow
        assessment={linkedRA}
        required={session?.risk_assessment_required !== false}
        onOpen={() => setViewingRA(true)}
        onAttach={openRAPicker}
      />

      {!showRAPicker && raPickerError && <span role="alert">{raPickerError}</span>}
      {showRAPicker && (
        <HubRAPicker
          options={raOptions} search={raPickerSearch} onSearchChange={setRaPickerSearch} busy={raPickerBusy} error={raPickerError}
          onAttach={attachExistingRA} onCreate={createAndAttachRA} onClose={() => { if (!raPickerBusy) setShowRAPicker(false) }}
        />
      )}
      {viewingRA && linkedRA && (
        <HubRAPreviewModal assessmentId={linkedRA.id} onClose={() => setViewingRA(false)} onNavigate={onNavigate} />
      )}
    </>
  )
}

function HubRAPicker({ options, search, onSearchChange, busy, error, onAttach, onCreate, onClose }) {
  const filtered = options.filter(o => !search.trim() || o.name.toLowerCase().includes(search.toLowerCase()))
  return (
    <OverlayPortal>
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(10,16,26,0.6)', backdropFilter: 'blur(4px)', zIndex: 10400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#111827', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 20, width: '100%', maxWidth: 420, maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', boxSizing: 'border-box', padding: 20, boxShadow: '0 40px 100px rgba(0,0,0,0.5)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}><Icon name="🛡️" /> Attach Risk Assessment</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'rgba(255,255,255,0.5)', cursor: 'pointer' }}><Icon name="✕" /></button>
        </div>
        <button onClick={onCreate} disabled={busy} style={{ width: '100%', padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg,#7C3AED,#3B82F6)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', marginBottom: 14, opacity: busy ? 0.6 : 1 }}>
          {busy ? 'Working…' : '+ Create new for this session'}
        </button>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Or attach existing</div>
        {error && <div role="alert" style={{ color: 'var(--danger-text)', marginBottom: 12, fontSize: 13 }}>{error}</div>}
        <input autoFocus value={search} onChange={e => onSearchChange(e.target.value)} placeholder="Search risk assessments…"
          style={{ width: '100%', boxSizing: 'border-box', padding: '9px 12px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 13, outline: 'none', marginBottom: 10 }} />
        <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtered.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 14, color: 'rgba(255,255,255,0.4)', fontSize: 12.5 }}>No assessments found.</div>
          ) : filtered.map(a => (
            <button key={a.id} onClick={() => onAttach(a)} disabled={busy}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 10px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.04)', cursor: busy ? 'default' : 'pointer', textAlign: 'left' }}>
              <span style={{ fontSize: 13 }}><Icon name="🛡️" /></span>
              <span style={{ flex: 1, fontSize: 12.5, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</span>
              {a.risk_rating && (
                <span style={{
                  fontSize: 9.5, fontWeight: 900, letterSpacing: 0.4, textTransform: 'uppercase', borderRadius: 99, padding: '2px 8px',
                  background: RA_RATING_COLORS[a.risk_rating]?.bg || 'rgba(148,163,184,0.16)',
                  color: RA_RATING_COLORS[a.risk_rating]?.color || 'var(--text-faint)',
                }}>{a.risk_rating}</span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
    </OverlayPortal>
  )
}

function HubRAPreviewModal({ assessmentId, onClose, onNavigate }) {
  const [ra, setRa] = useState(null)
  const [hazards, setHazards] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.all([
      supabase.from('risk_assessments').select('*').eq('id', assessmentId).single(),
      supabase.from('risk_assessment_hazards').select('*').eq('assessment_id', assessmentId).order('sort_order'),
    ]).then(([{ data: raData }, { data: hazardData }]) => {
      if (cancelled) return
      setRa(raData || null)
      setHazards(hazardData || [])
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [assessmentId])

  const emergencyFields = ra ? [
    ['Meeting point', ra.meeting_point],
    ['Nearest hospital', ra.nearest_hospital],
    ['Defibrillator location', ra.defibrillator_location],
    ['Emergency contacts', ra.emergency_contacts],
  ].filter(([, v]) => v) : []

  return (
    <OverlayPortal>
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(10,16,26,0.6)', backdropFilter: 'blur(4px)', zIndex: 10400, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: '#111827', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 20, width: '100%', maxWidth: 540, maxHeight: '86vh', overflowY: 'auto', padding: 22, boxShadow: '0 40px 100px rgba(0,0,0,0.5)' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Loading…</div>
        ) : !ra ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'rgba(255,255,255,0.5)', fontSize: 13 }}>Couldn't load this risk assessment.</div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
              <div>
                <div style={{ fontSize: 17, fontWeight: 900, color: '#fff', marginBottom: 4 }}><Icon name="🛡️" /> {ra.name}</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>{ra.activity_type || 'Session'}{ra.location ? ` · ${ra.location}` : ''}</div>
              </div>
              <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: 'rgba(255,255,255,0.5)', cursor: 'pointer', flexShrink: 0 }}><Icon name="✕" /></button>
            </div>

            <div style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
              <span style={{
                fontSize: 10.5, fontWeight: 900, letterSpacing: 0.4, textTransform: 'uppercase', borderRadius: 99, padding: '3px 10px',
                background: RA_RATING_COLORS[ra.risk_rating]?.bg || 'rgba(148,163,184,0.16)',
                color: RA_RATING_COLORS[ra.risk_rating]?.color || 'var(--text-faint)',
              }}>{ra.risk_rating || 'Unrated'}</span>
              <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', borderRadius: 99, padding: '3px 10px', background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.7)' }}>{ra.status || 'draft'}</span>
            </div>

            {ra.summary && <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.75)', lineHeight: 1.5, marginBottom: 16 }}>{ra.summary}</div>}

            <div style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
              Hazards ({hazards.length})
            </div>
            {hazards.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.4)', marginBottom: 16 }}>No hazards logged yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                {hazards.map(h => (
                  <div key={h.id} style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 10, padding: '10px 12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: h.control_measures ? 4 : 0 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 700, color: '#fff' }}>{h.hazard}</span>
                      <span style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.5)', flexShrink: 0 }}>L{h.likelihood}×S{h.severity} = {(h.likelihood || 0) * (h.severity || 0)}</span>
                    </div>
                    {h.control_measures && <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.55)' }}>{h.control_measures}</div>}
                  </div>
                ))}
              </div>
            )}

            {emergencyFields.length > 0 && (
              <>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'rgba(255,255,255,0.4)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Emergency plan</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 18 }}>
                  {emergencyFields.map(([k, v]) => (
                    <div key={k} style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.7)' }}>
                      <span style={{ color: 'rgba(255,255,255,0.4)', fontWeight: 700 }}>{k}: </span>{v}
                    </div>
                  ))}
                </div>
              </>
            )}

            <button onClick={() => { onClose(); onNavigate && onNavigate('risk_assessments', { openAssessmentId: assessmentId }) }}
              style={{ width: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
              Open full assessment to edit →
            </button>
          </>
        )}
      </div>
    </div>
    </OverlayPortal>
  )
}

function HubSignOutSheet({ child, onClose, onConfirm, identityCheckRequired }) {
  const [collectionType, setCollectionType] = useState('')
  const [collectedByName, setCollectedByName] = useState('')
  const [note, setNote] = useState('')
  const [identityChecked, setIdentityChecked] = useState(false)
  const contacts = child.collection_contacts || []
  const check = collectorCheck(child, collectionType, collectedByName)

  return (
    <OverlayPortal>
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 10400, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '20px 20px 0 0', width: '100%', maxWidth: 480, padding: 20, maxHeight: '80vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 14 }}>Who is {child.first_name} leaving with?</div>
        {contacts.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {contacts.map((c, i) => (
              <button key={i} onClick={() => { setCollectionType('approved_adult'); setCollectedByName(`${c.name}${c.relationship ? ' · ' + c.relationship : ''}`) }}
                style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: collectedByName.startsWith(c.name) ? '2px solid #7C3AED' : '1.5px solid rgba(255,255,255,0.14)', background: collectedByName.startsWith(c.name) ? 'rgba(124,58,237,0.2)' : 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                {c.name}{c.relationship ? ` · ${c.relationship}` : ''}
              </button>
            ))}
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {COLLECTION_TYPES_HUB.map(t => (
            <button key={t.key} onClick={() => setCollectionType(t.key)} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: collectionType === t.key ? '2px solid #7C3AED' : '1.5px solid rgba(255,255,255,0.14)', background: collectionType === t.key ? 'rgba(124,58,237,0.2)' : 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{t.label}</button>
          ))}
        </div>
        {collectionType && collectionType !== 'independent' && (
          <input value={collectedByName} onChange={e => setCollectedByName(e.target.value)} placeholder="Name of person collecting" style={hubInp} />
        )}
        {check === 'approved' && (
          <div role="status" style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: '#86EFAC' }}>✓ On {child.first_name}'s collection list</div>
        )}
        {(check === 'not_listed' || check === 'no_list') && (
          <div role="alert" style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: '#FCD34D', background: 'rgba(251,191,36,0.12)', border: '1px solid rgba(251,191,36,0.35)', borderRadius: 10, padding: '8px 12px', lineHeight: 1.45 }}>
            {check === 'no_list' ? `${child.first_name} has no collection list on file.` : `Not on ${child.first_name}'s collection list.`} Check their ID before ${child.first_name} leaves.
          </div>
        )}
        <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="Collection note (optional)" style={{ ...hubInp, minHeight: 44, marginTop: 10 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '14px 0 18px', fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>
          <input type="checkbox" checked={identityChecked} onChange={e => setIdentityChecked(e.target.checked)} /> Identity checked{identityCheckRequired && ' *'}
        </label>
        <button onClick={() => onConfirm({ collection_type: collectionType || 'other', collected_by_name: collectedByName, collection_note: note, identity_checked: identityChecked })}
          disabled={!collectionType || (identityCheckRequired && !identityChecked)} style={{ width: '100%', minHeight: 48, padding: 13, borderRadius: 10, border: 'none', background: (!collectionType || (identityCheckRequired && !identityChecked)) ? 'rgba(255,255,255,0.1)' : 'linear-gradient(135deg,#7C3AED,#3B82F6)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: (!collectionType || (identityCheckRequired && !identityChecked)) ? 'not-allowed' : 'pointer' }}>
          Confirm Sign Out
        </button>
      </div>
    </div>
    </OverlayPortal>
  )
}

function HubAbsentSheet({ child, onClose, onMark }) {
  return (
    <OverlayPortal>
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 10400, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 20, width: 340 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 14 }}>Mark {child.first_name} as...</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {ABSENCE_REASONS_HUB.map(r => (
            <button key={r} onClick={() => onMark(r)} style={{ padding: '11px 14px', borderRadius: 10, border: '1.5px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer' }}>{r}</button>
          ))}
        </div>
      </div>
    </div>
    </OverlayPortal>
  )
}

function SessionInfoModal({ session, attendance, allChildren, primary, secondary, onClose, onAddExisting, onCreateWalkIn }) {
  const [showAddChild, setShowAddChild] = useState(false)
  const isMobile = useIsMobile()
  const s = session

  const sessAttendance = (attendance || []).filter(a => a.session_id === s.id)
  const childById = useMemo(() => {
    const m = {}
    ;(allChildren || []).forEach(c => { m[c.id] = c })
    return m
  }, [allChildren])

  const rows = sessAttendance
    .map(a => ({ att: a, child: childById[a.child_id] }))
    .filter(r => r.child)
    .sort((a, b) => `${a.child.first_name}`.localeCompare(b.child.first_name))

  const alreadyOnSession = new Set(sessAttendance.map(a => a.child_id))
  const eligibleChildren = (allChildren || []).filter(c => !alreadyOnSession.has(c.id))

  const groupDefs = [
    { key: 'signed_in', label: 'Signed in', color: '#4ADE80', dot: '#22C55E' },
    { key: 'expected', label: 'Expected', color: 'rgba(255,255,255,0.65)', dot: 'rgba(255,255,255,0.4)' },
    { key: 'signed_out', label: 'Signed out', color: '#C4B5FD', dot: '#8B5CF6' },
    { key: 'absent', label: 'Absent', color: 'var(--danger-text)', dot: '#EF4444' },
  ]
  const grouped = groupDefs.map(g => ({ ...g, rows: rows.filter(r => (r.att.status || 'expected') === g.key) })).filter(g => g.rows.length > 0)

  const initials = (c) => `${(c.first_name || '?')[0] || ''}${(c.last_name || '')[0] || ''}`.toUpperCase()
  const avatarColours = ['#7C3AED', '#0EA5E9', '#F59E0B', '#EC4899', '#10B981', '#F97316']
  const avatarColour = (id) => avatarColours[Math.abs([...String(id)].reduce((h, ch) => h + ch.charCodeAt(0), 0)) % avatarColours.length]

  return createPortal(
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', flexDirection: 'column',
        background: isMobile ? '#0B1023' : 'rgba(8,11,23,0.72)',
        alignItems: isMobile ? 'stretch' : 'center', justifyContent: isMobile ? 'flex-start' : 'center',
        padding: isMobile ? 0 : 24, boxSizing: 'border-box',
      }}
      onClick={isMobile ? undefined : (e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <motion.div
        initial={isMobile ? { y: 24, opacity: 0 } : { scale: 0.97, opacity: 0 }}
        animate={isMobile ? { y: 0, opacity: 1 } : { scale: 1, opacity: 1 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        style={{
          position: 'relative', width: '100%', maxWidth: isMobile ? 'none' : 480, maxHeight: isMobile ? 'none' : '88vh',
          display: 'flex', flexDirection: 'column', overflow: 'hidden',
          borderRadius: isMobile ? 0 : 26, flex: isMobile ? 1 : undefined,
          background: `linear-gradient(160deg, var(--org-a20) 0%, ${withAlpha((secondary || primary), '22')} 40%, transparent 100%), linear-gradient(160deg, #0B1023 0%, #131B33 55%, #0F1729 100%)`,
          boxShadow: isMobile ? 'none' : '0 1px 0 rgba(255,255,255,0.06) inset, 0 24px 60px -20px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.07)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ position: 'absolute', top: -60, right: -40, width: 240, height: 200, borderRadius: '50%', background: `radial-gradient(circle, var(--org-a10), transparent 70%)`, pointerEvents: 'none' }} />

        {/* Header */}
        <div style={{ padding: isMobile ? '18px 18px 16px' : '22px 24px 18px', borderBottom: '1px solid rgba(255,255,255,0.08)', position: 'relative', flexShrink: 0 }}>
          <button onClick={onClose} aria-label="Close" style={{
            position: 'absolute', top: isMobile ? 14 : 18, right: isMobile ? 14 : 18, zIndex: 2,
            width: 34, height: 34, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.18)',
            background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 16, fontWeight: 700,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
          }}><Icon name="✕" /></button>

          <div style={{ paddingRight: 42 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(34,197,94,0.14)', border: '1px solid rgba(34,197,94,0.32)', borderRadius: 99, padding: '3px 10px', fontSize: 10, fontWeight: 900, color: '#4ADE80', letterSpacing: 0.8, marginBottom: 9 }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#4ADE80' }} />SESSION INFO
            </div>
            <h2 style={{ margin: 0, fontSize: isMobile ? 19 : 22, fontWeight: 900, color: '#fff', letterSpacing: -0.4 }}>{s.title}</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', marginTop: 7 }}>
              {(s.session_date || s.start_time) && (
                <span style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.65)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                  📅 {formatDate ? formatDate(s.session_date) : s.session_date}{s.start_time ? ` · ${s.start_time.slice(0, 5)}${s.end_time ? ` – ${s.end_time.slice(0, 5)}` : ''}` : ''}
                </span>
              )}
              {s.location && (
                <span style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.65)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                  📍 {s.location}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Attendee list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '16px 18px 10px' : '18px 24px 10px', WebkitOverflowScrolling: 'touch' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 900, color: 'rgba(255,255,255,0.45)', textTransform: 'uppercase', letterSpacing: 0.6 }}>
              Attendees · {rows.length}
            </div>
          </div>

          {rows.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 10px', color: 'rgba(255,255,255,0.4)', fontSize: 13, fontWeight: 600 }}>
              No attendees on this session yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
              {grouped.map(g => (
                <div key={g.key}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: g.dot }} />
                    <span style={{ fontSize: 11, fontWeight: 800, color: g.color, textTransform: 'uppercase', letterSpacing: 0.5 }}>{g.label}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.3)' }}>{g.rows.length}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {g.rows.map(r => (
                      <div key={r.att.id} style={{ display: 'flex', alignItems: 'center', gap: 11, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 13, padding: '9px 12px' }}>
                        <div style={{
                          width: 34, height: 34, borderRadius: 11, flexShrink: 0, overflow: 'hidden',
                          background: r.child.photo_url ? 'transparent' : `linear-gradient(135deg, ${avatarColour(r.child.id)}, ${withAlpha(avatarColour(r.child.id), 'CC')})`,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 900, color: '#fff',
                        }}>
                          {r.child.photo_url ? <SignedImg bucket="gallery" src={r.child.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials(r.child)}
                        </div>
                        <span style={{ fontSize: 13.5, fontWeight: 700, color: '#fff', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {r.child.first_name} {r.child.last_name}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Sticky footer action */}
        <div style={{ padding: isMobile ? '12px 18px calc(14px + env(safe-area-inset-bottom))' : '14px 24px 20px', borderTop: '1px solid rgba(255,255,255,0.08)', flexShrink: 0 }}>
          <button onClick={() => setShowAddChild(true)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, padding: '13px 16px', borderRadius: 13, border: 'none', background: `linear-gradient(135deg, ${primary}, ${secondary || primary})`, color: '#fff', fontSize: 13.5, fontWeight: 800, cursor: 'pointer', boxShadow: `0 8px 22px -8px var(--org-a60)` }}>
            + Add child to this session
          </button>
        </div>
      </motion.div>

      {showAddChild && (
        <HubWalkInModal
          allChildren={eligibleChildren}
          onClose={() => setShowAddChild(false)}
          onSelectExisting={async (child) => { await onAddExisting(s.id, child); setShowAddChild(false) }}
          onCreate={async (form) => { await onCreateWalkIn(s.id, form); setShowAddChild(false) }}
        />
      )}
    </motion.div>,
    document.body
  )
}

function HubWalkInModal({ allChildren, onClose, onSelectExisting, onCreate, initialName = '' }) {
  const [search, setSearch] = useState(initialName)
  const [firstName, ...surname] = initialName.split(/\s+/)
  const [form, setForm] = useState({ first_name: firstName, last_name: surname.join(' '), emergency_contact_name: '', emergency_contact_phone: '', consent: false })
  const [saving, setSaving] = useState(false)
  const matches = search.trim() ? allChildren.filter(c => `${c.first_name} ${c.last_name}`.toLowerCase().includes(search.toLowerCase())) : []

  const handleCreate = async () => {
    if (!form.first_name.trim() || !form.consent) return
    setSaving(true)
    await onCreate(form)
    setSaving(false)
  }

  return (
    <OverlayPortal>
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 10400, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#0F172A', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 16, padding: 20, width: 400, maxHeight: '80vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 800, color: '#fff', marginBottom: 4 }}>Add Walk-in</div>
        <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginBottom: 14 }}>Search existing young people first — don't create a duplicate record.</div>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name..." style={{ ...hubInp, marginBottom: 10 }} />
        {matches.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
            {matches.slice(0, 8).map(c => (
              <button key={c.id} onClick={() => onSelectExisting(c)} style={{ padding: '9px 12px', borderRadius: 9, border: '1.5px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#fff', textAlign: 'left', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>{c.first_name} {c.last_name}</button>
            ))}
          </div>
        )}
        {search.trim() && matches.length === 0 && (
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)', marginBottom: 14 }}>No existing match — create a temporary walk-in record below.</div>
        )}
        <div style={{ borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 14, marginTop: 4 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'rgba(255,255,255,0.6)', marginBottom: 8 }}>Create temporary walk-in</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <input value={form.first_name} onChange={e => setForm({ ...form, first_name: e.target.value })} placeholder="First name *" style={{ ...hubInp, flex: 1 }} />
            <input value={form.last_name} onChange={e => setForm({ ...form, last_name: e.target.value })} placeholder="Last name" style={{ ...hubInp, flex: 1 }} />
          </div>
          <input value={form.emergency_contact_name} onChange={e => setForm({ ...form, emergency_contact_name: e.target.value })} placeholder="Emergency contact name" style={{ ...hubInp, marginBottom: 8 }} />
          <input value={form.emergency_contact_phone} onChange={e => setForm({ ...form, emergency_contact_phone: e.target.value })} placeholder="Emergency contact phone" style={{ ...hubInp, marginBottom: 8 }} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, fontSize: 12.5, color: 'rgba(255,255,255,0.75)' }}>
            <input type="checkbox" checked={form.consent} onChange={e => setForm({ ...form, consent: e.target.checked })} /> Consent confirmed for today's session
          </label>
          <button onClick={handleCreate} disabled={!form.first_name.trim() || !form.consent || saving} style={{ width: '100%', padding: 12, borderRadius: 10, border: 'none', background: (!form.first_name.trim() || !form.consent) ? 'rgba(255,255,255,0.1)' : 'linear-gradient(135deg,#7C3AED,#3B82F6)', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Adding...' : 'Create & Sign In'}
          </button>
        </div>
      </div>
    </div>
    </OverlayPortal>
  )
}

function HubNotesPanel({ notes, childList, onClose, onAdd, onRaiseSafeguarding }) {
  const [noteType, setNoteType] = useState('general')
  const [content, setContent] = useState('')
  const [childId, setChildId] = useState('')

  const handleAdd = () => {
    if (noteType === 'incident' && window.confirm('Incidents involving safeguarding should go through the Safeguarding workflow instead. Raise a safeguarding concern instead?')) {
      const child = childList.find(c => c.id === childId)
      onRaiseSafeguarding(child, content)
      setContent('')
      return
    }
    onAdd(noteType, content, childId || null)
    setContent('')
  }

  return (
    <OverlayPortal>
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', zIndex: 10400, display: 'flex', justifyContent: 'flex-end' }} onClick={onClose}>
      <div style={{ width: 380, maxWidth: '100%', height: '100%', background: '#0F172A', borderLeft: '1px solid rgba(255,255,255,0.12)', overflowY: 'auto', padding: 20 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>Session Notes</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, color: '#fff', cursor: 'pointer' }}>×</button>
        </div>
        <select value={noteType} onChange={e => setNoteType(e.target.value)} style={{ ...hubInp, marginBottom: 8 }}>
          {NOTE_TYPES_HUB.map(t => <option key={t.key} value={t.key}>{t.icon} {t.label}</option>)}
        </select>
        <select value={childId} onChange={e => setChildId(e.target.value)} style={{ ...hubInp, marginBottom: 8 }}>
          <option value="">Not about a specific child</option>
          {childList.map(c => <option key={c.id} value={c.id}>{c.first_name} {c.last_name}</option>)}
        </select>
        <textarea value={content} onChange={e => setContent(e.target.value)} placeholder="Note..." style={{ ...hubInp, minHeight: 60, marginBottom: 10 }} />
        <button onClick={handleAdd} disabled={!content.trim()} style={{ width: '100%', padding: 11, borderRadius: 9, border: 'none', background: !content.trim() ? 'rgba(255,255,255,0.1)' : '#7C3AED', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer', marginBottom: 18 }}>Add Note</button>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {notes.map(n => {
            const nt = NOTE_TYPES_HUB.find(t => t.key === n.note_type)
            return (
              <div key={n.id} style={{ background: 'rgba(255,255,255,0.05)', borderRadius: 10, padding: 10, fontSize: 12.5 }}>
                <div style={{ fontWeight: 700, color: '#fff', marginBottom: 2 }}>{nt?.icon} {nt?.label}</div>
                <div style={{ color: 'rgba(255,255,255,0.7)' }}>{n.content}</div>
                <div style={{ color: 'rgba(255,255,255,0.35)', fontSize: 10.5, marginTop: 4 }}>{new Date(n.created_at).toLocaleString('en-GB')}</div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
    </OverlayPortal>
  )
}

const hubInp = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 9, border: '1.5px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.05)', color: '#fff', fontSize: 13, outline: 'none', fontFamily: 'inherit' }

function ordinalSuffix(day) {
  if (day > 3 && day < 21) return 'th'
  switch (day % 10) {
    case 1: return 'st'
    case 2: return 'nd'
    case 3: return 'rd'
    default: return 'th'
  }
}

function DateTimeInline({ primary }) {
  const [now, setNow] = React.useState(new Date())

  React.useEffect(() => {
    const tick = () => setNow(new Date())
    // Align to the next minute boundary, then tick every 60s
    const msToNextMinute = 60000 - (Date.now() % 60000)
    const timeout = setTimeout(() => {
      tick()
      const interval = setInterval(tick, 60000)
      return () => clearInterval(interval)
    }, msToNextMinute)
    return () => clearTimeout(timeout)
  }, [])

  const weekday = now.toLocaleDateString('en-GB', { weekday: 'long' })
  const month = now.toLocaleDateString('en-GB', { month: 'long' })
  const day = now.getDate()
  const year = now.getFullYear()
  const dateStr = `${weekday} ${day}${ordinalSuffix(day)} ${month} ${year}`
  const timeStr = now.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/^0/, '')

  return (
    <div style={{ textAlign: 'right', lineHeight: 1.3, whiteSpace: 'nowrap' }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text, #111)' }}>{dateStr}</div>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--org-ink)', letterSpacing: 0.2 }}>{timeStr}</div>
    </div>
  )
}

const NOTIF_ICONS = {
  safeguarding: '🛡️', sessions: '📅', registers: '📋', volunteers: '🤝', forms: '📝',
  consents: '✅', medical: '⚕️', resources: '🧰', reflections: '💭', messaging: '💬',
  security: '🔒', reports: '📊',
}

// Colour identity per category so the list scans at a glance — safeguarding
// and security read as urgent/red, everything else gets a calm, distinct hue.
const NOTIF_COLORS = {
  safeguarding: '#DC2626', security: '#DC2626', medical: '#DC2626',
  registers: '#2563EB', sessions: '#7C3AED', volunteers: '#0D9488',
  forms: '#D97706', consents: '#16A34A', resources: '#0891B2',
  reflections: '#9333EA', messaging: '#2563EB', reports: '#4B5563',
}
function notifColor(n, fallback) {
  if (n.priority === 'critical') return '#DC2626'
  return NOTIF_COLORS[n.category] || fallback
}
function notifDayLabel(iso) {
  const d = new Date(iso)
  const now = new Date()
  const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate())
  const diffDays = Math.round((startOfDay(now) - startOfDay(d)) / 86400000)
  if (diffDays <= 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  if (diffDays < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' })
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function timeAgo(iso) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000))
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60); if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`
  const d = Math.floor(h / 24); if (d < 7) return `${d}d ago`
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

// Real, unified notification centre backed by the `notifications` table —
// every category the app writes to (safeguarding, sessions, registers,
// forms, medical, resources, reflections, messaging, ...) shows up here,
// rather than two hand-picked counts that only covered safeguarding and
// reflections.
function NotificationBell({ userId, orgId, primary, onNavigate }) {
  const [open, setOpen] = React.useState(false)
  const [items, setItems] = React.useState([])
  const [filter, setFilter] = React.useState('all') // 'all' | 'unread'
  const ref = React.useRef(null)
  const isMobile = useIsMobile()

  const load = React.useCallback(async () => {
    if (!userId) return
    const { data } = await supabase.from('notifications').select('*').eq('user_id', userId)
      .order('created_at', { ascending: false }).limit(30)
    setItems(data || [])
  }, [userId])

  React.useEffect(() => {
    load()
    const id = setInterval(load, 60000) // polling, not realtime — safe on iOS WebKit
    return () => clearInterval(id)
  }, [load])

  React.useEffect(() => {
    if (!open) return
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', handler)
    const onEsc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('keydown', onEsc)
    return () => { document.removeEventListener('mousedown', handler); document.removeEventListener('keydown', onEsc) }
  }, [open])

  const unread = items.filter(n => !n.read_at)
  const total = unread.length
  const visibleItems = filter === 'unread' ? unread : items

  // Identical alerts fire more than once (two "Reflection due" rows for the
  // same session, for example). Collapse repeats within the same day into a
  // single row carrying a count, so 25 notifications don't read as 25 things.
  const groupedItems = React.useMemo(() => {
    const groups = []
    let lastLabel = null
    let seen = new Map()
    visibleItems.forEach(n => {
      const label = notifDayLabel(n.created_at)
      if (label !== lastLabel) { groups.push({ label, items: [] }); lastLabel = label; seen = new Map() }
      const key = `${n.category}|${n.title}|${n.body}`
      const hit = seen.get(key)
      if (hit) { hit.dupes.push(n); return }
      const stack = { ...n, dupes: [n] }
      seen.set(key, stack)
      groups[groups.length - 1].items.push(stack)
    })
    return groups
  }, [visibleItems])

  const openItem = async (n) => {
    // A row may stand for several identical notifications — read them all.
    const ids = (n.dupes || [n]).filter(x => !x.read_at).map(x => x.id)
    if (ids.length) {
      const now = new Date().toISOString()
      setItems(prev => prev.map(x => ids.includes(x.id) ? { ...x, read_at: now } : x))
      supabase.from('notifications').update({ read_at: now }).in('id', ids).then(() => {})
    }
    setOpen(false)
    if (n.target_url) {
      try {
        const params = new URLSearchParams(n.target_url.split('?')[1] || '')
        const tab = params.get('tab')
        const sub = params.get('sub')
        if (tab) onNavigate(tab, sub === 'requests' ? { openRegistrationRequests: true } : undefined)
      } catch {}
    }
  }

  const markAllRead = () => {
    const ids = unread.map(n => n.id)
    if (ids.length === 0) return
    const now = new Date().toISOString()
    setItems(prev => prev.map(x => x.read_at ? x : { ...x, read_at: now }))
    supabase.from('notifications').update({ read_at: now }).in('id', ids).then(() => {})
  }

  // The bell sits near the right edge of a header that now lives inside the
  // scroll container, so anchoring a near-full-width panel to it left the
  // content clipped off the left of the screen. On mobile, stop anchoring
  // altogether: a fixed bottom sheet is the native pattern here and cannot be
  // clipped by an ancestor's positioning or overflow. Desktop keeps the
  // dropdown, which has room to sit under the bell.
  const panelStyle = isMobile
    ? {
        position: 'fixed', left: 0, right: 0, bottom: 0, top: 'auto', width: 'auto',
        maxHeight: '85dvh', borderRadius: '24px 24px 0 0',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }
    : { position: 'absolute', top: '120%', right: 0, width: 372, maxHeight: 480, borderRadius: 20 }

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ position: 'relative', width: 44, height: 44, borderRadius: 12, border: `1.5px solid var(--org-a10)`, background: open ? primary + '10' : 'var(--surface)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, transition: 'all 0.2s', boxShadow: open ? `0 1px 0 rgba(255,255,255,0.7) inset, 0 4px 12px -4px var(--org-a20)` : `0 1px 0 rgba(255,255,255,0.7) inset, 0 2px 6px -3px var(--org-a10)` }}
        onMouseEnter={e => { if (!open) { e.currentTarget.style.borderColor = primary + '50'; e.currentTarget.style.boxShadow = `0 1px 0 rgba(255,255,255,0.7) inset, 0 6px 16px -6px var(--org-a20)` } }}
        onMouseLeave={e => { if (!open) { e.currentTarget.style.borderColor = primary + '22'; e.currentTarget.style.boxShadow = `0 1px 0 rgba(255,255,255,0.7) inset, 0 2px 6px -3px var(--org-a10)` } }}
        aria-label="Notifications"
      >
        🔔
        {total > 0 && (
          <span style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, background: '#DC2626', color: '#fff', fontSize: 9, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', border: '2px solid #fff' }}>
            {total > 9 ? '9+' : total}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <>
            {isMobile && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
                onClick={() => setOpen(false)}
                style={{ position: 'fixed', inset: 0, background: 'rgba(15,20,35,0.42)', zIndex: 199 }}
              />
            )}
            <motion.div
              initial={isMobile ? { y: '100%' } : { opacity: 0, y: -8, scale: 0.98 }}
              animate={isMobile ? { y: 0 } : { opacity: 1, y: 0, scale: 1 }}
              exit={isMobile ? { y: '100%' } : { opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: isMobile ? 0.26 : 0.16, ease: [0.4, 0, 0.2, 1] }}
              style={{ ...panelStyle, display: 'flex', flexDirection: 'column', background: 'var(--surface)', boxShadow: '0 1px 0 rgba(255,255,255,0.6) inset, 0 20px 50px -12px rgba(15,23,42,0.28), 0 0 0 1px rgba(15,23,42,0.06)', zIndex: 200, overflow: 'hidden' }}>

              {isMobile && (
                <div style={{ padding: '10px 0 2px', flexShrink: 0 }}>
                  <div style={{ width: 40, height: 4.5, borderRadius: 99, background: 'var(--surface3)', margin: '0 auto' }} />
                </div>
              )}

              {/* Header */}
              <div style={{ padding: isMobile ? '12px 16px 12px' : '16px 18px 12px', borderBottom: '1px solid var(--border-soft)', flexShrink: 0, background: 'linear-gradient(180deg, #FAFBFF 0%, #fff 100%)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: isMobile ? 19 : 15, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.3 }}>Notifications</span>
                    {total > 0 && (
                      <span style={{ fontSize: isMobile ? 12 : 10.5, fontWeight: 800, color: 'var(--org-ink)', background: primary + '14', borderRadius: 99, padding: isMobile ? '3px 9px' : '2px 8px' }}>{total} new</span>
                    )}
                  </div>
                  <button onClick={() => setOpen(false)} style={{ width: isMobile ? 34 : 26, height: isMobile ? 34 : 26, borderRadius: isMobile ? 11 : 8, border: 'none', background: 'var(--surface-hover)', color: 'var(--text3)', fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }} aria-label="Close"><Icon name="✕" /></button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', gap: 4, background: 'var(--surface-hover)', borderRadius: 10, padding: 3 }}>
                    {[{ key: 'all', label: 'All' }, { key: 'unread', label: `Unread${total ? ` (${total})` : ''}` }].map(f => (
                      <button key={f.key} onClick={() => setFilter(f.key)}
                        style={{ padding: isMobile ? '8px 15px' : '5px 11px', borderRadius: isMobile ? 9 : 7, border: 'none', background: filter === f.key ? 'var(--surface)' : 'transparent', color: filter === f.key ? '#0F172A' : 'var(--text3)', fontSize: isMobile ? 13 : 11, fontWeight: 700, cursor: 'pointer', boxShadow: filter === f.key ? '0 1px 3px rgba(15,23,42,0.12)' : 'none', transition: 'all 0.15s' }}>
                        {f.label}
                      </button>
                    ))}
                  </div>
                  {total > 0 && <button onClick={markAllRead} style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: isMobile ? 13.5 : 11.5, fontWeight: 700, cursor: 'pointer', padding: isMobile ? '8px 4px' : '4px 2px', whiteSpace: 'nowrap' }}>Mark all read</button>}
                </div>
              </div>

              {/* List */}
              <div style={{ overflowY: 'auto', flex: 1 }}>
                {visibleItems.length === 0 ? (
                  <div style={{ padding: '40px 20px', textAlign: 'center' }}>
                    <div style={{ width: 52, height: 52, borderRadius: 16, background: primary + '12', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, margin: '0 auto 12px' }}>{filter === 'unread' ? '🎉' : '🔔'}</div>
                    <div style={{ fontSize: isMobile ? 16 : 13, fontWeight: 700, color: 'var(--text2)' }}>{filter === 'unread' ? "You're all caught up" : 'No notifications yet'}</div>
                    <div style={{ fontSize: isMobile ? 13.5 : 11.5, color: 'var(--text-faint)', marginTop: 4 }}>{filter === 'unread' ? 'New updates will show up here.' : "We'll let you know when something needs attention."}</div>
                  </div>
                ) : (
                  <div style={{ padding: isMobile ? '4px 10px calc(18px + env(safe-area-inset-bottom))' : '4px 8px 10px' }}>
                    {groupedItems.map(group => (
                      <div key={group.label}>
                        <div style={{ fontSize: isMobile ? 11.5 : 10.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.6, padding: isMobile ? '14px 8px 7px' : '12px 8px 6px' }}>{group.label}</div>
                        {group.items.map(n => {
                          const color = notifColor(n, primary)
                          const isCritical = n.priority === 'critical'
                          const repeats = (n.dupes || []).length
                          return (
                            <button key={n.id} onClick={() => openItem(n)}
                              style={{ width: '100%', position: 'relative', display: 'flex', alignItems: 'flex-start', gap: isMobile ? 12 : 11, padding: isMobile ? '14px 12px 14px 16px' : '11px 10px 11px 14px', marginBottom: isMobile ? 6 : 2, border: 'none', background: n.read_at ? 'transparent' : color + '0A', cursor: 'pointer', textAlign: 'left', borderRadius: isMobile ? 16 : 12, transition: 'background 0.12s' }}
                              onMouseEnter={e => e.currentTarget.style.background = isCritical ? 'var(--danger-bg)' : color + '14'}
                              onMouseLeave={e => e.currentTarget.style.background = n.read_at ? 'transparent' : color + '0A'}>
                              {!n.read_at && <span style={{ position: 'absolute', left: 3, top: 12, bottom: 12, width: 3, borderRadius: 2, background: color }} />}
                              <div style={{ position: 'relative', width: isMobile ? 40 : 34, height: isMobile ? 40 : 34, borderRadius: isMobile ? 13 : 10, background: color + '18', border: `1px solid ${withAlpha(color, '2A')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: isMobile ? 18 : 15, flexShrink: 0 }}>
                                {NOTIF_ICONS[n.category] || '🔔'}
                                {repeats > 1 && (
                                  <span style={{ position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 99, background: color, color: '#fff', fontSize: 10.5, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', border: '2px solid #fff' }}>{repeats}</span>
                                )}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                                  <div style={{ fontSize: isMobile ? 15 : 12.5, fontWeight: n.read_at ? 600 : 800, color: 'var(--text)', lineHeight: 1.3 }}>{n.title}</div>
                                  <div style={{ fontSize: isMobile ? 11.5 : 10, color: '#A1A9B8', fontWeight: 600, flexShrink: 0 }}>{timeAgo(n.created_at)}</div>
                                </div>
                                <div style={{ fontSize: isMobile ? 13.5 : 11.5, color: 'var(--text3)', marginTop: 3, lineHeight: 1.42, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.body}</div>
                                {repeats > 1 && (
                                  <div style={{ fontSize: isMobile ? 12 : 10.5, color: color, fontWeight: 700, marginTop: 4 }}>{repeats} times</div>
                                )}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}

export default function Hub({ org, session, setTab, onNavigate, userProfile, onAvatarClick }) {
  // Home was the one module page still hardcoding "Young People" / "Sessions",
  // so a sports club saw Players everywhere else and Young People here.
  const terms = useTerms()
  const trialNow = useTrialClock(org)
  // Folded into the existing Needs Attention list rather than given a card of
  // its own -- a second attention area on the same screen is how people learn
  // to ignore both.
  const hrAttention = useHrAttention(org?.id, userProfile?.role)
  const [hubUserName, setHubUserName] = React.useState(() => session?.user?.email?.split('@')[0] || 'there')
  const [search, setSearch] = React.useState('')
  const [searchResults, setSearchResults] = React.useState(null)
  const [showMobileSearch, setShowMobileSearch] = React.useState(false)
  const [expandedEndedIds, setExpandedEndedIds] = React.useState(() => new Set())
  const toggleEndedExpanded = (id) => setExpandedEndedIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })
  const [showConcernForm, setShowConcernForm] = React.useState(false)
  // Which delivery session a concern was raised from, so one opened off a live
  // session card arrives with that session already attached.
  const [concernSession, setConcernSession] = React.useState(null)
  const raiseConcern = React.useCallback((linked = null) => {
    setConcernSession(linked)
    setShowConcernForm(true)
  }, [])
  // null, or which way of adding a young person is open: 'choose' first, then
  // 'form', 'link' or 'handover' (see AddPersonChooser).
  const [addPersonWay, setAddPersonWay] = React.useState(null)
  const [showReflectionsModal, setShowReflectionsModal] = React.useState(false)

  const getGreeting = () => {
    const h = new Date().getHours()
    if (h < 12) return 'Good morning'
    if (h < 17) return 'Good afternoon'
    return 'Good evening'
  }

  React.useEffect(() => {
    if (!session?.user?.id) return
    import('../../lib/supabase').then(({ supabase }) => {
      supabase.from('user_profiles').select('full_name').eq('id', session.user.id).single()
        .then(({ data }) => { if (data?.full_name) setHubUserName(data.full_name) })
    })
  }, [session?.user?.id])

  const orgId = org?.id;
  const primary = org?.primary_color || "#1B9AAA";
  const secondary = org?.secondary_color || "#0EA5E9";
  const { levels: accessLevels } = useModuleAccess();
  const moduleLevel = makeModuleLevel(org, accessLevels);
  const hasModule = (key) => moduleLevel(key) !== 'none';
  // Anyone on the team can report a worry, whether or not they may read the
  // safeguarding file: it only needs the organisation to have Safeguarding.
  const canRaiseConcern = makeHasModule(org)('safeguarding');
  const canEdit = (key) => moduleLevel(key) === 'edit';
  const orgName = org?.name || "LaunchSession";
  // The same colours, logo and type as the banners on Registers and Sessions,
  // so Home reads as the organisation's rather than LaunchSession's.
  const brand = orgBrand(org);
  // Today's session cards, in a deep shade of the same colour. They used the
  // sidebar's near-black, which made them read as LaunchSession's own.
  const brandCardBg = `linear-gradient(160deg, ${darken(brand.base, .38)} 0%, ${darken(brand.base, .64)} 100%)`;

  const [sessions, setSessions] = useState([]);
  const [projects, setProjects] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [concerns, setConcerns] = useState([]);
  const [children, setChildren] = useState([]);
  const [, setVolunteersCount] = useState(0);
  const [weather, setWeather] = useState(null);
  const [weatherError, setWeatherError] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);

  useEffect(() => {
    const city = org?.city
    setWeather(null)
    setWeatherError(!city)
    if (!city) return
    const controller = new AbortController()
    const options = { signal: controller.signal }
    const round = value => Number.isFinite(value) ? Math.round(value) : null
    const interval = 30 * 60 * 1000
    let loc, lastFetch = 0, pending = false
    async function loadWeather() {
      if (!loc) {
        const search = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`, options)
        if (!search.ok) return
        loc = (await search.json())?.results?.[0]
        if (controller.signal.aborted) return
        if (!loc) { setWeatherError(true); return }
      }
      const params = new URLSearchParams({
        latitude: loc.latitude, longitude: loc.longitude, timezone: 'auto', forecast_days: 5,
        current: 'temperature_2m,weather_code,wind_speed_10m,is_day',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
        wind_speed_unit: 'kmh',
      })
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, options)
      const { current, daily } = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok || !current) { setWeather(null); return }
      setWeatherError(false)
      setWeather({
        city: loc.name, temp: round(current.temperature_2m), code: current.weather_code,
        night: current.is_day === 0, wind: current.wind_speed_10m,
        days: (daily?.time || []).map((iso, i) => ({
          iso, code: daily.weather_code?.[i],
          high: round(daily.temperature_2m_max?.[i]), low: round(daily.temperature_2m_min?.[i]),
          rain: daily.precipitation_probability_max?.[i], wind: daily.wind_speed_10m_max?.[i],
        })),
      })
    }
    const refresh = () => {
      if (document.hidden || pending || Date.now() - lastFetch < interval) return
      pending = true
      lastFetch = Date.now()
      // A network failure does not mean the town needs setting up again.
      loadWeather().catch(() => {
        if (!controller.signal.aborted) setWeather(null)
      }).finally(() => { pending = false })
    }
    refresh()
    // A dashboard left open through sunset or midnight needs a new sky and dates.
    const timer = setInterval(refresh, 60 * 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [org?.city]);
  const [reflections, setReflections] = useState([]);
  const [checkedOutCount, setCheckedOutCount] = useState(0);
  const [pendingRegistrations, setPendingRegistrations] = useState(0);
  // Volunteers asking to help at a session, and their names for the one-liner.
  const [helpRequests, setHelpRequests] = useState([]);
  const [volunteerNames, setVolunteerNames] = useState({});
  const [medicalReviews, setMedicalReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const isMobile = useIsMobile();
  const { isDesktop } = useBreakpoint();
  // The open register stays open until its × is pressed. Clicking outside it
  // no longer closes it, and it is remembered for this browser tab, so
  // leaving Home, a refresh or Home reloading brings it back as it was.
  const openRegisterKey = `ls_open_register_${orgId}`;
  const [openLiveSessionId, setOpenLiveSessionIdState] = useState(() => {
    try { return orgId ? sessionStorage.getItem(openRegisterKey) : null } catch (e) { return null }
  });
  const [paperRequestId, setPaperRequestId] = useState(null);
  const setOpenLiveSessionId = useCallback((id, paper = false) => {
    setPaperRequestId(paper ? id : null);
    setOpenLiveSessionIdState(id);
    try {
      if (id) sessionStorage.setItem(openRegisterKey, id);
      else sessionStorage.removeItem(openRegisterKey);
    } catch (e) { /* private mode: it just isn't remembered */ }
  }, [openRegisterKey]);
  const [kioskRequestSessionId, setKioskRequestSessionId] = useState(null);
  const [infoModalSession, setInfoModalSession] = useState(null);

  const handleInfoAddExisting = async (sessionId, child) => {
    if (!orgId) return;
    const already = attendance.some(a => a.session_id === sessionId && a.child_id === child.id);
    if (already) return;
    await supabase.from('attendance').insert({ org_id: orgId, session_id: sessionId, child_id: child.id, status: 'expected' });
    loadHub();
  };

  const handleInfoCreateWalkIn = async (sessionId, form) => {
    if (!orgId) return;
    const { data } = await supabase.from('children').insert({
      org_id: orgId, first_name: form.first_name.trim(), last_name: form.last_name.trim() || '',
      emergency_contact_name: form.emergency_contact_name || null, emergency_contact_phone: form.emergency_contact_phone || null,
      is_walk_in: true, profile_incomplete: true, active: true,
    }).select().single();
    if (data) await handleInfoAddExisting(sessionId, data);
  };

  // ── Soft push-notification prompt (never auto-triggers the real browser
  // permission popup — only shown once per device until dismissed or acted on) ──
  const pushDismissKey = 'ls_push_prompt_dismissed'
  const [showPushPrompt, setShowPushPrompt] = useState(() => {
    try {
      return isPushSupported() && getNotificationPermission() === 'default' && localStorage.getItem(pushDismissKey) !== 'true'
    } catch (e) { return false }
  })
  const [pushEnabling, setPushEnabling] = useState(false)
  const dismissPushPrompt = () => {
    try { localStorage.setItem(pushDismissKey, 'true') } catch (e) {}
    setShowPushPrompt(false)
  }
  const handleEnablePush = async () => {
    setPushEnabling(true)
    await subscribeToPush(org?.id, session?.user?.id)
    setPushEnabling(false)
    dismissPushPrompt()
  }

  // Local calendar date (NOT toISOString, which converts to UTC and can roll
  // the date back during the early hours of BST — e.g. 00:19 local on 8 Jul
  // becomes 23:19 UTC on 7 Jul, silently hiding today's live sessions).
  const toLocalDateStr = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d)
  const today = toLocalDateStr(new Date());

  const openAccidentBook = () => go('safeguarding', { subTab: 'injuries' })

  function go(tab, payload) {
    if (typeof onNavigate === "function") onNavigate(tab, payload);
    else if (typeof setTab === "function") setTab(tab);
  }

  // Active project for the Hub card: a non-archived project whose date range
  // covers today, paired with its day count and today's session. All derived
  // from sessions/projects already in state -- no extra round trips.
  const activeProject = React.useMemo(() => {
    // Local date, not UTC -- see SessionPlanner note.
    const today = toLocalDateStr(new Date())
    const proj = (projects || []).find(p => p.start_date <= today && p.end_date >= today)
    if (!proj) return null
    const days = (sessions || []).filter(s => s.project_id === proj.id)
    if (days.length === 0) return null
    const sorted = [...days].sort((a, b) => `${a.session_date}`.localeCompare(`${b.session_date}`))
    const completed = sorted.filter(d => d.closed_at || d.session_date < today).length
    const todaysDay = sorted.find(d => d.session_date === today)
    const dayNumber = todaysDay
      ? sorted.findIndex(d => d.id === todaysDay.id) + 1
      : Math.min(completed + 1, sorted.length)
    return { project: proj, total: sorted.length, completed, dayNumber, todaysDay }
  }, [projects, sessions])

  const loadHub = React.useCallback(async () => {
    if (!orgId) return;
    const [
      { data: sessionData },
      { data: attendanceData },
      { data: concernData },
      { data: childData },
      { data: reflectionData },
      { data: volunteerData },
      { data: checkoutData },
      { data: medicalReviewData },
      { data: projectData },
      { data: pendingRegData },
      { data: helpRequestData },
      { data: volunteerProfileData },
    ] = await Promise.all([
      supabase.from("sessions").select("*").eq("org_id", orgId).order("session_date", { ascending: true }).order("start_time", { ascending: true }),
      supabase.from("attendance").select("*").eq("org_id", orgId),
      // Open, and not already handed over to a case. Safeguarding stopped
      // counting escalated concerns as open work; Home did not, so the same
      // concern read as "1 open concern" here and nothing there. A concern
      // with a case behind it is being worked in the case.
      supabase.from("cause_for_concern").select("*").eq("org_id", orgId).eq("status", "open").is("escalated_to_case_id", null),
      supabase.from("children").select("*").eq("org_id", orgId).eq("active", true).order("first_name", { ascending: true }),
      supabase.from("session_reflections").select("*").eq("org_id", orgId),
      supabase.from("volunteers").select("id").eq("org_id", orgId),
      supabase.from("resource_checkouts").select("id").eq("org_id", orgId).in("status", ["checked_out", "overdue"]),
      supabase.from("medical_alert_reviews").select("*").eq("org_id", orgId),
      supabase.from("projects").select("id, name, start_date, end_date, status").eq("org_id", orgId).not("status", "in", '("archived","cancelled","completed")'),
      supabase.from("child_registration_requests").select("id").eq("org_id", orgId).eq("status", "pending"),
      supabase.from("session_volunteer_requests").select("id, session_id, user_id, created_at").eq("org_id", orgId).eq("status", "requested"),
      supabase.from("user_profiles").select("id, full_name, preferred_name").eq("org_id", orgId).eq("role", "volunteer"),
    ]);
    // Large organisations can hit the API row cap before today's registers.
    // Complete just the visible rosters so a paper sheet never starts from
    // an arbitrary slice of older attendance.
    let homeAttendance = attendanceData || []
    if (homeAttendance.length >= 1000) {
      const day = todayInLondon()
      const ids = (sessionData || []).filter(s => s.session_date === day && !s.cancelled_at).map(s => s.id)
      if (ids.length) {
        const current = []
        for (let start = 0; ; start += 1000) {
          const { data, error } = await supabase.from('attendance').select('*').eq('org_id', orgId)
            .in('session_id', ids).order('id').range(start, start + 999)
          if (error || !data) break
          current.push(...data)
          if (data.length < 1000) {
            homeAttendance = [...homeAttendance.filter(a => !ids.includes(a.session_id)), ...current]
            break
          }
        }
      }
    }
    setSessions(sessionData || []);
    setProjects(projectData || []);
    setAttendance(homeAttendance);
    setConcerns(concernData || []);
    setChildren(childData || []);
    setReflections(reflectionData || []);
    setVolunteersCount(volunteerData?.length || 0);
    setCheckedOutCount(checkoutData?.length || 0);
    setPendingRegistrations(pendingRegData?.length || 0);
    setHelpRequests(helpRequestData || []);
    setVolunteerNames(Object.fromEntries((volunteerProfileData || []).map(p => [p.id, (p.preferred_name || '').trim() || p.full_name])));
    setMedicalReviews(medicalReviewData || []);
  }, [orgId]);

  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    setLoading(true);
    loadHub().finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [orgId, loadHub]);

  // Live updates: Realtime on desktop/Android, polling fallback on iOS (WebKit crash risk).
  // Every change asks for a reload; useCoalescedReload runs at most one at a
  // time and at most one every 10 seconds, so a register being taken (one
  // attendance change per tick) costs one reload, not one per tick.
  const requestHubReload = useCoalescedReload(loadHub, 10000);
  const live = { filter: orgId ? `org_id=eq.${orgId}` : undefined, enabled: !!orgId, pollInterval: 15000 };
  useRealtimeTable("attendance", requestHubReload, live);
  useRealtimeTable("sessions", requestHubReload, live);
  useRealtimeTable("cause_for_concern", requestHubReload, live);
  useRealtimeTable("children", requestHubReload, live);
  useRealtimeTable("medical_alert_reviews", requestHubReload, live);
  useRealtimeTable("organisations", requestHubReload, { ...live, filter: orgId ? `id=eq.${orgId}` : undefined });
  useRealtimeTable("session_reflections", requestHubReload, live);
  useRealtimeTable("volunteers", requestHubReload, live);

  // ── SEARCH ──────────────────────────────────────────────────
  React.useEffect(() => {
    if (!search.trim()) { setSearchResults(null); return }
    const q = search.toLowerCase()
    const timer = setTimeout(() => {
      const matchedChildren = children.filter(c =>
        `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) || c.group_name?.toLowerCase().includes(q)
      ).slice(0, 4)
      const matchedSessions = sessions.filter(s =>
        s.title?.toLowerCase().includes(q) || s.location?.toLowerCase().includes(q)
      ).slice(0, 4)
      setSearchResults({ children: matchedChildren, sessions: matchedSessions })
    }, 250)
    return () => clearTimeout(timer)
  }, [search, children, sessions])

  const todaySessions = useMemo(() => {
    const now = new Date()
    const in24h = new Date(now.getTime() + 24 * 60 * 60 * 1000)
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const yesterdayStr = toLocalDateStr(yesterday)
    return sessions.filter(s => {
      if (!s.session_date || s.cancelled_at) return false
      // Today's sessions — stay visible all day, even after they've ended, until midnight
      if (s.session_date === today) return true
      // Include yesterday's sessions only if genuinely still ongoing right now
      // (e.g. an overnight residential that hasn't reached its end time yet) —
      // NOT just "ended less than 24h ago", which would keep any finished
      // session pinned as the hero card for most of the next day.
      if (s.session_date === yesterdayStr && s.end_time) {
        const endDateTime = sessionEndsAt(s)
        return endDateTime > now
      }
      // Include tomorrow's sessions starting within next 24h
      const startDateTime = new Date(`${s.session_date}T${s.start_time || '00:00'}`)
      return startDateTime <= in24h && startDateTime >= now
    }).sort((a, b) => (a.start_time || '').localeCompare(b.start_time || ''))
  }, [sessions, today]);
  const upcomingSessions = useMemo(() => {
    const now = new Date()
    const sevenDaysOut = new Date(now)
    sevenDaysOut.setDate(sevenDaysOut.getDate() + 7)
    const sevenDaysStr = toLocalDateStr(sevenDaysOut)

    return sessions
      .filter(s => {
        if (!s.session_date) return false
        if (s.closed_at) return false // closed sessions live in the Ended sessions area instead
        if (s.session_date === today) {
          // Keep today's sessions visible all day, even after they've ended —
          // the hero badge below distinguishes Live Now / Not Started / Ended.
          return true
        }
        return s.session_date > today && s.session_date <= sevenDaysStr
      })
      .sort((a, b) => (a.session_date + (a.start_time || '')).localeCompare(b.session_date + (b.start_time || '')))
  }, [sessions, today]);
  const completedWithoutReflection = useMemo(() => {
    const now = new Date();
    return sessions.filter(s => {
      const end = new Date(`${s.session_date}T${s.end_time || "23:59"}`);
      return !s.cancelled_at && s.reflection_required !== false && (s.closed_at || end < now) && !reflections.some(r => r.session_id === s.id);
    }).sort((a, b) => new Date(b.session_date) - new Date(a.session_date));
  }, [sessions, reflections]);

  const cardNow = useNow(todaySessions.length > 0, 30000)
  const todaySessionIds = useMemo(() => new Set(todaySessions.map(s => s.id)), [todaySessions]);
  // A remembered register whose session has since closed, or is no longer
  // on today's list, is forgotten rather than reopening later.
  useEffect(() => {
    if (loading || !openLiveSessionId) return;
    const still = todaySessions.find(s => s.id === openLiveSessionId);
    if (!still || still.closed_at) setOpenLiveSessionId(null);
  }, [loading, openLiveSessionId, todaySessions, setOpenLiveSessionId]);
  const todayAttendance = useMemo(() => attendance.filter(a => todaySessionIds.has(a.session_id)), [attendance, todaySessionIds]);
  // Cumulative attendance for the day — anyone who has arrived, whether or not they've
  // since signed out — so this matches the "signed in + signed out" total shown on each
  // session's live register, rather than only counting who's currently on site.
  const medicalReviewByChild = useMemo(() => {
    const map = {}
    medicalReviews.forEach(r => {
      const existing = map[r.child_id]
      if (!existing || new Date(r.reviewed_at) > new Date(existing.reviewed_at)) map[r.child_id] = r
    })
    return map
  }, [medicalReviews]);
  const MEDICAL_REVIEW_INTERVAL_DAYS = 180; // re-confirm medical info roughly every 6 months
  const medicalAlertsNeedingReview = useMemo(() => {
    const cutoff = Date.now() - MEDICAL_REVIEW_INTERVAL_DAYS * 24 * 60 * 60 * 1000
    return children.filter(c => {
      const flagged = c.allergies || c.medical_notes || c.has_medication || c.has_asthma || c.has_epipen || c.has_diabetes
      if (!flagged) return false
      const review = medicalReviewByChild[c.id]
      if (!review) return true
      return new Date(review.reviewed_at).getTime() < cutoff
    }).length
  }, [children, medicalReviewByChild]);
  // Attendance for the month, as present out of the places somebody actually
  // marked. This read signedIn / children.length -- today's sign-ins over the
  // whole register -- under a heading saying "this month", which showed 22%
  // against a real figure of 83%: an organisation with 54 on the roll and 12 in
  // today could not score above 22% however well the session went.
  //
  // Present over present-plus-absent is the definition Reports uses. An
  // unmarked place is not an absence, so it is excluded rather than counted
  // against the rate.
  const monthAttendance = useMemo(
    () => calcMonthAttendance(sessions, attendance, today), [sessions, attendance, today]);
  const attendanceRate = monthAttendance.rate;

  // Distinct people who turned up at least once this month. The panel says
  // "this month", so the headcount should mean something monthly -- the size of
  // the register does not change because a month passed.
  const reachedThisMonth = useMemo(
    () => calcReachedThisMonth(sessions, attendance, today), [sessions, attendance, today]);
  const strictlyTodaySessions = useMemo(() => todaySessions.filter(s => s.session_date === today), [todaySessions, today]);
  const todayHasLiveSession = useMemo(() => {
    const now = new Date()
    return todaySessions.some(s => {
      const startDateTime = s.start_time ? new Date(`${s.session_date}T${s.start_time}`) : null
      const endDateTime = s.end_time ? new Date(`${s.session_date}T${s.end_time}`) : null
      const hasEnded = !!endDateTime && endDateTime < now
      return (!startDateTime || startDateTime <= now) && !hasEnded
    })
  }, [todaySessions]);
  const liveHeroSession = todaySessions[0];
  // From trial_expires_at, like every other trial countdown. This used to
  // count a 7-day trial from created_at and was gated on status === 'trial',
  // a value organisations never have, so it never showed.
  const trialDaysLeft = trialDaysRemaining(org, trialNow);
  const showTrialDays = trialDaysLeft !== null && trialDaysLeft > 0;

  // ── Home hero helpers ──────────────────────────────────────────────────
  // Attendance grades itself rather than taking a brand tint, matching the
  // rule Reports already applies. A missing figure stays neutral: "no
  // registers yet" must not render as a crisis.
  const attendanceTone = React.useMemo(() => {
    // No marked places means no rate, which is different from a rate of zero.
    if (attendanceRate == null) return { bg: 'var(--surface-hover)', fg: 'var(--text3)' }
    if (attendanceRate >= 75) return { bg: 'var(--ok-bg)', fg: 'var(--ok-text)' }
    if (attendanceRate >= 50) return { bg: 'var(--warn-bg)', fg: 'var(--warn-text)' }
    return { bg: 'var(--danger-bg)', fg: 'var(--danger-text)' }
  }, [attendanceRate])
  // Mobile-first: full-width, 44px-tall touch targets that lay out in a grid.
  // These used to be an inline-flex row with flexShrink:0, which pushed the
  // primary "Open live register" CTA off the right edge of a 390px screen.
  const heroGlassBtn = {
    border: 'none', borderRadius: 13,
    padding: isMobile ? '0 12px' : '11px 16px',
    minHeight: 44,
    fontSize: isMobile ? 12.5 : 13, fontWeight: 700,
    cursor: 'pointer', whiteSpace: 'nowrap', background: 'rgba(255,255,255,0.12)', color: '#fff',
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    gap: isMobile ? 5 : 7, width: isMobile ? '100%' : 'auto', minWidth: 0,
    transition: 'background 180ms ease, transform 180ms ease',
  }

  // One plain sentence about the day, instead of three separate status pills
  // that each said a fraction of it.
  const heroSummary = useMemo(() => {
    const n = strictlyTodaySessions.length
    if (n === 0) {
      const next = upcomingSessions.find(s => s.session_date > today)
      return next
        ? `No ${terms.sessions} today. Next up: ${next.title} on ${formatDate(next.session_date)}.`
        : `No ${terms.sessions} today, and nothing booked yet. A good moment to plan one.`
    }
    const expected = new Set(todayAttendance.map(a => a.child_id).filter(Boolean)).size
    const bits = [`${n} ${n > 1 ? terms.sessions : terms.session} today`]
    if (expected > 0) bits.push(`${expected} ${expected > 1 ? terms.people : terms.person} expected`)
    if (concerns.length > 0) bits.push(`${concerns.length} open concern${concerns.length > 1 ? 's' : ''}`)
    return bits.join(' · ') + '.'
  }, [strictlyTodaySessions, upcomingSessions, today, todayAttendance, concerns, terms.session, terms.sessions, terms.person, terms.people])

  // Sessions actually delivered this calendar month — "sessions run" is a more
  // honest headline than "sessions planned", which counted future ones too.
  const sessionsRunThisMonth = useMemo(() => {
    const monthStart = `${today.slice(0, 7)}-01`
    return sessions.filter(s => !s.cancelled_at && s.session_date >= monthStart && s.session_date <= today && (s.closed_at || s.session_date < today)).length
  }, [sessions, today]);

  // Shortcuts the hero is not already showing. The hero carries the
  // register button when something is on today, "Plan a session" when
  // nothing is, and the concern / injury chips whenever nothing is live, so
  // repeating them here put the same button on screen twice.
  const quickJumpActions = (() => {
    const heroHasRegister = todaySessions.length > 0 && hasModule('registers')
    const heroHasPlan = todaySessions.length === 0 && canEdit('planner')
    const heroHasReports = !todayHasLiveSession
    const list = []
    if (hasModule('registers') && !heroHasRegister) list.push({ key: 'register', icon: 'registers', hue: '#0F766E', label: 'Registers', onClick: () => go('registers') })
    if (canEdit('planner') && !heroHasPlan) list.push({ key: 'session', icon: 'add', hue: '#2563EB', label: `New ${terms.session}`, onClick: () => go('planner', { autoOpenWizard: true }) })
    if (canEdit('people')) list.push({ key: 'child', icon: 'addChild', hue: '#7C3AED', label: `Add ${terms.person}`, onClick: () => setAddPersonWay('choose') })
    // Weather took Risk assessments' place: risk has its own side-bar link,
    // and the forecast is what people check before heading out.
    // Hidden only when no town is set and this person can't set one.
    if (!weatherError || ['owner', 'admin'].includes(userProfile?.role)) list.push({ key: 'weather', icon: 'weather', orbitIcon: 'weather', hue: '#0284C7', label: 'Weather', onClick: () => setWeatherOpen(true) })
    if (canEdit('messaging')) list.push({ key: 'message', icon: 'messaging', hue: '#0369A1', label: 'Send a message', onClick: () => go('messaging') })
    if (canEdit('forms')) list.push({ key: 'forms', icon: 'forms', hue: '#B45309', label: 'Send a form', onClick: () => go('forms') })
    if (hasModule('planner') || hasModule('calendar')) list.push({ key: 'calendar', icon: 'calendar', orbitIcon: 'calendar', hue: '#4338CA', label: 'Calendar', onClick: () => go('calendar') })
    if (canRaiseConcern && !heroHasReports) list.push({ key: 'concern', icon: '🚨', label: 'Report a concern', tone: 'alert', onClick: () => raiseConcern(null) })
    // The accident book lives in the Safeguarding Hub, three clicks from Home.
    // Asked for on the spot by an inspector or a parent, it should be one.
    if (hasModule('safeguarding')) list.push({ key: 'accident_book', icon: '🩹', hue: '#C2410C', label: 'Accident book', onClick: openAccidentBook })
    return list
  })();

  const getLiveSessionStats = (item) => {
    const records = attendance.filter(a => a.session_id === item.id);
    const si = records.filter(a => a.status === "signed_in").length;
    const absent = records.filter(a => a.status === "absent").length;
    const so = records.filter(a => a.status === "signed_out").length;
    const expected = records.filter(a => isExpectedStatus(a.status)).length;
    const total = records.length;
    return { signedIn: si, absent, signedOut: so, expected, percent: total > 0 ? Math.round((si / total) * 100) : 0 };
  };

  // Staff/volunteer names per session, for the compact live-session launcher cards' avatar stack
  const [sessionStaffList, setSessionStaffList] = useState({});
  const todaySessionIdsKey = useMemo(() => todaySessions.map(s => s.id).sort().join(','), [todaySessions]);
  const loadSessionStaff = useCallback(async (ids) => {
    if (!ids || ids.length === 0) { setSessionStaffList({}); return; }
    const { data } = await supabase.from('session_staff').select('session_id, user_id, volunteer_id').in('session_id', ids);
    const rows = data || [];
    const personIds = Array.from(new Set(rows.map(r => r.user_id || r.volunteer_id).filter(Boolean)));
    let names = {};
    if (personIds.length > 0) {
      const { data: profiles } = await supabase.from('user_profiles').select('id, full_name').in('id', personIds);
      (profiles || []).forEach(p => { names[p.id] = p.full_name; });
    }
    const list = {};
    rows.forEach(row => {
      const pid = row.user_id || row.volunteer_id;
      if (!pid) return;
      if (!list[row.session_id]) list[row.session_id] = [];
      list[row.session_id].push({ id: pid, name: names[pid] || 'Staff', type: row.volunteer_id ? 'volunteer' : 'staff' });
    });
    setSessionStaffList(list);
  }, []);
  useEffect(() => {
    loadSessionStaff(todaySessionIdsKey ? todaySessionIdsKey.split(',') : []);
  }, [todaySessionIdsKey, loadSessionStaff]);

  const [addVolunteersSessionId, setAddVolunteersSessionId] = useState(null);
  // Volunteers are added on the Volunteers page, with this session's picker
  // already open. Without that page (module off, or no access to it) the
  // picker opens here as before, so nobody loses the way to add them.
  const addVolunteers = (s) => {
    if (typeof onNavigate === 'function' && canEdit('volunteers')) onNavigate('volunteers', { addToSessionId: s.id })
    else setAddVolunteersSessionId(s.id)
  };

  // Search, the week list, closed cards and "Review register" open the same
  // register as today's session cards, through the dashboard (RegisterSheet).
  // They used to open a different full register as an overlay, or a
  // read-only summary. The overlay stays only for a Home without navigation.
  const [liveRegisterSessionId, setLiveRegisterSessionId] = useState(null)
  const openRegisterForSession = (sessionId) => {
    if (typeof onNavigate === 'function') onNavigate('registers', { sessionId })
    else setLiveRegisterSessionId(sessionId)
  };

  const [closingSession, setClosingSession] = useState(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [loggedRefresh, setLoggedRefresh] = useState(0)
  const [todaySessionsView, setTodaySessionsView] = useState('active')
  const [attendanceBreakdownSession, setAttendanceBreakdownSession] = useState(null)
  const [timeBreakdownSession, setTimeBreakdownSession] = useState(null)
  // Home's widgets, worked out from what is already loaded above. Hooks, so
  // they stay above the early return below.
  const widgetWeek = useMemo(() => weekStrip(sessions, today), [sessions, today]);
  const widgetBirthdays = useMemo(() => hasModule('people') ? birthdaysSoon(children, today) : [], [children, today]); // eslint-disable-line react-hooks/exhaustive-deps
  const widgetComingUp = useMemo(() => comingUp(today), [today]);
  // Post session review: recent finished sessions, and how many questionnaires
  // went out and came back for each. Counts are read for those sessions only.
  const [reviewCounts, setReviewCounts] = useState({ asked: {}, replies: {} });
  const [reportSession, setReportSession] = useState(null);
  const [quickReviewFor, setQuickReviewFor] = useState(null);
  // Reflecting from the review card opens the same modal the planner opens,
  // in place, with the session's open follow-up actions and the org's team
  // for owners. The planner's own route still works for every other entry
  // point, and the modal's draft is shared, so a half-written reflection
  // carries across either way in.
  const [reflectSession, setReflectSession] = useState(null);
  const [reflectActions, setReflectActions] = useState([]);
  const [reflectTeam, setReflectTeam] = useState([]);
  const openReflect = useCallback((s) => {
    if (!s) return
    const full = sessions.find(x => x.id === (s.id || s)) || s
    setReflectSession(full)
    if (!orgId) return
    Promise.all([
      supabase.from('session_follow_up_actions').select('*').eq('org_id', orgId).eq('session_id', full.id).order('due_date'),
      supabase.from('user_profiles').select('id, full_name').eq('org_id', orgId).order('full_name'),
    ]).then(([a, t]) => {
      setReflectActions(a.data || [])
      setReflectTeam(t.data || [])
    }).catch(() => {})
  }, [orgId, sessions]);
  const reviewBase = useMemo(() => postSessionReviewItems(sessions, { reflections, today, limit: 50 }), [sessions, reflections, today]);
  const reviewIds = reviewBase.map(i => i.session.id).join(',');
  useEffect(() => {
    if (!orgId || !reviewIds || !hasModule('forms')) return undefined;
    let cancelled = false;
    const ids = reviewIds.split(',');
    Promise.all([
      supabase.from('session_forms').select('session_id').eq('org_id', orgId).in('session_id', ids),
      supabase.from('form_submissions').select('session_id').eq('org_id', orgId).in('session_id', ids),
    ]).then(([asked, replies]) => {
      if (!cancelled) setReviewCounts({ asked: countBySession(asked.data), replies: countBySession(replies.data) });
    }).catch(() => {});
    return () => { cancelled = true };
  }, [orgId, reviewIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const reviewItems = useMemo(() => postSessionReviewItems(sessions, { reflections, today, ...reviewCounts }), [sessions, reflections, today, reviewCounts]);
  const widgetArrivals = useMemo(() => hasModule('registers') ? weeklyArrivals(attendance, sessions, today) : [], [attendance, sessions, today]); // eslint-disable-line react-hooks/exhaustive-deps
  // Quick actions follow the day: registers that ended but were never
  // closed, sessions with nobody on them, the oldest reflection still due.
  // An ended session counts as still open until its register is closed
  // (closed_at set), the same rule the Today's sessions list uses.
  const openRegisters = useMemo(() => todaySessions.filter(s => {
    if (s.closed_at || s.cancelled_at) return false
    const end = sessionEndsAt(s)
    return !!end && end <= cardNow
  }), [todaySessions, cardNow])
  const signedInBySession = useMemo(() => {
    const map = {}
    openRegisters.forEach(s => { map[s.id] = getLiveSessionStats(s).signedIn })
    return map
  }, [openRegisters, attendance]) // eslint-disable-line react-hooks/exhaustive-deps
  const signedInStill = useMemo(() => Object.values(signedInBySession).reduce((n, v) => n + v, 0), [signedInBySession])
  const oldestReflection = (reviewItems.find(i => i.reflectionDue) || {}).session || null
  const reflectionsDue = reviewItems.filter(i => i.reflectionDue).length
  // A concern or injury defaults to the session that needs attention first:
  // an open register, else the first of today's sessions, else unattached.
  const defaultReportSession = openRegisters[0] || todaySessions[0] || null
  const canCloseRegisters = canEdit('registers') && ['admin', 'owner', 'staff'].includes(userProfile?.role)
  // After assigning staff from the quick actions, reload the staff lists so
  // the Team-on count and the session cards update without a full reload.
  const reloadSessionStaff = () => loadSessionStaff(todaySessionIdsKey ? todaySessionIdsKey.split(',') : [])
  const railQuickActions = (
    (canCloseRegisters && todaySessions.some(s => !s.closed_at)) ||
    (canEdit('planner') && todaySessions.some(s => !s.closed_at)) ||
    (canEdit('planner') && reviewItems.length > 0) ||
    canRaiseConcern ||
    ['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role) ||
    canEdit('people')
  );

  // The attention items are worked out here rather than inside the JSX so
  // the mobile shortcuts bar can badge its Attention chip from the same
  // list the section renders: one source, so the two cannot disagree.
  const attentionItems = (() => {
      // Plain words, how urgent it is, and the one next step for each.
      const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
      const items = []
      if (hasModule('safeguarding') && concerns.length > 0) {
        items.push({
          key: 'safeguarding', icon: '🛡️', urgency: 'urgent', snoozable: false,
          title: `${plural(concerns.length, 'safeguarding concern', 'safeguarding concerns')} to review`,
          detail: 'Open and waiting for next steps. These need someone today.',
          action: 'Review now', onAction: () => go('safeguarding'),
        })
      }
      if (canEdit('people') && ['owner', 'admin'].includes(userProfile?.role) && pendingRegistrations > 0) {
        items.push({
          key: 'registrations', icon: '🧒', urgency: 'soon',
          title: `${plural(pendingRegistrations, 'new registration', 'new registrations')} to approve`,
          detail: 'Sent in by parents, who are waiting to hear back.',
          action: 'Review', onAction: () => go('children', { openRegistrationRequests: true }),
        })
      }
      if (canEdit('planner') && completedWithoutReflection.length > 0) {
        const n = completedWithoutReflection.length
        const newest = completedWithoutReflection[0]
        const oldest = completedWithoutReflection[n - 1]
        const days = oldest ? Math.floor((Date.now() - new Date(oldest.session_date).getTime()) / 86400000) : 0
        items.push({
          key: 'reflections', icon: 'edit', urgency: days > 14 ? 'soon' : 'later',
          title: `${plural(n, 'reflection', 'reflections')} to write`,
          // The most recent first: it is the one people still remember.
          detail: n === 1
            ? `For "${newest.title || terms.Session}" on ${formatDate(newest.session_date)}. A few lines while it's fresh.`
            : `Start with the latest, "${newest.title || terms.Session}" on ${formatDate(newest.session_date)}, while it's fresh.${days > 0 ? ` The oldest is ${days} day${days === 1 ? '' : 's'} old.` : ''}`,
          action: 'Write this one', onAction: () => go('planner', { reflectSessionId: newest.id }),
          secondary: n > 1 ? { label: 'See all', onClick: () => setShowReflectionsModal(true) } : null,
        })
      }
      // Asked from the volunteer app; they wait until someone says yes or no.
      const asking = canEdit('volunteers') ? openRequests(helpRequests, Object.fromEntries(sessions.map(s => [s.id, s])), today) : []
      if (asking.length > 0) {
        items.push({
          key: 'volunteer_requests', icon: '🙋', urgency: requestUrgency(asking, today),
          title: requestHeadline(asking, volunteerNames),
          detail: requestDetail(asking),
          action: 'Review', onAction: () => go('volunteers'),
        })
      }
      if (hasModule('medical_alerts') && medicalAlertsNeedingReview > 0) {
        items.push({
          key: 'medical', icon: '💊', urgency: 'soon',
          title: `${plural(medicalAlertsNeedingReview, 'medical record', 'medical records')} to check`,
          detail: 'Not confirmed in the last six months. A quick check keeps the register safe.',
          action: 'Check them', onAction: () => go('medical_alerts'),
        })
      }
      if (hasModule('resource_booking') && checkedOutCount > 0) {
        items.push({
          key: 'resources', icon: '📦', urgency: 'later',
          title: `${plural(checkedOutCount, 'item', 'items')} still signed out`,
          detail: 'Kit or equipment that has not been marked as returned.',
          action: "See what's out", onAction: () => go('resource_booking'),
        })
      }
      if (hrAttention.show) {
        items.push({
          key: 'hr', icon: 'hr', urgency: hrAttention.urgent > 0 ? 'soon' : 'later',
          title: plural(hrAttention.count, 'HR task', 'HR tasks'),
          detail: hrAttention.urgent > 0
            ? `${hrAttention.urgent} overdue. Compliance checks, supervisions or case actions.`
            : 'Compliance checks, supervisions and case actions.',
          action: 'Open HR', onAction: () => go('hr'),
        })
      }
    return items
  })()

  const dayOverview = todayOverview(sessions, attendance, sessionStaffList, today);
  // Today's numbers for the side rail: the same four counts the hero used
  // to show as frosted pills. Hidden when they would all read 0.
  const railNumbers = [
    { key: 'today', icon: 'calendar', value: dayOverview.sessions, label: `${terms.Sessions} today`, onClick: () => go('calendar') },
    hasModule('registers') && { key: 'expected', icon: 'children', value: dayOverview.people, label: `${terms.People} booked`, onClick: () => go('registers') },
    hasModule('registers') && { key: 'arrived', icon: 'check', value: dayOverview.arrived, label: 'Arrived', onClick: () => go('registers') },
    { key: 'staff', icon: 'team', value: dayOverview.staff, label: 'Team on', onClick: () => go('planner') },
  ].filter(Boolean).filter(n => n.value);

  // Mobile Home navigation. The chip list is derived from the same
  // conditions that gate each section's rendering below, so a chip never
  // points at a section that is not on the page. Hooks sit above the
  // loading return with the rest.
  const homeScrollRef = useRef(null)
  const shortcutsBarRef = useRef(null)
  const scrollRafRef = useRef(0)
  const [activeSection, setActiveSection] = useState(null)
  const [barPinned, setBarPinned] = useState(false)
  const [showTopPill, setShowTopPill] = useState(false)
  const reducedMotion = usePrefersReducedMotion()
  const showReviewSection = reviewItems.length > 0 && (hasModule('forms') || hasModule('planner'))
  const showRail = railNumbers.length > 0 || railQuickActions
  const homeSections = [
    { id: 'home-attention', label: 'Attention', badge: attentionItems.length },
    todaySessions.length > 0 && { id: 'home-today', label: 'Today' },
    showReviewSection && { id: 'home-review', label: 'Review', badge: reflectionsDue },
    showRail && { id: 'home-quick', label: 'Quick actions' },
    { id: 'home-coming', label: 'Coming up' },
    { id: 'home-explore', label: 'Explore' },
  ].filter(Boolean)
  const homeSectionIds = homeSections.map(s => s.id).join(',')
  // Scroll-spy: the section crossing the band just below the stuck bar
  // owns the lit chip. The band sits in the upper-middle of the scroll
  // region so a section counts as current once its heading is properly
  // on screen, not the moment its top edge peeks in.
  useEffect(() => {
    if (!isMobile || loading || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => { if (e.isIntersecting) setActiveSection(e.target.id) })
    }, { root: homeScrollRef.current || null, rootMargin: '-30% 0px -55% 0px', threshold: 0 })
    homeSectionIds.split(',').forEach(id => {
      const el = document.getElementById(id)
      if (el) io.observe(el)
    })
    return () => io.disconnect()
  }, [isMobile, loading, homeSectionIds])
  useEffect(() => () => { if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current) }, [])
  const handleHomeScroll = () => {
    if (scrollRafRef.current) return
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = 0
      const scroller = homeScrollRef.current
      if (!scroller) return
      setShowTopPill(scroller.scrollTop > 600)
      const bar = shortcutsBarRef.current
      if (bar) setBarPinned(bar.getBoundingClientRect().top <= scroller.getBoundingClientRect().top + 1)
    })
  }
  const jumpToSection = (id) => {
    const el = document.getElementById(id)
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })
    }
    setActiveSection(id)
  }
  const scrollHomeToTop = () => {
    const scroller = homeScrollRef.current
    if (scroller && typeof scroller.scrollTo === 'function') {
      scroller.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' })
    }
  }

  if (loading) return <div style={styles.page}><div style={styles.loading}>Loading...</div></div>;

  const pad = isMobile ? 16 : 22;
  // Staggered entrance for Home's sections, top to bottom. On mobile the
  // scroll-reveal wrappers own the entrance instead: a section far down
  // the page should arrive when it is reached, not play unseen on load.
  const rise = (n) => isMobile ? {} : ({ className: 'ls-rise', style: { animationDelay: `${80 + n * 70}ms` } });
  // Small-caps label for the reorganised Home sections (Today's sessions,
  // Coming up, Explore).
  const sectionLabel = { fontSize: 11, fontWeight: 850, letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--text3)', margin: '2px 2px 12px' };

  return (
    <div style={styles.page}>
      <style>{hubHomeKeyframes}</style>

      {/* Single scroll region for the whole page — the header used to sit
          outside it as a fixed flex sibling, so it stayed pinned while the
          content moved under it. It now scrolls away with everything else,
          which gives the hero the full height on a laptop screen. */}
      <div ref={homeScrollRef} onScroll={isMobile ? handleHomeScroll : undefined} style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden' }}>

      {/* ── HEADER ── */}
      <header style={{ background: `linear-gradient(120deg, var(--org-a10) 0%, ${withAlpha(secondary, '10')} 55%, var(--surface, #fff) 100%)`, borderBottom: `2px solid var(--org-a10)`, padding: `0 ${pad}px`, flexShrink: 0, position: 'relative', overflow: 'visible', boxShadow: `0 1px 0 rgba(255,255,255,0.7) inset, 0 12px 28px -20px var(--org-a35)` }}>

        {/* Brand stripe: primary, secondary and accent, edge to edge */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 4, background: brand.stripe }} />

        {/* Ambient brand glow */}
        <div style={{ position: 'absolute', top: -40, right: '15%', width: 260, height: 140, borderRadius: '50%', background: `radial-gradient(circle, ${withAlpha(secondary, '14')}, transparent 70%)`, pointerEvents: 'none' }} />

        {/* Top bar */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: isMobile ? '12px 0 10px' : '18px 0 14px', borderBottom: `1px solid var(--org-a10)`, position: 'relative' }}>

          {/* Org identity */}
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 10 : 14, flexShrink: isMobile ? 1 : 0, minWidth: 0, padding: '4px 0' }}>
            {/* At the logo's own proportions. The 48px square tile shrank a
                wordmark to a smudge, which is most organisations' logo. */}
            <OrgLogo org={org} height={isMobile ? 40 : 54} maxWidth={isMobile ? 96 : 210} />
            {!isMobile ? (
              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text, #111)', lineHeight: 1.25, fontFamily: 'var(--font-display, sans-serif)', whiteSpace: 'nowrap' }}>{orgName}</div>
                {org?.slogan && (
                  <div style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--text3, #6b7280)', fontStyle: 'italic', lineHeight: 1.3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 230 }}>
                    "{org.slogan}"
                  </div>
                )}
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#fff', background: brand.ink, borderRadius: 5, padding: '3px 9px', boxShadow: `0 2px 8px var(--org-a20)` }}>{planLabel(org?.plan)}</span>
                  {showTrialDays && (
                    <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: '0.04em', color: trialDaysLeft <= 3 ? '#DC2626' : 'var(--warn-text)', background: trialDaysLeft <= 3 ? 'var(--danger-bg)' : 'var(--warn-bg)', borderRadius: 5, padding: '3px 8px', border: `1px solid ${trialDaysLeft <= 3 ? 'var(--danger-border)' : 'var(--warn-border)'}` }}>
                      ⭐ {trialDaysLeft}d left
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text, #111)', lineHeight: 1.25, fontFamily: 'var(--font-display, sans-serif)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 120 }}>{orgName}</div>
                {/* Only something worth reading: a live session or the trial
                    countdown. "Online" said nothing and cost the name space. */}
                {(showTrialDays || todayHasLiveSession) && <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, fontSize: 10.5, fontWeight: 700, color: todayHasLiveSession ? '#DC2626' : '#16A34A' }}>
                  <span aria-hidden="true" style={{ fontSize: 7 }}>●</span>
                  {todayHasLiveSession
                    ? 'Live now'
                    : <span style={{ color: trialDaysLeft <= 3 ? '#DC2626' : 'var(--text3, #6b7280)' }}>Trial · {trialDaysLeft}d left</span>}
                </div>}
              </div>
            )}
          </div>

          {/* Search — centred in header */}
          {!isMobile && (
            <div style={{ flex: 1, minWidth: 0, display: 'flex', justifyContent: 'center' }}>
              <div style={{ width: '100%', maxWidth: 440, position: 'relative' }}>
                <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--org-ink)', fontSize: 14, opacity: 0.75, pointerEvents: 'none' }}><Icon name="🔍" /></span>
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onKeyDown={e => e.key === 'Escape' && setSearch('')}
                  placeholder="Search young people, sessions..."
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 14px 10px 37px', borderRadius: 12, border: `1.5px solid var(--org-a10)`, background: 'var(--surface)', fontSize: 13, color: 'var(--text, #111)', outline: 'none', fontFamily: 'inherit', transition: 'all 0.2s', boxShadow: `0 1px 0 rgba(255,255,255,0.8) inset, 0 2px 8px -4px var(--org-a10)` }}
                  onFocus={e => { e.target.style.borderColor = primary; e.target.style.boxShadow = `0 0 0 3px var(--org-a10), 0 2px 10px -4px var(--org-a20)` }}
                  onBlur={e => { e.target.style.borderColor = primary + '22'; e.target.style.boxShadow = `0 1px 0 rgba(255,255,255,0.8) inset, 0 2px 8px -4px var(--org-a10)` }}
                />
                {searchResults && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--surface)', border: '1.5px solid var(--border)', borderRadius: 14, boxShadow: '0 16px 40px -8px rgba(0,0,0,0.18)', zIndex: 100, marginTop: 6, overflow: 'hidden' }}>
                  {searchResults.children.length === 0 && searchResults.sessions.length === 0 ? (
                    <div style={{ padding: '14px 16px', fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>No results for "{search}"</div>
                  ) : (
                    <>
                      {searchResults.children.length > 0 && (
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.8, padding: '10px 14px 4px' }}>Young People</div>
                          {searchResults.children.map(c => (
                            <button key={c.id} onClick={() => { go('registers'); setSearch('') }} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}
                              onMouseEnter={e => e.currentTarget.style.background = primary + '08'} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                              <div style={{ width: 30, height: 30, borderRadius: 8, background: primary + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 900, color: 'var(--org-ink)', flexShrink: 0 }}>{c.first_name[0]}</div>
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>{c.first_name} {c.last_name}</div>
                                {c.group_name && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{c.group_name}</div>}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                      {searchResults.sessions.length > 0 && (
                        <div>
                          <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.8, padding: '10px 14px 4px' }}>Sessions</div>
                          {searchResults.sessions.map(s => (
                            <button key={s.id} onClick={() => { openRegisterForSession(s.id); setSearch('') }} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}
                              onMouseEnter={e => e.currentTarget.style.background = primary + '08'} onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                              <div style={{ width: 30, height: 30, borderRadius: 8, background: primary + '15', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}><Icon name="📅" /></div>
                              <div>
                                <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>{s.title}</div>
                                <div style={{ fontSize: 11, color: 'var(--text3)' }}>{formatDate(s.session_date)} · {s.start_time ? s.start_time.slice(0, 5) : 'No time'}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  <div style={{ padding: '8px 14px', borderTop: `1px solid var(--org-a10)` }}>
                    <button onClick={() => setSearch('')} style={{ fontSize: 11, color: 'var(--org-ink)', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600 }}>Press Esc to close</button>
                  </div>
                </div>
              )}
              </div>
            </div>
          )}

          {/* Right: notifications + avatar + date */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginLeft: 'auto', flexShrink: 0 }}>
            {isMobile && (
              <button
                onClick={() => setShowMobileSearch(v => !v)}
                aria-label={showMobileSearch ? 'Close search' : 'Search'}
                style={{ width: 44, height: 44, borderRadius: 12, border: `1.5px solid ${primary}${showMobileSearch ? '55' : '22'}`, background: showMobileSearch ? 'var(--org-a05)' : 'var(--surface)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, cursor: 'pointer', flexShrink: 0, color: 'var(--org-ink)', boxShadow: `0 1px 0 rgba(255,255,255,0.7) inset`, position: 'relative', overflow: 'hidden', transition: 'background 0.2s, border-color 0.2s' }}>
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={showMobileSearch ? 'close' : 'search'}
                    initial={{ opacity: 0, rotate: -45, scale: 0.6 }}
                    animate={{ opacity: 1, rotate: 0, scale: 1 }}
                    exit={{ opacity: 0, rotate: 45, scale: 0.6 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    style={{ display: 'flex' }}>
                    {showMobileSearch ? '✕' : '🔍'}
                  </motion.span>
                </AnimatePresence>
              </button>
            )}
            <NotificationBell
              userId={session?.user?.id}
              orgId={orgId}
              primary={primary}
              onNavigate={go}
            />
            {!isMobile && <DateTimeInline primary={primary} />}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', padding: '5px 10px 5px 5px', borderRadius: 12, border: `1.5px solid var(--org-a10)`, background: 'var(--surface)', transition: 'all 0.2s', boxShadow: `0 1px 0 rgba(255,255,255,0.7) inset, 0 2px 6px -3px var(--org-a10)` }}
              onClick={onAvatarClick}
              // A div, so it needs to say what it is: it is the only way to
              // the profile and Sign out, and screen readers could not find it.
              role="button" tabIndex={0} aria-label="Your profile, settings and sign out"
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onAvatarClick && onAvatarClick() } }}
              onMouseEnter={e => { e.currentTarget.style.borderColor = primary + '50'; e.currentTarget.style.boxShadow = `0 1px 0 rgba(255,255,255,0.7) inset, 0 6px 16px -6px var(--org-a20)` }}
              onMouseLeave={e => { e.currentTarget.style.borderColor = primary + '22'; e.currentTarget.style.boxShadow = `0 1px 0 rgba(255,255,255,0.7) inset, 0 2px 6px -3px var(--org-a10)` }}>
              <div style={{ width: 30, height: 30, borderRadius: '50%', background: `linear-gradient(135deg, ${primary}, ${secondary})`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: '#fff', overflow: 'hidden', flexShrink: 0, boxShadow: `0 1px 0 rgba(255,255,255,0.35) inset, 0 3px 10px -2px var(--org-a35)` }}>
                {userProfile?.photo_url ? <SignedImg bucket="staff-photos" src={userProfile.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : hubUserName[0]?.toUpperCase() || '?'}
              </div>
              {!isMobile && (
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text, #111)', fontFamily: 'var(--font-display, sans-serif)', lineHeight: 1.2 }}>{hubUserName.split(' ')[0]}</div>
                  {userProfile?.role && (
                    <div style={{ fontSize: 9, fontWeight: 700, color: 'var(--org-ink)', lineHeight: 1.2, textTransform: 'capitalize' }}>{userProfile.role}</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile search — toggled open by the magnifying-glass button */}
        <AnimatePresence initial={false}>
          {isMobile && showMobileSearch && (
            <motion.div
              key="mobile-search-panel"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ height: { duration: 0.32, ease: [0.16, 1, 0.3, 1] }, opacity: { duration: 0.22 } }}
              style={{ overflow: 'hidden' }}
            >
              <div style={{ padding: '10px 0 2px', position: 'relative' }}>
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
                  style={{ position: 'relative' }}
                >
                  <span style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: 'var(--org-ink)', fontSize: 14, opacity: 0.75, pointerEvents: 'none' }}><Icon name="🔍" /></span>
                  <input
                    autoFocus
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onKeyDown={e => e.key === 'Escape' && (setSearch(''), setShowMobileSearch(false))}
                    placeholder="Search young people, sessions..."
                    style={{ width: '100%', boxSizing: 'border-box', padding: '10px 14px 10px 37px', borderRadius: 12, border: `1.5px solid var(--org-a20)`, background: 'var(--surface)', fontSize: 14, color: 'var(--text, #111)', outline: 'none', fontFamily: 'inherit', boxShadow: `0 1px 0 rgba(255,255,255,0.8) inset, 0 2px 8px -4px var(--org-a10)`, transition: 'box-shadow 0.2s, border-color 0.2s' }}
                    onFocus={e => { e.target.style.borderColor = primary; e.target.style.boxShadow = `0 0 0 3px var(--org-a10), 0 2px 10px -4px var(--org-a20)` }}
                    onBlur={e => { e.target.style.borderColor = primary + '30'; e.target.style.boxShadow = `0 1px 0 rgba(255,255,255,0.8) inset, 0 2px 8px -4px var(--org-a10)` }}
                  />
                </motion.div>
                <AnimatePresence>
                  {searchResults && (
                    <motion.div
                      key="mobile-search-results"
                      initial={{ opacity: 0, y: -8, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.97 }}
                      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                      style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: 'var(--surface)', border: '1.5px solid var(--border)', borderRadius: 14, boxShadow: '0 16px 40px -8px rgba(0,0,0,0.18)', zIndex: 100, marginTop: 6, overflow: 'hidden', transformOrigin: 'top center' }}
                    >
                      {searchResults.children.length === 0 && searchResults.sessions.length === 0 ? (
                        <div style={{ padding: '14px 16px', fontSize: 13, color: 'var(--text3)', textAlign: 'center' }}>No results for "{search}"</div>
                      ) : (
                        <>
                          {searchResults.children.length > 0 && (
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.8, padding: '10px 14px 4px' }}>Young People</div>
                              {searchResults.children.map(c => (
                                <button key={c.id} onClick={() => { go('registers'); setSearch(''); setShowMobileSearch(false) }} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}>
                                  <div style={{ width: 30, height: 30, borderRadius: 8, background: primary + '20', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 900, color: 'var(--org-ink)', flexShrink: 0 }}>{c.first_name[0]}</div>
                                  <div>
                                    <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>{c.first_name} {c.last_name}</div>
                                    {c.group_name && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{c.group_name}</div>}
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                          {searchResults.sessions.length > 0 && (
                            <div>
                              <div style={{ fontSize: 10, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.8, padding: '10px 14px 4px' }}>Sessions</div>
                              {searchResults.sessions.map(s => (
                                <button key={s.id} onClick={() => { openRegisterForSession(s.id); setSearch(''); setShowMobileSearch(false) }} style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left' }}>
                                  <div style={{ width: 30, height: 30, borderRadius: 8, background: primary + '15', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}><Icon name="📅" /></div>
                                  <div>
                                    <div style={{ fontSize: 13, fontWeight: 700, color: '#111' }}>{s.title}</div>
                                    <div style={{ fontSize: 11, color: 'var(--text3)' }}>{formatDate(s.session_date)} · {s.start_time ? s.start_time.slice(0, 5) : 'No time'}</div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* ── DAY HERO — greeting, primary actions and the day spine in one dark
            block. Replaces the old greeting row plus the "N sessions today" and
            "Next session" tiles, which all pointed at the same session. ── */}
        <div className="ls-rise" style={{
          // One hue, the organisation's own. This used to run from the
          // primary into a darkened secondary, which for a violet and sage
          // brand ended in a muddy olive corner.
          background: brand.hero,
          borderRadius: 'var(--radius-lg)', padding: isMobile ? '16px' : '20px 24px',
          color: '#fff', position: 'relative', overflow: 'hidden', margin: '10px 0 4px',
          boxShadow: `0 1px 0 rgba(255,255,255,0.14) inset, 0 18px 40px -24px ${withAlpha(brand.primary, 'CC')}`,
        }}>
          {/* A soft bloom, and the secondary and accent colours as fine rings,
              as on the Registers and Sessions banners. */}
          <div aria-hidden="true" style={{ position: 'absolute', top: -70, right: -40, width: 260, height: 260, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,255,255,0.16), transparent 70%)', pointerEvents: 'none' }} />
          <div aria-hidden="true" style={{ position: 'absolute', width: 300, height: 300, right: isMobile ? -170 : -60, top: -170, borderRadius: '50%', border: `2px solid ${withAlpha(brand.secondary, 'A6')}`, pointerEvents: 'none' }} />
          <div aria-hidden="true" style={{ position: 'absolute', width: 260, height: 260, right: isMobile ? -160 : 300, bottom: -205, borderRadius: '50%', border: `2px solid ${withAlpha(brand.accent, 'B3')}`, pointerEvents: 'none' }} />

          <div style={{
            display: 'flex', alignItems: isMobile ? 'stretch' : 'flex-start',
            justifyContent: 'space-between', flexDirection: isMobile ? 'column' : 'row',
            gap: isMobile ? 14 : 18, flexWrap: 'wrap', position: 'relative', zIndex: 2,
          }}>
            <div style={{ minWidth: 0, width: isMobile ? '100%' : 'auto' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span aria-hidden="true" style={{ width: 22, height: 3, borderRadius: 3, background: brand.accent, flexShrink: 0 }} />
                <span style={{ fontSize: isMobile ? 10.5 : 11.5, fontWeight: 800, letterSpacing: 1.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.88)', overflowWrap: 'anywhere' }}>{orgName}</span>
              </div>
              <h1 style={{ margin: 0, fontSize: isMobile ? 21 : 30, fontWeight: 900, lineHeight: 1.12, fontFamily: 'var(--font-display, sans-serif)', letterSpacing: '-0.4px', color: '#fff' }}>
                {getGreeting()}, {hubUserName.split(' ')[0]} <OrbitIcon name={isChristmasSeason() ? 'christmas' : 'waving'} size={isMobile ? 34 : 46} float style={{ verticalAlign: 'middle', marginLeft: 4 }} fallback={<Orbit mood="happy" size={isMobile ? 30 : 42} bob style={{ verticalAlign: 'middle', marginLeft: 4 }} />} />
              </h1>
              <p style={{ margin: '7px 0 0', fontSize: isMobile ? 12 : 13, color: 'rgba(255,255,255,0.9)', lineHeight: 1.6 }}>{heroSummary}</p>
              {/* The organisation's own welcome message, set in Branding. It
                  was collected there and displayed nowhere, so the field
                  looked like it worked and did not. Sits under the day
                  summary rather than replacing it: the summary is operational
                  and this is the organisation's voice. */}
              {org?.welcome_message && (
                <p style={{
                  margin: '10px 0 0', fontSize: isMobile ? 12.5 : 13.5, lineHeight: 1.5,
                  color: 'rgba(255,255,255,0.86)', fontWeight: 500,
                  borderLeft: '2px solid rgba(255,255,255,0.28)', paddingLeft: 10,
                  maxWidth: 520,
                }}>{org.welcome_message}</p>
              )}
            </div>

            {/* On phones this is a 2-column grid with the register CTA spanning
                the full width underneath, so nothing gets clipped and the most
                important action is the widest tap target on the screen. */}
            <div style={{
              display: isMobile ? 'grid' : 'flex',
              gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : undefined,
              width: isMobile ? '100%' : 'auto',
              gap: isMobile ? 8 : 9, flexWrap: 'wrap', flexShrink: 0,
            }}>
              {/* Invite child / Invite volunteer removed. Both are occasional
                  admin jobs that already live on their own screens, and sitting
                  them beside the register competed with the one thing this
                  header exists to get you to. */}
              {todaySessions.length === 0 && canEdit('planner') && <button onClick={() => go('planner', { autoOpenWizard: true })} style={{ ...heroGlassBtn, background: 'var(--surface)', color: 'var(--org-ink)', gridColumn: '1 / -1' }}>Plan a {terms.session} →</button>}
              {todaySessions.length > 0 && hasModule('registers') && (
                <button onClick={() => go('registers')} style={{
                  ...heroGlassBtn, background: 'var(--surface)', color: 'var(--org-ink)', fontWeight: 800,
                  ...(isMobile ? { gridColumn: '1 / -1' } : null),
                }}>
                  {todayHasLiveSession ? 'Open live register →' : "Open today's register →"}
                </button>
              )}
            </div>
          </div>

          {/* The ribbon earns its place when there are several things to fit
              into the day. With one, the session card below already says
              when, where and who, so the ribbon only repeated it. */}
          {strictlyTodaySessions.length > 1 && <div style={{ position: 'relative', zIndex: 2 }}>
            <DaySpine
              sessions={strictlyTodaySessions}
              statsFor={getLiveSessionStats}
              primary={primary}
              secondary={secondary}
              isMobile={isMobile}
              todayStr={today}
              onOpenSession={(s) => hasModule('registers') ? openRegisterForSession(s.id) : setInfoModalSession(s)}
            />
          </div>}
        </div>
      </header>

      {/* Mobile only: jump chips for the sections below, sticking to the
          top of the scroll region once reached. Desktop keeps its side
          rail in view and needs no bar. */}
      {isMobile && <MobileShortcutsBar ref={shortcutsBarRef} sections={homeSections} activeId={activeSection} pinned={barPinned} onJump={jumpToSection} pad={pad} />}

      {/* This week sits directly under the intro: the week at a glance is the
          first thing after the day summary, before anything that needs doing. */}
      <Reveal enabled={isMobile}>
      <div {...rise(1)} style={{ ...rise(1).style, padding: `${pad}px ${pad}px 0` }}>
        <WeekStrip days={widgetWeek} terms={terms} isMobile={isMobile} onPick={date => go('calendar', { date })} />
      </div>
      </Reveal>

      {/* Shortcuts sit right under the week: the everyday ways in, before
          anything that needs doing. On a wide screen the tiles use the same
          seven columns as the days above, so the two cards line up. */}
      {quickJumpActions.length > 0 && <Reveal enabled={isMobile}>
      <div {...rise(1)} style={{ ...rise(1).style, padding: `${isMobile ? 12 : 16}px ${pad}px 0` }}>
        <Panel title="Shortcuts"><QuickJump isMobile={isMobile} primary={primary} actions={quickJumpActions} columns={isMobile ? null : 7} row={isMobile} /></Panel>
      </div>
      </Reveal>}

      {showPushPrompt && (
        <div style={{ padding: `${pad}px ${pad}px 0` }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
            background: `linear-gradient(135deg, var(--org-a05), ${withAlpha(secondary, '0A')})`, border: `1.5px solid var(--org-a20)`,
            borderRadius: 18, padding: '14px 18px',
          }}>
            <span style={{ fontSize: 24, flexShrink: 0 }}><Icon name="🔔" /></span>
            <div style={{ flex: 1, minWidth: 200 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text, #111)' }}>Enable notifications</div>
              <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 1 }}>Stay updated when something important needs your attention — sessions, registers, messages and urgent alerts.</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              <button onClick={dismissPushPrompt} style={{ padding: '9px 14px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Not now</button>
              <button onClick={handleEnablePush} disabled={pushEnabling} style={{ padding: '9px 16px', borderRadius: 10, border: 'none', background: primary, color: '#fff', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                {pushEnabling ? 'Enabling…' : 'Enable notifications'}
              </button>
            </div>
          </div>
        </div>
      )}
      <GettingStarted org={org} userRole={userProfile?.role} onNavigate={go} pad={pad} />
      {/* Sections rise in one after another (rise(n) staggers them), so the
          page settles top-down instead of everything appearing at once. On
          mobile each section instead reveals as it scrolls into view.
          Reduced-motion users get it all immediately; see hubHomeKeyframes.
          On a wide screen the rail (today's numbers and quick actions) sits
          beside the three sections that need the day's attention; below
          1024px everything stacks in the same order, rail after the review. */}
      <section aria-label="Daily command centre" style={{ display: 'grid', gridTemplateColumns: isDesktop ? 'minmax(0,1fr) 330px' : 'minmax(0,1fr)', alignItems: 'start', gap: 18, padding: pad, paddingBottom: 100 }}>
        <Reveal enabled={isMobile}>
        <div id="home-attention" {...rise(0)} style={{ ...rise(0).style, minWidth: 0, ...(isMobile ? { scrollMarginTop: 80 } : null), ...(isDesktop ? { gridColumn: 1, gridRow: 1 } : null) }}>
          <AttentionList items={attentionItems} today={today} isMobile={isMobile} storageKey={`ls_attention_hidden_${orgId}_${session?.user?.id || 'me'}`} />
        </div>
        </Reveal>
        {/* Today's sessions, in time order: the live cards and any register
            still open from earlier in the day. */}
        <Reveal enabled={isMobile}>
        <div id="home-today" {...rise(1)} style={{ ...rise(1).style, minWidth: 0, ...(isMobile ? { scrollMarginTop: 80 } : null), ...(isDesktop ? { gridColumn: 1, gridRow: 2 } : null) }}>
      {liveHeroSession ? (
        (() => {
          const getSessionMeta = (s) => {
            const now = cardNow
            const startDT = s.start_time ? londonInstant(s.session_date, s.start_time) : null
            const endDT = sessionEndsAt(s)
            // A session is "ended" if it's actually been closed (register closed_at set),
            // not just because the scheduled end time has passed — a manually-closed
            // session should show as Ended everywhere, even if it's still within its
            // scheduled window. This keeps Home in sync with the session detail panel,
            // which already treats closed_at as the source of truth.
            const hasEnded = !!s.closed_at || (!!endDT && endDT <= now)
            const isLiveNow = !hasEnded && (!startDT || startDT <= now)
            return { startDT, endDT, hasEnded, isLiveNow }
          }

          const todayList = todaySessions.slice(0, 20)
          const liveGroup = todayList.filter(s => getSessionMeta(s).isLiveNow)
          const currentGroup = todayList.filter(s => { const m = getSessionMeta(s); return !m.isLiveNow && !m.hasEnded })
          // Truly closed (closed_at set) sessions get their own "Closed today" tab,
          // separate from overrun-but-still-open ones, which stay in the active flow
          // since they still need attention (see the Close register prompt above).
          const overrunGroup = todayList.filter(s => { const m = getSessionMeta(s); return m.hasEnded && !s.closed_at })
          const closedGroup = todayList.filter(s => !!s.closed_at)

          const renderCard = (s) => {
            const { startDT, endDT, hasEnded, isLiveNow } = getSessionMeta(s)
            const isClosed = !!s.closed_at
            // A session that has overrun its scheduled end time but hasn't been
            // manually closed yet is NOT "Closed" — it should keep reading as
            // still-open/overrun so staff know the register is still live and
            // editable until they close it themselves.
            const statusLabel = isClosed ? 'Closed' : hasEnded ? 'Overrun' : isLiveNow ? 'Live now' : 'Upcoming'
            const statusColour = isClosed ? 'var(--text-faint)' : hasEnded ? '#F87171' : isLiveNow ? '#DC2626' : '#FBBF24'
            const cardStatus = hasEnded ? 'ended' : isLiveNow ? 'live' : 'upcoming'
            // isClosed (closed_at actually set) is distinct from hasEnded (which
            // also covers "scheduled end time passed but register still open").
            // The time ring needs that distinction: a genuinely closed session
            // gets the static checkmark, while a merely overrun-but-open one
            // keeps counting (now past zero, in red) since it still needs
            // action rather than being "done".
            const countdownKind = cardStatus === 'upcoming' ? 'start' : 'end'
            const countdownTarget = isClosed ? null : (countdownKind === 'start' ? startDT : endDT)
            // Fixed reference window each ring fraction is measured against, so it
            // reflects real elapsed progress rather than resetting to "full" on
            // every mount: session length while live/overrun, time from creation
            // to start while upcoming.
            const createdDT = s.created_at ? new Date(s.created_at) : null
            const timeRingTotalSeconds = countdownKind === 'end' && startDT && endDT
              ? Math.max(1, Math.floor((endDT.getTime() - startDT.getTime()) / 1000))
              : countdownKind === 'start' && startDT && createdDT
              ? Math.max(1, Math.floor((startDT.getTime() - createdDT.getTime()) / 1000))
              : null
            // A merely-overrun (not yet closed) session should still invite staff
            // to open the register and keep signing children in/out, not just
            // "view a summary" as if it were done.
            // Upcoming sessions open the register too: it takes arrivals before the start.
            const ctaLabel = !isClosed ? 'Open register' : 'View summary'

            const panel = (
              <LiveSessionPanel
                key={s.id}
                sessions={[s]}
                childList={children}
                attendance={attendance}
                primary={primary}
                secondary={secondary}
                orgId={org?.id}
                org={org}
                authUserId={session?.user?.id}
                userRole={userProfile?.role}
                reflections={reflections}
                onOpenRegister={openRegisterForSession}
                onNavigate={go}
                getLiveSessionStats={getLiveSessionStats}
                onViewDetails={(sess) => setInfoModalSession(sess)}
                onClosed={() => setOpenLiveSessionId(null)}
                initiallyPaper={paperRequestId === s.id}
                onPaperSaved={(saved, updated, added) => {
                  if (added.length) setChildren(prev => [...prev, ...added])
                  const changed = new Set(saved.map(a => a.id))
                  setAttendance(prev => [...prev.filter(a => !changed.has(a.id)), ...saved])
                  if (updated) setSessions(prev => prev.map(item => item.id === s.id ? { ...item, ...updated } : item))
                }}
                onRegisterClosed={saved => setSessions(prev => prev.map(item => item.id === saved.id ? saved : item))}
                autoStartKiosk={kioskRequestSessionId === s.id}
                onAutoKioskHandled={() => setKioskRequestSessionId(null)}
              />
            )

            const stats = getLiveSessionStats(s)
            const attendeeTotal = stats.signedIn + stats.absent + stats.signedOut + stats.expected
            const attendedCount = stats.signedIn + stats.signedOut
            const staffList = sessionStaffList[s.id] || []
            const staffOnly = staffList.filter(p => p.type !== 'volunteer')
            const volunteerList = staffList.filter(p => p.type === 'volunteer')
            const visibleStaff = staffOnly.slice(0, 2)
            const extraStaff = staffOnly.length - visibleStaff.length

            return (
              <React.Fragment key={s.id}>
                <style>{`
                  @keyframes lsPing1{0%{transform:scale(1);opacity:.6}100%{transform:scale(2.6);opacity:0}}
                  @keyframes lsPing2{0%{transform:scale(1);opacity:.5}100%{transform:scale(2.6);opacity:0}}
                  @keyframes lsBrandFade{0%,100%{opacity:0}50%{opacity:1}}
                  @keyframes lsOrbDrift{0%{transform:translate(0,0) scale(1)}50%{transform:translate(-10px,8px) scale(1.08)}100%{transform:translate(0,0) scale(1)}}
                  @keyframes lsArrowNudge{0%,100%{transform:translateX(0)}50%{transform:translateX(3px)}}
                  .ls-livecard:hover .ls-card-arrow{animation:lsArrowNudge .7s ease-in-out infinite}
                  .ls-livecard-title:focus-visible{outline:2px solid rgba(255,255,255,0.7);outline-offset:3px;border-radius:6px}
                `}</style>
                {/* Clickable for a mouse or a thumb, but not a button itself: it
                    holds buttons of its own, and a button inside a button is
                    announced as one control by a screen reader. The title is
                    the keyboard's way in. */}
                {hasEnded && !isClosed && !expandedEndedIds.has(s.id) ? (
                  <OverrunRow session={s} stats={stats} staffCount={staffList.length} end={endDT}
                    onOpen={() => setOpenLiveSessionId(s.id)}
                    onPaper={canEdit('registers') ? () => setOpenLiveSessionId(s.id, true) : undefined}
                    onReview={canEdit('registers') && ['admin', 'owner', 'staff'].includes(userProfile?.role) ? () => setClosingSession(s) : undefined}
                    onExpand={() => toggleEndedExpanded(s.id)} />
                ) : <motion.div
                  onClick={() => (isClosed ? openRegisterForSession(s.id) : setOpenLiveSessionId(s.id))}
                  className="ls-livecard"
                  initial={{ opacity: 0, y: 18, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ duration: 0.45, ease: [0.22, 0.9, 0.3, 1] }}
                  style={{
                    textAlign: 'left', width: '100%', boxSizing: 'border-box', cursor: 'pointer', border: 'none',
                    borderRadius: 20, padding: 0, position: 'relative', overflow: 'hidden',
                    background: brandCardBg,
                    boxShadow: `0 1px 0 rgba(255,255,255,0.07) inset, 0 16px 34px -14px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.06)`,
                  }}>
                  <div style={{ height: 3, width: '100%', position: 'relative', overflow: 'hidden', background: primary }}>
                    <div style={{ position: 'absolute', inset: 0, background: secondary, opacity: 0, animation: 'lsBrandFade 6s ease-in-out infinite' }} />
                  </div>
                  <div style={{ position: 'absolute', top: -40, right: -30, width: 140, height: 140, borderRadius: '50%', background: `radial-gradient(circle, ${withAlpha(secondary, '26')} 0%, transparent 70%)`, pointerEvents: 'none', animation: 'lsOrbDrift 7s ease-in-out infinite' }} />

                  <div style={{ padding: '16px 18px', position: 'relative' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 14 }}>
                      <div style={{ minWidth: 0 }}>
                        <div style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 99, padding: '3px 9px 3px 7px', marginBottom: 10,
                          background: cardStatus === 'live' ? 'rgba(220,38,38,0.14)' : cardStatus === 'upcoming' ? 'rgba(251,191,36,0.14)' : (hasEnded && !isClosed) ? 'rgba(248,113,113,0.14)' : 'rgba(148,163,184,0.14)',
                          border: `1px solid ${cardStatus === 'live' ? 'rgba(220,38,38,0.35)' : cardStatus === 'upcoming' ? 'rgba(251,191,36,0.35)' : (hasEnded && !isClosed) ? 'rgba(248,113,113,0.35)' : 'rgba(148,163,184,0.3)'}`,
                        }}>
                          <div style={{ position: 'relative', width: 7, height: 7 }}>
                            {(cardStatus === 'live' || (hasEnded && !isClosed)) && (
                              <>
                                <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#F87171', animation: 'lsPing1 1.8s ease-out infinite' }} />
                                <span style={{ position: 'absolute', inset: 0, borderRadius: '50%', background: '#F87171', animation: 'lsPing2 1.8s ease-out infinite 0.9s' }} />
                              </>
                            )}
                            <span style={{ position: 'relative', zIndex: 2, width: 7, height: 7, borderRadius: '50%', display: 'block', background: statusColour, animation: (cardStatus === 'live' || (hasEnded && !isClosed)) ? 'pulse-live 1.5s infinite' : 'none' }} />
                          </div>
                          <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: 0.7, textTransform: 'uppercase', color: cardStatus === 'live' ? 'var(--danger-border)' : cardStatus === 'upcoming' ? 'var(--warn-border)' : (hasEnded && !isClosed) ? 'var(--danger-border)' : 'var(--text-faint)' }}>{statusLabel}</span>
                        </div>
                        {cardStatus === 'ended' && (
                          <button className="ls-tap" onClick={e => { e.stopPropagation(); toggleEndedExpanded(s.id) }} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 8, marginBottom: 10, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 99, padding: '3px 10px', fontSize: 10, fontWeight: 800, color: 'rgba(255,255,255,0.55)', cursor: 'pointer' }}>
                            ▲ Collapse
                          </button>
                        )}
                        <button className="ls-livecard-title" onClick={(e) => { e.stopPropagation(); if (isClosed) openRegisterForSession(s.id); else setOpenLiveSessionId(s.id) }} style={{ display: 'block', maxWidth: '100%', minHeight: 44, padding: '11px 0', margin: '-11px 0 -8px', border: 'none', background: 'none', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', fontSize: 17, fontWeight: 900, color: '#fff', lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</button>
                        {(s.start_time || s.location) && (
                          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '4px 10px' }}>
                            {s.start_time && (
                              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.65)', display: 'flex', alignItems: 'center', gap: 4 }}>
                                <span><Icon name="⏰" /></span> {s.start_time.slice(0, 5)}{s.end_time ? ` – ${s.end_time.slice(0, 5)}` : ''}
                              </span>
                            )}
                            {s.location && (
                              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,0.65)', display: 'flex', alignItems: 'center', gap: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180 }}>
                                <span><Icon name="📍" /></span> {s.location.split(',')[0]}
                              </span>
                            )}
                          </div>
                        )}
                        {hasEnded && !isClosed && (
                          <div style={{ marginTop: 6, fontSize: 11, fontWeight: 700, color: 'var(--danger-text)', display: 'flex', alignItems: 'center', gap: 5 }}>
                            ⏰ This session has ended — close the register when you're ready
                          </div>
                        )}
                      </div>

                      {/* The attendance and countdown rings restate exactly what
                          the day spine in the hero already shows, so for today's
                          sessions they're dropped — the same numbers rendered
                          twice on one screen read as two different facts, and
                          the card's real value here is its actions. Sessions on
                          other days keep the rings: the spine only covers today,
                          so this is the only place that information appears. */}
                      {s.session_date !== today && (
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexShrink: 0 }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                            <AttendanceRing
                              signedIn={attendedCount} total={attendeeTotal} expected={stats.expected} absent={stats.absent}
                              closed={isClosed} primary={primary} secondary={secondary}
                              onClick={(e) => { e.stopPropagation(); setAttendanceBreakdownSession(s) }}
                            />
                            <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: 0.3, textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)' }}>Attendees</span>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                            <TimeRing
                              kind={countdownKind} target={countdownTarget} totalSeconds={timeRingTotalSeconds} isClosed={isClosed}
                              onClick={(e) => { e.stopPropagation(); setTimeBreakdownSession(s) }}
                            />
                            <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: 0.3, textTransform: 'uppercase', color: 'rgba(255,255,255,0.4)' }}>
                              {cardStatus === 'live' ? 'Ends in' : cardStatus === 'upcoming' ? 'Begins in' : isClosed ? 'Closed' : 'Overrun'}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {!isClosed && (
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                        <button
                          onClick={(e) => { e.stopPropagation(); setKioskRequestSessionId(s.id); setOpenLiveSessionId(s.id) }}
                          title="Self sign-in kiosk (PIN to exit)"
                          className="ls-tap"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 800, color: 'rgba(255,255,255,0.7)',
                            background: 'transparent', border: '1px dashed rgba(255,255,255,0.24)', borderRadius: 99, minHeight: 44, padding: '0 14px',
                            cursor: 'pointer', whiteSpace: 'nowrap',
                          }}>
                          ⛶ Kiosk
                        </button>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 10px', marginTop: 14, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontSize: 14, fontWeight: 900, color: '#fff' }}>{attendedCount}</span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{cardStatus === 'ended' ? 'Attended' : 'Signed in'}</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontSize: 14, fontWeight: 900, color: '#fff' }}>{cardStatus === 'upcoming' ? stats.expected : stats.absent}</span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: 'rgba(255,255,255,0.72)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{cardStatus === 'upcoming' ? 'Expected' : 'Absent'}</span>
                      </div>
                      <div style={{ flex: 1 }} />
                      {visibleStaff.length > 0 && (
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          {visibleStaff.map((p, i) => (
                            <div key={p.id} style={{ width: 22, height: 22, borderRadius: '50%', background: `linear-gradient(135deg, ${primary}, ${secondary})`, border: '2px solid #131B33', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 900, color: '#fff', marginLeft: i === 0 ? 0 : -7 }}>
                              {getInitials(p.name)}
                            </div>
                          ))}
                          {extraStaff > 0 && (
                            <div style={{ width: 22, height: 22, borderRadius: '50%', background: 'rgba(255,255,255,0.14)', border: '2px solid #131B33', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 9, fontWeight: 900, color: '#fff', marginLeft: -7 }}>+{extraStaff}</div>
                          )}
                        </div>
                      )}
                      {/* The card's to-dos as chips beside Open register, each
                          going to the page where that job is done: the risk
                          assessment (or the session's Risk step when none is
                          attached), the session's People step for staff, and
                          the Volunteers page with this session's picker open. */}
                      {!isClosed && (
                        <SessionRiskChip session={s} orgId={org?.id} onNavigate={go} canPlan={canEdit('planner')} />
                      )}
                      {!isClosed && canEdit('planner') && (
                        <button
                          className="ls-tap"
                          onClick={(e) => { e.stopPropagation(); go('planner', { editSessionId: s.id, editStep: 'people' }) }}
                          title="Choose staff for this session"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 800, color: staffOnly.length > 0 ? '#7DD3FC' : 'rgba(255,255,255,0.65)',
                            background: staffOnly.length > 0 ? 'rgba(14,165,233,0.12)' : 'transparent',
                            border: staffOnly.length > 0 ? '1px solid rgba(56,189,248,0.3)' : '1px dashed rgba(255,255,255,0.24)', borderRadius: 99, padding: '5px 10px', cursor: 'pointer',
                          }}>
                          {staffOnly.length > 0 ? `👥 ${staffOnly.length} staff · Add` : '+ Add staff'}
                        </button>
                      )}
                      {volunteerList.length > 0 ? (
                        <button
                          className="ls-tap"
                          onClick={(e) => { e.stopPropagation(); addVolunteers(s) }}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 800, color: '#FDA4AF',
                            background: 'rgba(244,63,94,0.12)', border: '1px solid rgba(244,63,94,0.28)', borderRadius: 99, padding: '5px 10px', cursor: 'pointer',
                          }}>
                          ❤️ {volunteerList.length} volunteer{volunteerList.length > 1 ? 's' : ''}
                        </button>
                      ) : (
                        <button
                          className="ls-tap"
                          onClick={(e) => { e.stopPropagation(); addVolunteers(s) }}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, fontWeight: 800, color: 'rgba(255,255,255,0.65)',
                            background: 'transparent', border: '1px dashed rgba(255,255,255,0.24)', borderRadius: 99, padding: '5px 10px', cursor: 'pointer',
                          }}>
                          + Add volunteers
                        </button>
                      )}
                      {/* A QR code for the end of the session: people answer
                          three taps on their phone and each reply counts on
                          this session's review in Forms -> Reviews. */}
                      {hasModule('forms') && userProfile && ['admin', 'owner', 'staff'].includes(userProfile.role) && (
                        <button
                          className="ls-tap"
                          onClick={(e) => { e.stopPropagation(); setQuickReviewFor(s) }}
                          title="Show a QR code for a short survey about this session"
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 10.5, fontWeight: 800, color: '#FDE68A',
                            background: 'rgba(250,204,21,0.14)', border: '1px solid rgba(250,204,21,0.38)', borderRadius: 99, padding: '5px 10px', cursor: 'pointer',
                          }}>
                          ⭐ Quick review
                        </button>
                      )}
                      {hasEnded && !isClosed && userProfile && ['admin', 'owner', 'staff'].includes(userProfile.role) && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setClosingSession(s) }}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 900, color: '#fff',
                            background: 'rgba(248,113,113,0.22)', border: '1px solid rgba(248,113,113,0.5)', borderRadius: 99, padding: '6px 12px', cursor: 'pointer',
                          }}>
                          🔒 Close register
                        </button>
                      )}
                      {/* While the session is running, reporting starts here.
                          The session goes down with the report, so an injury or
                          a concern raised from this card is filed against the
                          session it happened in rather than depending on
                          somebody remembering to attach it afterwards. The
                          chips stop their own clicks: the whole card is a
                          button that opens the register. */}
                      {isLiveNow && (
                        <ReportChips
                          org={org}
                          userProfile={userProfile}
                          people={children}
                          linkedSession={s}
                          canRaiseConcern={canRaiseConcern}
                          onRaiseConcern={raiseConcern}
                          isMobile={isMobile}
                          onOpenAccidentBook={hasModule('safeguarding') ? openAccidentBook : null}
                          variant="onDark"
                          compact
                        />
                      )}
                      {/* The card's own action, drawn as one: the whole card opens the
                          register, but on a phone this was the smallest chip at the
                          end of a row of seven. Full width there, so it reads as
                          the thing to press. */}
                      <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: isMobile ? 14 : 12.5, fontWeight: 900, borderRadius: isMobile ? 12 : 99, padding: isMobile ? '0 16px' : '7px 14px', minHeight: isMobile ? 46 : undefined, width: isMobile ? '100%' : undefined, boxSizing: 'border-box', ...(isClosed ? { color: '#fff', background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.14)' } : { color: '#0B1023', background: '#fff', border: '1px solid #fff' }) }}>
                        {isLiveNow && !isClosed ? 'Open live register' : ctaLabel} <span className="ls-card-arrow" style={{ display: 'inline-block' }}><Icon name="→" /></span>
                      </span>
                    </div>
                  </div>
                </motion.div>}

                {openLiveSessionId === s.id && !isClosed && createPortal(
                  <div style={{
                    position: 'fixed', inset: 0, zIndex: 10100, display: 'flex', flexDirection: 'column',
                    background: isMobile ? '#0B1023' : 'rgba(8,11,23,0.7)',
                    alignItems: isMobile ? 'stretch' : 'center', justifyContent: isMobile ? 'flex-start' : 'center',
                    padding: isMobile ? 0 : 24, boxSizing: 'border-box',
                  }}>
                    <div style={{
                      position: 'relative',
                      width: '100%', maxWidth: isMobile ? 'none' : 720, maxHeight: isMobile ? 'none' : '90vh',
                      display: 'flex', flexDirection: 'column', overflow: 'hidden',
                      borderRadius: isMobile ? 0 : 26,
                      flex: isMobile ? 1 : undefined,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, padding: '14px 14px 0', background: '#0B1023' }}>
                        <button onClick={() => setOpenLiveSessionId(null)} aria-label="Leave the register (it stays open)" style={{
                          width: 44, height: 44, borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)',
                          background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 18, fontWeight: 700,
                          display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                        }}><Icon name="✕" /></button>
                      </div>
                      <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? '10px 14px 24px' : '10px 20px 24px', background: '#0B1023' }}>
                        {panel}
                      </div>
                      <ModalEdgeFade />
                    </div>
                  </div>,
                  document.body
                )}

                {addVolunteersSessionId === s.id && (
                  <AddVolunteersToSessionModal
                    session={s}
                    orgId={org?.id}
                    primary={primary}
                    secondary={secondary}
                    alreadyAssignedIds={(sessionStaffList[s.id] || []).filter(p => p.type === 'volunteer').map(p => p.id)}
                    isMobile={isMobile}
                    onClose={() => setAddVolunteersSessionId(null)}
                    onDone={() => {
                      setAddVolunteersSessionId(null)
                      loadSessionStaff(todaySessionIdsKey ? todaySessionIdsKey.split(',') : [])
                    }}
                  />
                )}
              </React.Fragment>
            )
          }

          const activeList = [...liveGroup, ...currentGroup, ...overrunGroup]
          const displayList = todaySessionsView === 'closed' ? closedGroup : activeList
          const cardBasis = displayList.length === 1 ? '100%' : displayList.length === 2 ? 'calc(50% - 8px)' : '340px'

          return (
            <div>
              <h2 style={sectionLabel}>Today's {terms.Sessions.toLowerCase()}</h2>
              {closedGroup.length > 0 && (
                <div style={{
                  display: 'inline-flex', gap: 3, marginBottom: 14, padding: 4,
                  background: 'rgba(148,163,184,0.10)', border: '1px solid rgba(148,163,184,0.16)',
                  borderRadius: 13, boxShadow: '0 1px 0 rgba(255,255,255,0.6) inset, 0 2px 8px -4px rgba(15,23,42,0.15)',
                }}>
                  {[
                    { key: 'active', label: 'Active', count: activeList.length },
                    { key: 'closed', label: 'Closed today', count: closedGroup.length },
                  ].map(tab => {
                    const isSel = todaySessionsView === tab.key
                    return (
                      <button key={tab.key} onClick={() => setTodaySessionsView(tab.key)}
                        onMouseEnter={e => { if (!isSel) e.currentTarget.style.background = 'rgba(148,163,184,0.14)' }}
                        onMouseLeave={e => { if (!isSel) e.currentTarget.style.background = 'transparent' }}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer',
                          border: 'none', borderRadius: 10, padding: '7px 14px', fontSize: 12.5, fontWeight: 800,
                          background: isSel ? `linear-gradient(135deg, ${primary}, ${secondary || primary})` : 'transparent',
                          color: isSel ? '#fff' : 'var(--text2, #64748B)',
                          boxShadow: isSel ? `0 1px 0 rgba(255,255,255,0.25) inset, 0 6px 16px -6px var(--org-a60)` : 'none',
                          transition: 'background 0.18s ease, box-shadow 0.18s ease, color 0.18s ease',
                          letterSpacing: 0.1,
                        }}>
                        {tab.key === 'closed' ? '🔒 ' : ''}{tab.label}
                        <span style={{
                          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                          minWidth: 19, height: 19, borderRadius: 99, padding: '0 5px', fontSize: 10.5, fontWeight: 900,
                          background: isSel ? 'rgba(255,255,255,0.28)' : 'rgba(148,163,184,0.18)',
                          color: isSel ? '#fff' : 'var(--text2, #64748B)',
                          boxShadow: isSel ? '0 1px 0 rgba(255,255,255,0.3) inset' : 'none',
                          transition: 'background 0.18s ease',
                        }}>{tab.count}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              <div className="ls-hub-today-sessions" style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: '0 0 8px' }}>
              {displayList.length === 0 && todaySessionsView === 'closed' ? (
                <div style={{ boxSizing: 'border-box', width: '100%', background: 'var(--surface2)', border: '1.5px dashed var(--border)', borderRadius: 20, padding: '28px 24px', textAlign: 'center', color: 'var(--text-faint)', fontSize: 13, fontWeight: 600 }}>
                  No registers closed yet today
                </div>
              ) : displayList.map(s => {
                const meta = getSessionMeta(s)
                if (s.closed_at && !expandedEndedIds.has(s.id)) {
                  const stats = getLiveSessionStats(s)
                  const attended = stats.signedIn + stats.signedOut
                  const total = stats.signedIn + stats.absent + stats.signedOut + stats.expected
                  return (
                    <button key={s.id} onClick={() => toggleEndedExpanded(s.id)} style={{
                      flex: '1 1 100%', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', cursor: 'pointer',
                      background: brandCardBg,
                      border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: '10px 14px', boxSizing: 'border-box',
                    }}>
                      <span style={{ width: 30, height: 30, borderRadius: 9, background: 'rgba(148,163,184,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}>🔒</span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</div>
                        <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,.75)' }}>Closed · {attended}/{total} attended</div>
                      </div>
                      <span style={{ fontSize: 10, fontWeight: 800, color: 'rgba(255,255,255,0.55)', flexShrink: 0, whiteSpace: 'nowrap' }}>▾ Expand</span>
                    </button>
                  )
                }
                return (
                  <div key={s.id} className="ls-hub-today-session-item" style={{ flex: meta.hasEnded ? '1 1 100%' : `1 1 ${cardBasis}`, minWidth: meta.hasEnded ? 0 : displayList.length >= 3 ? 300 : 280, boxSizing: 'border-box' }}>
                    {renderCard(s)}
                  </div>
                )
              })}
              </div>
            </div>
          )
        })()
      ) : null}
        </div>
        </Reveal>
        {showReviewSection && <Reveal enabled={isMobile}><div id="home-review" {...rise(1)} style={{ ...rise(1).style, minWidth: 0, ...(isMobile ? { scrollMarginTop: 80 } : null), ...(isDesktop ? { gridColumn: 1, gridRow: 3 } : null) }}>
          <PostSessionReviewCard items={reviewItems} terms={terms} animateRing={isMobile}
            audiences={hasModule('forms') ? REVIEW_AUDIENCES : []}
            org={org} userId={session?.user?.id}
            onAsk={(s, audience) => go('forms', { feedbackSessionId: s.id, feedbackAudience: audience })}
            onReflect={canEdit('planner') ? s => openReflect(s) : null}
            onReport={hasModule('planner') ? s => setReportSession(s) : null}
            onQuick={hasModule('forms') ? s => setQuickReviewFor(s) : null}
            onAll={hasModule('forms') ? () => go('forms', { section: 'reviews' }) : null}
            onQuestionnaireSent={() => requestHubReload()} />
        </div></Reveal>}
        {showRail && (
          <Reveal enabled={isMobile}>
          <aside id="home-quick" aria-label="Today in numbers and quick actions" style={{ minWidth: 0, ...(isMobile ? { scrollMarginTop: 80 } : null), ...(isDesktop ? { gridColumn: 2, gridRow: '1 / span 3' } : null) }}>
            {railNumbers.length > 0 && (
              <Panel title="Today in numbers">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {railNumbers.map(n => (
                    <button key={n.key} type="button" onClick={n.onClick} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '8px 4px', border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', borderBottom: '1px solid var(--border)' }}>
                      <span aria-hidden="true" style={{ fontSize: 16, width: 24, textAlign: 'center' }}><Icon name={n.icon} /></span>
                      <span style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', minWidth: 44 }}><CountUp value={n.value} animate={isMobile} /></span>
                      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)' }}>{n.label}</span>
                    </button>
                  ))}
                </div>
              </Panel>
            )}
            {railQuickActions && (
              <div style={{ marginTop: 16 }}>
                <QuickActionsPanel
                  org={org} userProfile={userProfile} people={children} terms={terms} today={today} isMobile={isMobile}
                  todaySessions={todaySessions} sessionStaffList={sessionStaffList}
                  openRegisters={openRegisters} signedInBySession={signedInBySession} signedInStill={signedInStill}
                  oldestReflection={oldestReflection} reflectionsDue={reflectionsDue} reviewCount={reviewItems.length}
                  canCloseRegisters={canCloseRegisters} canAssignStaff={canEdit('planner')} canReflect={canEdit('planner')}
                  canRaiseConcern={canRaiseConcern} canLogInjury={['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role)}
                  canShare={['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role)}
                  canPlanSession={canEdit('planner') && todaySessions.length > 0} canAddPerson={canEdit('people')}
                  defaultSession={defaultReportSession}
                  onCloseRegister={setClosingSession} onReflect={openReflect} onStaffAssigned={reloadSessionStaff}
                  onRaiseConcern={raiseConcern} onShare={() => setShareOpen(true)}
                  onNewSession={() => go('planner', { autoOpenWizard: true })} onAddPerson={() => setAddPersonWay('choose')}
                  onOpenAccidentBook={hasModule('safeguarding') ? openAccidentBook : null}
                  loggedRefresh={loggedRefresh} />
              </div>
            )}
          </aside>
          </Reveal>
        )}
        {/* Widgets: the next session counting down, what is worth planning
            for, birthdays and arrivals. Each one opens the page that
            deals with it. */}
        <Reveal enabled={isMobile}>
        <div id="home-coming" {...rise(2)} style={{ ...rise(2).style, minWidth: 0, ...(isMobile ? { scrollMarginTop: 80 } : null), ...(isDesktop ? { gridColumn: '1 / -1', gridRow: 4 } : null) }}>
          <h2 style={sectionLabel}>Coming up</h2>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))', alignItems: 'start', gap: 16 }}>
        <Reveal enabled={isMobile} delay={0}><div {...rise(2)} style={{ ...rise(2).style, minWidth: 0 }}>
          <NextUpCard org={org} sessions={sessions} attendance={attendance} terms={terms}
            after={strictlyTodaySessions.length ? today : undefined}
            canPlan={canEdit('planner')} hasRegisters={hasModule('registers')}
            onViewPlan={s => go('planner', { viewSessionId: s.id })}
            onOpenRegister={s => openRegisterForSession(s.id)}
            onPlan={() => go('planner', { autoOpenWizard: true })}
            onAttachRisk={canEdit('planner') ? s => go('planner', { editSessionId: s.id }) : null} />
        </div></Reveal>
        <Reveal enabled={isMobile} delay={60}><div {...rise(3)} style={{ ...rise(3).style, minWidth: 0 }}>
          <ComingUpCard data={widgetComingUp} terms={terms} today={today} canPlan={canEdit('planner')} onPlan={date => go('planner', { autoOpenWizard: true, planDate: date })} />
        </div></Reveal>
        {widgetBirthdays.length > 0 && <Reveal enabled={isMobile} delay={120}><div {...rise(4)} style={{ ...rise(4).style, minWidth: 0 }}>
          <BirthdaysCard items={widgetBirthdays} terms={terms} onOpen={() => go('children')} org={org}
            canEmail={['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role)} senderName={userProfile?.full_name} />
        </div></Reveal>}
        {widgetArrivals.some(w => w.count) && <Reveal enabled={isMobile} delay={180}><div {...rise(4)} style={{ ...rise(4).style, minWidth: 0 }}>
          <ArrivalsCard weeks={widgetArrivals} terms={terms} onOpen={hasModule('reports') ? () => go('reports') : null} />
        </div></Reveal>}
        <Reveal enabled={isMobile} delay={240}><div {...rise(2)} style={{ ...rise(2).style, minWidth: 0 }}>
          <WeekAheadCard sessions={upcomingSessions.filter(s => s.session_date > today)} today={today} primary={primary} terms={terms}
            onOpenSession={setInfoModalSession} onPlan={canEdit('planner') ? () => go('planner', { autoOpenWizard: true }) : null}
            onCalendar={() => go('calendar')} onRegisters={hasModule('registers') ? () => go('registers') : null} />
        </div></Reveal>
          </div>
        </div>
        </Reveal>
        {/* Explore: useful, but never urgent, so it lives at the bottom. */}
        <Reveal enabled={isMobile}>
        <div id="home-explore" {...rise(3)} style={{ ...rise(3).style, minWidth: 0, ...(isMobile ? { scrollMarginTop: 80 } : null), ...(isDesktop ? { gridColumn: '1 / -1', gridRow: 5 } : null) }}>
          <h2 style={sectionLabel}>Explore</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <Reveal enabled={isMobile} delay={0}><div {...rise(1)} style={{ ...rise(1).style, gridColumn: '1 / -1', minWidth: 0 }}>
          <ActivityShuffle key={JSON.stringify([orgId, session?.user?.id])} orgId={orgId} userId={session?.user?.id}
            today={today} canPlan={canEdit('planner')} />
        </div></Reveal>
        {activeProject && <Reveal enabled={isMobile} delay={120}><div {...rise(3)} style={{ ...rise(3).style, gridColumn: '1 / -1', minWidth: 0 }}>
          {activeProject && (
            <div style={{
              background: 'linear-gradient(135deg, var(--org-a10), var(--org-secondary-soft))',
              border: '1px solid var(--org-border)', borderRadius: 18, padding: 18,
              boxShadow: '0 1px 0 rgba(255,255,255,0.7) inset, 0 4px 16px -12px rgba(15,23,42,0.18)',
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: 0.6, color: 'var(--org-ink)', marginBottom: 5 }}>ACTIVE PROJECT</div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}>{activeProject.project.name}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text3)', fontWeight: 600, marginTop: 3 }}>
                    Day {activeProject.dayNumber} of {activeProject.total}
                    {activeProject.todaysDay ? ` · Today: ${activeProject.todaysDay.title}` : ' · No session today'}
                  </div>
                </div>
                <button onClick={() => onNavigate && onNavigate('projects', { projectId: activeProject.project.id })}
                  style={{
                    padding: '9px 16px', borderRadius: 10, border: 'none', color: '#fff', fontSize: 12.5, fontWeight: 800,
                    background: 'linear-gradient(135deg,var(--org-hero-start),var(--org-hero-end))', cursor: 'pointer', whiteSpace: 'nowrap',
                  }}>
                  Open project
                </button>
              </div>
              <div style={{ height: 6, background: 'var(--org-a10)', borderRadius: 99, overflow: 'hidden', marginTop: 12 }}>
                <div style={{
                  width: `${activeProject.total ? Math.round((activeProject.completed / activeProject.total) * 100) : 0}%`,
                  height: '100%', borderRadius: 99, background: 'linear-gradient(90deg,var(--org-primary),var(--org-secondary))', transition: 'width 400ms ease',
                }} />
              </div>
            </div>
          )}


        </div></Reveal>}
        {/* Learning and impact wait until there is something to learn from:
            on day one they were two panels of zeros explaining themselves. */}
        {hasModule('reports') && sessionsRunThisMonth > 0 && <Reveal enabled={isMobile} delay={180}><div {...rise(4)} style={{ ...rise(4).style, minWidth: 0 }}><LearningBrief reflections={reflections} sessions={sessions} today={today} primary={primary} terms={terms} onOpen={() => go('reports')} /></div></Reveal>}
        {(weather || (weatherError && ['owner', 'admin'].includes(userProfile?.role))) && <Reveal enabled={isMobile} delay={240}><div {...rise(5)} style={{ ...rise(5).style, minWidth: 0 }}>
          <WeatherStrip weather={weather} weatherError={weatherError} primary={primary}
            onSetup={['owner', 'admin'].includes(userProfile?.role) ? () => go('settings') : null} />
        </div></Reveal>}
        {hasModule('reports') && (sessionsRunThisMonth > 0 || reachedThisMonth > 0) && <Reveal enabled={isMobile} delay={300}><div {...rise(6)} style={{ ...rise(6).style, gridColumn: '1 / -1', minWidth: 0 }}>
          <Panel title="Impact snapshot · this month" right={<button onClick={() => go('reports')} style={sectionLinkBtn('var(--org-ink)')}>Explore reports →</button>}>
            <GlanceStats isMobile={isMobile} stats={[
              { key: 'children', value: reachedThisMonth, label: `${terms.People} reached`, bg: 'var(--org-a10)', colour: 'var(--org-ink)', onClick: () => go('reports') },
              { key: 'sessions', value: sessionsRunThisMonth, label: `${terms.Sessions} delivered`, bg: 'var(--org-secondary-soft)', colour: 'var(--org-secondary-ink)', onClick: () => go('reports') },
              { key: 'attendance', value: attendanceRate ?? '—', suffix: attendanceRate == null ? '' : '%', label: 'Marked attendance', bg: attendanceTone.bg, colour: attendanceTone.fg, onClick: () => go('reports') },
              { key: 'reflections', value: monthReflectionCount(sessions, reflections, today), label: 'Delivery reflections', bg: 'var(--org-a05)', colour: 'var(--org-ink)', onClick: () => go('reports') },
            ]} />
            <p style={{ margin: '14px 0 0', fontSize: 13, lineHeight: 1.6, color: 'var(--text2)' }}>
              {monthAttendance.marked ? `${monthAttendance.present} of ${monthAttendance.marked} marked places attended this month. Unmarked places are excluded.` : 'Attendance insights appear once registers are marked. Unmarked places are not counted as absences.'}
            </p>
          </Panel>
        </div></Reveal>}
        {hasModule('messaging') && ['admin', 'owner', 'manager', 'staff'].includes(userProfile?.role) && <Reveal enabled={isMobile} delay={360}><div {...rise(7)} style={{ ...rise(7).style, gridColumn: '1 / -1' }}><AnnouncementsPanel orgId={orgId} primary={primary} userId={session?.user?.id} /></div></Reveal>}
          </div>
        </div>
        </Reveal>
        {showTrialDays && (
          <Reveal enabled={isMobile}>
          <div style={{ minWidth: 0, ...(isDesktop ? { gridColumn: '1 / -1', gridRow: 6 } : null) }}>
            <div style={{ border: '1.5px dashed var(--border)', borderRadius: 12, padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: trialDaysLeft <= 3 ? '#DC2626' : 'var(--text2)', fontWeight: 600 }}>
                {trialDaysLeft === 1 ? 'Last day of your free trial.' : `${trialDaysLeft} days left on your free trial.`}
              </span>
              {['owner', 'admin'].includes(userProfile?.role) && (
                <button type="button" onClick={() => go('settings', { section: 'billing' })} style={{ minHeight: 44, padding: '0 14px', borderRadius: 10, border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                  Choose a plan →
                </button>
              )}
            </div>
          </div>
          </Reveal>
        )}
      </section>

      {isMobile && <BackToTopPill visible={showTopPill} onClick={scrollHomeToTop} />}

        {quickReviewFor && (
          <QuickReviewSheet org={org} session={quickReviewFor} userId={session?.user?.id} onClose={() => setQuickReviewFor(null)}
            onOpenReviews={() => go('forms', { section: 'reviews' })} />
        )}
        {reflectSession && (
          <ReflectionModal session={reflectSession} org={org}
            existing={(reflections || []).find(r => r.session_id === reflectSession.id) || null}
            plannedOutcomes={[]}
            existingActions={reflectActions}
            teamMembers={reflectTeam}
            onClose={() => setReflectSession(null)}
            onSaved={(next) => { const done = reflectSession; setReflectSession(null); requestHubReload(); if (next?.report) setReportSession(done) }}
          />
        )}
        {reportSession && <SessionReport org={org} sessionId={reportSession.id} onClose={() => setReportSession(null)}
          onReflect={canEdit('planner') ? s => { setReportSession(null); openReflect(s) } : null} />}

      {/* The floating "Report a Cause for Concern" button that sat here is gone.
          Raising a concern is still one click from Home in the quick actions,
          and from the session cards where the child is actually in front of
          you -- which is where it gets used. */}

      {showConcernForm && (
        <>
          <div onClick={() => { setShowConcernForm(false); setConcernSession(null) }} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 99, backdropFilter: 'blur(4px)' }} />
          <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 'min(620px,96vw)', maxHeight: '92dvh', overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, zIndex: 100, boxShadow: '0 32px 80px rgba(0,0,0,0.4)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
            <CauseForConcernForm
              org={org}
              session={session}
              initialSession={concernSession}
              onClose={() => { setShowConcernForm(false); setConcernSession(null) }}
              onSubmitted={() => setLoggedRefresh(r => r + 1)}
            />
          </div>
        </>
      )}

      {shareOpen && <ReportShareSheet org={org} userProfile={userProfile} onClose={() => setShareOpen(false)} />}

      {weatherOpen && <WeatherSheet weather={weather} weatherError={weatherError} primary={primary}
        onSetup={['owner', 'admin'].includes(userProfile?.role) ? () => go('settings') : null}
        onClose={() => setWeatherOpen(false)} />}
      {addPersonWay === 'choose' && <AddPersonChooser terms={terms} onPick={setAddPersonWay} onClose={() => setAddPersonWay(null)} />}
      {addPersonWay === 'form' && <AddChildQuickModal org={org} onClose={() => setAddPersonWay(null)} onAdded={() => setAddPersonWay(null)} />}
      {addPersonWay === 'link' && <InviteParentModal org={org} onClose={() => setAddPersonWay(null)} />}
      {addPersonWay === 'handover' && <HandoverRegistration org={org} onExit={() => setAddPersonWay(null)} />}

      {infoModalSession && (
        <SessionInfoModal
          session={infoModalSession}
          attendance={attendance}
          allChildren={children}
          primary={primary}
          secondary={secondary}
          onClose={() => setInfoModalSession(null)}
          onAddExisting={handleInfoAddExisting}
          onCreateWalkIn={handleInfoCreateWalkIn}
        />
      )}

      {attendanceBreakdownSession && (
        <AttendanceBreakdownModal session={attendanceBreakdownSession} attendance={attendance} onClose={() => setAttendanceBreakdownSession(null)} />
      )}

      {timeBreakdownSession && (
        <TimeBreakdownModal session={timeBreakdownSession} onClose={() => setTimeBreakdownSession(null)} />
      )}



      {showReflectionsModal && createPortal(
        <div onClick={() => setShowReflectionsModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 999999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 20, width: '100%', maxWidth: 460, maxHeight: '80vh', display: 'flex', flexDirection: 'column', boxShadow: '0 24px 70px rgba(0,0,0,0.3)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 20px', borderBottom: '1px solid var(--border-soft)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ width: 36, height: 36, borderRadius: 11, background: 'var(--org-a10)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17 }}><Icon name="⭐" /></span>
                <div>
                  <div style={{ fontSize: 15.5, fontWeight: 900, color: 'var(--text, #111)' }}>Outstanding reflections</div>
                  <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{completedWithoutReflection.length} session{completedWithoutReflection.length > 1 ? 's' : ''} to write up</div>
                </div>
              </div>
              <button onClick={() => setShowReflectionsModal(false)} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--text-faint)', cursor: 'pointer', lineHeight: 1, padding: 4 }}>×</button>
            </div>
            <div style={{ overflowY: 'auto', padding: 14, flex: 1 }}>
              {completedWithoutReflection.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-faint)', fontSize: 13 }}>
                  <div style={{ fontSize: 28, marginBottom: 8 }}><Icon name="✅" /></div>
                  All caught up — no reflections outstanding.
                </div>
              ) : (
                completedWithoutReflection.map(s => (
                  <button key={s.id} onClick={() => { setShowReflectionsModal(false); go('planner', { reflectSessionId: s.id }) }}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left', border: '1px solid var(--border-soft)', background: 'var(--warn-bg)', borderRadius: 14, padding: '12px 14px', marginBottom: 8, cursor: 'pointer' }}>
                    <span style={{ width: 34, height: 34, borderRadius: 10, background: 'linear-gradient(135deg, #FBBF24, #D97706)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flexShrink: 0, color: '#fff' }}><Icon name="📝" /></span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text, #111)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{s.title || 'Untitled session'}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--warn-text)', marginTop: 1 }}>{formatDate(s.session_date)}{s.start_time ? ` · ${s.start_time.slice(0, 5)}` : ''}</div>
                    </div>
                    <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--warn-text)', flexShrink: 0 }}>Write <Icon name="→" /></span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {closingSession && (
        <EndSessionFlow session={closingSession} org={org} authUserId={session?.user?.id}
          canCloseRegister={['admin', 'owner', 'staff'].includes(userProfile?.role)}
          onClose={() => setClosingSession(null)}
          onReview={() => { const id = closingSession.id; setClosingSession(null); openRegisterForSession(id) }}
          onClosed={saved => { setSessions(prev => prev.map(item => item.id === saved.id ? saved : item)); setClosingSession(null) }}
          onReflect={onNavigate ? id => onNavigate('planner', { reflectSessionId: id }) : undefined} />
      )}


      {liveRegisterSessionId && sessions.find(s => s.id === liveRegisterSessionId) && (
        <LiveRegister key={liveRegisterSessionId}
          session={sessions.find(s => s.id === liveRegisterSessionId)}
          org={org}
          authUserId={session?.user?.id}
          userRole={userProfile?.role}
          onNavigate={onNavigate}
          onClose={() => setLiveRegisterSessionId(null)}
        />
      )}
      </div>
    </div>
  );
}

// The next seven days. Each row leads with a date tile (day and number) so the
// list can be scanned by when, not read line by line; tomorrow is called out.
// The empty state is one line and a link: on day one, Getting started and the
// hero both already offer "Plan a session", so a third big button was noise.
function WeekAheadCard({ sessions, today, primary, terms, onOpenSession, onPlan, onCalendar, onRegisters }) {
  const list = (sessions || []).filter(s => !s.closed_at && !s.cancelled_at).slice(0, 5)
  const dayTile = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`)
    return {
      dow: new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(d),
      day: d.getUTCDate(),
    }
  }
  return (
    <section aria-label="Week ahead" style={railPanel}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17, color: 'var(--text)', letterSpacing: -0.3, fontFamily: 'var(--font-display)' }}>Week ahead</h2>
        <button onClick={onCalendar} style={{ ...sectionLinkBtn('var(--org-ink)'), minHeight: 44, padding: '0 4px' }}>Calendar →</button>
      </div>
      {list.length === 0 ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '6px 6px 6px 14px', borderRadius: 14, border: '1px dashed var(--border)', background: 'var(--surface)', fontSize: 13, color: 'var(--text2)' }}>
          <span style={{ flex: 1, minWidth: 160 }}>Nothing booked in the next seven days.</span>
          {onPlan && <button onClick={onPlan} style={{ ...sectionLinkBtn('var(--org-ink)'), minHeight: 44, padding: '0 4px' }}>Plan a {terms.session} →</button>}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {list.map((s, i) => {
            const time = s.start_time ? `${s.start_time.slice(0, 5)}${s.end_time ? `–${s.end_time.slice(0, 5)}` : ''}` : 'Time TBC'
            const tile = dayTile(s.session_date)
            const rel = relativeDay(s.session_date, today)
            const soon = rel === 'Tomorrow'
            return (
              <button
                key={s.id}
                type="button"
                className="ls-row ls-rise"
                onClick={() => onOpenSession && onOpenSession(s)}
                style={{ animationDelay: `${200 + i * 60}ms`, display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 56, textAlign: 'left', border: '1px solid var(--border)', borderRadius: 14, background: 'var(--surface)', padding: '8px 12px 8px 8px', cursor: 'pointer', fontFamily: 'inherit', transition: 'transform .18s ease, border-color .18s ease' }}
              >
                <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flexShrink: 0, background: soon ? 'var(--org-solid, var(--org-primary))' : 'var(--org-a10)', color: soon ? 'var(--org-on-solid, #fff)' : 'var(--org-ink)', lineHeight: 1 }}>
                  <span style={{ fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: .5 }}>{tile.dow}</span>
                  <span style={{ fontSize: 17, fontWeight: 900, marginTop: 2 }}>{tile.day}</span>
                </span>
                <span style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ display: 'block', fontSize: 13.5, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.title}</strong>
                  <span style={{ display: 'block', marginTop: 3, fontSize: 12, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{soon ? 'Tomorrow · ' : ''}{time}{s.location ? ` · ${s.location.split(',')[0]}` : ''}</span>
                </span>
                <span className="ls-row-go" aria-hidden="true" style={{ color: 'var(--org-ink)', opacity: .45, transform: 'translateX(-3px)', transition: 'opacity .18s ease, transform .18s ease' }}><Icon name="→" /></span>
              </button>
            )
          })}
        </div>
      )}
      {onRegisters && <button onClick={onRegisters} style={{ ...sectionLinkBtn('var(--org-ink)'), margin: '10px 0 0', width: '100%', minHeight: 44 }}>View current and past registers →</button>}
    </section>
  )
}

function Panel({ title, right, children }) {
  return (
    <div style={styles.panel}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <h3 style={{ ...styles.panelTitle, margin: 0 }}>{title}</h3>
        {right}
      </div>
      {children}
    </div>
  );
}





function formatDate(date) {
  if (!date) return "No date";
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// "24 Aug" tells you the date. It does not tell you that the session is
// tomorrow, which is the thing you actually want off a home screen. Within the
// week the weekday is more use than the number; beyond it, the date is.
function relativeDay(dateStr, todayStr) {
  if (!dateStr) return "No date";
  const d = new Date(`${dateStr}T00:00:00`);
  const t = new Date(`${todayStr}T00:00:00`);
  const days = Math.round((d - t) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  if (days > 1 && days < 7) return d.toLocaleDateString("en-GB", { weekday: "long" });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// Sessions in a run share a title prefix -- "PGL Summer Residential — Day 1",
// "... — Day 2". Repeating the first 24 characters on every row costs the width
// that would otherwise show what makes each one different.
// The side column's panel. One radius, one border, one shadow, so the rail
// reads as a single column rather than a stack of differently-built boxes.
const railPanel = {
  background: 'var(--surface, #fff)',
  border: '1px solid var(--border, #E6EAF4)',
  borderRadius: 18,
  padding: 16,
  boxShadow: '0 1px 2px rgba(20,26,46,.04), 0 8px 24px -12px rgba(20,26,46,.18)',
}

const styles = {
  page: { height: "100%", background: "var(--bg)", padding: 0, color: "var(--text)", overflow: "hidden", display: "flex", flexDirection: "column", boxSizing: "border-box" },
  loading: { padding: 50, textAlign: "center", color: "var(--text3)", fontWeight: 800 },
  liveHero: { background: "linear-gradient(135deg, #081226, #12235A)", borderRadius: 22, color: "#fff", padding: 24, marginBottom: 22, boxShadow: "0 18px 38px rgba(15,23,42,0.25)" },
  liveHeroTop: { display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 22 },
  liveBadge: { color: "#5EEAD4", fontSize: 12, fontWeight: 950, letterSpacing: 2 },
  liveCount: { color: "rgba(255,255,255,0.75)", fontSize: 13, fontWeight: 800 },
  liveHeroBody: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, marginBottom: 22 },
  liveHeroTitle: { margin: 0, fontSize: 26, fontWeight: 950 },
  liveHeroMeta: { margin: "8px 0 0", color: "rgba(255,255,255,0.72)", fontSize: 14 },
  liveHeroButton: { border: "none", background: "linear-gradient(135deg, #06B6D4, #14B8A6)", color: "#fff", borderRadius: 14, padding: "13px 18px", fontWeight: 950, cursor: "pointer", whiteSpace: "nowrap" },
  liveStatsGrid: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 18 },
  liveStat: { background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 16, padding: 14, display: "flex", flexDirection: "column", gap: 4 },
  progressLabel: { display: "flex", justifyContent: "space-between", color: "rgba(255,255,255,0.78)", fontSize: 12, fontWeight: 800, marginBottom: 8 },
  progressBar: { height: 10, background: "rgba(255,255,255,0.12)", borderRadius: 999, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999 },
  equalLiveGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 16, marginTop: 16 },
  equalLiveCard: { background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 20, padding: 20 },
  equalLiveTitle: { fontSize: 20, fontWeight: 950, color: "#fff" },
  equalLiveMeta: { marginTop: 4, color: "rgba(255,255,255,0.7)", fontSize: 13 },
  equalStatsGrid: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", background: "rgba(255,255,255,0.06)", borderRadius: 14, overflow: "hidden", marginBottom: 16 },
  equalStat: { padding: "12px 8px", textAlign: "center", borderRight: "1px solid rgba(255,255,255,0.08)", display: "flex", flexDirection: "column", gap: 3 },
  equalPrimaryButton: { border: "none", color: "#fff", borderRadius: 12, padding: "12px 14px", fontWeight: 900, cursor: "pointer", fontSize: 13, width: "100%" },
  encouragement: { borderRadius: 18, color: "#fff", padding: "22px 26px", display: "flex", alignItems: "center", gap: 18, boxShadow: "0 16px 34px rgba(79,70,229,0.25)", marginBottom: 22, overflow: "hidden" },
  trophy: { fontSize: 48 },
  encouragementTitle: { margin: 0, fontSize: 18, fontWeight: 900 },
  encouragementText: { margin: "7px 0 0", fontWeight: 600, fontSize: 13, opacity: 0.85 },
  confetti: { marginLeft: "auto", fontSize: 26 },
  mainGrid: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) 320px", gap: 18 },
  leftColumn: { display: "flex", flexDirection: "column", gap: 18 },
  rightColumn: { display: "flex", flexDirection: "column", gap: 18 },
  panel: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 20, padding: 18, boxShadow: "0 12px 28px rgba(15,23,42,0.06)" },
  panelTitle: { margin: "0 0 14px", fontSize: 15, fontWeight: 900, color: 'var(--text, #111)' },
  glanceGrid: { display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 },
  mobileGrid: { gridTemplateColumns: "1fr" },
  statCard: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 16, padding: 16, textAlign: "center", cursor: "pointer", boxShadow: "0 4px 12px rgba(15,23,42,0.05)", width: "100%" },
  bigIcon: { fontSize: 36, marginBottom: 8 },
  statTitle: { margin: "0 0 4px", fontSize: 14, fontWeight: 900 },
  cardText: { margin: 0, color: "var(--text3)", fontSize: 12, lineHeight: 1.45 },
  softBadge: { marginTop: 12, background: "var(--violet-bg)", borderRadius: 10, padding: "7px 10px", fontSize: 11, fontWeight: 800 },
  actionCard: { border: "1px solid var(--border)", borderRadius: 14, padding: "12px 14px", cursor: "pointer", display: "flex", gap: 10, alignItems: "center", width: "100%" },
  actionIcon: { width: 36, height: 36, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 18, flexShrink: 0 },
  attentionRow: { width: "100%", border: "1px solid var(--border)", background: "var(--surface2)", borderRadius: 12, padding: "10px 12px", display: "flex", alignItems: "center", gap: 12, marginBottom: 8, textAlign: "left", cursor: "pointer" },
  attentionIcon: { width: 34, height: 34, borderRadius: 10, background: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center" },
  dot: { width: 9, height: 9, borderRadius: "50%", flexShrink: 0 },
  miniRow: { display: "flex", alignItems: "center", gap: 12, borderBottom: "1px solid #EEF2F7", padding: "10px 0" },
  dueBadge: { background: "var(--warn-bg)", color: "var(--warn-text)", borderRadius: 8, padding: "4px 8px", fontSize: 11, fontWeight: 800 },
  yellowButton: { width: "100%", border: "none", background: "#FACC15", color: "var(--text)", borderRadius: 10, padding: 11, marginTop: 12, fontWeight: 900, cursor: "pointer" },
  smallMetric: { background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 12, padding: 12, textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", width: "100%" },
  snapshotGrid: { display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 },
  impactGrid: { display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8 },
};
