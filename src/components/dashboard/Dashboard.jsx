// AUTH FLOW LOCK: sign out must clear Supabase session, local org slug, and return to landing.
import Settings from '../settings/Settings'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import Volunteers from '../volunteers/Volunteers'
import ProfilePage from '../profile/ProfilePage'
import Mentoring from '../mentoring/Mentoring'
import SessionPlanner from '../sessions/SessionPlanner'
import ProjectOverview from '../projects/ProjectOverview'
import ProjectsList from '../projects/ProjectsList'
import Hub from '../hub/Hub'
import React, { useState, useEffect, lazy, Suspense } from 'react'
import { pendingTour, clearTour } from '../tour/tourStorage'
import { supabase } from '../../lib/supabase'
import { redirectToSignIn } from '../../lib/authRedirect'
import { makeModuleLevel, ACCESS_MODULES, planLabel } from '../../lib/moduleAccess'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import Registers from '../registers/Registers'
import RegisterSheet from '../registers/RegisterSheet'
import PastRegisterPage from '../registers/PastRegisterPage'
import BrandNudge from '../settings/branding/BrandNudge'
import PoliciesLibrary from '../policies/PoliciesLibrary'
import { useBreakpoint, useIsMobile } from '../../hooks/useIsMobile'
import EventsTrips from '../events/EventsTrips'
import Calendar from '../calendar/Calendar';
import Templates from '../templates/Templates'
import Office from '../office/Office'
import OfficeOverview from '../office/OfficeOverview'
import SafeguardingHub from '../safeguarding/SafeguardingHub'
import WebsiteHub from '../website/WebsiteHub'
import NewsletterStudio from '../messaging/NewsletterStudio'
import Reports from '../reports/Reports'
import Messaging from '../messaging/Messaging'
import BroadcastStation from '../messaging/BroadcastStation'
import MessagesLog from '../messaging/MessagesLog'
import Forms from '../forms/Forms'
import ChildrenDirectory from '../children/ChildrenDirectory'
import ChildrenGate from '../children/ChildrenGate'
import MedicalAlerts from '../medical/MedicalAlerts'
import RiskAssessments from '../riskassessments/RiskAssessments'
import ImpactOutcomes from '../impact/ImpactOutcomes'
import Fundraising from '../fundraising/Fundraising'
// The HR module is now the HR home screen: dashboard, needs-attention, the
// people directory and the audit trail. HRCentre remains for its invite modal.
import HR from '../hr/HRHome' 
import TeamCentre from '../team/TeamCentre'
import Payments from '../payments/Payments'
import ResourceCentre from '../resources/ResourceCentre'
import MobileBottomNav from './mobilenav/MobileBottomNav'
import MoreSheet from './mobilenav/MoreSheet'
import { registerTarget } from './mobilenav/launchFocus'
import { classifySessions, badgeState } from './mobilenav/bottomBarModel'
import InjuryForm from '../incidents/InjuryForm'
import BroadcastSheet from '../sessions/broadcast/BroadcastSheet'
import { canSendBroadcast } from '../../lib/sessionBroadcast'
import { parseDeepLink, hasEntityParams, resolveDeepLinkTab, decideSessionOpen } from '../../lib/deepLink'
import {
  dockDestinations, moreSections, itemLabel, totalBadges,
} from './mobilenav/mobileNav'
import QRShareSheet from '../shared/QRShareSheet'
import CauseForConcernForm from '../safeguarding/CauseForConcernForm'
import { useTerms, useOrg } from '../../context/OrgContext'
import Today from './Today'
import {
  NAV_SECTIONS, NAV_GROUPS, ORG_ITEMS, CREATE_ACTIONS, OFFICE_TABS, SAFEGUARDING_VIEWS,
  visibleItems, groupContainingTab, isItemActive,
} from './sidebar/navConfig'
import {
  SidebarItem, SidebarSection, SidebarCollapsibleGroup, SidebarParentItem, CreateMenu, ProfileMenu,
} from './sidebar/SidebarParts'
import { makeHasModule, isTrialActive, isPlanEnded } from '../../lib/moduleAccess'
import { useTrialClock } from '../../hooks/useTrialClock'
import { useMobileBottomNav } from '../../hooks/useMobileBottomNav'
import { TrialBanner, ReadOnlyBanner, PlanEndedWall } from '../billing/TrialStatus'
import SupportBanner from '../support/SupportBanner'
import LegalAcceptancePrompt from '../legal/LegalAcceptancePrompt'
import useSupportAccess from '../support/useSupportAccess'
import { pageLabel } from '../../lib/supportAccess'
import SignedImg from '../shared/SignedImg'
import { withAlpha } from '../../lib/withAlpha'
import { todayInLondon } from '../../lib/today'
import InstallAppPrompt, { StatusBarStrip } from '../shared/InstallAppPrompt'
import { orgBrand } from '../shared/OrgPageHero'
import AppHeader from '../header/AppHeader'
import NotificationBell from '../header/NotificationBell'
import { useHeaderSearchData } from '../header/useHeaderSearchData'
import { appPages, pageInfo, pageFocus, nearbyPages, orderActions } from '../header/headerSearch'
import { snapshotPhase } from '../hub/daySnapshotRules'

// Shown wherever the org logo would go, whenever the org hasn't set one (or has removed one)
const FALLBACK_LOGO_URL = 'https://ssahcqeqrxawmwtjpwvh.supabase.co/storage/v1/object/public/org-logos/email-assets/launchsession-fallback-badge.png'

// Decides whether to show the mobile bottom-tab dock (true) or the desktop-style
// side nav (false). A plain width check misclassifies phones rotated to landscape:
// a compact phone (e.g. iPhone SE, 375×667) is still under the 768px breakpoint
// once rotated (667×375), so it would keep the bottom dock even though there's
// now very little vertical room for it and plenty of horizontal room for a rail.
// So: any short, wide (landscape) viewport gets the side nav regardless of width.

// Fades and lifts the module area each time the tab changes, so moving around
// the app on a phone reads as travel rather than a hard cut.
//
// Two deliberate constraints:
//
// It is a pass-through when disabled — desktop and reduced-motion get their
// children back untouched, with no extra wrapper in the tree, so nothing about
// the existing layout can shift.
//
// There is no AnimatePresence and no exit animation. An exit would hold the old
// screen for its duration before the new one mounts, which turns every tap into
// a wait. Keying on the tab replays the entrance on arrival instead: the new
// screen starts drawing immediately and the motion rides on top of it.
function TabTransition({ tabKey, enabled, children }) {
  if (!enabled) return <>{children}</>
  return (
    <motion.div
      key={tabKey}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      // Transparent to layout: the module inside keeps the same flex context it
      // had as a direct child of the scroll container.
      style={{ display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, minWidth: 0 }}
    >
      {children}
    </motion.div>
  )
}

// Base modules always free — regardless of pack

// Tabs that require an admin/owner role — hidden from nav and blocked at the tab-switch level for staff.
// This is UX polish only; the real enforcement is server-side RLS (is_org_admin()).
const ADMIN_ONLY_TABS = ['branding', 'settings', 'templates', 'today']

const ALL_MODULES = [
  { key: 'calendar',        label: 'Calendar',         icon: '📅', group: 'delivery' },
  { key: 'registers',       label: 'Registers',        icon: '📋', group: 'delivery' },
  { key: 'planner',         label: 'Sessions',         icon: '📅', group: 'delivery' },
  { key: 'volunteers',      label: 'Volunteers',       icon: '❤️', group: 'delivery' },
  { key: 'messaging',       label: 'Messaging',        icon: '💬', group: 'delivery' },
  { key: 'newsletter',      label: 'Newsletter',       icon: '📨', group: 'delivery' },
  { key: 'safeguarding',    label: 'Safeguarding Hub', icon: '🛡️', group: 'safeguarding' },
  { key: 'forms',           label: 'Forms',            icon: '📝', group: 'safeguarding' },
  { key: 'risk_assessments', label: 'Risk Assessments', icon: '🛡️', group: 'safeguarding' },
  { key: 'medical_alerts',  label: 'Medical Alerts',    icon: '💊', group: 'safeguarding' },
  { key: 'reports',         label: 'Reports',          icon: '📊', group: 'growth' },
  { key: 'impact_outcomes', label: 'Impact & Outcomes',icon: '🌱', group: 'growth' },
  { key: 'fundraising',     label: 'Fundraising',      icon: '💷', group: 'growth' },
  { key: 'hr',              label: 'HR',               icon: '🧑‍💼', group: 'operations' },
  { key: 'payments',        label: 'Payments',         icon: '💳', group: 'operations' },
  { key: 'resource_booking',label: 'Resource Booking', icon: '🗓️', group: 'operations' },
  { key: 'events_trips',    label: 'Events & Trips',   icon: '✈️', group: 'operations' },
  { key: 'parent_portal',   label: 'Parents',          icon: '👨‍👧', group: 'delivery' },
  { key: 'mentoring',       label: 'Mentoring',        icon: '🤝', group: 'delivery' },
]

const MODULE_TO_PACK = {
  registers: 'Delivery', volunteers: 'Delivery', messaging: 'Delivery',
  safeguarding: 'Safeguarding', forms: 'Safeguarding', risk_assessments: 'Safeguarding',
  reports: 'Growth', impact_outcomes: 'Growth', fundraising: 'Growth',
  hr: 'Operations', resource_booking: 'Operations', payments: 'Operations',
}
const PACK_COLORS = { Delivery: '#3B82F6', Safeguarding: '#EF4444', Growth: '#22C55E', Operations: '#A855F7' }

function LockedModule({ moduleKey, label, icon, onNavigate, onTrial }) {
  const pack = MODULE_TO_PACK[moduleKey] || 'a solution'
  const color = PACK_COLORS[pack] || '#6366F1'
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
      <div style={{ textAlign: 'center', padding: 40, maxWidth: 420 }}>
        <div style={{ width: 80, height: 80, borderRadius: 24, background: color + '15', border: `2px solid ${withAlpha(color, '30')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, margin: '0 auto 20px' }}>{icon}</div>
        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>{label}</div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: color + '15', border: `1px solid ${withAlpha(color, '40')}`, borderRadius: 99, padding: '4px 14px', fontSize: 12, fontWeight: 700, color, marginBottom: 16 }}>
          {onTrial ? `Not in your suggested set` : `🔒 ${pack} Pack required`}
        </div>
        <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.7, marginBottom: 24 }}>
          {onTrial ? (
            <>This module isn't in the suggested set for your organisation type, but it's included in your trial. Turn it on in <strong>Settings &rarr; Modules</strong>.</>
          ) : (
            <>This module is part of the <strong>{pack} Pack</strong> (£19.99/month). Enable it in the Command Centre to unlock full access.</>
          )}
        </div>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href={`mailto:hello@launchsession.co.uk?subject=Enable ${pack} Pack`} style={{ padding: '11px 22px', borderRadius: 12, border: 'none', background: color, color: '#fff', fontWeight: 800, fontSize: 13, textDecoration: 'none', display: 'inline-block' }}>
            🚀 Enable {pack} Pack
          </a>
          <button onClick={() => onNavigate && onNavigate('home')} style={{ padding: '11px 22px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
            ← Back to Home
          </button>
        </div>
      </div>
    </div>
  )
}
function RestrictedModule({ label, icon, onNavigate }) {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
      <div style={{ textAlign: 'center', padding: 40, maxWidth: 420 }}>
        <div style={{ width: 80, height: 80, borderRadius: 24, background: '#94A3B815', border: '2px solid #94A3B830', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, margin: '0 auto 20px' }}>{icon}</div>
        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>{label}</div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#94A3B815', border: '1px solid #94A3B840', borderRadius: 99, padding: '4px 14px', fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginBottom: 16 }}>
          🔒 Admin access only
        </div>
        <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.7, marginBottom: 24 }}>
          This area is restricted to organisation admins. Speak to your admin if you need something here.
        </div>
        <button onClick={() => onNavigate && onNavigate('home')} style={{ padding: '11px 22px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          ← Back to Home
        </button>
      </div>
    </div>
  )
}
// Shown when the ORGANISATION has the module but this person's access to it
// has been withdrawn. Deliberately distinct from LockedModule (a plan limit,
// with an upgrade path) and from RestrictedModule (admin-only by design):
// here the fix is a conversation with an admin, not a purchase.
function NoModuleAccess({ label, icon, onNavigate }) {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
      <div style={{ textAlign: 'center', padding: 40, maxWidth: 420 }}>
        <div style={{ width: 80, height: 80, borderRadius: 24, background: '#94A3B815', border: '2px solid #94A3B830', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, margin: '0 auto 20px' }}>{icon || '🔒'}</div>
        <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>{label}</div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#94A3B815', border: '1px solid #94A3B840', borderRadius: 99, padding: '4px 14px', fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginBottom: 16 }}>
          🔒 No access
        </div>
        <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.7, marginBottom: 24 }}>
          You don't have access to this area. An admin or manager at your organisation can grant it from your profile.
        </div>
        <button onClick={() => onNavigate && onNavigate('home')} style={{ padding: '11px 22px', borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
          ← Back to Home
        </button>
      </div>
    </div>
  )
}

// View-only members can still open the module, so they need to know why the
// save buttons will refuse them. The database is the thing actually enforcing
// it -- this banner exists so the refusal is not a surprise.
function ViewOnlyBanner() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--info-bg)', border: '1px solid var(--info-border)', color: 'var(--info-text)', borderRadius: 12, padding: '9px 14px', fontSize: 12.5, fontWeight: 700, margin: '0 0 14px' }}>
      👁 View only — you can read this area but not make changes.
    </div>
  )
}

function ComingSoonModule({ icon, label, desc }) {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div style={{ textAlign: 'center', padding: 40, maxWidth: 360 }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>{icon}</div>
        <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}>{label}</div>
        <div style={{ fontSize: 14, color: 'var(--text3)', lineHeight: 1.6 }}>{desc}</div>
      </div>
    </div>
  )
}

// Tablet burger-menu reveal: all items fade in together once the panel has
// mostly finished its own 0.28s slide-in (rather than racing that motion).
// Plain CSS transition via context, not framer-motion - NavItem's style prop
// already computes its own opacity for the `locked` state, and having two
// separate systems (framer-motion's animated opacity + our static style
// opacity) both drive the same property was fighting each other, visible as
// a flash right when the framer-motion tween finished and handed control
// back. One value, one system removes the conflict outright.
const NavVisibleContext = React.createContext(true)

// Create actions reuse the existing flows rather than duplicating any form --
// each entry is the payload the destination already understands.
const CREATE_PAYLOADS = {
  session: { autoOpenWizard: true },
}

// Tabs reached through the Organisation entry point. Their routes are
// unchanged; only where they are surfaced has moved.
const ORG_TABS = ['settings', 'branding', 'team']

// Sign out sits at the end behind a divider: it is destructive and infrequent,
// and putting it adjacent to everyday navigation invites mis-clicks.
const PROFILE_MENU_ITEMS = [
  { id: 'profile', label: 'My profile', icon: '👤' },
  { id: 'notifications', label: 'Notifications', icon: '🔔', tab: 'settings', adminOnly: true },
  { id: 'org', label: 'Organisation settings', icon: '⚙️', tab: 'settings', adminOnly: true },
  { id: 'help', label: 'Help & support', icon: 'help', tab: 'help' },
  { id: 'signout', label: 'Sign out', icon: '↪️', danger: true, dividerBefore: true },
]

// Only the people who are shown the welcome tour pay for loading it.
const WelcomeTour = lazy(() => import('../tour/WelcomeTour'))
const HelpCentre = lazy(() => import('../help/HelpCentre'))

// Launch's "Happening today" rows: green while live, amber once it has ended
// with the register still open, blue when it is about to start.

export default function Dashboard({ session, org }) {
  const [tab, setTab] = useState(() => {
    // A page reload fully remounts this component, wiping any in-memory
    // state — restore whatever tab the person was actually on instead of
    // always dropping back to Home. The URL param is the source of truth
    // (works even after a hard refresh or a shared link); sessionStorage is
    // just a fallback for the rare case the query string got stripped.
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('tab')
      const resolved = fromUrl || sessionStorage.getItem('ls_dashboard_tab') || 'home'
      return resolved
    } catch (e) { return 'home' }
  })
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('launchsession_sidebar_collapsed') === '1' } catch (e) { return false }
  })
  // Group expansion lasts the browser session: re-collapsing Insights on every
  // navigation is the kind of small friction that makes a nav feel hostile.
  const [openGroups, setOpenGroups] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('ls_sidebar_groups') || '{}') } catch (e) { return {} }
  })
  const [registersKey, setRegistersKey] = useState(0)
  // The register a button opened, shown over the current page.
  const [registerSheetId, setRegisterSheetId] = useState(null)
  // A closed register's own page (PastRegisterPage) and the words on its way
  // back. Kept in the address as ?register= so a refresh, or a link someone
  // shares, opens the same register.
  const [pastRegister, setPastRegister] = useState(() => {
    try {
      const id = new URLSearchParams(window.location.search).get('register')
      return id ? { id, backLabel: 'Back' } : null
    } catch (e) { return null }
  })
  const setRegisterParam = (id) => {
    try {
      const params = new URLSearchParams(window.location.search)
      if (id) params.set('register', id); else params.delete('register')
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
    } catch (e) { /* best-effort, as persistTab */ }
  }
  const openPastRegister = (id, backLabel) => {
    setRegisterSheetId(null)
    setPastRegister({ id, backLabel: backLabel || 'Back' })
    setRegisterParam(id)
  }
  const closePastRegister = () => {
    setPastRegister(null)
    setRegisterParam(null)
    bumpSessions()
  }
  const [reflectSessionId, setReflectSessionId] = useState(null)
  const [feedbackSession, setFeedbackSession] = useState(null)
  const [formsSection, setFormsSection] = useState(null)
  // Newsletter opened on one of its views from elsewhere (the Website tab's
  // "See your mailing list").
  const [newsletterView, setNewsletterView] = useState(null)
  const [openAssessmentId, setOpenAssessmentId] = useState(null)
  const [openCaseId, setOpenCaseId] = useState(null)
  const [openConcernId, setOpenConcernId] = useState(null)
  // A view inside the Safeguarding Hub to open on, e.g. 'injuries' for the
  // accident book shortcut on Home. Cleared on every other navigation so the
  // next shortcut press counts as a change and moves the hub again.
  const [safeguardingSubTab, setSafeguardingSubTab] = useState(null)
  // The view the hub is showing, so the side menu can mark it.
  const [safeguardingView, setSafeguardingView] = useState('overview')
  // A child's safeguarding file to open in the hub, and a child's profile to
  // open in the directory: the two link to each other.
  const [openSgChildId, setOpenSgChildId] = useState(null)
  const [openProfileChildId, setOpenProfileChildId] = useState(null)
  // The map on Insights and a young person's profile link to each other: a
  // list of who to show on Young People, or whose area to show on the map.
  // A token makes the same request twice still count as a new one.
  const [peopleFocus, setPeopleFocus] = useState(null)
  const [mapFocus, setMapFocus] = useState(null)
  const [initialThreadId, setInitialThreadId] = useState(null)
  const [autoOpenWizard, setAutoOpenWizard] = useState(false)
  const [editSessionId, setEditSessionId] = useState(null)
  // Which step of the session wizard an edit link opens on ('people', 'risk'…).
  const [editStep, setEditStep] = useState(null)
  // Volunteers page opened to add volunteers to one session: { sessionId, token }.
  const [volunteerSessionTarget, setVolunteerSessionTarget] = useState(null)
  // Where the Calendar sends the planner: a date/type to start a plan from, a
  // session whose panel to open, or the "copy an earlier plan" picker.
  const [planPreset, setPlanPreset] = useState(null)
  const [viewSessionId, setViewSessionId] = useState(null)
  const [focusSessionId, setFocusSessionId] = useState(null)
  const [openDuplicate, setOpenDuplicate] = useState(false)
  // A ready-made report to open on arrival, e.g. Impact & Outcomes' link to the impact report.
  const [openReportKey, setOpenReportKey] = useState(null)
  // The page someone was on when they asked for help, sent with their message.
  const [helpFrom, setHelpFrom] = useState(null)
  const [helpKey, setHelpKey] = useState(0)
  const [calendarDate, setCalendarDate] = useState(null)
  // The same, sent while the Calendar is already open (the header's search
  // picks a session there): a new object each time, so it moves every time.
  const [calendarJump, setCalendarJump] = useState(null)
  const [openProjectId, setOpenProjectId] = useState(null)
  const [autoOpenAddChild, setAutoOpenAddChild] = useState(false)
  const [openRegRequestsTab, setOpenRegRequestsTab] = useState(false)
  const [autoOpenInviteVolunteer, setAutoOpenInviteVolunteer] = useState(false)
  const [showMobileMore, setShowMobileMore] = React.useState(false);
  const [showQRSheet, setShowQRSheet] = React.useState(false);
  const [showReportIncident, setShowReportIncident] = React.useState(false);
  const [navBadges, setNavBadges] = React.useState({ registers: 0, mentoring: 0, volunteers: 0 })
  const [todaySessions, setTodaySessions] = React.useState(null) // null until first read
  const [nextBarSession, setNextBarSession] = React.useState(null)
  // Home's Attention count, reported up by Hub from the same list its
  // Attention pill badges, so the bar's Home badge cannot disagree with it.
  const [homeAttention, setHomeAttention] = React.useState(0)
  const [injurySession, setInjurySession] = React.useState(undefined) // undefined closed; null = general
  const [broadcastSession, setBroadcastSession] = React.useState(null)
  const isMobileBottomNav = useMobileBottomNav()
  const { isTablet } = useBreakpoint()
  const [tabletNavOpen, setTabletNavOpen] = React.useState(false)

  // Tablet gets an overlay burger menu instead of the persistent/collapsible
  // desktop rail - keep sidebarCollapsed forced off so it never renders in
  // icon-only mode while in overlay mode, and start closed on entry.
  React.useEffect(() => {
    if (isTablet) { setSidebarCollapsed(false); setTabletNavOpen(false) }
  }, [isTablet])

  React.useEffect(() => {
    try { localStorage.setItem('launchsession_sidebar_collapsed', sidebarCollapsed ? '1' : '0') } catch (e) { /* ignore */ }
  }, [sidebarCollapsed])

  React.useEffect(() => {
    try { sessionStorage.setItem('ls_sidebar_groups', JSON.stringify(openGroups)) } catch (e) { /* ignore */ }
  }, [openGroups])

  const persistTab = (t) => {
    try {
      sessionStorage.setItem('ls_dashboard_tab', t)
      const params = new URLSearchParams(window.location.search)
      params.set('tab', t)
      params.delete('article') // the help article that was open
      if (t === 'help') params.delete('section') // or Settings would come straight back here
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
    } catch (e) { /* best-effort only — never block navigation on this */ }
  }

  // case_management was merged into the Safeguarding Hub. The alias keeps
  // persisted tabs, push notification payloads and any bookmarked deep link
  // working rather than dropping the user on a blank screen.
  //
  // 'team' used to alias to 'hr'. It is a screen of its own again -- account
  // approvals, roles and module access -- so the alias is gone.
  // 'sessions' was the planner's name in older notification urls; stored
  // bell rows still carry it, so it aliases rather than landing blank.
  const TAB_ALIASES = { case_management: 'safeguarding', sessions: 'planner' }

  // Which module governs each tab, for the per-member access layer. Tabs
  // absent from this map are ungoverned (Home, Today, Settings, Branding,
  // Templates), either because they are not module-owned or because they are
  // already admin-only.
  const TAB_ACCESS_MODULE = {
    children: 'people', planner: 'planner', projects: 'planner', projects_list: 'planner',
    calendar: 'calendar', registers: 'registers', volunteers: 'volunteers',
    messaging: 'messaging', broadcast_station: 'messaging', messages_log: 'messaging', newsletter: 'messaging', safeguarding: 'safeguarding',
    forms: 'forms', risk_assessments: 'risk_assessments',
    medical_alerts: 'medical_alerts', reports: 'reports', impact_outcomes: 'impact_outcomes',
    fundraising: 'fundraising', payments: 'payments', resource_booking: 'resource_booking',
    events_trips: 'events_trips', mentoring: 'mentoring',
  }

  // keepNavOpen: a side-menu row that drops its sections down leaves the
  // tablet menu open, so you can see them and pick one.
  // Back on a closed register's page names the page it was opened over.
  const BACK_TO = { registers: 'Back to registers', calendar: 'Back to calendar', projects: 'Back to projects', projects_list: 'Back to projects', home: 'Back to Home', today: 'Back to Today', safeguarding: 'Back to Safeguarding Hub' }
  const backLabelFor = (t) => (t === 'planner' ? `Back to ${terms.sessions}` : BACK_TO[t] || 'Back')

  const handleSetTab = (t, payload, { keepNavOpen } = {}) => {
    t = TAB_ALIASES[t] || t
    // Help & support is in Settings' own menu, but is its own page: only admins
    // can open Settings. Asking for it again goes back to its front page.
    if (t === 'settings' && payload?.section === 'help') t = 'help'
    if (t === 'help') {
      setHelpKey(k => k + 1)
      if (tab !== 'help') setHelpFrom(tab)
      setSettingsSection(null)
    }
    setShowMobileMore(false)
    // Your profile sits over the page you opened it from. On a phone the dock
    // stays on top of it, so going somewhere used to change the page
    // underneath and leave the profile covering it.
    setShowProfile(false)
    if (ADMIN_ONLY_TABS.includes(t) && !isAdmin) { setTab('home'); persistTab('home'); return }
    // "Open register" for a session, from anywhere: the one register (the
    // dark one Home's session cards open), over the page you are on, so
    // closing it leaves you where you were. It has no view-only mode, so
    // view-only access goes to the Registers page instead.
    // A register the caller knows is closed goes straight to its own page;
    // the dark register sends any other that turns out closed there too.
    if (t === 'registers' && payload?.sessionId && hasModule('registers') && moduleLevel('registers') === 'edit') {
      if (payload.closed) openPastRegister(payload.sessionId, payload.backLabel || backLabelFor(tab))
      else setRegisterSheetId(payload.sessionId)
      return
    }
    if (t === 'registers') setRegistersKey(k => k + 1)
    setReflectSessionId(t === 'planner' && payload?.reflectSessionId ? payload.reflectSessionId : null)
    setFormsSection(t === 'forms' && payload?.section ? { section: payload.section, token: Date.now() } : null)
    setNewsletterView(t === 'newsletter' && payload?.view ? { name: payload.view, token: Date.now() } : null)
    setFeedbackSession(t === 'forms' && payload?.feedbackSessionId ? { id: payload.feedbackSessionId, audience: payload.feedbackAudience || null, token: Date.now() } : null)
    setOpenAssessmentId(t === 'risk_assessments' && payload?.openAssessmentId ? payload.openAssessmentId : null)
    // t has already been aliased to 'safeguarding' by this point, so the
    // payload is what identifies a case deep link.
    setOpenCaseId(t === 'safeguarding' && payload?.openCaseId ? payload.openCaseId : null)
    setOpenConcernId(t === 'safeguarding' && payload?.openConcernId ? payload.openConcernId : null)
    setSafeguardingSubTab(t === 'safeguarding' && payload?.subTab ? payload.subTab : null)
    setOpenSgChildId(t === 'safeguarding' && payload?.openChildId ? payload.openChildId : null)
    setOpenProfileChildId(t === 'children' && payload?.openChildId ? payload.openChildId : null)
    setPeopleFocus(t === 'children' && payload?.peopleFocus ? { ...payload.peopleFocus, token: Date.now() } : null)
    setMapFocus(t === 'reports' && payload?.mapFocus ? { ...payload.mapFocus, token: Date.now() } : null)
    // Only a link that names a section moves Settings; plain navigation keeps
    // whatever it last showed.
    if (t === 'settings' && payload?.section) setSettingsSection(payload.section)
    setInitialThreadId(t === 'messaging' && payload?.initialThreadId ? payload.initialThreadId : null)
    // A count rather than true/false: pressing New session again while already
    // on Sessions has to open the wizard again, and setting true to true
    // changed nothing, so the second press did nothing at all.
    setAutoOpenWizard(n => t === 'planner' && payload?.autoOpenWizard ? (n || 0) + 1 : 0)
    setEditSessionId(t === 'planner' && payload?.editSessionId ? payload.editSessionId : null)
    setEditStep(t === 'planner' && payload?.editSessionId && payload?.editStep ? payload.editStep : null)
    setVolunteerSessionTarget(t === 'volunteers' && payload?.addToSessionId ? { sessionId: payload.addToSessionId, token: Date.now() } : null)
    setPlanPreset(t === 'planner' && (payload?.planDate || payload?.planType) ? { date: payload.planDate || null, type: payload.planType || null } : null)
    setViewSessionId(t === 'planner' && payload?.viewSessionId ? payload.viewSessionId : null)
    setFocusSessionId(t === 'planner' && payload?.focusSessionId ? payload.focusSessionId : null)
    setOpenDuplicate(t === 'planner' && !!payload?.openDuplicate)
    setOpenReportKey(t === 'reports' && payload?.openReport ? payload.openReport : null)
    setCalendarDate(t === 'calendar' && payload?.date ? payload.date : null)
    setCalendarJump(t === 'calendar' && payload?.date ? { date: payload.date, token: Date.now() } : null)
    setOpenProjectId(t === 'projects' && payload?.projectId ? payload.projectId : null)
    setAutoOpenAddChild(t === 'registers' && !!payload?.autoOpenAdd)
    setOpenRegRequestsTab(t === 'children' && !!payload?.openRegistrationRequests)
    setAutoOpenInviteVolunteer(t === 'volunteers' && !!payload?.autoOpenInvite)
    setTab(t)
    persistTab(t)
    if (isTablet && !keepNavOpen) setTabletNavOpen(false)
  }

  // ── Deep links ──────────────────────────────────────────────────────────
  // One applier for every way a notification can be opened: a push tap
  // (service-worker message below), a cold start on a notification url
  // (mount effect), and a bell click. Before this, the service worker
  // posted PUSH_NOTIFICATION_CLICK to nobody and relied on navigate(), and
  // ?session= was never read — taps landed on the tab, not the record.
  const writeDeepLinkParams = (link, tabKey) => {
    try {
      const params = new URLSearchParams(window.location.search)
      if (tabKey) params.set('tab', tabKey)
      // Entity params describe exactly where this link lands; stale ones
      // from an earlier link would reopen the wrong record on refresh.
      const setOrDelete = (key, value) => { if (value) params.set(key, value); else params.delete(key) }
      setOrDelete('session', link.sessionId)
      setOrDelete('register', link.registerId)
      setOrDelete('thread', link.threadId)
      setOrDelete('sub', link.sub)
      setOrDelete('section', link.section)
      window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
    } catch (e) { /* best-effort, as persistTab */ }
  }

  // Org-scoped on purpose: a foreign org's session id (or a deleted one)
  // finds nothing here and the link degrades to the tab — never another
  // organisation's register.
  const fetchOrgSession = async (id) => {
    if (!org?.id || !id) return null
    try {
      const { data } = await supabase.from('sessions').select('id, closed_at, status')
        .eq('id', id).eq('org_id', org.id).maybeSingle()
      return data || null
    } catch (e) { return null }
  }

  const applyDeepLink = async (urlString) => {
    const link = parseDeepLink(urlString)
    const resolved = resolveDeepLinkTab(link)
    const tabKey = resolved ? (TAB_ALIASES[resolved] || resolved) : null
    if (!tabKey && !hasEntityParams(link)) return
    writeDeepLinkParams(link, tabKey)

    if (link.registerId) {
      const row = await fetchOrgSession(link.registerId)
      handleSetTab('registers')
      if (row) openPastRegister(link.registerId, backLabelFor('registers'))
      return
    }
    if (link.sessionId) {
      const row = await fetchOrgSession(link.sessionId)
      if (!row) { handleSetTab(tabKey || 'registers'); return }
      // A reflection reminder opens the reflection itself, not the register.
      if (tabKey === 'planner' && link.sub === 'reflect') { handleSetTab('planner', { reflectSessionId: link.sessionId }); return }
      if (tabKey === 'planner') { handleSetTab('planner', { viewSessionId: link.sessionId }); return }
      if (tabKey === 'volunteers') { handleSetTab('volunteers', { addToSessionId: link.sessionId }); return }
      handleSetTab('registers')
      if (decideSessionOpen(row) === 'past') openPastRegister(link.sessionId, backLabelFor('registers'))
      else if (hasModule('registers') && moduleLevel('registers') === 'edit') setRegisterSheetId(link.sessionId)
      return
    }
    if (link.sub === 'requests') { handleSetTab('children', { openRegistrationRequests: true }); return }
    if (link.threadId) { handleSetTab('messaging', { initialThreadId: link.threadId }); return }
    if (tabKey === 'safeguarding' && link.sub) { handleSetTab('safeguarding', { subTab: link.sub }); return }
    if (link.section && tabKey) { handleSetTab(tabKey, { section: link.section }); return }
    if (tabKey) handleSetTab(tabKey)
  }

  // The service-worker listener is registered once; the ref keeps it
  // calling the current render's applier (current tab, org, permissions).
  const applyDeepLinkRef = React.useRef(null)
  applyDeepLinkRef.current = applyDeepLink

  React.useEffect(() => {
    if (!('serviceWorker' in navigator)) return undefined
    const onMessage = (event) => {
      if (event.data?.type === 'PUSH_NOTIFICATION_CLICK' && event.data.url) {
        applyDeepLinkRef.current?.(event.data.url)
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => navigator.serviceWorker.removeEventListener('message', onMessage)
  }, [])

  // Cold start on a notification url (the service worker's openWindow, or a
  // shared link): the tab and register= params are restored by the state
  // initialisers above; the record-level params are applied here, once the
  // org is known so the session fetch can be org-scoped.
  const deepLinkAppliedRef = React.useRef(false)
  React.useEffect(() => {
    if (deepLinkAppliedRef.current || !org?.id) return
    const link = parseDeepLink(window.location.href)
    if (hasEntityParams(link)) {
      deepLinkAppliedRef.current = true
      applyDeepLinkRef.current?.(window.location.href)
    }
  }, [org?.id])

  // Radial dial: press-and-slide-to-select gesture. Started from the FAB's onPointerDown;
  // tracked here via window listeners so the finger can move anywhere on screen while held.
  React.useEffect(() => {
    if (!org?.id) return
    const load = async () => {
      const todayStr = todayInLondon()
      const [{ data: sess }, { count: mentoringCount }, { data: asks }, { data: ahead }, { count: newApplications }] = await Promise.all([
        // Enough of each row for the bottom bar to name the moment: live,
        // just ended or quiet, at which venue, and whether you are on it
        // (see mobilenav/bottomBarModel.js).
        supabase.from('sessions').select('id, title, session_date, end_date, start_time, end_time, status, cancelled_at, closed_at, session_type, location, venue_id, lead_staff_id, opened_at, register_opened_at, max_capacity').eq('org_id', org.id).eq('session_date', todayStr),
        supabase.from('mentoring_referrals').select('id', { count: 'exact', head: true }).eq('org_id', org.id).eq('status', 'awaiting_match'),
        supabase.from('session_volunteer_requests').select('session_id').eq('org_id', org.id).eq('status', 'requested'),
        supabase.from('sessions').select('id, title, session_date, start_time, end_time, location, status, cancelled_at')
          .eq('org_id', org.id).gte('session_date', todayStr).is('cancelled_at', null)
          .order('session_date').order('start_time').limit(10),
        // Volunteer applications waiting for a yes or no. Without access to
        // them (row-level security) this counts nothing.
        supabase.from('volunteer_applications').select('id', { count: 'exact', head: true }).eq('org_id', org.id).eq('status', 'pending'),
      ])
      // Volunteers waiting for a yes or no, on sessions still to come: an
      // unanswered ask for a past session would light the badge for ever.
      let volunteerAsks = 0
      if (asks && asks.length > 0) {
        const { data: ahead } = await supabase.from('sessions').select('id')
          .in('id', [...new Set(asks.map(a => a.session_id))]).gte('session_date', todayStr).is('cancelled_at', null)
        const live = new Set((ahead || []).map(s => s.id))
        volunteerAsks = asks.filter(a => live.has(a.session_id)).length
      }
      // Enrich today's sessions for the bar: register counts, venue name,
      // whether you are staffed on it, and the last register you opened
      // on this device (the picker's marked default).
      let enriched = sess || []
      if (enriched.length > 0) {
        const ids = enriched.map(s => s.id)
        const venueIds = [...new Set(enriched.map(s => s.venue_id).filter(Boolean))]
        const [{ data: att }, { data: venueRows }, { data: myStaff }] = await Promise.all([
          supabase.from('attendance').select('session_id, status').in('session_id', ids),
          venueIds.length
            ? supabase.from('venues').select('id, name').eq('org_id', org.id).in('id', venueIds)
            : Promise.resolve({ data: [] }),
          session?.user?.id
            ? supabase.from('session_staff').select('session_id').eq('org_id', org.id).eq('user_id', session.user.id).in('session_id', ids)
            : Promise.resolve({ data: [] }),
        ])
        const counts = {}
        for (const a of att || []) {
          const c = counts[a.session_id] || (counts[a.session_id] = { signedIn: 0, attended: 0, expected: 0, marked: 0, total: 0 })
          c.total += 1
          if (a.status === 'signed_in') { c.signedIn += 1; c.attended += 1; c.marked += 1 }
          else if (a.status === 'signed_out') { c.attended += 1; c.marked += 1 }
          else if (a.status === 'absent') { c.marked += 1 }
          else c.expected += 1
        }
        const venueNames = Object.fromEntries((venueRows || []).map(v => [v.id, v.name]))
        const mine = new Set((myStaff || []).map(r => r.session_id))
        let lastOpenedId = null
        try { lastOpenedId = localStorage.getItem('ls_last_register_session') } catch (e) { /* private mode */ }
        enriched = enriched.map(s => {
          const c = counts[s.id] || { signedIn: 0, attended: 0, expected: 0, marked: 0, total: 0 }
          return {
            ...s, ...c,
            venueName: venueNames[s.venue_id] || s.location || null,
            mine: mine.has(s.id) || s.lead_staff_id === session?.user?.id,
            lastOpened: s.id === lastOpenedId,
            registerTaken: !!(s.opened_at || s.register_opened_at || c.marked > 0),
          }
        })
      }
      // The bar's Registers badge is a job count now — registers not taken
      // plus people still signed in after the end — not "expected today",
      // which lit up all day and meant nothing by the evening.
      const classified = classifySessions(enriched)
      const stillIn = classified.finish.reduce((n, s) => n + (s.signedIn || 0), 0)
      const registerJobs = classified.live.filter(s => !s.registerTaken).length + stillIn
      setNavBadges({ registers: registerJobs, mentoring: mentoringCount || 0, volunteers: volunteerAsks + (newApplications || 0) })
      setTodaySessions(enriched)
      const now = new Date()
      setNextBarSession((ahead || []).find(s => s.status !== 'draft'
        && new Date(`${s.session_date}T${(s.start_time || '00:00:00')}`) > now) || null)
    }
    load()
    // A hidden tab has nobody looking at it; catch up when it is shown again.
    const tick = () => { if (!document.hidden) load() }
    const interval = setInterval(tick, 30000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(interval); document.removeEventListener('visibilitychange', tick) }
  }, [org?.id, session?.user?.id])

  const plan    = org?.plan || 'trial'
  const terms   = useTerms()
  const refreshOrgCtx = useOrg()?.refreshOrg
  // Module access is resolved centrally (see lib/moduleAccess) so the sidebar,
  // Hub and Calendar can't disagree, and so an active trial grants everything.
  // The Website add-on is switched on per organisation by LaunchSession, not
  // bought as a module, so it is read from my_website_state() and answered
  // here alongside the modules.
  const [websiteState, setWebsiteState] = useState(null)
  useEffect(() => {
    if (!org?.id) return
    let live = true
    supabase.rpc('my_website_state').then(({ data }) => { if (live) setWebsiteState(data || {}) })
    return () => { live = false }
  }, [org?.id])
  const websiteOn = !!websiteState?.enabled
  const baseHasModule = makeHasModule(org)
  const hasModule = key => (key === 'website' ? websiteOn : baseHasModule(key))
  // Sidebar entries the organisation has switched off in Settings > Display.
  const hiddenItems = React.useMemo(() => org?.hidden_nav_items || [], [org?.hidden_nav_items])
  const { levels: accessLevels } = useModuleAccess()
  const moduleLevel = makeModuleLevel(org, accessLevels)

  // Hiding the nav item is not enough: a bookmark or a shared ?tab= link
  // reaches the tab directly. Resolving a denied tab to a sentinel means every
  // `tab === '...'` branch below is false and the explanation renders instead,
  // without having to wrap twenty-five render lines in a conditional.
  const rawTab = tab
  const tabAccessKey = TAB_ACCESS_MODULE[rawTab]
  const tabLevel = tabAccessKey ? moduleLevel(tabAccessKey) : 'edit'
  const effectiveTab = tabLevel === 'none' ? '__no_access' : rawTab

  // Re-read at each day's step and at expiry, so a session left open counts
  // down and meets the read-only wall without needing a reload.
  const trialNow = useTrialClock(org)
  const onTrial = isTrialActive(org, trialNow)
  // Mirrors org_write_locked() in the database, which is what actually refuses
  // the writes. This only decides what we explain and when.
  const planEnded = isPlanEnded(org, trialNow)
  const [wallDismissed, setWallDismissed] = useState(false)
  // Settings opens on whichever section sent the user there, so "Choose a
  // plan" lands on Billing rather than on the organisation form.
  //
  // Seeded from ?section= so the same thing works for a link arriving from
  // outside the app -- Stripe's post-checkout redirect and the trial reminder
  // emails both deep-link straight to Billing.
  const [settingsSection, setSettingsSection] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('section') } catch (e) { return null }
  })
  const goToBilling = () => {
    setSettingsSection('billing')
    handleSetTab('settings')
  }
  // LaunchSession support access: the banner, Home's approval card and the
  // page-view log all read this one poll.
  const { access: supportAccess, refresh: refreshSupport } = useSupportAccess(!!session?.user?.id)
  const goToSupportSettings = () => {
    setSettingsSection('support')
    handleSetTab('settings')
  }
  const primary = org?.primary_color || '#1B9AAA'
  const orgName = org?.name || 'My Organisation'

  // Await the sign-out before navigating: replacing the location mid-flight can
  // tear the page down before Supabase has cleared the persisted session, which
  // leaves a stale token behind for the next load to pick up.
  const handleSignOut = async () => {
    try { await supabase.auth.signOut() } catch (e) { /* sign out best-effort */ }
    redirectToSignIn()
  }
  const userEmail = session?.user?.email || ''
  const [userProfile, setUserProfile] = useState(null)
  const [showProfile, setShowProfile] = useState(false)
  // Set by the setup wizard when the founder finishes it, or by Take the
  // tour in their profile.
  const [tourRole, setTourRole] = useState(() => pendingTour())
  const closeTour = () => { clearTour(); setTourRole(null) }
  const [sessionVersion, setSessionVersion] = useState(0)
  const bumpSessions = () => setSessionVersion(v => v + 1)

  useEffect(() => {
    if (!session?.user?.id) return
    supabase
      .from('user_profiles')
      .select('id, full_name, role, photo_url, more_pins')
      .eq('id', session.user.id)
      .single()
      .then(({ data }) => { if (data) setUserProfile(data) })
  }, [session?.user?.id])

  const refreshUserProfile = () => {
    if (!session?.user?.id) return
    supabase.from('user_profiles').select('id, full_name, role, photo_url, more_pins').eq('id', session.user.id).single()
      .then(({ data }) => { if (data) setUserProfile(data) })
  }

  const userName = userProfile?.full_name || userEmail.split('@')[0]
  const isAdmin = userProfile?.role === 'admin' || userProfile?.role === 'owner'
  // Managers can reach the Team tab -- approving people and setting module
  // access is their job -- without gaining the admin-only screens.
  const isManager = isAdmin || userProfile?.role === 'manager'
  const canUsePeopleHR = isManager && hasModule('hr') && moduleLevel('hr') !== 'none'
  const activeGroup = React.useMemo(() => groupContainingTab(tab), [tab])

  // Only offer creation of things this organisation actually has, and that this
  // user may create. An action that opens a locked screen is worse than no
  // action at all.
  // CREATE_ACTIONS carry their own ids, so they are matched to a hidden nav
  // entry by the tab they open rather than by id.
  const visibleOfficeTabs = React.useMemo(
    () => visibleItems(OFFICE_TABS, { hasModule, isAdmin, isManager, moduleLevel, hiddenItems }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org?.id, org?.modules, websiteOn, isAdmin, accessLevels, hiddenItems]
  )
  const officeTabKeys = React.useMemo(() => OFFICE_TABS.map(t => t.tab), [])

  // Mobile navigation is derived from the same nav data and the same access
  // filtering as the sidebar above, rather than from a second hardcoded list
  // that has to be remembered whenever the nav changes -- see mobileNav.js.
  const mobileDock = React.useMemo(
    () => dockDestinations({ hasModule, isAdmin, isManager, moduleLevel, hiddenItems })
      .map(d => ({ ...d, label: itemLabel(d, terms) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org?.id, org?.modules, websiteOn, isAdmin, terms, accessLevels, hiddenItems]
  )

  const mobileMoreSections = React.useMemo(
    () => moreSections(
      { hasModule, isAdmin, isManager, moduleLevel, hiddenItems },
      { exclude: mobileDock.map(d => d.tab), officeTabCount: visibleOfficeTabs.length },
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org?.id, org?.modules, websiteOn, isAdmin, accessLevels, hiddenItems, mobileDock, visibleOfficeTabs]
  )

  const prefersReducedMotion = useReducedMotion()

  const createHiddenTabs = React.useMemo(() => {
    const hiddenTabs = new Set(
      // OFFICE_TABS included: its modules are hideable in Settings but are no
      // longer sidebar rows, so without them hiding Forms would leave "New
      // Form" sitting in the Create menu.
      [...NAV_SECTIONS.flatMap(s => s.items), ...NAV_GROUPS.flatMap(g => g.items), ...OFFICE_TABS]
        .filter(i => hiddenItems.includes(i.id))
        .map(i => i.tab)
    )
    return CREATE_ACTIONS.filter(a => hiddenTabs.has(a.tab)).map(a => a.id)
  }, [hiddenItems])

  const createActions = React.useMemo(
    () => visibleItems(CREATE_ACTIONS, { hasModule, isAdmin, isManager, moduleLevel, hiddenItems: createHiddenTabs })
      .map(a => ({ ...a, label: a.label || `${a.labelPrefix || ''}${terms[a.termKey] || ''}`.trim() })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org?.id, org?.modules, websiteOn, isAdmin, terms, accessLevels, createHiddenTabs]
  )

  const helpAccess = React.useMemo(
    () => ({ hasModule, isAdmin, isManager, moduleLevel, hiddenItems }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org, websiteOn, isAdmin, isManager, accessLevels, hiddenItems]
  )

  const [unreadSubs, setUnreadSubs] = useState([])
  // Rows in the side menu whose page has sections of its own, and those
  // sections: they drop down under the row when you open it.
  const navSubItems = {
    office: {
      items: visibleOfficeTabs.map(t => ({ ...t, badge: t.badgeKey === 'forms' && unreadSubs.length ? unreadSubs.length : undefined })),
      isActive: sub => tab === sub.tab,
      select: sub => handleSetTab(sub.tab),
    },
    safeguarding: {
      items: SAFEGUARDING_VIEWS.map(v => ({ ...v, id: v.key })),
      isActive: sub => tab === 'safeguarding' && safeguardingView === sub.key,
      select: sub => handleSetTab('safeguarding', { subTab: { key: sub.key, token: Date.now() } }),
    },
  }
  useEffect(() => {
    if (!org?.id) return
    let cancelled = false
    const fetchUnread = () => {
      supabase.from('form_submissions')
        .select('id, created_at, org_forms(name)')
        .eq('org_id', org.id)
        .is('viewed_at', null)
        .order('created_at', { ascending: false })
        .limit(20)
        .then(({ data }) => { if (!cancelled) setUnreadSubs(data || []) })
    }
    fetchUnread()
    // No Realtime (iOS WebKit crash): poll, but not for a hidden tab.
    const tick = () => { if (!document.hidden) fetchUnread() }
    const interval = setInterval(tick, 45000)
    document.addEventListener('visibilitychange', tick)
    return () => { cancelled = true; clearInterval(interval); document.removeEventListener('visibilitychange', tick) }
  }, [org?.id])

  // Every count the mobile bar can show, in one shape, so the dock badges, the
  // More roll-up and the sheet all read from the same numbers.
  // Launch on a phone leads with today's register: live now, ended but still
  // open, or about to start. Re-read with the badge every 30 seconds, so the
  // item changes from "Open live register" to "Finish" as the session ends.
  // With several on at once, each row is named for its session; past three,
  // a last row opens Registers, where any of today's can be picked.
  const canOpenRegisters = hasModule('registers') && moduleLevel('registers') !== 'none' && !hiddenItems.includes('registers')
  // The bottom bar's moment and badges, from the same enriched sessions
  // the poll above maintains. Red is a job needing you; green is live.
  const barClassified = React.useMemo(
    () => classifySessions(todaySessions || []),
    [todaySessions],
  )
  const barStillSignedIn = barClassified.finish.reduce((n, s) => n + (s.signedIn || 0), 0)
  const barEndedSession = barClassified.finish[0] || barClassified.recentlyEnded || null
  const dockBadges = badgeState({
    attention: homeAttention,
    live: canOpenRegisters ? barClassified.live : [],
    stillSignedIn: canOpenRegisters ? barStillSignedIn : 0,
  })
  const openBarRegister = (s) => {
    if (!s) return handleSetTab('registers')
    try { localStorage.setItem('ls_last_register_session', s.id) } catch (e) { /* private mode */ }
    handleSetTab('registers', { sessionId: s.id })
  }
  const canLogInjury = ['owner', 'admin', 'manager', 'staff'].includes(userProfile?.role)
  const canMessageFamilies = canSendBroadcast({
    role: userProfile?.role,
    hasMessagingModule: hasModule('messaging') && !planEnded,
    messagingLevel: moduleLevel('messaging'),
  })

  // Create → Take a register: straight into the register on now; Registers
  // when there are several, or today's is later; a session for today when
  // there is nothing (a register always belongs to a session).
  const takeRegister = () => {
    const target = todaySessions ? registerTarget(todaySessions) : { kind: 'today' }
    if (target.kind === 'open') return handleSetTab('registers', { sessionId: target.sessionId })
    if (target.kind === 'plan' && moduleLevel('planner') === 'edit' && !planEnded) return handleSetTab('planner', { autoOpenWizard: true, planDate: target.date })
    return handleSetTab('registers')
  }

  // ── The header on every page but Home (which draws its own, from what it
  // has already loaded) and a register. Its search leans towards what the
  // page is about: young people first on theirs, sessions on the session
  // pages, each page's own actions ahead of the rest, and the pages beside
  // it in the side bar. Young people and sessions are read the first time
  // the box opens, and only for those who may open them.
  const headerIsMobile = useIsMobile()
  const headerToday = todayInLondon()
  const canOpen = k => hasModule(k) && moduleLevel(k) !== 'none' && !hiddenItems.includes(k)
  const searchSeesPeople = moduleLevel('people') !== 'none' && !hiddenItems.includes('children')
  const searchSeesSessions = ['planner', 'calendar', 'registers'].some(canOpen)
  const headerData = useHeaderSearchData({ orgId: org?.id, userId: session?.user?.id, people: searchSeesPeople, sessions: searchSeesSessions, today: headerToday })
  const headerBrand = React.useMemo(() => orgBrand(org), [org])
  const headerPage = React.useMemo(() => pageInfo(tab, terms), [tab, terms])
  const headerPages = React.useMemo(
    () => appPages({ hasModule, isAdmin, isManager, moduleLevel, hiddenItems }, terms),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [org?.id, org?.modules, websiteOn, isAdmin, isManager, terms, accessLevels, hiddenItems]
  )
  const headerActions = React.useMemo(
    () => orderActions(createActions.map(a => ({ key: a.id, label: a.label, icon: a.icon })), effectiveTab),
    [createActions, effectiveTab]
  )
  const headerSearch = React.useMemo(() => ({
    children: headerData.children, sessions: headerData.sessions, loading: headerData.loading, onOpen: headerData.load,
    today: headerToday, terms, focus: pageFocus(effectiveTab), pages: headerPages, actions: headerActions,
    nearby: nearbyPages(headerPage, headerPages), nearbyLabel: headerPage.section ? `Also in ${headerPage.section.label}` : 'Nearby',
  }), [headerData.children, headerData.sessions, headerData.loading, headerData.load, headerToday, terms, effectiveTab, headerPages, headerActions, headerPage])
  const pickHeaderResult = item => {
    if (item.kind === 'child') {
      // On the Safeguarding Hub a young person opens on their safeguarding
      // record; everywhere else, on their profile.
      handleSetTab(effectiveTab === 'safeguarding' ? 'safeguarding' : 'children', { openChildId: item.refId })
    } else if (item.kind === 'session') {
      // The Calendar moves to the session's day; elsewhere the session
      // opens in Sessions.
      if (effectiveTab !== 'calendar' && canOpen('planner')) handleSetTab('planner', { viewSessionId: item.refId })
      else if (canOpen('calendar')) handleSetTab('calendar', { date: item.date })
      else handleSetTab('registers')
    } else if (item.kind === 'page') {
      handleSetTab(item.tab)
    } else if (item.kind === 'action') {
      const a = createActions.find(x => x.id === item.key)
      if (a) (a.id === 'register' ? takeRegister() : handleSetTab(a.tab, CREATE_PAYLOADS[a.id] || undefined))
    }
  }
  // A session on now: the header says so, and opens its register.
  const liveNow = (todaySessions || []).find(s => snapshotPhase(s, new Date()) === 'live') || null

  const mobileBadges = React.useMemo(
    () => ({ ...navBadges, forms: unreadSubs.length }),
    [navBadges, unreadSubs.length]
  )
  const mobileMoreBadge = React.useMemo(
    () => totalBadges(mobileMoreSections, mobileBadges),
    [mobileMoreSections, mobileBadges]
  )

  // ── The More sheet's pins and live state ──────────────────────────────
  // Pins live on the person's profile (user_profiles.more_pins), so they
  // follow them between phones. localStorage mirrors the last saved set
  // so the sheet opens with the right pins before the profile read lands,
  // and a failed save still keeps the choice on this device. Null means
  // never chosen -- the sheet applies its defaults.
  const pinsStorageKey = session?.user?.id && org?.id
    ? `ls_more_pins:${org.id}:${session.user.id}` : null
  const [morePins, setMorePins] = React.useState(null)
  React.useEffect(() => {
    if (Array.isArray(userProfile?.more_pins)) { setMorePins(userProfile.more_pins); return }
    if (userProfile && pinsStorageKey) {
      try {
        const local = JSON.parse(localStorage.getItem(pinsStorageKey) || 'null')
        if (Array.isArray(local)) setMorePins(local)
      } catch (e) { /* private mode: defaults apply */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile?.more_pins, pinsStorageKey])
  const saveMorePins = (pins) => {
    setMorePins(pins)
    if (pinsStorageKey) {
      try { localStorage.setItem(pinsStorageKey, JSON.stringify(pins)) } catch (e) { /* mirror is best-effort */ }
    }
    if (session?.user?.id) {
      // Own row only; the update policy already holds it to that. A
      // failure leaves the local mirror standing rather than undoing
      // the tap in front of the person.
      supabase.from('user_profiles').update({ more_pins: pins }).eq('id', session.user.id)
        .then(({ error }) => { if (error) console.warn('More pins not saved to profile', error.message) })
    }
  }

  const moreRoleLabel = userProfile?.role
    ? `${userProfile.role.charAt(0).toUpperCase()}${userProfile.role.slice(1)} view`
    : null

  const selectMoreItem = (item) => {
    setShowMobileMore(false)
    if (item.action === 'qr') { setShowQRSheet(true); return }
    handleSetTab(item.tab, item.subTab ? { subTab: item.subTab } : undefined)
  }

  // Live state lines for the sheet's rows, from counts already loaded for
  // the bar plus three cheap reads taken when the sheet opens. Honest
  // numbers only: where a count is unavailable the row keeps its plain
  // hint rather than inventing one.
  const [moreCounts, setMoreCounts] = React.useState({})
  React.useEffect(() => {
    if (!showMobileMore || !org?.id) return undefined
    let cancelled = false
    const ids = new Set(mobileMoreSections.flatMap(sec => sec.items.map(i => i.id)))
    const reads = []
    if (ids.has('children')) {
      reads.push(supabase.from('children').select('id', { count: 'exact', head: true })
        .eq('org_id', org.id).eq('active', true)
        .then(({ count, error }) => (error || count == null ? null : ['children', count])))
    }
    if (ids.has('team')) {
      reads.push(supabase.from('user_profiles').select('id', { count: 'exact', head: true })
        .eq('org_id', org.id).eq('approval_status', 'pending')
        .then(({ count, error }) => (error || count == null ? null : ['teamPending', count])))
    }
    if (ids.has('fundraising')) {
      // Gift Aid ready comes through the aggregates RPC, which is the
      // permission-safe path: managers see totals, staff recording cash
      // never see donor-derived figures, exactly as in Fundraising.
      reads.push(supabase.rpc('fundraising_capabilities')
        .then(async ({ data: caps, error }) => {
          if (error || !caps?.aggregates) return null
          const { data, error: aggError } = await supabase.rpc('fundraising_aggregates')
          const ready = data?.gift_aid_ready
          if (aggError || !ready || !(ready.count > 0)) return null
          return ['giftAidReady', ready]
        })
        .catch(() => null))
    }
    Promise.all(reads).then(results => {
      if (cancelled) return
      const next = {}
      results.forEach(r => { if (r) next[r[0]] = r[1] })
      setMoreCounts(next)
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMobileMore, org?.id])

  const moreStateLines = React.useMemo(() => {
    const lines = {}
    const today = (todaySessions || []).filter(s => s.status !== 'draft' && !s.cancelled_at)
    const live = barClassified.live.length
    const sessionsLine = live > 0
      ? `${live} live now · ${today.length} on today`
      : today.length > 0
        ? `${today.length} on today`
        : `Nothing on today`
    if (todaySessions) { lines.calendar = sessionsLine; lines.planner = sessionsLine }
    if (live > 0) lines.registers = `${live} live now`
    if (homeAttention > 0) {
      lines.today = homeAttention === 1 ? '1 thing needs attention' : `${homeAttention} things need attention`
    }
    if (mobileBadges.volunteers > 0) {
      lines.volunteers = mobileBadges.volunteers === 1
        ? '1 waiting for a yes' : `${mobileBadges.volunteers} waiting for a yes`
    }
    if (mobileBadges.forms > 0) {
      lines.office = mobileBadges.forms === 1
        ? '1 unread form submission' : `${mobileBadges.forms} unread form submissions`
    }
    if (moreCounts.children != null) {
      lines.children = `${moreCounts.children} active ${(terms.people || 'young people')}`
    }
    if (moreCounts.teamPending > 0) {
      lines.team = moreCounts.teamPending === 1
        ? '1 person waiting for approval' : `${moreCounts.teamPending} people waiting for approval`
    }
    if (moreCounts.giftAidReady) {
      const amount = Number(moreCounts.giftAidReady.reclaim || 0)
      lines.fundraising = amount > 0
        ? `£${amount.toFixed(2)} Gift Aid ready to reclaim`
        : 'Gift Aid ready to reclaim'
    }
    return lines
  }, [todaySessions, barClassified, homeAttention, mobileBadges, moreCounts, terms])

  return (
    <div style={{ display: 'flex', height: '100dvh', background: 'var(--bg)', overflow: 'hidden' }}>
      {/* Installed on an iPhone, the white status bar text needs a dark
          strip behind it; on a phone in the browser, offer installing so it
          opens full screen next time. */}
      <StatusBarStrip color={orgBrand(org).base} />
      {isMobileBottomNav && <InstallAppPrompt org={org} />}

      {/* Not rendered over Settings: that is where the plan is chosen, and a
          wall covering the way out of it would be a trap. */}
      {planEnded && !wallDismissed && effectiveTab !== 'settings' && effectiveTab !== 'help' && (
        <PlanEndedWall
          org={org}
          isAdmin={isAdmin}
          onChoosePlan={goToBilling}
          onDismiss={() => setWallDismissed(true)}
        />
      )}

      {/* Owners and admins only: they are the ones who can bind the
          organisation. Never on top of the plan-ended wall. */}
      {isAdmin && !(planEnded && !wallDismissed) && (
        <LegalAcceptancePrompt userId={session?.user?.id} />
      )}

      {/* SIDEBAR */}
      <div style={{
        width: sidebarCollapsed ? 64 : 240,
        background: 'linear-gradient(165deg, var(--org-sidebar), var(--org-sidebar-end))',
        transition: isTablet ? 'transform 0.28s cubic-bezier(0.4,0,0.2,1)' : 'width 0.28s cubic-bezier(0.4,0,0.2,1)',
        display: isMobileBottomNav ? 'none' : 'flex', flexDirection: 'column', flexShrink: 0,
        borderRight: '1px solid rgba(255,255,255,0.06)',
        // Not 'hidden' when collapsed: flyout menus are absolutely positioned
        // outside the 64px rail and would be clipped away entirely.
        overflow: sidebarCollapsed ? 'visible' : 'hidden',
        position: isTablet ? 'fixed' : 'relative', top: isTablet ? 0 : undefined, left: isTablet ? 0 : undefined, bottom: isTablet ? 0 : undefined,
        zIndex: isTablet ? 960 : undefined,
        transform: isTablet ? (tabletNavOpen ? 'translateX(0)' : 'translateX(-100%)') : 'none',
        boxShadow: isTablet && tabletNavOpen ? '0 0 60px rgba(0,0,0,0.45)' : 'none',
      }}>
        <style>{`@keyframes pulse-dot{0%,100%{opacity:1;transform:scale(1)}50%{opacity:0.5;transform:scale(1.4)}}.sb-nav::-webkit-scrollbar{width:3px}.sb-nav::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.08);border-radius:99px}@keyframes sb-label-in{from{opacity:0;margin-left:-6px}to{opacity:1;margin-left:0}}.sb-rail-label{animation:sb-label-in 140ms ease-out}@media (prefers-reduced-motion: reduce){.sb-icon{transform:none!important;transition:none!important}.sb-rail-label{animation:none}}`}</style>
        <div style={{ position:'absolute',top:-60,left:-60,width:200,height:200,borderRadius:'50%',background:`radial-gradient(circle, var(--org-a10), transparent 70%)`,pointerEvents:'none',zIndex:0 }} />
        <div style={{ position:'absolute',bottom:80,right:-40,width:160,height:160,borderRadius:'50%',background:'radial-gradient(circle, var(--org-secondary), transparent 70%)',opacity:0.15,pointerEvents:'none',zIndex:0 }} />

        {/* COLLAPSE BUTTON — desktop only; tablet uses the burger to open/close instead */}
        {!isTablet && (
        <button
          onClick={() => setSidebarCollapsed(c => !c)}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          style={{ position: 'absolute', top: 20, right: -10, width: 20, height: 20, borderRadius: '50%', background: '#1E2A3A', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, zIndex: 10, transition: 'all 0.15s' }}
          onMouseEnter={e => { e.currentTarget.style.background = '#2A3A4A'; e.currentTarget.style.color = '#fff' }}
          onMouseLeave={e => { e.currentTarget.style.background = '#1E2A3A'; e.currentTarget.style.color = 'rgba(255,255,255,0.5)' }}
        >
          {sidebarCollapsed ? '›' : '‹'}
        </button>
        )}

        {/* ORG HEADER */}
        <div style={{ padding: '16px 12px 14px', borderBottom: `1px solid var(--org-a10)`, background: `linear-gradient(180deg, var(--org-a10), transparent)`, position: 'relative', overflow: 'hidden' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 2, background: `linear-gradient(90deg, ${primary}, var(--org-a20))` }} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src={org?.logo_url || FALLBACK_LOGO_URL} alt={orgName} style={{ width: sidebarCollapsed ? 38 : 48, height: sidebarCollapsed ? 38 : 48, borderRadius: 10, objectFit: 'contain', flexShrink: 0, background: 'var(--logo-backdrop)', padding: 3, border: `1.5px solid var(--org-a20)` }} />
            {!sidebarCollapsed && <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'var(--font-display, sans-serif)' }}>{orgName}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                <div style={{ width: 5, height: 5, borderRadius: '50%', background: '#22C55E', flexShrink: 0, boxShadow: '0 0 4px #22C55E' }} />
                {/* The plan's name, not its key: this showed PLATFORM_OFFICE_BRANDI… */}
                <span title={planLabel(plan)} style={{ background: primary + '25', color: 'var(--org-ink)', borderRadius: 6, padding: '1px 7px', fontSize: 9.5, fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.8, border: `1px solid var(--org-a20)`, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{planLabel(plan)}</span>
              </div>
            </div>}
          </div>
        </div>

        {/* CREATE */}
        <CreateMenu
          actions={createActions}
          primary={primary}
          collapsed={sidebarCollapsed}
          onSelect={a => (a.id === 'register' ? takeRegister() : handleSetTab(a.tab, CREATE_PAYLOADS[a.id] || undefined))}
        />

        {/* NAV */}
        <NavVisibleContext.Provider value={isTablet ? tabletNavOpen : true}>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>

        <div style={{ padding: '0 8px 6px', flexShrink: 0 }}>
          <SidebarItem icon="🏠" label="Home" active={tab === 'home'} primary={primary}
            collapsed={sidebarCollapsed} onClick={() => handleSetTab('home')} />
          {isAdmin && (
            <SidebarItem icon="⚡" label="Today" active={tab === 'today'} primary={primary}
              collapsed={sidebarCollapsed} onClick={() => handleSetTab('today')} />
          )}
        </div>
        <div style={{ height: 1, margin: '0 12px 10px', background: 'rgba(255,255,255,0.06)', flexShrink: 0 }} />

        <div className="sb-nav" style={{ flex: 1, padding: '0 8px 8px', overflowY: 'auto' }}>

          {NAV_SECTIONS.map(section => {
            const items = visibleItems(section.items, { hasModule, isAdmin, isManager, moduleLevel, hiddenItems })
            if (!items.length) return null
            return (
              <SidebarSection key={section.id} title={section.label} collapsed={sidebarCollapsed}>
                {items.map(item => {
                  const label = item.label || terms[item.termKey] || item.id
                  const active = isItemActive(item, tab)
                  const badge = item.badgeKey === 'forms' && unreadSubs.length ? unreadSubs.length
                    : item.badgeKey === 'volunteers' && navBadges.volunteers ? navBadges.volunteers : undefined
                  const subItems = navSubItems[item.id]
                  if (!subItems) {
                    return (
                      <SidebarItem key={item.id} icon={item.icon} label={label} active={active}
                        primary={primary} collapsed={sidebarCollapsed} badge={badge}
                        onClick={() => handleSetTab(item.tab)} />
                    )
                  }
                  // Open while you are on the page, unless you folded it away.
                  const openKey = `sub:${item.id}`
                  const open = active && openGroups[openKey] !== false
                  return (
                    <SidebarParentItem
                      key={item.id}
                      icon={item.icon}
                      label={label}
                      active={active}
                      open={open}
                      badge={open ? undefined : badge}
                      primary={primary}
                      collapsed={sidebarCollapsed}
                      subItems={subItems.items}
                      isSubActive={subItems.isActive}
                      onSelectSub={subItems.select}
                      onClick={() => {
                        if (active) { setOpenGroups(g => ({ ...g, [openKey]: !open })); return }
                        setOpenGroups(g => ({ ...g, [openKey]: true }))
                        handleSetTab(item.tab, undefined, { keepNavOpen: true })
                      }}
                    />
                  )
                })}
              </SidebarSection>
            )
          })}

          <div style={{ height: 1, margin: '4px 12px 12px', background: 'rgba(255,255,255,0.06)' }} />

          {NAV_GROUPS.map(group => {
            const items = visibleItems(group.items, { hasModule, isAdmin, isManager, moduleLevel, hiddenItems })
            if (!items.length) return null
            const active = activeGroup === group.id
            return (
              <SidebarCollapsibleGroup
                key={group.id}
                label={group.label}
                icon={group.icon}
                primary={primary}
                collapsed={sidebarCollapsed}
                open={!!openGroups[group.id] || active}
                hasActiveChild={active}
                items={items}
                tab={tab}
                onSelect={item => handleSetTab(item.tab)}
                onToggle={() => setOpenGroups(g => ({ ...g, [group.id]: !(g[group.id] || active) }))}
              >
                {items.map(item => (
                  <SidebarItem
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    active={isItemActive(item, tab)}
                    primary={primary}
                    indent
                    muted
                    onClick={() => handleSetTab(item.tab)}
                  />
                ))}
              </SidebarCollapsibleGroup>
            )
          })}

          {isAdmin && (
            <>
              <div style={{ height: 1, margin: '12px 12px', background: 'rgba(255,255,255,0.06)' }} />
              <SidebarCollapsibleGroup
                label="Organisation"
                icon="⚙️"
                primary={primary}
                collapsed={sidebarCollapsed}
                open={!!openGroups.organisation || ORG_TABS.includes(tab)}
                hasActiveChild={ORG_TABS.includes(tab)}
                items={ORG_ITEMS}
                tab={tab}
                onSelect={item => handleSetTab(item.tab)}
                onToggle={() => setOpenGroups(g => ({
                  ...g,
                  organisation: !(g.organisation || ORG_TABS.includes(tab)),
                }))}
              >
                {ORG_ITEMS.map(item => (
                  <SidebarItem
                    key={item.id}
                    icon={item.icon}
                    label={item.label}
                    active={item.tab === tab}
                    primary={primary}
                    indent
                    muted
                    onClick={() => handleSetTab(item.tab)}
                  />
                ))}
              </SidebarCollapsibleGroup>
            </>
          )}
        </div>
        </div>
        </NavVisibleContext.Provider>

        {/* USER PROFILE */}
        <ProfileMenu
          userName={userName}
          roleLabel={userProfile?.role || userEmail}
          photoUrl={userProfile?.photo_url}
          primary={primary}
          collapsed={sidebarCollapsed}
          items={PROFILE_MENU_ITEMS.filter(i => !i.adminOnly || isAdmin)}
          onSelect={item => {
            if (item.id === 'signout') { handleSignOut(); return }
            if (item.id === 'profile') { setShowProfile(true); return }
            if (item.tab) handleSetTab(item.tab)
          }}
        />
      </div>

      <AnimatePresence>
        {isTablet && tabletNavOpen && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setTabletNavOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15,23,42,0.55)",
              zIndex: 955,
            }}
          />
        )}
      </AnimatePresence>

      {isTablet && (
        <button
          onClick={() => setTabletNavOpen(v => !v)}
          title={tabletNavOpen ? 'Close menu' : 'Open menu'}
          style={{
            position: 'fixed', left: tabletNavOpen ? 240 : 0, top: '50%', transform: 'translateY(-50%)', zIndex: 970,
            width: 26, height: 64, borderRadius: '0 14px 14px 0', border: '1px solid rgba(255,255,255,0.12)', borderLeft: 'none',
            background: '#0D1117', color: 'rgba(255,255,255,0.75)', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14,
            boxShadow: '4px 0 20px -6px rgba(0,0,0,0.5)', transition: 'left 0.28s cubic-bezier(0.4,0,0.2,1)',
          }}
        >
          {tabletNavOpen ? '‹' : '☰'}
        </button>
      )}

      {/* MAIN CONTENT */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0, paddingTop: isMobileBottomNav ? 'env(safe-area-inset-top, 0px)' : 0, paddingBottom: isMobileBottomNav ? 'calc(58px + env(safe-area-inset-bottom, 0px))' : 0 }}>
        <div id="ls-main-scroll" style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', display: 'flex', flexDirection: 'column', WebkitOverflowScrolling: 'touch' }}>
          {tab !== 'registers' && tab !== 'home' && (
            <AppHeader
              org={org} brand={headerBrand} orgName={orgName} page={headerPage}
              live={!!liveNow} liveTitle={liveNow?.title}
              onLive={liveNow && canOpenRegisters ? () => handleSetTab('registers', { sessionId: liveNow.id }) : undefined}
              isMobile={headerIsMobile} still={!!prefersReducedMotion} pad={headerIsMobile ? 16 : 22}
              userId={session?.user?.id} userProfile={userProfile} userName={userName}
              avatar={userProfile?.photo_url ? <SignedImg bucket="staff-photos" src={userProfile.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
              onAvatarClick={() => setShowProfile(true)}
              bell={<NotificationBell userId={session?.user?.id} orgId={org?.id} primary={primary} onNavigate={handleSetTab} onDeepLink={applyDeepLink} />}
              search={headerSearch} onPick={pickHeaderResult}
            />
          )}
          <SupportBanner
            access={supportAccess} refresh={refreshSupport} tab={effectiveTab}
            pageName={effectiveTab === 'settings' && settingsSection ? `Settings, ${settingsSection}` : pageLabel(effectiveTab === '__no_access' ? '' : effectiveTab, ALL_MODULES)}
            onReview={goToSupportSettings}
          />
          {planEnded
            ? <ReadOnlyBanner org={org} isAdmin={isAdmin} onChoosePlan={goToBilling} />
            : effectiveTab !== 'home' && <TrialBanner org={org} now={trialNow} isAdmin={isAdmin} onChoosePlan={goToBilling} />}
          {effectiveTab === '__no_access' && (
            <NoModuleAccess
              label={(ACCESS_MODULES.find(m => m.key === tabAccessKey) || {}).label || 'This area'}
              icon={(ACCESS_MODULES.find(m => m.key === tabAccessKey) || {}).icon}
              onNavigate={handleSetTab}
            />
          )}
          {tabLevel === 'view' && <ViewOnlyBanner />}

          {/* Office's sub-tabs all live inside one shell, so they share a key:
              keying them separately would tear the shell down and rebuild it
              (losing its state and refetching) every time you moved between
              Forms and Payments. */}
          <TabTransition
            tabKey={officeTabKeys.includes(effectiveTab) ? 'office' : effectiveTab}
            enabled={isMobileBottomNav && !prefersReducedMotion}
          >
          {/* ── BASE MODULES — always free ── */}
          {effectiveTab === 'today'      && (isAdmin
            ? <Today key={`${org.id}:${session.user.id}`} org={org} userProfile={userProfile} onNavigate={handleSetTab} newResponses={unreadSubs.length}
                access={{
                  schedule: moduleLevel('planner') !== 'none' || moduleLevel('calendar') !== 'none',
                  planner: moduleLevel('planner') !== 'none' && !hiddenItems.includes('planner'),
                  plannerEdit: moduleLevel('planner') === 'edit' && !hiddenItems.includes('planner') && !planEnded,
                  calendar: moduleLevel('calendar') !== 'none' && !hiddenItems.includes('calendar'),
                  registers: hasModule('registers') && moduleLevel('registers') !== 'none' && !hiddenItems.includes('registers'),
                  registerEdit: hasModule('registers') && moduleLevel('registers') === 'edit' && !hiddenItems.includes('registers'),
                  broadcasts: hasModule('messaging') && moduleLevel('messaging') !== 'none' && !hiddenItems.includes('messaging'),
                  broadcastsSend: canMessageFamilies && !hiddenItems.includes('messaging'),
                  hr: canUsePeopleHR && !hiddenItems.includes('hr'),
                  forms: visibleOfficeTabs.some(t => t.tab === 'forms'),
                  office: visibleOfficeTabs.length > 0,
                  risk: hasModule('risk_assessments') && moduleLevel('risk_assessments') !== 'none' && !hiddenItems.includes('risk_assessments'),
                }} />
            : <RestrictedModule label="Today" icon="⚡" onNavigate={handleSetTab} />)}
          {effectiveTab === 'home'       && <Hub key={sessionVersion} org={org} session={session} onNavigate={handleSetTab} onDeepLink={applyDeepLink} userProfile={userProfile} onAvatarClick={() => setShowProfile(true)} onAttentionCount={setHomeAttention} />}
          {effectiveTab === 'planner'    && <SessionPlanner org={org} session={session} onSessionSaved={bumpSessions} initialReflectSessionId={reflectSessionId} autoOpenWizard={autoOpenWizard} initialEditSessionId={editSessionId} initialEditStep={editStep} initialPlanDate={planPreset?.date} initialPlanType={planPreset?.type} initialViewSessionId={viewSessionId} initialFocusSessionId={focusSessionId} autoOpenDuplicate={openDuplicate} onNavigate={handleSetTab} userRole={userProfile?.role} />}
          {effectiveTab === 'projects'   && <ProjectOverview org={org} session={session} projectId={openProjectId} onNavigate={handleSetTab} onBack={() => handleSetTab('projects_list')} />}
          {effectiveTab === 'projects_list' && <ProjectsList org={org} session={session} onNavigate={handleSetTab} />}
          {effectiveTab === 'calendar'   && <Calendar key={sessionVersion} org={org} session={session} onNavigate={handleSetTab} initialDate={calendarDate} jump={calendarJump}
                access={{
                  plan: moduleLevel('planner') === 'edit' && moduleLevel('calendar') === 'edit' && !hiddenItems.includes('planner') && !planEnded,
                  planner: moduleLevel('planner') !== 'none' && !hiddenItems.includes('planner'),
                  registers: hasModule('registers') && moduleLevel('registers') !== 'none' && !hiddenItems.includes('registers'),
                  risk: hasModule('risk_assessments') && moduleLevel('risk_assessments') !== 'none' && !hiddenItems.includes('risk_assessments'),
                  bookings: hasModule('resource_booking') && moduleLevel('resource_booking') !== 'none' && !hiddenItems.includes('resource_booking'),
                  funding: hasModule('fundraising') && moduleLevel('fundraising') !== 'none' && !hiddenItems.includes('fundraising'),
                }} />}
          {effectiveTab === 'events_trips' && <EventsTrips org={org} session={session} onNavigate={handleSetTab} />}
          {effectiveTab === 'children'    && <ChildrenGate org={org} session={session}><ChildrenDirectory org={org} session={session} onNavigate={handleSetTab} initialOpenRequestsTab={openRegRequestsTab} initialOpenChildId={openProfileChildId} initialFocus={peopleFocus}
                canOpenMap={hasModule('reports') && moduleLevel('reports') !== 'none' && !hiddenItems.includes('reports')}
                canOpenSafeguarding={hasModule('safeguarding') && moduleLevel('safeguarding') !== 'none' && !hiddenItems.includes('safeguarding')} /></ChildrenGate>}
          {effectiveTab === 'medical_alerts' && <MedicalAlerts org={org} session={session} onNavigate={handleSetTab} />}
          {/* Rendered inside Office below. */}
          {effectiveTab === 'settings'   && (isAdmin ? <Settings key={settingsSection || 'default'} org={org} session={session} userProfile={userProfile} initialSection={settingsSection || undefined} onOpenHelp={() => handleSetTab('help')} onOpenPolicies={() => handleSetTab('policies')} /> : <RestrictedModule label="Settings" icon="⚙️" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'help' && (
            <Suspense fallback={null}>
              <HelpCentre key={helpKey} access={helpAccess} email={userEmail} fromPage={helpFrom ? pageLabel(helpFrom, ALL_MODULES) : ''}
                onNavigate={handleSetTab} onStartTour={isAdmin ? () => setTourRole('owner') : undefined} />
            </Suspense>
          )}
          {effectiveTab === 'team' && (isManager ? <TeamCentre org={org} session={session} userProfile={userProfile} onNavigate={handleSetTab} hasHR={canUsePeopleHR} /> : <RestrictedModule label="Team" icon="👥" onNavigate={handleSetTab} />)}
          {effectiveTab === 'branding'   && (isAdmin ? <Settings org={org} session={session} userProfile={userProfile} initialSection="branding" /> : <RestrictedModule label="Branding" icon="🎨" onNavigate={handleSetTab} onTrial={onTrial} />)}

          {/* ── DELIVERY PACK ── */}
          {effectiveTab === 'registers'  && (hasModule('registers')  ? <Registers key={registersKey} org={org} session={session} onNavigate={handleSetTab} autoOpenAdd={autoOpenAddChild} canOpenRegister={tabLevel === 'edit'} /> : <LockedModule moduleKey="registers"  label="Registers"  icon="📋" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'volunteers' && (hasModule('volunteers') ? <Volunteers org={org} session={session} autoOpenInvite={autoOpenInviteVolunteer} addToSession={volunteerSessionTarget} onNavigate={handleSetTab} />                   : <LockedModule moduleKey="volunteers" label="Volunteers" icon="❤️" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'messaging'  && (hasModule('messaging')  ? <Messaging org={org} session={session} initialThreadId={initialThreadId} readOnly={tabLevel === 'view'} />                   : <LockedModule moduleKey="messaging"  label="Messaging"  icon="💬" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'broadcast_station' && (hasModule('messaging')
            ? <BroadcastStation key={`${org.id}:${session.user.id}`} org={org} canSend={canMessageFamilies && tabLevel === 'edit'} canSeeSessions={searchSeesSessions} mailingList={hasModule('messaging') && moduleLevel('messaging') !== 'none' && !hiddenItems.includes('newsletter')} website={websiteOn} onNavigate={handleSetTab} onLog={hiddenItems.includes('messages_log') ? null : () => handleSetTab('messages_log')} />
            : <LockedModule moduleKey="messaging" label="Broadcast Station" icon="📣" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'messages_log' && (hasModule('messaging') ? <MessagesLog org={org} session={session} userProfile={userProfile} /> : <LockedModule moduleKey="messaging" label="Messages log" icon="💬" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {/* Newsletter is rendered inside Office below. */}

          {/* ── SAFEGUARDING PACK ── */}
          {effectiveTab === 'safeguarding'    && (hasModule('safeguarding')    ? <SafeguardingHub org={org} session={session} isAdmin={isAdmin} onNavigate={handleSetTab} initialOpenConcernId={openConcernId} initialOpenCaseId={openCaseId} initialOpenChildId={openSgChildId} initialSubTab={safeguardingSubTab} onTabChange={setSafeguardingView}
                access={{
                  registers: hasModule('registers') && moduleLevel('registers') !== 'none' && !hiddenItems.includes('registers'),
                  medical: moduleLevel('medical_alerts') !== 'none' && !hiddenItems.includes('medical_alerts'),
                  risk: hasModule('risk_assessments') && moduleLevel('risk_assessments') !== 'none' && !hiddenItems.includes('risk_assessments'),
                  people: moduleLevel('people') !== 'none' && !hiddenItems.includes('children'),
                }} />                           : <LockedModule moduleKey="safeguarding"    label="Safeguarding Hub"    icon="🛡️" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {/* Forms is rendered inside Office below. */}
          {effectiveTab === 'risk_assessments' && (hasModule('risk_assessments') ? <RiskAssessments org={org} session={session} initialOpenAssessmentId={openAssessmentId} userProfile={userProfile} />                    : <LockedModule moduleKey="risk_assessments" label="Risk Assessments" icon="🛡️" onNavigate={handleSetTab} onTrial={onTrial} />)}

          {/* ── GROWTH PACK ── */}
          {effectiveTab === 'reports'         && (hasModule('reports')         ? <Reports key={org.id} org={org} canOpenForms={canOpen('forms')} session={session} userProfile={userProfile} onNavigate={handleSetTab} initialReport={openReportKey} initialMapFocus={mapFocus} />                                : <LockedModule moduleKey="reports"         label="Reports"           icon="📊" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'impact_outcomes' && (hasModule('impact_outcomes') ? <ImpactOutcomes org={org} session={session} isAdmin={isAdmin} onNavigate={handleSetTab} canSeeReports={hasModule('reports')} />                        : <LockedModule moduleKey="impact_outcomes" label="Impact & Outcomes" icon="🌱" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {effectiveTab === 'fundraising'     && (hasModule('fundraising')     ? <Fundraising org={org} session={session} isAdmin={isAdmin} />                           : <LockedModule moduleKey="fundraising"     label="Fundraising"       icon="💷" onNavigate={handleSetTab} onTrial={onTrial} />)}

          {/* ── OPERATIONS PACK ── */}
          {/* HR, Payments and Resource Booking are rendered inside Office below. */}

          {/* ── LEGACY / COMING SOON ── */}
          {effectiveTab === 'mentoring'    && (hasModule('mentoring') ? <Mentoring org={org} session={session} /> : <LockedModule moduleKey="mentoring" label="Mentoring" icon="🤝" onNavigate={handleSetTab} onTrial={onTrial} />)}
          {/* Parent Portal is rendered inside Office below. */}

          {/* ── OFFICE — one row in the sidebar, five modules behind it ──
              Every module keeps the guard it had before: the checks below are
              the same expressions, moved rather than rewritten. Office is only
              a shell around them. */}
          {(effectiveTab === 'office' || officeTabKeys.includes(effectiveTab)) && (
            visibleOfficeTabs.length === 0 ? (
              <RestrictedModule label="Office" icon="🗂" onNavigate={handleSetTab} />
            ) : (
              <Office
                org={org}
                tabs={visibleOfficeTabs}
                badges={{ forms: unreadSubs.length }}
                subTab={effectiveTab}
                onSelect={handleSetTab}
              >
  {effectiveTab === 'office' && (
    <OfficeOverview org={org} tabs={visibleOfficeTabs} onSelect={handleSetTab} newResponses={unreadSubs.length} unread={unreadSubs} userRole={userProfile?.role} />
  )}
  {effectiveTab === 'newsletter' && (hasModule('messaging')  ? <NewsletterStudio org={org} session={session} openView={newsletterView} />            : <LockedModule moduleKey="messaging"  label="Newsletter" icon="📨" onNavigate={handleSetTab} onTrial={onTrial} />)}
  {effectiveTab === 'forms'           && (hasModule('forms')           ? <Forms key={org.id} org={org} session={session} isAdmin={isAdmin} askAbout={feedbackSession} initialSection={formsSection} onNavigate={handleSetTab} />                                  : <LockedModule moduleKey="forms"           label="Forms"           icon="📝" onNavigate={handleSetTab} onTrial={onTrial} />)}

  {/* HR is part of the Office add-on. Team and Volunteers keep their own
      rows under People for every plan. */}
  {effectiveTab === 'hr' && (canUsePeopleHR
    ? <HR key={`${org.id}:${session?.user?.id}`} org={org} session={session} userProfile={userProfile} onNavigate={handleSetTab}
        showVolunteers={hasModule('volunteers') && moduleLevel('volunteers') !== 'none' && !hiddenItems.includes('volunteers')} />
    : isManager
      ? <LockedModule moduleKey="hr" label="HR" icon="🧑‍💼" onNavigate={handleSetTab} onTrial={onTrial} />
      : <RestrictedModule label="HR" icon="🧑‍💼" onNavigate={handleSetTab} />)}
  {effectiveTab === 'payments'         && (userProfile?.role === 'volunteer' ? <RestrictedModule label="Payments" icon="💳" onNavigate={handleSetTab} /> : hasModule('payments')         ? <Payments org={org} session={session} isAdmin={isAdmin} />         : <LockedModule moduleKey="payments"         label="Payments"         icon="💳" onNavigate={handleSetTab} onTrial={onTrial} />)}
  {effectiveTab === 'resource_booking' && (hasModule('resource_booking') ? <ResourceCentre org={org} session={session} />                    : <LockedModule moduleKey="resource_booking" label="Resource Booking" icon="🗓️" onNavigate={handleSetTab} onTrial={onTrial} />)}
  {effectiveTab === 'templates'  && (isAdmin ? <Templates org={org} session={session} onNavigate={handleSetTab} /> : <RestrictedModule label="Templates" icon="🗂" onNavigate={handleSetTab} onTrial={onTrial} />)}
  {effectiveTab === 'policies' && <PoliciesLibrary org={org} userRole={userProfile?.role} userId={session?.user?.id} />}
  {effectiveTab === 'parent_portal' && <ComingSoonModule icon="👨‍👧" label="Parent Portal" desc="Give parents a window into their child's journey. Coming soon." />}
              </Office>
            )
          )}

          {/* The Website page stands on its own: inside the Office block above
              it never rendered, because that block draws only Office tabs. */}
          {effectiveTab === 'website' && <WebsiteHub org={org} userRole={userProfile?.role} userId={session?.user?.id} onStateChange={setWebsiteState}
            onNavigate={handleSetTab} newsletterAccess={hasModule('messaging') && moduleLevel('messaging') !== 'none'} />}

          {/* ── CATCH-ALL ── */}
          {!['home','help','planner','calendar','events_trips','children','medical_alerts','team','templates','settings','branding','registers','volunteers','messaging','broadcast_station','messages_log','newsletter','safeguarding','forms','risk_assessments','reports','impact_outcomes','fundraising','hr','payments','resource_booking','mentoring','parent_portal','projects','projects_list','today','office','policies','website','__no_access'].includes(effectiveTab)
            // Every Office tab renders inside Office above; missing one here put
            // "This module is being built" under Policies (3 Dec 2026).
            && !officeTabKeys.includes(effectiveTab) && (
            <ComingSoonModule icon={ALL_MODULES.find(m => m.key === tab)?.icon || '🚧'} label={ALL_MODULES.find(m => m.key === tab)?.label || tab} desc="This module is being built." />
          )}
          </TabTransition>
        </div>

        {/* Mobile More sheet: the organisation's own space -- search,
            Needs you, pins, then every area as a compact row. See
            mobilenav/MoreSheet.jsx; destinations and gates come from
            mobileNav.js, the same derivation the dock uses. */}
        <AnimatePresence>
        {isMobileBottomNav && showMobileMore && (
          <MoreSheet
            org={org}
            terms={terms}
            sections={mobileMoreSections}
            badges={mobileBadges}
            attention={homeAttention}
            registerJobs={canOpenRegisters ? (dockBadges.registersNotTaken + barStillSignedIn) : 0}
            liveCount={canOpenRegisters ? barClassified.live.length : 0}
            stateLines={moreStateLines}
            savedPins={morePins}
            onPinsChange={saveMorePins}
            currentTab={tab}
            roleLabel={moreRoleLabel}
            onSelect={selectMoreItem}
            onClose={() => setShowMobileMore(false)}
          />
        )}
        </AnimatePresence>

        {isMobileBottomNav && (
          <MobileBottomNav
            tab={tab}
            onNavigate={handleSetTab}
            destinations={mobileDock}
            badges={mobileBadges}
            dockBadges={dockBadges}
            moreBadge={mobileMoreBadge}
            org={org}
            terms={terms}
            moment={barClassified.moment}
            liveSessions={canOpenRegisters ? barClassified.live : []}
            endedSession={barEndedSession}
            nextSession={barClassified.soon[0] || nextBarSession}
            stillSignedIn={barStillSignedIn}
            onOpenMore={() => setShowMobileMore(true)}
            onNewSession={() => handleSetTab('planner', { autoOpenWizard: true })}
            onPayments={() => handleSetTab('payments')}
            onCreateForm={() => handleSetTab('forms')}
            onReportIncident={() => { setShowProfile(false); setShowReportIncident(true) }}
            onAddVolunteer={() => handleSetTab('volunteers')}
            onScanQR={() => { setShowProfile(false); setShowQRSheet(true) }}
            onOpenRegister={canOpenRegisters ? openBarRegister : null}
            onLogInjury={(s) => { setShowProfile(false); setInjurySession(s || null) }}
            onMessageFamilies={(s) => { if (s) setBroadcastSession(s) }}
            onReviewSession={(s) => { if (s) handleSetTab('planner', { reflectSessionId: s.id }) }}
            onViewAccidentBook={hasModule('safeguarding') ? () => handleSetTab('safeguarding', { subTab: 'injuries' }) : null}
            canLogInjury={canLogInjury}
            canMessage={canMessageFamilies}
          />
        )}
        {showQRSheet && <QRShareSheet org={org} onClose={() => setShowQRSheet(false)} />}
        {injurySession !== undefined && (
          <InjuryForm
            org={org}
            userProfile={userProfile}
            session={injurySession ? {
              id: injurySession.id,
              title: injurySession.title,
              location: injurySession.venueName || injurySession.location || null,
            } : null}
            onClose={() => setInjurySession(undefined)}
            onSaved={() => {}}
            onOpenBook={hasModule('safeguarding') ? () => {
              setInjurySession(undefined)
              handleSetTab('safeguarding', { subTab: 'injuries' })
            } : undefined}
          />
        )}
        {broadcastSession && canMessageFamilies && (
          <BroadcastSheet
            key={broadcastSession.id}
            org={org}
            session={broadcastSession}
            onClose={() => setBroadcastSession(null)}
          />
        )}
        {showReportIncident && (
          <>
            <div onClick={() => setShowReportIncident(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 999, backdropFilter: 'blur(4px)' }} />
            <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: 'min(620px,96vw)', maxHeight: '92dvh', overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 24, zIndex: 1000, boxShadow: '0 32px 80px rgba(0,0,0,0.4)', paddingBottom: 'env(safe-area-inset-bottom)' }}>
              <CauseForConcernForm
                org={org}
                session={session}
                onClose={() => setShowReportIncident(false)}
                onSubmitted={() => {}}
              />
            </div>
          </>
        )}
      </div>
      {registerSheetId && (
        <RegisterSheet key={registerSheetId} sessionId={registerSheetId} org={org}
          authUserId={session?.user?.id} userRole={userProfile?.role} onNavigate={handleSetTab}
          onClosedRegister={id => openPastRegister(id, backLabelFor(tab))}
          onClose={() => { setRegisterSheetId(null); try { const params = new URLSearchParams(window.location.search); params.delete('session'); window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`) } catch (e) {} bumpSessions(); setRegistersKey(k => k + 1) }} />
      )}
      {pastRegister && hasModule('registers') && moduleLevel('registers') === 'edit' && (
        <PastRegisterPage key={pastRegister.id} sessionId={pastRegister.id} org={org}
          authUserId={session?.user?.id} userRole={userProfile?.role} backLabel={pastRegister.backLabel}
          onNavigate={handleSetTab} onClose={closePastRegister}
          onOpenLive={id => { setPastRegister(null); setRegisterParam(null); setRegisterSheetId(id) }} />
      )}
      <AnimatePresence>
      {showProfile && (
        <ProfilePage
          key="profile"
          session={session}
          org={org}
          onClose={() => setShowProfile(false)}
          onSignOut={() => { setShowProfile(false); handleSignOut() }}
          onProfileUpdate={refreshUserProfile}
          onStartTour={isAdmin ? () => { setShowProfile(false); setTourRole('owner') } : undefined}
          onOpenHelp={() => handleSetTab('help')}
          dockClearance={isMobileBottomNav ? 'calc(58px + env(safe-area-inset-bottom, 0px))' : null}
        />
      )}
      </AnimatePresence>
      {/* The owner tour is for whoever runs the organisation. Waits for the
          profile so it can greet them by name. */}
      {/* After signing in, owners and admins without a logo are asked to add
          their logo and colours. Never on top of the welcome tour. */}
      {!tourRole && userProfile && isAdmin && (
        <BrandNudge org={org} role={userProfile.role} userId={session?.user?.id}
          onOpenBranding={() => handleSetTab('branding')} onSaved={() => { try { refreshOrgCtx?.() } catch (e) { /* the page still shows the new brand */ } }} />
      )}
      {tourRole && userProfile && (tourRole !== 'owner' || isAdmin) && (
        <Suspense fallback={null}>
          <WelcomeTour
            role={tourRole}
            org={org}
            firstName={(userProfile.full_name || '').trim().split(/\s+/)[0]}
            onClose={closeTour}
            onNavigate={t => { closeTour(); handleSetTab(t) }}
          />
        </Suspense>
      )}
    </div>
  )
}
