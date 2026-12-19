import React, { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { teamMinutes, isVolunteerRow, signedInMonth } from '../../lib/volunteerHours'
import { Card, SectionTitle, Badge, Avatar, CountUp, daysUntil, statusStyle, inputStyle, btnBrand, btnGhost, glass, PURPLE, PAGE_BG } from './vh_shared'
import VolunteerDirectory from './VolunteerDirectory'
import VolunteersApplications from './VolunteersApplications'
import VolunteersCoverage, { coverLook, coverCount } from './VolunteersCoverage'
import VolunteersNeedsYou from './VolunteersNeedsYou'
import NewApplicationSpotlight from './NewApplicationSpotlight'
import { reviewApplication, newestFirst, readSeen, markSeen } from './applicationReview'
import { sessionCover, volunteerToDo, tabCounts, todayLine, isCancelled, when } from './volunteerAttention'
import { useVetting } from '../../lib/jurisdiction'
import VolunteersTraining from './VolunteersTraining'
import VolunteersRecognition from './VolunteersRecognition'
import VolunteersReports from './VolunteersReports'
import VolunteerPortalPreview from './VolunteerPortalPreview'
import QRShareSheet from '../shared/QRShareSheet'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { todayInLondon } from '../../lib/today'
import { useIsMobile } from '../../hooks/useIsMobile'
import OrgPageHero, { orgBrand, heroButtons } from '../shared/OrgPageHero'
import { feedText } from './volunteerFeed'
import { callInviteApi, confirmInvite, inviteReceipt } from '../../lib/invitations'
import VolunteersToInvite, { inviteFromRecord } from './VolunteersToInvite'
import VolunteerRequestsCard from './VolunteerRequestsCard'
import { openRequests } from '../../lib/volunteerRequests'
import AddVolunteersToSessionModal from './AddVolunteersToSessionModal'
import AskAdminLock from '../shared/AskAdminLock'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import { listWithPrivate } from '../../lib/memberPrivate'
import { lockMessage, PERSONAL } from '../../lib/sensitiveFields'

const TABS = [
  { key: 'dashboard', label: 'Overview', icon: '❤️' },
  // Sign-ups had its own screen but no tab: it was only reachable from the
  // Overview's Review button, so a sign-up could sit unseen.
  { key: 'signups', label: 'Sign-ups', icon: '📮' },
  { key: 'directory', label: 'Directory', icon: '👥' },
  { key: 'coverage', label: 'Coverage', icon: '📅' },
  { key: 'training', label: 'Training', icon: '🎓' },
  { key: 'recognition', label: 'Recognition', icon: '🏆' },
  { key: 'reports', label: 'Reports', icon: '📊' },
  // Staff cannot open the volunteer app -- it refuses any role but volunteer --
  // so without this nobody running the organisation ever sees the screen their
  // volunteers land on.
  { key: 'volunteer_view', label: 'Volunteer view', icon: '📱' },
]

const QUICK_INSERTS = [
  { label: 'Reminder', text: 'Hi {{FirstName}}, just a reminder about your upcoming session — see you there!' },
  { label: 'Thank You', text: 'Hi {{FirstName}}, thank you so much for everything you do for us — it really makes a difference.' },
  { label: 'Cover Needed', text: 'Hi {{FirstName}}, we\'re short a volunteer for an upcoming session — could you help cover it?' },
  { label: 'Training Reminder', text: 'Hi {{FirstName}}, a friendly reminder that your training/certification is due for renewal soon.' },
]

const CHANNELS = [
  { key: 'email', label: 'Email', icon: '📧', wired: true },
  { key: 'portal', label: 'Portal Notification', icon: '🔔', wired: true },
  { key: 'notes', label: 'Internal Notes', icon: '📝', wired: true },
  { key: 'whatsapp', label: 'WhatsApp', icon: '🟢', wired: false },
  { key: 'push', label: 'Push', icon: '📲', wired: false },
]

export default function VolunteersMain({ org, autoOpenInvite, addToSession, onNavigate }) {
  const vetting = useVetting()
  const isMobile = useIsMobile()
  const [shareOpen, setShareOpen] = useState(false)
  const [volunteers, setVolunteers] = useState([])
  const [applicants, setApplicants] = useState([])
  const [invited, setInvited] = useState([])
  const [publicApplications, setPublicApplications] = useState([])
  // Applications and their details need Personal details access (an admin opens it).
  const { levels: accessLevels } = useModuleAccess()
  const personalLocked = accessLevels?.[PERSONAL] === 'none'
  const [toInvite, setToInvite] = useState([])
  const [helpRequests, setHelpRequests] = useState([])
  const [myId, setMyId] = useState(null)
  const [sessions, setSessions] = useState([])
  const [sessionStaff, setSessionStaff] = useState([])
  const [training, setTraining] = useState([])
  const [recognition, setRecognition] = useState([])
  const [broadcasts, setBroadcasts] = useState([])
  // Volunteering enquiries from the organisation's website, still new.
  const [enquiries, setEnquiries] = useState([])
  // The Directory filter a Needs you item opened it with.
  const [directoryFilter, setDirectoryFilter] = useState('all')
  // Applications this person has opened on this device; the rest show as NEW.
  const [seenApps, setSeenApps] = useState(() => readSeen(org?.id))
  // The sign-up the spotlight's "See full application" opened.
  const [focusApplicationId, setFocusApplicationId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('dashboard')

  const [showInviteModal, setShowInviteModal] = useState(!!autoOpenInvite)
  // Arrived from a session card's "Add volunteers": that session's picker,
  // over the Coverage tab, which is where volunteers on sessions are shown.
  const [addingToSession, setAddingToSession] = useState(null)
  const [showBroadcastModal, setShowBroadcastModal] = useState(false)
  const [showQR, setShowQR] = useState(false)
  const [showSignUpQR, setShowSignUpQR] = useState(false)
  const [application, setApplication] = useState(null)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteName, setInviteName] = useState('')
  const [inviting, setInviting] = useState(false)
  const [inviteMsg, setInviteMsg] = useState('')
  // A one-line result after accepting, inviting or declining someone.
  const [flash, setFlash] = useState(null)
  const [copied, setCopied] = useState(false)
  const qrRef = useRef(null)
  const qrGenerated = useRef(false)

  // Communications Centre state
  const [channel, setChannel] = useState('email')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [audienceMode, setAudienceMode] = useState('all')
  const [customIds, setCustomIds] = useState([])
  const [sendingMsg, setSendingMsg] = useState(false)
  const [sendResult, setSendResult] = useState('')

  const primary = org?.primary_color || PURPLE
  const portalUrl = `${window.location.origin}/volunteer/${org?.slug}`

  useEffect(() => { if (org?.id) loadAll() }, [org?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!addToSession?.sessionId || !org?.id) return undefined
    let alive = true
    setTab('coverage')
    // Read the one session rather than wait for the page's 60-day list.
    supabase.from('sessions').select('*').eq('org_id', org.id).eq('id', addToSession.sessionId).limit(1)
      .then(({ data }) => {
        const match = (data || []).find(row => row.id === addToSession.sessionId)
        if (alive && match) setAddingToSession(match)
      })
    return () => { alive = false }
  }, [addToSession?.sessionId, addToSession?.token, org?.id])
  useEffect(() => { if (showQR && qrRef.current && !qrGenerated.current) generateQR() }, [showQR]) // eslint-disable-line react-hooks/exhaustive-deps

  async function loadAll(quiet = false) {
    if (quiet !== true) setLoading(true)
    const from = new Date(); from.setDate(from.getDate() - 60)
    const [{ data: profiles }, { data: allSessions }, { data: staff }, { data: trainingRows }, { data: recognitionRows }, { data: broadcastRows }, { data: publicApps }, { data: askRows }, { data: { session: me } }, enquiryResult] = await Promise.all([
      supabase.from('user_profiles').select('*').eq('org_id', org.id).eq('role', 'volunteer').order('created_at', { ascending: false }),
      supabase.from('sessions').select('*').eq('org_id', org.id).gte('session_date', from.toISOString().slice(0, 10)).order('session_date'),
      supabase.from('session_staff').select('*').eq('org_id', org.id),
      supabase.from('volunteer_training').select('*').eq('org_id', org.id),
      supabase.from('volunteer_recognition').select('*').eq('org_id', org.id),
      supabase.from('volunteer_broadcasts').select('*').eq('org_id', org.id).order('created_at', { ascending: false }).limit(10),
      // volunteer_applications has no created_at, so ordering by it failed and
      // no sign-up ever showed here.
      supabase.from('volunteer_applications').select('*').eq('org_id', org.id).in('status', ['pending', 'approved']).order('submitted_at', { ascending: false }),
      supabase.from('session_volunteer_requests').select('id, session_id, user_id, created_at').eq('org_id', org.id).eq('status', 'requested'),
      supabase.auth.getSession(),
      // Without the Website add-on (or access to it) this returns nothing.
      Promise.resolve(supabase.from('website_enquiries').select('id, name, topic, status, created_at').eq('org_id', org.id).eq('topic', 'Volunteering').eq('status', 'new').limit(50)).catch(() => ({ data: [] })),
    ])
    setEnquiries(enquiryResult?.data || [])
    // Private details (DBS, emergency contact, ...) only for people allowed them.
    const all = await listWithPrivate(profiles || [])
    setVolunteers(all.filter(v => v.status === 'active'))
    // Invited but not joined yet are not applicants: staff already chose them.
    setInvited(all.filter(v => v.status === 'pending_invite'))
    setApplicants(all.filter(v => v.status !== 'active' && v.status !== 'pending_invite'))
    setSessions(allSessions || [])
    setMyId(me?.user?.id || null)
    setHelpRequests(openRequests(askRows || [], Object.fromEntries((allSessions || []).map(s => [s.id, s])), todayInLondon()))
    setSessionStaff(staff || [])
    setTraining(trainingRows || [])
    setRecognition(recognitionRows || [])
    setBroadcasts(broadcastRows || [])
    const apps = publicApps || []
    setPublicApplications(apps.filter(a => a.status === 'pending'))
    // 'approved' = already one of theirs, no account yet. Once an invite
    // creates the account the row is marked accepted; matching on email as
    // well keeps someone from showing twice if that step was missed.
    const hasAccount = new Set(all.map(p => (p.email || '').trim().toLowerCase()).filter(Boolean))
    setToInvite(apps.filter(a => a.status === 'approved' && !hasAccount.has((a.email || '').trim().toLowerCase()))
      .sort((a, b) => `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`)))
    setLoading(false)
  }

  function approvePublicApplication(app) {
    setApplication(app)
    setInviteMsg('')
    setInviteName(`${app.first_name} ${app.last_name || ''}`.trim())
    setInviteEmail(app.email || '')
    setShowInviteModal(true)
  }

  // Accept onto the team without sending anything: the application becomes
  // 'approved', which is how the app already keeps volunteers who have no
  // login (VolunteersToInvite). They show in the Directory, ready to invite.
  async function acceptWithoutInvite(app) {
    const name = `${app.first_name || ''} ${app.last_name || ''}`.trim() || 'They'
    const { error } = await supabase.from('volunteer_applications')
      .update({ status: 'approved', reviewed_at: new Date().toISOString(), reviewed_by: myId })
      .eq('id', app.id).eq('org_id', org.id)
    if (error) { setFlash({ ok: false, text: `${name} couldn't be added. Only an admin can accept applications.` }); return false }
    setFlash({ ok: true, text: `${name} is on your directory. Nothing has been sent to them; invite them from the Directory whenever you're ready.`, action: { label: 'Open Directory', go: () => { setDirectoryFilter('no_login'); setTab('directory') } } })
    await loadAll(true)
    return true
  }

  // Send the invite for someone already on the directory without a login.
  async function inviteRecord(a) {
    const name = a.full_name || `${a.first_name || ''} ${a.last_name || ''}`.trim()
    if (!confirmInvite(org, { email: a.email, name, role: 'volunteer' })) return false
    try {
      const result = await inviteFromRecord(org, a)
      setFlash({ ok: true, text: inviteReceipt(result, a.email) })
      await loadAll(true)
      return true
    } catch (err) {
      setFlash({ ok: false, text: `${name}: ${err.message}` })
      return false
    }
  }

  async function removeRecord(a) {
    const name = a.full_name || `${a.first_name || ''} ${a.last_name || ''}`.trim()
    if (!window.confirm(`Take ${name} off your directory? Nothing is sent to them.`)) return false
    const { error } = await supabase.from('volunteer_applications')
      .update({ status: 'rejected', rejection_reason: 'Taken off the directory' }).eq('id', a.id).eq('org_id', org.id)
    if (error) { setFlash({ ok: false, text: 'Only an admin can change the directory.' }); return false }
    await loadAll(true)
    return true
  }

  async function rejectPublicApplication(appId) {
    await supabase.from('volunteer_applications').update({ status: 'rejected' }).eq('id', appId)
    setPublicApplications(prev => prev.filter(a => a.id !== appId))
  }

  // Who is asking, and which sessions already have every volunteer place filled.
  const volunteerNames = Object.fromEntries([...volunteers, ...invited, ...applicants]
    .map(v => [v.id, (v.preferred_name || '').trim() || v.full_name || v.email]))
  const fullSessionIds = new Set(helpRequests.filter(r => r.session.volunteer_limit
    && sessionStaff.filter(ss => ss.session_id === r.session_id && isVolunteerRow(ss)).length >= r.session.volunteer_limit).map(r => r.session_id))
  const requestsCard = <VolunteerRequestsCard requests={helpRequests} names={volunteerNames} fullSessionIds={fullSessionIds} userId={myId} onChanged={loadAll} />

  // ── KPIs ──────────────────────────────────────────────
  const today = todayInLondon()
  const sessionsById = Object.fromEntries(sessions.map(s => [s.id, s]))
  const thisMonth = today.slice(0, 7)
  // Volunteers' register time this month, as on their own Hours tabs.
  const hoursThisMonth = Math.round(sessionStaff
    .filter(ss => isVolunteerRow(ss) && signedInMonth(ss) === thisMonth)
    .reduce((sum, ss) => sum + teamMinutes(ss, sessionsById[ss.session_id]), 0) / 60)
  const upcomingSessionsList = sessions.filter(s => s.session_date >= today && !isCancelled(s)).sort((a, b) => `${a.session_date} ${a.start_time || ''}`.localeCompare(`${b.session_date} ${b.start_time || ''}`)).slice(0, 4)

  const todaySessions = sessions.filter(s => s.session_date === today && !isCancelled(s))
  // Volunteers only, against the session's own target: the old count took
  // every row (so the admin leading it was "1 confirmed") and assumed 2 were
  // needed when no target was set.
  const todaySessionsWithCoverage = todaySessions.map(s => ({ ...s, cover: sessionCover(s, sessionStaff) }))
  const needCoverToday = todaySessionsWithCoverage.filter(s => s.cover.state === 'short').length
  const signUps = personalLocked ? [] : publicApplications
  const toDo = volunteerToDo({
    today, sessions, sessionStaff, volunteers, invited, toInvite: personalLocked ? [] : toInvite,
    signUps, training, enquiries, scheme: vetting?.scheme || 'DBS', personalLocked,
  })
  const counts = tabCounts({ today, sessions, sessionStaff, signUps, toInvite: personalLocked ? [] : toInvite, invited, training, volunteers })

  // Each new application, read and judged (applicationReview.js), newest first.
  const teamEmails = new Set([...volunteers, ...invited, ...applicants].map(p => (p.email || '').trim().toLowerCase()).filter(Boolean))
  const scheme = vetting?.scheme || 'DBS'
  const applicationItems = newestFirst(signUps).map(app => ({
    app, review: reviewApplication(app, { today, scheme, teamEmails, sessions, sessionStaff }),
  }))
  const reviewFor = app => applicationItems.find(i => i.app.id === app.id)?.review || null
  const unseenApps = new Set(signUps.map(a => a.id).filter(id => !seenApps.has(id)))
  const seeApp = app => setSeenApps(markSeen(org?.id, [app.id]))
  function openApplication(app) {
    seeApp(app)
    setFocusApplicationId(app.id)
    setTab('signups')
  }

  // Where each Needs you item goes.
  function go(target) {
    if (!target) return
    if (target.addTo) { setAddingToSession(target.addTo); return }
    if (target.compose) { setAudienceMode('custom'); setCustomIds(target.compose.ids || []); setBody('Hi {{FirstName}}, '); setShowBroadcastModal(true); return }
    if (target.app) { onNavigate?.(target.app, target.payload); return }
    if (target.view) {
      if (target.view === 'directory') setDirectoryFilter(target.filter || 'all')
      setTab(target.view)
    }
  }
  const trainingDueSoon = training
    .map(t => ({ ...t, daysLeft: daysUntil(t.expiry_date) }))
    .filter(t => t.daysLeft !== null && t.daysLeft >= 0 && t.daysLeft <= 30)
    .sort((a, b) => a.daysLeft - b.daysLeft)

  const kpis = [
    { label: 'All volunteers', value: volunteers.length + applicants.length + invited.length + toInvite.length, icon: '👥', color: 'var(--ok-text)', bg: 'rgba(34,197,94,0.12)' },
    { label: 'Active', value: volunteers.length, icon: '🟢', color: '#0891B2', bg: 'rgba(8,145,178,0.12)' },
    { label: 'Sessions today', value: todaySessions.length, icon: '📅', color: 'var(--warn-text)', bg: 'rgba(245,158,11,0.14)' },
    { label: 'Short today', value: needCoverToday, icon: '⚠️', color: 'var(--danger-text)', bg: 'rgba(220,38,38,0.12)' },
    { label: 'Training due', value: trainingDueSoon.length, icon: '🎓', color: 'var(--violet-text)', bg: 'rgba(124,58,237,0.12)' },
    { label: 'Hours this month', value: hoursThisMonth, icon: '⭐', color: 'var(--org-ink)', bg: 'rgba(79,70,229,0.12)' },
  ]

  // Activity feed — merged from real signals, not fake data
  const activityFeed = [
    ...volunteers.slice(0, 5).map(v => ({
      id: `join-${v.id}`, ts: v.created_at, icon: '👤', color: 'var(--ok-text)',
      title: `${v.full_name} joined your team`, sub: v.role_title || 'Volunteer',
    })),
    ...broadcasts.slice(0, 5).map(b => ({
      id: `bc-${b.id}`, ts: b.created_at, icon: '💬', color: '#0891B2',
      title: `Broadcast sent to ${b.recipient_count} volunteer${b.recipient_count === 1 ? '' : 's'}`, sub: feedText(b.subject) || feedText(b.body_html || b.body).slice(0, 70) || 'Update',
    })),
    ...recognition.slice(0, 5).map(r => ({
      id: `rec-${r.id}`, ts: r.awarded_at || r.created_at, icon: '🏆', color: 'var(--warn-text)',
      title: `${volunteers.find(v => v.id === r.volunteer_id)?.full_name || 'A volunteer'} — ${r.title}`, sub: r.note || 'Recognition',
    })),
    ...todaySessionsWithCoverage.filter(s => s.cover.state === 'covered').map(s => ({
      id: `cov-${s.id}`, ts: s.updated_at || s.created_at || s.session_date, icon: '✅', color: 'var(--ok-text)',
      title: `${s.title} is fully covered`, sub: 'Today',
    })),
  ].filter(a => a.ts).sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 6)

  // ── Invite / portal ──────────────────────────────────
  async function handleInvite(e) {
    e.preventDefault()
    if (inviting || !confirmInvite(org, { email: inviteEmail, name: inviteName, role: 'volunteer' })) return false
    setInviting(true); setInviteMsg('')
    try {
      const result = await callInviteApi({ email: inviteEmail.trim().toLowerCase(), name: inviteName.trim() || inviteEmail.split('@')[0], org_id: org.id, org_slug: org.slug, redirect_to: portalUrl, role: 'volunteer' })
      if (application) {
        const { error } = await supabase.from('volunteer_applications').update({ status: 'accepted' }).eq('id', application.id).eq('org_id', org.id)
        if (error) throw new Error('The account was added but the application could not be updated. Check it before resending.')
        setApplication(null)
      }
      setInviteMsg(inviteReceipt(result, inviteEmail.trim()))
      setInviteEmail(''); setInviteName('')
      await loadAll(true)
      setInviting(false)
      return true
    } catch (err) {
      setInviteMsg('Error: ' + err.message)
      await loadAll(true)
      setInviting(false)
      return false
    }
  }

  function copyLink() { navigator.clipboard.writeText(portalUrl); setCopied(true); setTimeout(() => setCopied(false), 2000) }

  function generateQR() {
    qrGenerated.current = true
    const script = document.createElement('script')
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'
    script.onload = () => {
      if (qrRef.current) {
        qrRef.current.innerHTML = ''
        new window.QRCode(qrRef.current, { text: portalUrl, width: 180, height: 180, colorDark: '#0f172a', colorLight: '#ffffff' })
      }
    }
    document.head.appendChild(script)
  }

  // ── Communications Centre ────────────────────────────
  function openComposerFor(volunteer) {
    setAudienceMode('custom')
    setCustomIds([volunteer.id])
    setBody(`Hi {{FirstName}}, `)
    setShowBroadcastModal(true)
  }
  function openComposerForSession(s) {
    setAudienceMode('all')
    setSubject(`Cover needed: ${s.title}`)
    setBody(`Hi {{FirstName}}, we're looking for extra cover for ${s.title} on ${new Date(s.session_date).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}. Let us know if you're able to help!`)
    setShowBroadcastModal(true)
  }

  const audienceLabel = audienceMode === 'all' ? 'All Volunteers' : audienceMode === 'active' ? 'Only Active' : audienceMode === 'pending' ? 'Only Pending' : `${customIds.length} selected`

  async function sendBroadcast() {
    if (!body.trim()) return
    setSendingMsg(true); setSendResult('')
    try {
      const { data: { session: authSession } } = await supabase.auth.getSession()
      const audience = audienceMode === 'custom' ? { volunteer_ids: customIds } : audienceMode === 'active' ? { status: 'active' } : audienceMode === 'pending' ? { status: 'pending' } : {}
      const res = await fetch('/api/send-volunteer-broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authSession?.access_token}` },
        body: JSON.stringify({ org_id: org.id, channel, subject, body_html: body.replace(/\n/g, '<br/>'), audience, audience_label: audienceLabel }),
      })
      const json = await res.json()
      if (json.error) throw new Error(json.error)
      setSendResult(`✓ Sent to ${json.sent}/${json.recipient_count} recipients`)
      setBody(''); setSubject('')
      loadAll()
    } catch (err) {
      setSendResult('Error: ' + err.message)
    }
    setSendingMsg(false)
  }

  const cardStyle = glass({ padding: 20 })
  const onHero = heroButtons(orgBrand(org), { minHeight: 46, padding: '0 18px', borderRadius: 13, border: '1.5px solid transparent', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' })

  if (loading) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-faint)' }}>Loading volunteers...</div>

  return (
    <div style={{ background: PAGE_BG, minHeight: '100%', padding: isMobile ? '12px 12px 20px' : '20px 24px' }}>
      {/* HERO: the organisation's own banner, as on Calendar and Registers.
          The old glass card hardcoded white, so in dark mode its white-on-white
          title and the brand-yellow subtitle could not be read. */}
      <OrgPageHero org={org} mobile={isMobile} title="Volunteers"
        subtitle="Invite your volunteers, keep them in the loop and make sure every session is covered."
        label="Today" detail={todayLine(todaySessions, sessionStaff)}
        actions={<>
          <button onClick={() => { setApplication(null); setInviteEmail(''); setInviteName(''); setInviteMsg(''); setShowInviteModal(true) }} style={{ ...onHero.main, flex: isMobile ? '1 1 100%' : undefined }}>+ Invite a volunteer</button>
          <button onClick={() => setShowBroadcastModal(true)} style={{ ...onHero.quiet, flex: isMobile ? 1 : undefined }}><Icon name="📢" /> Message volunteers</button>
          <div style={{ position: 'relative', display: 'flex', flex: isMobile ? 1 : undefined }}>
            <button aria-expanded={shareOpen} onClick={() => setShareOpen(v => !v)} style={{ ...onHero.quiet, width: '100%' }}><Icon name="🔗" /> Share the portal</button>
            {shareOpen && <>
              <div onClick={() => setShareOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
              <div role="menu" style={{ position: 'absolute', right: isMobile ? 0 : undefined, left: isMobile ? undefined : 0, top: 50, width: 270, zIndex: 41, padding: 6, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, boxShadow: '0 14px 34px #0F172A2E' }}>
                {[
                  { label: 'Show the portal QR code', hint: 'For volunteers who already have an account', action: () => setShowQR(true) },
                  { label: 'Show the sign-up QR code', hint: 'For new volunteers to apply', action: () => setShowSignUpQR(true) },
                  { label: copied ? 'Link copied' : 'Copy the portal link', hint: portalUrl.replace(/^https?:\/\//, ''), action: copyLink, keepOpen: true },
                  { label: 'Open the portal', hint: 'In a new tab', action: () => window.open(portalUrl, '_blank', 'noopener') },
                ].map(item => (
                  <button key={item.label} role="menuitem" onClick={() => { item.action(); if (!item.keepOpen) setShareOpen(false) }} style={{ display: 'block', width: '100%', textAlign: 'left', minHeight: 48, padding: '9px 12px', borderRadius: 10, border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit' }}>
                    <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{item.label}</span>
                    <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text3)', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.hint}</span>
                  </button>
                ))}
              </div>
            </>}
          </div>
        </>} />

      {flash && (
        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 14, padding: '10px 14px', borderRadius: 14, fontSize: 13, fontWeight: 700, overflowWrap: 'anywhere',
          color: flash.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: flash.ok ? 'var(--ok-bg)' : 'var(--danger-bg)', border: `1px solid ${flash.ok ? 'var(--ok-border)' : 'var(--danger-border)'}` }}>
          <span style={{ flex: '1 1 220px' }}>{flash.text}</span>
          {flash.action && <button onClick={() => { flash.action.go(); setFlash(null) }} style={{ minHeight: 44, padding: '0 14px', borderRadius: 11, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{flash.action.label}</button>}
          <button aria-label="Dismiss" onClick={() => setFlash(null)} style={{ minWidth: 44, minHeight: 44, border: 'none', background: 'none', color: 'inherit', fontSize: 18, cursor: 'pointer' }}>×</button>
        </div>
      )}

      {/* TAB NAV */}
      <div role="tablist" aria-label="Volunteers" style={{ display: 'flex', gap: 4, marginBottom: 20, background: 'var(--surface)', border: '1px solid var(--border-soft, var(--border))', borderRadius: 14, padding: 4, overflowX: 'auto' }}>
        {TABS.map(t => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} style={{
            flex: '1 0 auto', minHeight: 44, padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 800, fontFamily: 'inherit',
            background: tab === t.key ? 'var(--org-solid)' : 'transparent', color: tab === t.key ? 'var(--org-on-solid)' : 'var(--text2)',
            boxShadow: tab === t.key ? `0 4px 14px -6px var(--org-a60)` : 'none', whiteSpace: 'nowrap',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
          }}>{t.label}{counts[t.key] > 0 && (
            <span aria-label={`${counts[t.key]} to look at`} style={{ minWidth: 20, height: 20, padding: '0 6px', borderRadius: 99, fontSize: 11, fontWeight: 900, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: tab === t.key ? 'var(--org-on-solid)' : '#DC2626', color: tab === t.key ? 'var(--org-solid)' : '#fff' }}>{counts[t.key]}</span>
          )}</button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          {tab === 'dashboard' && (
            <>
              <NewApplicationSpotlight items={applicationItems} unseen={unseenApps} primary={primary} mobile={isMobile}
                onApprove={app => { seeApp(app); approvePublicApplication(app) }}
                onAccept={app => { seeApp(app); return acceptWithoutInvite(app) }}
                onOpen={openApplication}
                onDecline={app => { seeApp(app); rejectPublicApplication(app.id) }} />
              {/* The spotlight above is the sign-ups item, in full. */}
              <VolunteersNeedsYou items={applicationItems.length ? toDo.filter(i => i.key !== 'signups') : toDo} onGo={go} mobile={isMobile} />
              {requestsCard}
              {/* KPI CARDS — colour-coded, each answers a different question at a glance */}
              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12, marginBottom: 20 }}>
                {kpis.map((k, i) => (
                  <motion.div key={k.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}
                    whileHover={{ y: -3 }} style={{ ...cardStyle, padding: 16, background: `linear-gradient(160deg, ${k.bg}, var(--surface) 70%)` }}>
                    <div style={{ width: 34, height: 34, borderRadius: 10, background: k.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, marginBottom: 8 }}><Icon name={k.icon} /></div>
                    <div style={{ fontSize: 24, fontWeight: 900, color: k.color }}>
                      {typeof k.value === 'number' ? <CountUp value={k.value} /> : k.value}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 700 }}>{k.label}</div>
                  </motion.div>
                ))}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1.6fr) minmax(0, 1fr)', gap: isMobile ? 0 : 20, alignItems: 'start' }}>
                {/* LEFT: Activity Feed + Upcoming Sessions */}
                <div>
                  <Card style={{ marginBottom: 20 }}>
                    <SectionTitle icon="💬" title="Volunteer Feed" />
                    {activityFeed.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-faint)', textAlign: 'center', padding: '16px 0' }}>Activity will show up here as your team gets going.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        {activityFeed.map(a => (
                          <div key={a.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '9px 4px', borderRadius: 10, transition: 'background 0.15s' }}>
                            <div style={{ width: 30, height: 30, borderRadius: 9, background: `${withAlpha(a.color, '18')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, flexShrink: 0 }}><Icon name={a.icon} /></div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{a.title}</div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{a.sub}</div>
                            </div>
                            <div style={{ fontSize: 10.5, color: 'var(--text-faint)', flexShrink: 0, whiteSpace: 'nowrap' }}>
                              {new Date(a.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  <Card>
                    <SectionTitle icon="📅" title="Upcoming Sessions" right={<button onClick={() => setTab('coverage')} style={{ background: 'none', border: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', minHeight: 44, padding: '0 4px', fontFamily: 'inherit' }}>All coverage <Icon name="→" /></button>} />
                    {upcomingSessionsList.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>No upcoming sessions scheduled.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {upcomingSessionsList.map(s => {
                          const cover = sessionCover(s, sessionStaff)
                          const look = coverLook(cover)
                          const small = { minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }
                          return (
                            <div key={s.id} style={{ padding: '12px 14px', borderRadius: 14, background: 'var(--surface2)', border: '1px solid var(--border-soft)' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 6 }}>
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{s.title}</div>
                                  <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>{when(s.session_date, today)}{s.start_time ? ` · ${String(s.start_time).slice(0, 5)}` : ''}{s.end_time ? `–${String(s.end_time).slice(0, 5)}` : ''}{s.location ? ` · ${s.location}` : ''}</div>
                                </div>
                                <Badge bg="var(--surface)" color={look.color}>{cover.target ? coverCount(cover) : look.label}</Badge>
                              </div>
                              {look.pct !== null && (
                                <div style={{ height: 5, borderRadius: 99, background: 'var(--surface3)', overflow: 'hidden', marginBottom: 8 }}>
                                  <motion.div initial={{ width: 0 }} animate={{ width: `${look.pct}%` }} transition={{ duration: 0.6 }} style={{ height: '100%', background: look.bar, borderRadius: 99 }} />
                                </div>
                              )}
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <button onClick={() => setAddingToSession(s)} style={{ ...small, border: cover.state === 'short' ? 'none' : '1px solid var(--border)', background: cover.state === 'short' ? 'var(--org-solid)' : 'var(--surface)', color: cover.state === 'short' ? 'var(--org-on-solid)' : 'var(--text2)' }}>Add volunteers</button>
                                <button onClick={() => openComposerForSession(s)} style={{ ...small, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>{cover.state === 'short' ? 'Ask for cover' : 'Message volunteers'}</button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </Card>
                </div>

                {/* RIGHT: Today's Coverage + Training Due + New Applications */}
                <div>
                  <Card style={{ marginBottom: 20 }}>
                    <SectionTitle icon="📍" title="Today's Coverage" right={<button onClick={() => setTab('coverage')} style={{ background: 'none', border: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', minHeight: 44, padding: '0 4px', fontFamily: 'inherit' }}>View all <Icon name="→" /></button>} />
                    {todaySessionsWithCoverage.length === 0 ? (
                      <div style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>No sessions running today.</div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: needCoverToday > 0 ? 14 : 0 }}>
                        {todaySessionsWithCoverage.map(s => {
                          const look = coverLook(s.cover)
                          return (
                            <div key={s.id} style={{ padding: 12, borderRadius: 14, background: 'var(--surface2)', border: '1px solid var(--border-soft, var(--border))' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 4 }}>
                                <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', minWidth: 0 }}>{s.title}</div>
                                <span style={{ fontSize: 11.5, fontWeight: 800, color: look.color, whiteSpace: 'nowrap' }}>{look.label}</span>
                              </div>
                              <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginBottom: look.pct !== null ? 6 : 0 }}>
                                {s.start_time ? `${String(s.start_time).slice(0, 5)} · ` : ''}{s.cover.target ? `${s.cover.booked} of ${s.cover.target} volunteers booked` : s.cover.booked ? `${s.cover.booked} volunteer${s.cover.booked === 1 ? '' : 's'} booked, no target` : 'No volunteers booked, no target set'}
                              </div>
                              {look.pct !== null && (
                                <div style={{ height: 5, borderRadius: 99, background: 'var(--surface3)', overflow: 'hidden' }}>
                                  <motion.div initial={{ width: 0 }} animate={{ width: `${look.pct}%` }} transition={{ duration: 0.6 }} style={{ height: '100%', background: look.bar, borderRadius: 99 }} />
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                    {needCoverToday > 0 && (
                      <button onClick={() => setTab('coverage')} style={{ ...btnBrand, width: '100%' }}>Find volunteers for gaps</button>
                    )}
                  </Card>

                  {trainingDueSoon.length > 0 && (
                    <Card style={{ marginBottom: 20 }}>
                      <SectionTitle icon="🎓" title="Training Due Soon" right={<button onClick={() => setTab('training')} style={{ background: 'none', border: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', minHeight: 44, padding: '0 4px', fontFamily: 'inherit' }}>View all <Icon name="→" /></button>} />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {trainingDueSoon.slice(0, 4).map(t => {
                          const v = volunteers.find(vv => vv.id === t.volunteer_id)
                          const urgent = t.daysLeft <= 14
                          return (
                            <div key={t.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{t.training_type}</div>
                                <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{v?.full_name || 'Volunteer'}</div>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                                <span style={{ fontSize: 11, fontWeight: 800, color: urgent ? '#DC2626' : '#D97706' }}>{t.daysLeft}d left</span>
                                <button onClick={() => setTab('training')} style={{ padding: '5px 10px', borderRadius: 8, border: 'none', background: 'var(--org-solid)', fontSize: 10.5, fontWeight: 700, color: 'var(--org-on-solid)', cursor: 'pointer' }}>Renew</button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </Card>
                  )}

                  <VolunteersToInvite org={org} people={toInvite} invited={invited} onChanged={() => loadAll(true)} personalLocked={personalLocked} />


                  {applicants.length > 0 && (
                    <Card>
                      <SectionTitle icon="📮" title="Applications in progress" />
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {applicants.slice(0, 3).map(a => (
                          <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <Avatar name={a.full_name} photoUrl={a.photo_url} size={32} color={primary} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{a.full_name}</div>
                              <div style={{ fontSize: 11, color: 'var(--text3)' }}>{a.created_at && !isNaN(new Date(a.created_at)) ? `Applied ${new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : 'Waiting to join'}</div>
                            </div>
                            <button onClick={() => setTab('signups')} style={{ minHeight: 44, padding: '0 12px', borderRadius: 10, border: `1.5px solid ${primary}`, background: 'var(--surface)', fontSize: 12.5, fontWeight: 700, color: 'var(--org-ink)', cursor: 'pointer', whiteSpace: 'nowrap' }}>Review <Icon name="→" /></button>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}
                </div>
              </div>

              {/* RECENT VOLUNTEERS */}
              {volunteers.length > 0 && (
                <Card style={{ marginTop: 20 }}>
                  <SectionTitle icon="👥" title="Recent Volunteers" right={<button onClick={() => setTab('directory')} style={{ background: 'none', border: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', minHeight: 44, padding: '0 4px', fontFamily: 'inherit' }}>View all <Icon name="→" /></button>} />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
                    {volunteers.slice(0, 5).map(v => (
                      <div key={v.id} style={{ padding: 14, borderRadius: 16, background: 'var(--surface2)', border: '1px solid var(--border-soft)', textAlign: 'center' }}>
                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
                          <Avatar name={v.full_name} photoUrl={v.photo_url} size={52} color={primary} />
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{v.full_name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }}>{v.role_title || 'Volunteer'}</div>
                        <Badge bg={statusStyle(v.status || 'active').bg} color={statusStyle(v.status || 'active').color}>{statusStyle(v.status || 'active').label}</Badge>
                        <div style={{ display: 'flex', justifyContent: 'center', gap: 4, marginTop: 10 }}>
                          <button onClick={() => openComposerFor(v)} title="Message" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'var(--surface)', cursor: 'pointer', fontSize: 12 }}><Icon name="💬" /></button>
                          <button onClick={() => setTab('directory')} title="Availability" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'var(--surface)', cursor: 'pointer', fontSize: 12 }}><Icon name="📅" /></button>
                          <button onClick={() => setTab('directory')} title="Edit" style={{ width: 26, height: 26, borderRadius: 8, border: 'none', background: 'var(--surface)', cursor: 'pointer', fontSize: 12 }}><Icon name="✏️" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}

          {tab === 'directory' && (<>
            {/* Invites waiting for a reply. People with no login at all are in the directory itself. */}
            <VolunteersToInvite org={org} people={[]} invited={invited} onChanged={() => loadAll(true)} personalLocked={personalLocked} />
            <VolunteerDirectory key={directoryFilter} initialFilter={directoryFilter} org={org} volunteers={volunteers} sessionStaff={sessionStaff} sessions={sessions}
              training={training} recognition={recognition} onMessageVolunteer={openComposerFor} onDataChange={loadAll} personalLocked={personalLocked}
              noLogin={toInvite} onInvite={inviteRecord} onRemoveRecord={removeRecord} />
          </>)}
          {tab === 'signups' && personalLocked && (
            <AskAdminLock title="Volunteer applications are personal details" style={{ marginBottom: 16 }}>{lockMessage({ details: true })}</AskAdminLock>
          )}
          {tab === 'signups' && (<>
            <VolunteersToInvite org={org} people={toInvite} invited={invited} onChanged={() => loadAll(true)} personalLocked={personalLocked} />
            <VolunteersApplications org={org} applicants={applicants} onDataChange={loadAll}
              reviewFor={reviewFor} focusId={focusApplicationId} unseen={unseenApps} onSeen={seeApp}
              publicApplications={newestFirst(publicApplications)} onApprovePublic={approvePublicApplication} onAcceptPublic={acceptWithoutInvite} onRejectPublic={rejectPublicApplication} />
          </>)}
          {tab === 'coverage' && (<>
            {requestsCard}
            <VolunteersCoverage sessions={sessions} sessionStaff={sessionStaff} volunteers={volunteers}
              onAddVolunteers={setAddingToSession} onRequestCover={openComposerForSession}
              onSetTarget={onNavigate ? s => onNavigate('planner', { editSessionId: s.id }) : undefined} />
          </>)}
          {tab === 'training' && (
            <VolunteersTraining org={org} volunteers={volunteers} training={training} onDataChange={loadAll} />
          )}
          {tab === 'recognition' && (
            <VolunteersRecognition org={org} volunteers={volunteers} sessionStaff={sessionStaff} sessions={sessions} recognition={recognition} onDataChange={loadAll} />
          )}
          {tab === 'reports' && (
            <VolunteersReports org={org} volunteers={volunteers} sessionStaff={sessionStaff} sessions={sessions} applicants={applicants} />
          )}
          {tab === 'volunteer_view' && (
            <VolunteerPortalPreview org={org} primary={primary} />
          )}
        </motion.div>
      </AnimatePresence>

      {addingToSession && (
        <AddVolunteersToSessionModal
          session={addingToSession}
          orgId={org?.id}
          primary={primary}
          secondary={org?.secondary_color || primary}
          alreadyAssignedIds={[...sessionCover(addingToSession, sessionStaff).ids]}
          isMobile={isMobile}
          onClose={() => setAddingToSession(null)}
          onDone={() => { setAddingToSession(null); loadAll() }}
        />
      )}

      {/* INVITE MODAL */}
      <AnimatePresence>
        {showInviteModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => { if (!inviting) setShowInviteModal(false) }}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={e => e.stopPropagation()}
              style={{ background: 'var(--surface)', borderRadius: 20, padding: 28, width: '100%', maxWidth: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)' }}>Invite a volunteer</div>
                <button onClick={() => { if (!inviting) setShowInviteModal(false) }} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--text-faint)' }}>×</button>
              </div>
              <form onSubmit={async e => { const ok = await handleInvite(e); if (ok) setTimeout(() => setShowInviteModal(false), 1800) }}>
                <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', display: 'block', marginBottom: 5 }}>Full name (optional)</label>
                  <input disabled={inviting} value={inviteName} onChange={e => setInviteName(e.target.value)} placeholder="Jane Smith" style={inputStyle} />
                </div>
                <div style={{ marginBottom: 18 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text3)', display: 'block', marginBottom: 5 }}>Email address</label>
                  <input type="email" disabled={inviting} value={inviteEmail} onChange={e => setInviteEmail(e.target.value)} placeholder="jane@email.com" required style={inputStyle} />
                </div>
                {inviteMsg && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 700, marginBottom: 16, padding: '10px 14px', borderRadius: 12,
                    color: inviteMsg.startsWith('Error') ? 'var(--danger-text)' : 'var(--ok-text)',
                    background: inviteMsg.startsWith('Error') ? 'var(--danger-bg)' : 'var(--ok-bg)',
                    border: `1px solid ${inviteMsg.startsWith('Error') ? 'var(--danger-border)' : 'var(--ok-border)'}`,
                  }}>
                    <span style={{ fontSize: 16 }}>{inviteMsg.startsWith('Error') ? '⚠️' : '📨'}</span>
                    <span>{inviteMsg}</span>
                  </div>
                )}
                <button type="submit" disabled={inviting} style={{ ...btnBrand, width: '100%', padding: 12, opacity: inviting ? 0.7 : 1 }}>
                  {inviting ? 'Sending...' : 'Send invite →'}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {showSignUpQR && <QRShareSheet org={org} onClose={() => setShowSignUpQR(false)} />}

      {/* QR MODAL */}
      <AnimatePresence>
        {showQR && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowQR(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} onClick={e => e.stopPropagation()}
              style={{ background: 'var(--surface)', borderRadius: 20, padding: 32, width: '100%', maxWidth: 320, textAlign: 'center', boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>Volunteer Portal QR</div>
                <button onClick={() => setShowQR(false)} style={{ background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: 'var(--text-faint)' }}>×</button>
              </div>
              <div style={{ fontSize: 13, color: 'var(--text3)', marginBottom: 20 }}>Print or display this for volunteers to scan.</div>
              <div ref={qrRef} style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }} />
              <div style={{ fontSize: 11, color: 'var(--text-faint)', wordBreak: 'break-all', marginBottom: 16 }}>{portalUrl}</div>
              <button onClick={copyLink} style={{ ...btnGhost, width: '100%' }}>{copied ? '✓ Copied!' : 'Copy portal link'}</button>
            </motion.div>
          </motion.div>
        )}

        {showBroadcastModal && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setShowBroadcastModal(false)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <motion.div initial={{ scale: 0.95, opacity: 0, y: 10 }} animate={{ scale: 1, opacity: 1, y: 0 }} onClick={e => e.stopPropagation()}
              style={{ background: 'var(--surface)', borderRadius: 22, padding: 26, width: '100%', maxWidth: 520, maxHeight: '86vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <div>
                  <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)' }}><Icon name="💬" /> Volunteer Communications</div>
                  <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Keep your team informed and engaged</div>
                </div>
                <button onClick={() => setShowBroadcastModal(false)} style={{ background: 'var(--surface-hover)', border: 'none', borderRadius: '50%', width: 30, height: 30, fontSize: 18, cursor: 'pointer', color: 'var(--text3)' }}>×</button>
              </div>

              <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
                {CHANNELS.map(c => (
                  <button key={c.key} onClick={() => c.wired && setChannel(c.key)} disabled={!c.wired}
                    title={!c.wired ? 'Coming soon' : ''}
                    style={{
                      padding: '7px 12px', borderRadius: 10, border: 'none', cursor: c.wired ? 'pointer' : 'not-allowed', fontSize: 12, fontWeight: 700,
                      background: channel === c.key ? primary : 'var(--border-soft)', color: channel === c.key ? '#fff' : c.wired ? 'var(--text2)' : 'var(--text-faint)',
                    }}>{c.icon} {c.label}</button>
                ))}
              </div>

              {channel === 'email' && (
                <input value={subject} onChange={e => setSubject(e.target.value)} placeholder="Subject..." style={{ ...inputStyle, marginBottom: 8 }} />
              )}
              <textarea value={body} onChange={e => setBody(e.target.value)} rows={4} placeholder="Share an update, reminder or important information... Use {{FirstName}} to personalise."
                style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit', marginBottom: 10 }} />

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {QUICK_INSERTS.map(q => (
                  <button key={q.label} onClick={() => setBody(q.text)} style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid rgba(15,23,42,0.08)', background: 'var(--surface)', color: 'var(--text2)', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>{q.label}</button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text3)' }}>Audience:</span>
                {['all', 'active', 'pending', 'custom'].map(m => (
                  <button key={m} onClick={() => setAudienceMode(m)} style={{
                    padding: '5px 12px', borderRadius: 99, border: 'none', cursor: 'pointer', fontSize: 11.5, fontWeight: 700,
                    background: audienceMode === m ? primary : 'var(--border-soft)', color: audienceMode === m ? '#fff' : 'var(--text2)',
                  }}>{m === 'all' ? 'All Volunteers' : m === 'active' ? 'Only Active' : m === 'pending' ? 'Only Pending' : 'Custom Selection'}</button>
                ))}
              </div>

              {audienceMode === 'custom' && (
                <div style={{ maxHeight: 120, overflowY: 'auto', border: '1px solid var(--border-soft)', borderRadius: 10, padding: 8, marginBottom: 12 }}>
                  {volunteers.map(v => (
                    <label key={v.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, padding: '4px 2px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={customIds.includes(v.id)}
                        onChange={e => setCustomIds(prev => e.target.checked ? [...prev, v.id] : prev.filter(id => id !== v.id))} />
                      {v.full_name}
                    </label>
                  ))}
                </div>
              )}

              {sendResult && <div style={{ fontSize: 12.5, fontWeight: 700, color: sendResult.startsWith('Error') ? '#DC2626' : 'var(--ok-text)', marginBottom: 10 }}>{sendResult}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: broadcasts.length > 0 ? 20 : 0 }}>
                <button onClick={sendBroadcast} disabled={sendingMsg || !body.trim()} style={{ ...btnBrand, opacity: sendingMsg || !body.trim() ? 0.6 : 1 }}>
                  {sendingMsg ? 'Sending...' : `+ Send ${channel === 'email' ? 'Broadcast' : channel === 'portal' ? 'Notification' : 'Note'}`}
                </button>
              </div>

              {broadcasts.length > 0 && (
                <div style={{ borderTop: '1px solid var(--border-soft)', paddingTop: 14 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text3)', marginBottom: 10 }}>RECENT BROADCASTS</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {broadcasts.slice(0, 4).map(b => (
                      <div key={b.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', borderBottom: '1px solid #F8FAFC' }}>
                        <div style={{ fontSize: 16 }}>{b.channel === 'email' ? '📧' : b.channel === 'portal' ? '🔔' : '📝'}</div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{b.subject || b.body?.slice(0, 60)}</div>
                          <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{b.audience_label} · {new Date(b.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
                        </div>
                        <Badge bg="rgba(34,197,94,0.12)" color="var(--ok-text)">{b.sent_count}/{b.recipient_count}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
