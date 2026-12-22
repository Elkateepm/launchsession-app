import React, { useState, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import PaperRegister from './PaperRegister'
import { useModuleAccess } from '../../context/ModuleAccessContext'
import AttendanceCorrectionModal from './AttendanceCorrectionModal'
import RegisterHero, { BandPill } from './RegisterHero'
import SignedImg from '../shared/SignedImg'
import Icon from '../../lib/icons'
import { orgFilename } from '../../lib/orgExport'
import { useIsMobile } from '../../hooks/useIsMobile'
import RegisterTeam from './RegisterTeam'
import { allergyLabel } from '../../lib/allergyLabel'
import { medicalFlag } from '../../lib/medicalFlag'
import { useScrollFade } from '../../hooks/useScrollFade'
import { formatDuration, teamMinutes } from '../../lib/volunteerHours'
import { displayTitle } from '../../lib/sessionForm'
import { autoCloseNotice, isAutoClosed } from './autoClose'

function fmtTime(d) {
  if (!d) return ''
  return new Date(d).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit' })
}
// Session times come back from Postgres as 12:00:00.
const hhmm = t => String(t || '').slice(0, 5)
function fmtDateTime(d) {
  if (!d) return ''
  return new Date(d).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}
function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  return rows.map(r => r.map(esc).join(',')).join('\r\n')
}
function downloadText(filename, text, mime = 'text/csv') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

export default function PastSessionRegister({
  session, org, grouped, rows, childList, staffRows, peopleProfiles, teamPeople, notes, auditLog,
  userRole, authUserId, groupLabel, safeguardingCount,
  onClose, onOpenNotes, onOpenChild, onReload, hasReflection, onReflect, backLabel = 'Back to registers',
}) {
  const isMobile = useIsMobile()
  // Collapsed by default on a phone, where the summary was occupying the
  // viewport ahead of the list it summarises.
  const [summaryOpen, setSummaryOpen] = useState(false)
  // Open on the list that has people in it. Expected is empty on most
  // closed registers, and opening on 'Nobody in this list' read as if the
  // register itself were empty.
  const [tab, setTab] = useState(() => grouped.expected.length ? 'expected' : grouped.signed_in.length ? 'signed_in' : grouped.signed_out.length ? 'signed_out' : grouped.absent.length ? 'absent' : 'expected')
  const tabFade = useScrollFade(tab)
  const [search, setSearch] = useState('')
  const [showPaper, setShowPaper] = useState(false)
  const [paperMessage, setPaperMessage] = useState('')
  const { levels } = useModuleAccess()
  const [showCorrection, setShowCorrection] = useState(false)
  const [showReopen, setShowReopen] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  const [showAuditFor, setShowAuditFor] = useState(null) // child id
  const [showMore, setShowMore] = useState(false)

  const canCorrect = ['admin', 'owner', 'staff'].includes(userRole)
  const canUsePaper = canCorrect && (!levels?.registers || levels.registers === 'edit')
  const canReopen = ['admin', 'owner'].includes(userRole)
  const canExport = ['admin', 'owner', 'staff'].includes(userRole)

  // Names with roles for the team, so volunteers are marked as volunteers.
  const people = useMemo(() => teamPeople || Object.fromEntries(Object.entries(peopleProfiles || {}).map(([id, full_name]) => [id, { full_name }])), [teamPeople, peopleProfiles])
  const [teamError, setTeamError] = useState('')

  const primary = org?.primary_color || '#3B82F6'
  const secondary = org?.secondary_color || primary

  const walkIns = useMemo(() => rows.filter(r => r.child.is_walk_in), [rows])
  const correctedChildIds = useMemo(() => new Set((auditLog || []).map(a => a.child_id)), [auditLog])
  const corrected = useMemo(() => rows.filter(r => correctedChildIds.has(r.child.id)), [rows, correctedChildIds])

  const attendedTotal = grouped.signed_in.length + grouped.signed_out.length
  const totalExpected = rows.length
  const attendanceRate = totalExpected > 0 ? Math.round((attendedTotal / totalExpected) * 100) : 0
  const processedCount = grouped.signed_in.length + grouped.absent.length + grouped.signed_out.length
  const completionPct = totalExpected > 0 ? Math.round((processedCount / totalExpected) * 100) : 100
  const hasUnresolved = grouped.expected.length > 0

  const closedByName = isAutoClosed(session) ? 'LaunchSession' : (peopleProfiles[session.closed_by] || 'A team member')
  const autoNotice = autoCloseNotice(session, { onsite: grouped.signed_in.length, unmarked: grouped.expected.length })
  const [checking, setChecking] = useState(false)
  const [checkError, setCheckError] = useState('')
  const markChecked = async () => {
    setChecking(true); setCheckError('')
    const { error } = await supabase.from('sessions')
      .update({ auto_close_reviewed_at: new Date().toISOString(), auto_close_reviewed_by: authUserId || null })
      .eq('org_id', org.id).eq('id', session.id)
    setChecking(false)
    if (error) { setCheckError('Could not save. Check your connection and try again.'); return }
    onReload()
  }
  const reopenedByName = peopleProfiles[session.reopened_by] || 'A team member'

  const TABS = [
    { key: 'expected', label: 'Expected', count: grouped.expected.length },
    // Still signed in when the register closed: never signed out. It used to
    // say "Attended 1" under a header saying "5 of 6 attended".
    { key: 'signed_in', label: 'Not signed out', count: grouped.signed_in.length, warn: grouped.signed_in.length > 0 },
    { key: 'absent', label: 'Absent', count: grouped.absent.length },
    { key: 'signed_out', label: 'Signed out', count: grouped.signed_out.length },
  ]
  if (walkIns.length > 0) TABS.push({ key: 'walk_ins', label: 'Walk-ins', count: walkIns.length })
  if (corrected.length > 0) TABS.push({ key: 'corrected', label: 'Corrections', count: corrected.length })

  const listForTab = tab === 'walk_ins' ? walkIns : tab === 'corrected' ? corrected : (grouped[tab] || [])
  const filtered = search.trim()
    ? listForTab.filter(r => `${r.child.first_name} ${r.child.last_name}`.toLowerCase().includes(search.toLowerCase()))
    : listForTab

  const handleExportCsv = () => {
    const header = ['Name', 'Group', 'Status', 'Signed in', 'Signed out', 'Absence reason', 'Recorded by']
    const body = rows.map(({ child, att }) => [
      `${child.first_name} ${child.last_name}`,
      groupLabel(child.group_name),
      att?.status || 'unmarked',
      att?.signed_in_at ? fmtDateTime(att.signed_in_at) : '',
      att?.signed_out_at ? fmtDateTime(att.signed_out_at) : '',
      att?.absence_reason || '',
      att ? (peopleProfiles[att.signed_out_by || att.signed_in_by] || '') : '',
    ])
    downloadText(orgFilename(org, `${session.title}-attendance-${session.session_date}`, 'csv', { date: false }), toCsv([header, ...body]))
  }

  const handleExportEmergency = () => {
    const header = ['Name', 'Group', 'Medical', 'Allergy', 'Emergency contact', 'Emergency phone']
    const body = rows.map(({ child }) => [
      `${child.first_name} ${child.last_name}`,
      groupLabel(child.group_name),
      (child.has_epipen || child.has_asthma || child.has_diabetes || child.takes_medication || child.medical_notes) ? child.medical_notes || 'Yes' : '',
      child.allergies || '',
      child.emergency_contact_name || '',
      child.emergency_contact_phone || '',
    ])
    downloadText(orgFilename(org, `${session.title}-emergency-record-${session.session_date}`, 'csv', { date: false }), toCsv([header, ...body]))
  }

  // How it went, next to the attendance: the dark register offered this
  // straight after closing, and a register opened later should too.
  const reflectButton = onReflect && (
    <button type="button" onClick={onReflect} style={{
      minHeight: 44, padding: '0 14px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
      fontSize: 12.5, fontWeight: 800, whiteSpace: 'nowrap', flexShrink: 0,
      // A row of its own on a phone: beside the summary, "48 of 48 attended · 100%" had no room.
      ...(isMobile ? { width: '100%', marginTop: 8 } : {}),
      ...(hasReflection
        ? { border: '1px solid var(--border)', background: 'var(--surface2)', color: 'var(--text2)' }
        : { border: 'none', background: 'var(--org-solid, #0E7C86)', color: 'var(--org-on-solid, #fff)' }),
    }}><Icon name={hasReflection ? '📝' : '⭐'} /> {hasReflection ? 'View reflection' : 'Add reflection'}</button>
  )

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'var(--surface2)', zIndex: 10200,
      display: 'flex', flexDirection: 'column',
      // The top safe-area inset is RegisterHero's, as on the open register.
      paddingBottom: 'env(safe-area-inset-bottom, 0px)',
    }}>
      <style>{`@media print { .no-print { display: none !important; } }`}</style>

      {/* HEADER */}
      <RegisterHero org={org} mobile={isMobile} backLabel={backLabel} onBack={onClose} title={displayTitle(session)}
        status={<BandPill><Icon name="🔒" /> Attendance closed</BandPill>}
        meta={<span>
          {new Date(session.session_date).toLocaleDateString('en-GB', isMobile
            ? { day: 'numeric', month: 'short' }
            : { weekday: 'long', day: 'numeric', month: 'long' })} · {hhmm(session.start_time)}–{hhmm(session.end_time)}
          {session.location ? ` · ${session.location}` : (isMobile ? '' : ' · No location set')}
        </span>}
        aside={session.closed_at && (
          <div style={{ textAlign: isMobile ? 'left' : 'right', background: '#0000002e', border: '1px solid #ffffff26', borderRadius: 12, padding: isMobile ? '7px 11px' : '9px 13px', flexShrink: 0 }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: '#ffffffcc', textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 2 }}>Final outcome</div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#fff' }}>{isAutoClosed(session) ? 'Closed automatically' : 'Closed'} {fmtDateTime(session.closed_at)}{isMobile ? ` by ${closedByName}` : ''}</div>
            {!isMobile && <div style={{ fontSize: 11.5, color: '#ffffffcc' }}>by {closedByName}</div>}
          </div>
        )} />

      <div className="no-print" style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', padding: isMobile ? '0 14px 12px' : '0 18px 14px' }}>
        {/* Says the same thing as the "Attendance closed" pill on the banner.
            Worth the words on a desktop; not worth a row of the viewport on a
            phone. */}
        {!isMobile && <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8 }}>
          <div style={{ flex: 1, fontSize: 12, color: 'var(--text-faint)' }}>This register is closed. Changes to attendance are logged as corrections.</div>
          {reflectButton}
        </div>}

        {canUsePaper && <button type="button" onClick={() => setShowPaper(true)} style={{
          ...ghostBtn, minHeight: 44, marginTop: 10, width: isMobile ? '100%' : undefined,
          background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', border: 'none',
        }}><Icon name="📝" /> Enter from paper</button>}
        {paperMessage && <div role="status" style={{ marginTop: 8, fontSize: 13, color: 'var(--text2)' }}>{paperMessage}</div>}
        {autoNotice && session.closed_at && (
          <div role={autoNotice.clean ? undefined : 'alert'} data-auto-close style={{ marginTop: 10, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', borderRadius: 12, padding: '10px 12px',
            background: autoNotice.clean ? 'var(--surface2)' : 'var(--warn-bg)', border: `1px solid ${autoNotice.clean ? 'var(--border)' : 'var(--warn-border, var(--border))'}`, color: autoNotice.clean ? 'var(--text2)' : 'var(--warn-text)' }}>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <div style={{ fontSize: 13, fontWeight: 800 }}>{autoNotice.title}</div>
              <div style={{ fontSize: 12.5, lineHeight: 1.5, marginTop: 2 }}>{autoNotice.detail}</div>
              {checkError && <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 4, color: 'var(--danger-text)' }}>{checkError}</div>}
            </div>
            {!session.auto_close_reviewed_at && canCorrect && (
              <button type="button" onClick={markChecked} disabled={checking} style={{ ...ghostBtn, minHeight: 44, flexShrink: 0, width: isMobile ? '100%' : undefined }}>
                {checking ? 'Saving…' : 'Mark as checked'}
              </button>
            )}
          </div>
        )}
        {session.reopened_at && !session.closed_at && (
          <div style={{ marginTop: 10, background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: 'var(--warn-text)', fontWeight: 700 }}>
            Register reopened by {reopenedByName} at {fmtTime(session.reopened_at)}
          </div>
        )}

        {/* SUMMARY CARDS
            Six of these plus the completion bar sit in a header that does not
            scroll, so on a phone the whole viewport was summary and you had to
            scroll a list you could not see to find out it existed. Collapsed
            behind a toggle on mobile, open by default everywhere else. */}
        {isMobile && (
          <button onClick={() => setSummaryOpen(v => !v)} style={{
            marginTop: 10, width: '100%', minHeight: 44, display: 'flex', alignItems: 'center',
            justifyContent: 'space-between', padding: '0 12px', borderRadius: 10,
            border: '1px solid var(--border)', background: 'var(--surface2)', cursor: 'pointer',
            fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', fontFamily: 'inherit',
          }}>
            <span>{attendedTotal} of {totalExpected} attended · {attendanceRate}%</span>
            <span style={{ color: 'var(--text-faint)' }}>{summaryOpen ? 'Hide' : 'Details'}</span>
          </button>
        )}
        {isMobile && reflectButton}
        {(!isMobile || summaryOpen) && (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(3, minmax(0,1fr))' : 'repeat(auto-fit,minmax(90px,1fr))', gap: 8, marginTop: isMobile ? 10 : 14 }}>
          <Stat label="Expected" value={totalExpected} color="var(--text3)" />
          <Stat label="Attended" value={attendedTotal} color="#16A34A" />
          <Stat label="Absent" value={grouped.absent.length} color="#DC2626" />
          <Stat label="Signed out" value={grouped.signed_out.length} color="#2563EB" />
          <Stat label="Walk-ins" value={walkIns.length} color="var(--org-ink)" />
          <Stat label="Attendance rate" value={`${attendanceRate}%`} color="#111827" />
        </div>
        )}
        {totalExpected === 0 && (
          <div style={{ marginTop: 10, fontSize: 12, fontWeight: 700, color: 'var(--warn-text)' }}>Attendance record incomplete</div>
        )}

        {/* REGISTER COMPLETION */}
        {(!isMobile || summaryOpen) && (
        <div style={{ marginTop: 12, background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: 12, padding: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>
            <span>Final register — {processedCount} of {totalExpected} processed</span>
            <span>{completionPct}% complete</span>
          </div>
          <div style={{ height: 6, borderRadius: 99, background: 'var(--border)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${completionPct}%`, background: `linear-gradient(90deg, ${primary}, ${secondary})` }} />
          </div>
          {hasUnresolved && (
            <div style={{ marginTop: 8, fontSize: 12, fontWeight: 700, color: 'var(--danger-text)' }}><Icon name="⚠" /> Register was closed with {grouped.expected.length} unresolved young people.</div>
          )}
        </div>
        )}
      </div>

      {/* TABS */}
      <div ref={tabFade.ref} className="no-print" style={{ display: 'flex', background: 'var(--surface)', borderBottom: '1px solid var(--border)', ...tabFade.style }}>
        {TABS.map(t => (
          <button key={t.key} aria-pressed={tab === t.key} onClick={() => setTab(t.key)} style={{ flex: '1 0 auto', minHeight: 44, padding: '11px 14px', border: 'none', borderBottom: tab === t.key ? `2.5px solid ${primary}` : '2.5px solid transparent', background: 'none', color: t.warn ? 'var(--warn-text)' : tab === t.key ? 'var(--org-ink)' : 'var(--text3)', fontSize: 12.5, fontWeight: t.warn ? 800 : 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {t.warn && <Icon name="⚠" />} {t.label} {t.count}
          </button>
        ))}
      </div>

      {/* SEARCH */}
      <div className="no-print" style={{ padding: '10px 14px', background: 'var(--surface)', borderBottom: '1px solid var(--border-soft)', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {/* flex-basis 160px meant the search box and both buttons fought for
            one row and wrapped mid-word at phone width. Search takes the row. */}
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search young people..." style={{ flex: isMobile ? '1 1 100%' : '1 1 160px', padding: isMobile ? '11px 12px' : '9px 12px', minHeight: isMobile ? 44 : undefined, borderRadius: 9, border: '1.5px solid var(--border)', fontSize: 13, boxSizing: 'border-box' }} />
        <button onClick={onOpenNotes} style={ghostBtn}><Icon name="📝" /> Notes ({notes.length})</button>
        {canCorrect && <button onClick={() => setShowCorrection(true)} style={ghostBtn}>Correct attendance</button>}
      </div>

      {/* LIST */}
      <div className="ls-scroll" style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 12 : 14 }}>
        {filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-faint)', fontSize: 13 }}>Nobody in this list{search ? ' matching your search' : ''}.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map(({ child, att }) => (
              <HistoricalRow key={child.id} child={child} att={att} groupLabel={groupLabel} peopleProfiles={peopleProfiles}
                isCorrected={correctedChildIds.has(child.id)} onOpen={() => onOpenChild(child)}
                onViewAudit={() => setShowAuditFor(child.id)} />
            ))}
          </div>
        )}

        {/* After the register closes, "sign in now" would stamp today's time
            over the real one and wipe that person's hours. Corrections set
            the times they were actually there instead. */}
        <div style={{ marginTop: 20 }}>
          {teamError && <div role="alert" style={{ marginBottom: 8, fontSize: 12.5, fontWeight: 700, color: 'var(--danger-text)' }}>{teamError}</div>}
          <RegisterTeam session={session} orgId={org.id} staffRows={staffRows} people={people} authUserId={authUserId} closed
            canManage={canCorrect} onChanged={() => { setTeamError(''); onReload() }} onError={setTeamError} />
        </div>
      </div>

      {/* STICKY FOOTER */}
      <div className="no-print" style={{ background: 'var(--surface)', borderTop: '1px solid var(--border)', padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text2)' }}>Attendance closed</div>
          {/* The summary above already says this on a phone, and here it
              squeezed View summary onto two lines. */}
          {!isMobile && <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>Final attendance recorded: {attendedTotal} attended · {grouped.absent.length} absent · {grouped.signed_out.length} signed out</div>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setShowSummary(true)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 10, border: 'none', background: 'var(--org-primary, #1B9AAA)', color: 'var(--org-on-primary, #fff)', fontSize: 13, fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}>View summary</button>
          <button onClick={() => setShowMore(v => !v)} aria-label="More options" style={{ ...ghostBtn, minWidth: 44, padding: '10px 12px' }}>⋯</button>
        </div>
        {showMore && (
          <div style={{ position: 'absolute', bottom: 56, right: 16, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 12, boxShadow: '0 12px 32px rgba(0,0,0,0.12)', overflow: 'hidden', minWidth: 200 }}>
            {canExport && <MenuItem onClick={() => { handleExportCsv(); setShowMore(false) }}>Export register (CSV)</MenuItem>}
            {canExport && <MenuItem onClick={() => { handleExportEmergency(); setShowMore(false) }}>Download emergency record</MenuItem>}
            {canExport && <MenuItem onClick={() => { window.print(); setShowMore(false) }}>Print / export PDF</MenuItem>}
            {canCorrect && <MenuItem onClick={() => { setShowCorrection(true); setShowMore(false) }}>Correct attendance</MenuItem>}
            {canReopen && <MenuItem danger onClick={() => { setShowReopen(true); setShowMore(false) }}>Reopen register</MenuItem>}
          </div>
        )}
      </div>

      {showPaper && canUsePaper && (
        <PaperRegister session={session} org={org} orgId={org.id} rows={rows} childList={childList}
          onClose={() => setShowPaper(false)}
          onSaved={(saved, updated, count) => {
            setShowPaper(false)
            setSearch('')
            setTab(saved[0].status)
            setPaperMessage(count + (count === 1 ? ' paper entry saved' : ' paper entries saved') + ' in the correction history.')
            onReload()
          }} />
      )}
      {showCorrection && (
        <AttendanceCorrectionModal session={session} org={org} rows={rows} authUserId={authUserId} groupLabel={groupLabel}
          onClose={() => setShowCorrection(false)} onDone={() => { setShowCorrection(false); onReload() }} />
      )}
      {showReopen && (
        <ReopenRegisterModal session={session} authUserId={authUserId}
          onClose={() => setShowReopen(false)} onDone={() => { setShowReopen(false); onReload() }} />
      )}
      {showSummary && (
        <SessionSummaryDrawer session={session} org={org} grouped={grouped} rows={rows} staffRows={staffRows}
          peopleProfiles={peopleProfiles} notes={notes} walkIns={walkIns} attendanceRate={attendanceRate}
          safeguardingCount={safeguardingCount} groupLabel={groupLabel} onClose={() => setShowSummary(false)} />
      )}
      {showAuditFor && (
        <RegisterAuditHistory childId={showAuditFor} auditLog={auditLog} peopleProfiles={peopleProfiles}
          rows={rows} onClose={() => setShowAuditFor(null)} />
      )}
    </div>
  )
}

function Stat({ label, value, color }) {
  return (
    <div style={{ background: color + '12', borderRadius: 10, padding: '8px 10px', textAlign: 'center' }}>
      <div style={{ fontSize: 17, fontWeight: 900, color }}>{value}</div>
      <div style={{ fontSize: 10.5, color: 'var(--text3)', fontWeight: 700 }}>{label}</div>
    </div>
  )
}

const STATUS_PILL = {
  signed_in: { label: 'Not signed out', color: 'var(--warn-text)', bg: 'var(--warn-bg)' },
  signed_out: { label: 'Signed out', color: 'var(--info-text)', bg: 'var(--info-bg)' },
  absent: { label: 'Absent', color: 'var(--danger-text)', bg: 'var(--danger-bg)' },
  walk_in: { label: 'Walk-in', color: 'var(--violet-text)', bg: 'var(--violet-bg)' },
}

function HistoricalRow({ child, att, groupLabel, peopleProfiles, isCorrected, onOpen, onViewAudit }) {
  const initials = `${child.first_name?.[0] || ''}${child.last_name?.[0] || ''}`
  const medical = medicalFlag(child)
  const status = att?.status
  const pill = STATUS_PILL[status] || { label: 'Unmarked', color: 'var(--text3)', bg: 'var(--surface2)' }
  const recordedBy = peopleProfiles[att?.signed_out_by || att?.signed_in_by] || null

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 12 }}>
      <div onClick={onOpen} style={{ width: 46, height: 46, borderRadius: 14, background: 'var(--org-a10, #1B9AAA1a)', color: 'var(--org-ink, #0E5E66)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, fontSize: 15, flexShrink: 0, cursor: 'pointer', overflow: 'hidden' }}>
        {child.photo_url ? <SignedImg bucket="gallery" src={child.photo_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : initials}
      </div>
      <div onClick={onOpen} style={{ flex: 1, minWidth: 0, cursor: 'pointer' }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>
          {child.first_name} {child.last_name}
          {child.is_walk_in && <span style={{ marginLeft: 6, fontSize: 9.5, fontWeight: 800, color: 'var(--violet-text)', background: 'var(--violet-bg)', borderRadius: 6, padding: '1px 6px' }}>WALK-IN</span>}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>{groupLabel(child.group_name)}</div>
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>
          {status === 'signed_in' && (att.signed_in_at ? `Signed in at ${fmtTime(att.signed_in_at)} · Not signed out` : 'Not signed out')}
          {status === 'signed_out' && `Attended · Signed in at ${fmtTime(att.signed_in_at)} · Signed out at ${fmtTime(att.signed_out_at)}${att.collected_by_name ? ` · Collected by ${att.collected_by_name}` : ''}`}
          {status === 'absent' && `Absent · Reason: ${att.absence_reason || 'Not specified'}`}
          {!status && 'No attendance recorded'}
        </div>
        {recordedBy && <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 2 }}>Recorded by {recordedBy}</div>}
        <div style={{ display: 'flex', gap: 5, marginTop: 4, flexWrap: 'wrap' }}>
          {medical && <span title={medical.detail} aria-label={medical.detail} style={alertPill('danger')}>⚕ {medical.label}</span>}
          {child.allergies && <span title={`Allergy: ${child.allergies}`} aria-label={`Allergy: ${child.allergies}`} style={alertPill('warn')}><Icon name="⚠" /> {allergyLabel(child.allergies)}</span>}
          {isCorrected && (
            <span onClick={onViewAudit} style={{ ...alertPill('warn'), cursor: 'pointer', textDecoration: 'underline' }}>Corrected — view audit history</span>
          )}
        </div>
      </div>
      <div style={{ flexShrink: 0 }}>
        <span style={{ fontSize: 11, fontWeight: 800, color: pill.color, background: pill.bg, borderRadius: 99, padding: '5px 12px' }}>{pill.label}</span>
      </div>
    </div>
  )
}

// Theme colours that pass contrast in both themes, as on the live register.
function alertPill(tone) { return { fontSize: 11, fontWeight: 800, lineHeight: 1.4, color: `var(--${tone}-text)`, background: `var(--${tone}-bg)`, border: `1px solid var(--${tone}-border)`, borderRadius: 6, padding: '1px 7px' } }
const ghostBtn = { minHeight: 44, padding: '8px 12px', borderRadius: 9, border: '1.5px solid var(--border)', background: 'var(--surface)', fontSize: 12, fontWeight: 700, color: 'var(--text2)', cursor: 'pointer' }

function MenuItem({ children, onClick, danger }) {
  return (
    <button onClick={onClick} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '11px 16px', border: 'none', borderBottom: '1px solid var(--border-soft)', background: 'var(--surface)', fontSize: 13, fontWeight: 600, color: danger ? '#DC2626' : 'var(--text2)', cursor: 'pointer' }}>
      {children}
    </button>
  )
}


function ReopenRegisterModal({ session, authUserId, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  const handleReopen = async () => {
    if (!reason.trim()) return
    setSaving(true)
    await supabase.from('sessions').update({
      closed_at: null, register_status: 'open',
      reopened_at: new Date().toISOString(), reopened_by: authUserId, reopen_reason: reason.trim(),
    }).eq('id', session.id)
    setSaving(false)
    onDone()
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 10300, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: 'var(--surface)', borderRadius: 16, padding: 22, width: 400, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box' }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 10 }}>Reopen register</div>
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: 12, marginBottom: 14, fontSize: 12.5, color: 'var(--danger-text)', fontWeight: 600 }}>
          Reopening this register will allow attendance records to be changed. All changes will be audited.
        </div>
        <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason for reopening (required)" style={{ ...sel, minHeight: 70, marginBottom: 14 }} />
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={onClose} style={{ flex: 1, padding: 12, borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
          <button onClick={handleReopen} disabled={!reason.trim() || saving} style={{ flex: 1, padding: 12, borderRadius: 10, border: 'none', background: !reason.trim() ? 'var(--text-faint)' : '#DC2626', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            {saving ? 'Reopening...' : 'Confirm reopen'}
          </button>
        </div>
      </div>
    </div>
  )
}

function SessionSummaryDrawer({ session, org, grouped, rows, staffRows, peopleProfiles, notes, walkIns, attendanceRate, safeguardingCount, groupLabel, onClose }) {
  const groupBreakdown = useMemo(() => {
    const map = {}
    rows.forEach(({ child }) => {
      const g = groupLabel(child.group_name)
      map[g] = (map[g] || 0) + 1
    })
    return Object.entries(map)
  }, [rows, groupLabel])

  const noteCounts = useMemo(() => {
    const map = {}
    notes.forEach(n => { map[n.note_type] = (map[n.note_type] || 0) + 1 })
    return map
  }, [notes])

  const lateArrivals = noteCounts.late_arrival || 0
  const earlyCollections = noteCounts.early_collection || 0
  const medicalEvents = noteCounts.injury || 0
  const incidents = noteCounts.incident || 0
  const staffAttended = staffRows.filter(s => s.signed_in_at).length
  const teamMinutesTotal = staffRows.reduce((sum, s) => sum + teamMinutes(s, session), 0)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 10300, display: 'flex', justifyContent: 'flex-end' }} onClick={onClose}>
      <div style={{ width: 420, maxWidth: '100%', height: '100%', background: 'var(--surface)', overflowY: 'auto', padding: 20 }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>Session summary</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: 18, cursor: 'pointer' }}>×</button>
        </div>

        <SummaryRow label="Session" value={`${displayTitle(session)} · ${session.location || 'No location'}`} />
        <SummaryRow label="Date" value={new Date(session.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} />
        <SummaryRow label="Time" value={`${session.start_time}–${session.end_time}`} />
        <SummaryRow label="Attendance rate" value={`${attendanceRate}%`} />
        <SummaryRow label="Attended / expected" value={`${grouped.signed_in.length + grouped.signed_out.length} / ${rows.length}`} />
        <SummaryRow label="Absent" value={grouped.absent.length} />
        <SummaryRow label="Walk-ins" value={walkIns.length} />
        <SummaryRow label="Staff attendance" value={`${staffAttended} / ${staffRows.length}`} />
        <SummaryRow label="Team time" value={formatDuration(teamMinutesTotal)} />
        <SummaryRow label="Late arrivals" value={lateArrivals} />
        <SummaryRow label="Early collections" value={earlyCollections} />
        <SummaryRow label="Medical / first-aid events" value={medicalEvents} />
        <SummaryRow label="Incidents" value={incidents} />
        <SummaryRow label="Safeguarding concerns" value={safeguardingCount} />
        <SummaryRow label="Session notes" value={notes.length} />

        {groupBreakdown.length > 0 && (
          <>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', margin: '16px 0 8px' }}>Group breakdown</div>
            {groupBreakdown.map(([g, count]) => <SummaryRow key={g} label={g} value={count} />)}
          </>
        )}
      </div>
    </div>
  )
}

function SummaryRow({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid var(--border-soft)' }}>
      <span style={{ fontSize: 12.5, color: 'var(--text3)' }}>{label}</span>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{value}</span>
    </div>
  )
}

function RegisterAuditHistory({ childId, auditLog, peopleProfiles, rows, onClose }) {
  const child = rows.find(r => r.child.id === childId)?.child
  const entries = (auditLog || []).filter(a => a.child_id === childId).sort((a, b) => new Date(b.changed_at) - new Date(a.changed_at))

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 10300, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: 'var(--surface)', borderRadius: 16, padding: 20, width: 420, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', maxHeight: '80dvh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>Audit history</div>
        <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 14 }}>{child ? `${child.first_name} ${child.last_name}` : ''}</div>
        {entries.length === 0 ? (
          <div style={{ fontSize: 12.5, color: 'var(--text-faint)' }}>No corrections recorded.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {entries.map(e => (
              <div key={e.id} style={{ background: 'var(--surface2)', borderRadius: 10, padding: 12, fontSize: 12.5 }}>
                <div style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>{e.previous_status || 'unmarked'} → {e.new_status || 'unmarked'}</div>
                {(e.previous_signed_in_at || e.new_signed_in_at) && (
                  <div style={{ color: 'var(--text2)', marginBottom: 4 }}>
                    {fmtTime(e.previous_signed_in_at) || '—'} / {fmtTime(e.previous_signed_out_at) || '—'} → {fmtTime(e.new_signed_in_at) || '—'} / {fmtTime(e.new_signed_out_at) || '—'} (arrival / departure)
                  </div>
                )}
                <div style={{ color: 'var(--text2)', marginBottom: 4 }}>{e.correction_reason}</div>
                <div style={{ color: 'var(--text-faint)', fontSize: 11 }}>{peopleProfiles[e.changed_by] || 'A team member'} · {fmtDateTime(e.changed_at)}</div>
              </div>
            ))}
          </div>
        )}
        <button onClick={onClose} style={{ width: '100%', marginTop: 16, padding: 10, borderRadius: 9, border: '1px solid var(--border)', background: 'var(--surface)', fontWeight: 700, cursor: 'pointer' }}>Close</button>
      </div>
    </div>
  )
}

const sel = { width: '100%', padding: '10px 12px', borderRadius: 9, border: '1.5px solid var(--border)', fontSize: 13, boxSizing: 'border-box' }
