import { confirmInvite } from '../../lib/invitations'
import { SENT } from '../../lib/inviteStatus'
import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { useOrgSettings } from '../../hooks/useOrgSettings'
import { PeopleHeader, PeopleTabs, PeopleSummary, PeopleRoster, PeopleProfileDrawer } from './PeopleWorkspace'
import { orgBrand } from '../shared/OrgPageHero'
import { withAlpha } from '../../lib/withAlpha'
import AddPersonChooser from './AddPersonChooser'
import HandoverRegistration from './HandoverRegistration'
import { Avatar, glass, inputStyle, btnGhost, btnPrimary } from '../volunteers/vh_shared'
import ChildPaymentsCard from '../payments/ChildPaymentsCard'
import { useTerms } from '../../context/OrgContext'
import Icon from '../../lib/icons'
import { readableDbError } from '../../lib/dbErrors'
import { approveRegistration, contactLabel } from '../../lib/registrationApproval'
import { uploadChildPhoto } from '../../lib/childPhoto'
import AddYoungPeopleModal from './AddYoungPeopleModal'
import EditYoungPersonSheet from './EditYoungPersonSheet'
import DetailsCheckCard from './DetailsCheckCard'
import DetailsCheckBulkSheet from './DetailsCheckBulkSheet'
import { aboutLines } from '../../lib/youngPersonFields'
import { useAreaFor } from '../../hooks/useAreaFor'
import AskAdminLock from '../shared/AskAdminLock'
import { anyHidden, ageOf, lockMessage } from '../../lib/sensitiveFields'
import { onSiteAttendanceByChild } from '../../lib/onSiteToday'
import { validateYoungPersonContacts } from '../../lib/birthdayEmail'

const CONSENT_TYPES = [
  { key: 'photo_internal', label: 'Photo consent — internal use' },
  { key: 'photo_public', label: 'Photo consent — public use' },
  { key: 'trip', label: 'Trip consent' },
  { key: 'medical', label: 'Medical consent' },
  { key: 'data_sharing', label: 'Data sharing' },
]

function age(dob) {
  if (!dob) return null
  return Math.floor((Date.now() - new Date(dob)) / 3.15576e10)
}

function medicalAlerts(child) {
  const chips = []
  if (child.allergies) chips.push({ label: 'Allergy', color: 'var(--warn-text)', bg: 'var(--warn-bg)' })
  if (child.has_asthma) chips.push({ label: 'Asthma', color: 'var(--danger-text)', bg: 'var(--danger-bg)' })
  if (child.has_diabetes) chips.push({ label: 'Diabetes', color: 'var(--danger-text)', bg: 'var(--danger-bg)' })
  if (child.takes_medication || child.has_medication) chips.push({ label: 'Medication', color: 'var(--violet-text)', bg: 'var(--violet-bg)' })
  if (child.has_epipen) chips.push({ label: 'EpiPen', color: 'var(--danger-text)', bg: 'var(--danger-bg)' })
  return chips
}

function hasMedicalAlert(child) {
  return medicalAlerts(child).length > 0
}

export default function ChildrenDirectory({ org, session, onNavigate, initialOpenRequestsTab, initialOpenChildId, initialFocus = null, canOpenSafeguarding = false, canOpenMap = false }) {
  const isMobile = useIsMobile()
  const primary = org?.primary_color || '#7C5CFC'
  const brand = orgBrand(org)
  const authUserId = session?.user?.id
  const { groups: orgGroups } = useOrgSettings(org?.id)

  const terms = useTerms()
  const [children, setChildren] = useState([])
  const [consents, setConsents] = useState([])
  const [attendance, setAttendance] = useState([])
  const [sessionNotes, setSessionNotes] = useState([])
  const [registrations, setRegistrations] = useState([])
  const [checks, setChecks] = useState([])
  const [showChecks, setShowChecks] = useState(false)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [groupFilter, setGroupFilter] = useState('all')
  const [quickFilter, setQuickFilter] = useState(null)
  const [sort, setSort] = useState('name')
  const [selectedId, setSelectedId] = useState(initialOpenChildId || null)
  // Opened from elsewhere (a child's safeguarding file links here).
  useEffect(() => { if (initialOpenChildId) setSelectedId(initialOpenChildId) }, [initialOpenChildId])
  const [showAdd, setShowAdd] = useState(false)
  const [showChooser, setShowChooser] = useState(false)
  const [showHandover, setShowHandover] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [mainTab, setMainTab] = useState(initialOpenRequestsTab ? 'requests' : 'directory')
  // Sent from the map on Insights: just the people in an area, or the ones
  // missing a detail, until "Show everyone". Other filters are cleared so the
  // list is exactly who the map meant.
  const [focus, setFocus] = useState(null)
  useEffect(() => {
    if (!initialFocus?.ids) return
    setFocus({ ids: new Set(initialFocus.ids), label: initialFocus.label || '' })
    setSearch(''); setGroupFilter('all'); setQuickFilter(null); setMainTab('directory')
  }, [initialFocus])

  // A bell/push tap for a new registration lands here with the flag set —
  // jump straight to the Requests tab instead of making the admin find it.
  useEffect(() => {
    if (initialOpenRequestsTab) setMainTab('requests')
  }, [initialOpenRequestsTab])

  const load = useCallback(async () => {
    setLoading(true)
    const [{ data: kids }, { data: cons }, { data: att }, { data: notes }, { data: regs }] = await Promise.all([
      supabase.from('children').select('*').eq('org_id', org.id).eq('active', true).order('first_name'),
      supabase.from('child_consents').select('*').eq('org_id', org.id),
      supabase.from('attendance').select('*, sessions(session_date, end_date)').eq('org_id', org.id).order('created_at', { ascending: false }).limit(3000),
      supabase.from('session_notes').select('*').eq('org_id', org.id).order('created_at', { ascending: false }).limit(500),
      supabase.from('child_registration_requests').select('*').eq('org_id', org.id).order('submitted_at', { ascending: false }),
    ])
    setChildren(kids || [])
    setConsents(cons || [])
    setAttendance(att || [])
    setSessionNotes(notes || [])
    setRegistrations(regs || [])
    setLoading(false)
  }, [org.id])

  // Details checks: when each family last checked their details, and any
  // changes they sent back. Read on its own so the page still loads if it
  // fails; staff without access get none back.
  const loadChecks = useCallback(async () => {
    const { data } = await supabase.from('details_check_requests')
      .select('id, child_id, status, reason, created_at, sent_at, expires_at, submitted_at, reviewed_at, changed_count')
      .eq('org_id', org.id).order('created_at', { ascending: false }).limit(5000)
    setChecks(data || [])
  }, [org.id])
  useEffect(() => { loadChecks() }, [loadChecks])
  const checksByChild = useMemo(() => {
    const map = {}
    for (const r of checks) (map[r.child_id] = map[r.child_id] || []).push(r)
    return map
  }, [checks])
  const checksWaiting = checks.filter(r => r.status === 'submitted').length

  useEffect(() => { load() }, [load])

  // Latest attendance row per child — last-active display + recent sort.
  // On-site status is today-scoped below, not derived from this.
  const latestAttByChild = useMemo(() => {
    const map = {}
    for (const a of attendance) {
      if (!map[a.child_id] || new Date(a.created_at) > new Date(map[a.child_id].created_at)) map[a.child_id] = a
    }
    return map
  }, [attendance])

  // On site means signed in to a session taking place today. Latest-mark
  // logic kept children "on site" for days after a register was left
  // unsigned-out; auto-close leaves marks for staff to correct, so the
  // date scope lives here, not in the data.
  const onSiteAttByChild = useMemo(() => onSiteAttendanceByChild(attendance), [attendance])
  const onSiteIds = useMemo(() => new Set(Object.keys(onSiteAttByChild)), [onSiteAttByChild])

  const consentsByChild = useMemo(() => {
    const map = {}
    for (const c of consents) { (map[c.child_id] = map[c.child_id] || {})[c.consent_type] = c }
    return map
  }, [consents])

  // Consents and registrations are personal details: someone without access
  // reads none, which must not look like "everyone is missing consent".
  const detailsHidden = anyHidden(children, 'details')
  const medicalHidden = anyHidden(children, 'medical')
  const consentIssue = useCallback((childId) => {
    if (detailsHidden) return false
    const rec = consentsByChild[childId] || {}
    return CONSENT_TYPES.filter(t => t.key !== 'photo_public').some(t => rec[t.key]?.status !== 'granted')
  }, [consentsByChild, detailsHidden])

  const thirtyDaysAgo = Date.now() - 30 * 86400000
  const activeThisMonthIds = useMemo(() => new Set(attendance.filter(a => new Date(a.created_at).getTime() >= thirtyDaysAgo).map(a => a.child_id)), [attendance, thirtyDaysAgo])

  const stats = useMemo(() => ({
    total: children.length,
    activeThisMonth: children.filter(c => activeThisMonthIds.has(c.id)).length,
    onSite: children.filter(c => onSiteIds.has(c.id)).length,
    incomplete: children.filter(c => c.profile_incomplete).length,
    medical: children.filter(hasMedicalAlert).length,
    consentIssues: children.filter(c => consentIssue(c.id)).length,
    pendingRegs: registrations.filter(r => r.status === 'pending').length,
    attention: children.filter(c => c.profile_incomplete || consentIssue(c.id)).length,
  }), [children, activeThisMonthIds, onSiteIds, consentIssue, registrations])

  const groupLabel = (name) => (orgGroups || []).find(g => (g.label || '').toLowerCase() === (name || '').trim().toLowerCase())?.label || (name || '').trim()
  const groupOptions = useMemo(() => {
    const names = new Map()
    for (const name of [...(orgGroups || []).map(g => g.label), ...children.map(c => c.group_name)]) {
      const label = (name || '').trim()
      if (label && !names.has(label.toLowerCase())) names.set(label.toLowerCase(), label)
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b, 'en-GB'))
  }, [orgGroups, children])

  const filtered = useMemo(() => {
    let list = focus ? children.filter(c => focus.ids.has(c.id)) : children
    if (groupFilter === '__ungrouped') list = list.filter(c => !(c.group_name || '').trim())
    else if (groupFilter !== 'all') list = list.filter(c => (c.group_name || '').trim().toLowerCase() === groupFilter.toLowerCase())
    if (quickFilter === 'onsite') list = list.filter(c => onSiteIds.has(c.id))
    if (quickFilter === 'medical') list = list.filter(hasMedicalAlert)
    if (quickFilter === 'consent') list = list.filter(c => consentIssue(c.id))
    if (quickFilter === 'incomplete') list = list.filter(c => c.profile_incomplete)
    if (quickFilter === 'attention') list = list.filter(c => c.profile_incomplete || consentIssue(c.id))
    if (quickFilter === 'active') list = list.filter(c => activeThisMonthIds.has(c.id))
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter(c =>
        `${c.first_name} ${c.last_name}`.toLowerCase().includes(q) ||
        (c.parent_name || '').toLowerCase().includes(q) ||
        (c.parent_phone || '').includes(q) ||
        (c.parent_email || '').toLowerCase().includes(q) ||
        (c.young_person_phone || '').includes(q) ||
        (c.young_person_email || '').toLowerCase().includes(q) ||
        (c.school || '').toLowerCase().includes(q) ||
        (c.group_name || '').toLowerCase().includes(q)
      )
    }
    const nameOf = c => `${c.first_name || ''} ${c.last_name || ''}`.trim()
    return [...list].sort((a, b) => {
      if (sort === 'recent') {
        const difference = (Date.parse(latestAttByChild[b.id]?.created_at) || 0) - (Date.parse(latestAttByChild[a.id]?.created_at) || 0)
        if (difference) return difference
      }
      if (sort === 'surname') return `${a.last_name || ''} ${a.first_name || ''}`.localeCompare(`${b.last_name || ''} ${b.first_name || ''}`, 'en-GB')
      if (sort === 'group') {
        const difference = (a.group_name || '\uffff').localeCompare(b.group_name || '\uffff', 'en-GB')
        if (difference) return difference
      }
      return nameOf(a).localeCompare(nameOf(b), 'en-GB')
    })
  }, [children, focus, groupFilter, quickFilter, search, latestAttByChild, onSiteIds, consentIssue, activeThisMonthIds, sort])
  // Inactive records are not in this list, so some of the map's people may
  // not be here; say so rather than let the count quietly disagree.
  const focusFound = focus ? children.filter(c => focus.ids.has(c.id)).length : 0

  const selected = children.find(c => c.id === selectedId) || null

  return (
    // The same page frame as Sessions and Registers: the brand stripe, a
    // faint wash of the brand colour behind the banner, and a centred column.
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', background: `radial-gradient(ellipse at 0% 0%, ${withAlpha(brand.primary, '14')}, transparent 48%), var(--bg, #F6F8FC)`, boxSizing: 'border-box' }}>
      <div aria-hidden="true" style={{ height: 4, background: brand.stripe }} />
      <div style={{ maxWidth: 1280, margin: '0 auto', padding: isMobile ? '20px 16px 24px' : '28px 28px 32px', boxSizing: 'border-box' }}>
      <PeopleHeader
        org={org} terms={terms} stats={stats} loading={loading}
        onAdd={() => setShowChooser(true)} onInvite={() => setShowInvite(true)}
        onOnSite={() => setMainTab('onsite')}
      />
      <PeopleTabs terms={terms} stats={stats} value={mainTab} onChange={setMainTab} />
      <div style={{ paddingTop: 22 }}>
        {mainTab === 'directory' && <>
          <PeopleSummary terms={terms} stats={stats} loading={loading} value={quickFilter} onChange={setQuickFilter} />
          {focus ? (
            <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', margin: '0 0 14px', padding: '12px 14px', borderRadius: 14, background: 'var(--org-a05, var(--info-bg))', border: '1px solid var(--org-border, var(--info-border))' }}>
              <Icon name="location" size={18} style={{ color: 'var(--org-ink)', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 200 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>From the map: {focusFound} {focusFound === 1 ? terms.person : terms.people}</div>
                <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2, lineHeight: 1.45 }}>
                  {focus.label}{focus.ids.size > focusFound ? ` · ${focus.ids.size - focusFound} more are no longer active, so not listed` : ''}
                </div>
              </div>
              {canOpenMap && <button type="button" onClick={() => onNavigate?.('reports', { mapFocus: { back: true } })} style={{ ...btnGhost, minHeight: 40 }}>Back to the map</button>}
              <button type="button" onClick={() => setFocus(null)} style={{ ...btnGhost, minHeight: 40 }}>Show everyone</button>
            </div>
          ) : (canOpenMap || !detailsHidden) && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 6, margin: '-6px 0 10px' }}>
              {!detailsHidden && (
                <button type="button" onClick={() => setShowChecks(true)}
                  style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 4px' }}>
                  <Icon name="📋" />Check details{checksWaiting ? <span style={{ fontSize: 11, fontWeight: 800, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 99, padding: '2px 8px' }}>{checksWaiting} to review</span> : null}
                </button>
              )}
              {canOpenMap && (
                <button type="button" onClick={() => onNavigate?.('reports', { mapFocus: { back: true } })}
                  style={{ border: 'none', background: 'none', color: 'var(--org-ink)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 4px' }}>
                  <Icon name="location" size={15} />Where your {terms.people} live, on the map
                </button>
              )}
            </div>
          )}
          <PeopleRoster
            records={filtered} total={children.length} terms={terms} primary={primary} loading={loading}
            search={search} onSearch={setSearch} groupFilter={groupFilter} groups={groupOptions} onGroup={setGroupFilter}
            quickFilter={quickFilter} onFilter={setQuickFilter} sort={sort} onSort={setSort}
            onClear={() => { setSearch(''); setGroupFilter('all'); setQuickFilter(null); setFocus(null) }}
            onOpen={setSelectedId} onAdd={() => setShowChooser(true)} groupLabel={groupLabel}
            latestAttByChild={latestAttByChild} onSiteIds={onSiteIds} medicalAlerts={medicalAlerts} consentIssue={consentIssue} age={age}
          />
        </>}
        {mainTab === 'onsite' && (
          <OnSiteTab children={children} onSiteAttByChild={onSiteAttByChild} groupLabel={groupLabel} primary={primary} org={org} authUserId={authUserId} onReload={load} />
        )}
        {mainTab === 'groups' && (
          <GroupsTab children={children} orgGroups={orgGroups} onSiteIds={onSiteIds} primary={primary} onSelectGroup={g => { setGroupFilter(g); setMainTab('directory') }} />
        )}
        {mainTab === 'consents' && detailsHidden && (
          <AskAdminLock title="Consents are personal details">{lockMessage({ details: true })}</AskAdminLock>
        )}
        {mainTab === 'consents' && !detailsHidden && (
          <ConsentsTab children={children.filter(c => consentIssue(c.id))} consentsByChild={consentsByChild} groupLabel={groupLabel} primary={primary} onOpenChild={setSelectedId} />
        )}
        {mainTab === 'medical' && medicalHidden && (
          <AskAdminLock title="Medical and support information is hidden">{lockMessage({ medical: true })}</AskAdminLock>
        )}
        {mainTab === 'medical' && !medicalHidden && (
          <MedicalTab children={children.filter(hasMedicalAlert)} groupLabel={groupLabel} primary={primary} onOpenChild={setSelectedId} />
        )}
        {mainTab === 'requests' && detailsHidden && (
          <AskAdminLock title="Registration requests are personal details">{lockMessage({ details: true })}</AskAdminLock>
        )}
        {mainTab === 'requests' && !detailsHidden && (
          <RegistrationRequestsTab registrations={registrations} org={org} authUserId={authUserId} primary={primary} onReload={load} />
        )}
      </div>
      </div>
      {selected && <PeopleProfileDrawer name={`${selected.first_name} ${selected.last_name}`} onClose={() => setSelectedId(null)}>
        <ChildProfile
          key={selected.id} child={selected} org={org}
          siblings={selected.family_id ? children.filter(c => c.family_id === selected.family_id && c.id !== selected.id) : []}
          onOpenChild={setSelectedId} session={session} primary={primary} authUserId={authUserId}
          groupLabel={groupLabel(selected.group_name)} consentRec={consentsByChild[selected.id] || {}}
          latestAtt={latestAttByChild[selected.id]} onSite={!!onSiteAttByChild[selected.id]}
          notes={sessionNotes.filter(n => n.child_id === selected.id).slice(0, 5)}
          attendanceForChild={attendance.filter(a => a.child_id === selected.id)}
          onNavigate={onNavigate} onConsentChanged={load} isMobile={isMobile} canOpenSafeguarding={canOpenSafeguarding} canOpenMap={canOpenMap}
          onPhotoChanged={(id, path) => setChildren(prev => prev.map(c => (c.id === id ? { ...c, photo_url: path } : c)))}
          everyone={children} groups={groupOptions} onReload={load}
          checks={checksByChild[selected.id] || []} onChecksChanged={() => { loadChecks(); load() }}
        />
      </PeopleProfileDrawer>}
      {showChooser && <AddPersonChooser terms={terms} onClose={() => setShowChooser(false)} onPick={way => {
        setShowChooser(false)
        if (way === 'form') setShowAdd(true)
        if (way === 'link') setShowInvite(true)
        if (way === 'handover') setShowHandover(true)
      }} />}
      {/* Reload on the way out so anything the parent submitted shows up in
          Registration Requests without a refresh. */}
      {showHandover && <HandoverRegistration org={org} onExit={() => { setShowHandover(false); load() }} />}
      {showAdd && <AddChildQuickModal org={org} groups={groupOptions} onClose={() => setShowAdd(false)} onAdded={() => { setShowAdd(false); load() }} />}
      {showInvite && <InviteParentModal org={org} onClose={() => setShowInvite(false)} />}
      {showChecks && <DetailsCheckBulkSheet records={children} requestsByChild={checksByChild} onClose={() => setShowChecks(false)} onSent={loadChecks} />}
    </div>
  )
}

function ChildProfile({ child, siblings = [], onOpenChild, org, session, primary, authUserId, groupLabel, consentRec, latestAtt, onSite = false, notes, attendanceForChild, onNavigate, onConsentChanged, onPhotoChanged, isMobile, canOpenSafeguarding, canOpenMap = false, everyone = [], groups = [], onReload, checks = [], onChecksChanged }) {
  const [editing, setEditing] = useState(false)
  const area = useAreaFor(child.postcode)
  const [savingConsent, setSavingConsent] = useState(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const photoInputRef = React.useRef(null)

  const changePhoto = async e => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setUploadingPhoto(true)
    setPhotoError('')
    try {
      const path = await uploadChildPhoto({ orgId: org?.id, childId: child.id, file, previous: child.photo_url })
      onPhotoChanged?.(child.id, path)
    } catch (err) {
      setPhotoError(err.message)
    }
    setUploadingPhoto(false)
  }
  const [editingContact, setEditingContact] = useState(false)
  const [savingContact, setSavingContact] = useState(false)
  const [contactErrors, setContactErrors] = useState({})
  const blankContact = () => ({
    parent_name: child.parent_name || '', parent_phone: child.parent_phone || '', parent_email: child.parent_email || '',
    young_person_phone: child.young_person_phone || '', young_person_email: child.young_person_email || '',
  })
  const [contact, setContact] = useState(blankContact)

  const saveContact = async () => {
    const errors = validateYoungPersonContacts(contact)
    setContactErrors(errors)
    if (Object.keys(errors).length) return
    setSavingContact(true)
    const { error } = await supabase.from('children').update({
      parent_name: contact.parent_name.trim() || null,
      parent_phone: contact.parent_phone.trim() || null,
      parent_email: contact.parent_email.trim() || null,
      young_person_phone: contact.young_person_phone.trim() || null,
      young_person_email: contact.young_person_email.trim() || null,
    }).eq('id', child.id)
    setSavingContact(false)
    if (!error) {
      child.parent_name = contact.parent_name.trim() || null
      child.parent_phone = contact.parent_phone.trim() || null
      child.parent_email = contact.parent_email.trim() || null
      child.young_person_phone = contact.young_person_phone.trim() || null
      child.young_person_email = contact.young_person_email.trim() || null
      setEditingContact(false)
    }
  }

  const toggleConsent = async (type) => {
    setSavingConsent(type)
    const existing = consentRec[type]
    const nextStatus = existing?.status === 'granted' ? 'not_granted' : 'granted'
    await supabase.from('child_consents').upsert({
      org_id: org.id, child_id: child.id, consent_type: type, status: nextStatus,
      granted_by: nextStatus === 'granted' ? authUserId : null,
      granted_at: nextStatus === 'granted' ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'child_id,consent_type' })
    setSavingConsent(null)
    onConsentChanged()
  }

  const medicalHidden = !!child.medical_hidden
  const detailsHidden = !!child.details_hidden
  const childAge = ageOf(child, age)

  const signedInCount = attendanceForChild.filter(a => a.status === 'signed_in' || a.status === 'signed_out').length
  const absenceCount = attendanceForChild.filter(a => a.status === 'absent').length

  const Row = ({ label, value }) => value ? (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', fontSize: 12.5 }}>
      <span style={{ color: 'var(--text3)' }}>{label}</span><span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right' }}>{value}</span>
    </div>
  ) : null

  return (
    <div style={{ background: 'var(--surface)', borderRadius: 16, border: '1px solid var(--border)', padding: isMobile ? 16 : 22 }}>

      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', marginBottom: 16, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flexShrink: 0 }}>
          <div style={{ opacity: uploadingPhoto ? 0.5 : 1 }}><Avatar name={`${child.first_name} ${child.last_name}`} photoUrl={child.photo_url} size={56} /></div>
          <button type="button" onClick={() => photoInputRef.current?.click()} disabled={uploadingPhoto}
            aria-label={child.photo_url ? `Change photo of ${child.first_name}` : `Add a photo of ${child.first_name}`} title={child.photo_url ? 'Change photo' : 'Add photo'}
            style={{ position: 'absolute', right: -6, bottom: -6, width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', cursor: uploadingPhoto ? 'wait' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, boxShadow: '0 2px 6px rgba(15,23,42,0.15)' }}>
            <Icon name="📷" />
          </button>
          <input ref={photoInputRef} type="file" accept="image/*" onChange={changePhoto} style={{ display: 'none' }} />
        </div>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>{child.first_name} {child.last_name}</div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>
            {childAge != null && `Age ${childAge} · `}
            {child.date_of_birth && `DOB ${new Date(child.date_of_birth).toLocaleDateString('en-GB')} · `}
            {groupLabel || 'Ungrouped'}
          </div>
          {child.has_behaviour_plan && <span style={{ display: 'inline-block', marginTop: 6, fontSize: 10.5, fontWeight: 800, background: 'var(--warn-bg)', color: 'var(--warn-text)', borderRadius: 99, padding: '2px 9px' }}>Support Plan</span>}
        </div>
        <span style={{ fontSize: 11, fontWeight: 800, color: onSite ? 'var(--ok-text)' : 'var(--text3)', background: onSite ? 'var(--ok-bg)' : 'var(--border-soft)', borderRadius: 99, padding: '4px 10px' }}>
          {onSite ? '● Signed in' : latestAtt?.status === 'signed_in' ? `Signed in ${new Date(latestAtt.sessions?.session_date || latestAtt.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' })}` : latestAtt?.status === 'signed_out' ? 'Signed out' : latestAtt?.status === 'absent' ? 'Absent' : 'No recent activity'}
        </span>
        <button type="button" onClick={() => setEditing(true)}
          style={{ minHeight: 44, padding: '0 16px', borderRadius: 12, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 6, width: isMobile ? '100%' : undefined, justifyContent: 'center' }}>
          <Icon name="✏️" /> Edit details
        </button>
      </div>

      {(medicalHidden || detailsHidden) && (
        <AskAdminLock title="Some of this record is hidden from you" style={{ marginBottom: 14 }}>
          {lockMessage({ medical: medicalHidden, details: detailsHidden })}
        </AskAdminLock>
      )}

      {photoError && <div role="alert" style={{ fontSize: 12.5, lineHeight: 1.45, color: 'var(--danger-text)', background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 10, padding: '8px 12px', marginBottom: 14 }}>{photoError}</div>}

      {/* Alert banners */}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, 1fr)', gap: 10, marginBottom: 18 }}>
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--danger-text)', marginBottom: 6 }}><Icon name="❤️" /> Medical alerts</div>
          {medicalHidden ? <AskAdminLock compact /> : medicalAlerts(child).length === 0 ? <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>None recorded</div> : (
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 6 }}>
              {medicalAlerts(child).map(ch => <span key={ch.label} style={{ fontSize: 10.5, fontWeight: 800, color: ch.color, background: ch.bg, borderRadius: 99, padding: '2px 8px' }}>{ch.label}</span>)}
            </div>
          )}
          {child.medication_details && <div style={{ fontSize: 11, color: 'var(--danger-text)' }}>{child.medication_details}</div>}
        </div>
        <div style={{ background: 'var(--warn-bg)', border: '1px solid var(--warn-border)', borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--warn-text)', marginBottom: 6 }}><Icon name="🛡️" /> Safeguarding / Support</div>
          {medicalHidden ? <AskAdminLock compact /> : <div style={{ fontSize: 11.5, color: child.has_behaviour_plan ? 'var(--warn-text)' : 'var(--text-faint)' }}>{child.has_behaviour_plan ? 'Support plan in place' : 'None recorded'}</div>}
          {child.behaviour_plan_notes && <div style={{ fontSize: 11, color: 'var(--warn-text)', marginTop: 4 }}>{child.behaviour_plan_notes}</div>}
          {/* Concerns, cases, injuries and check-ins live in the Safeguarding
              Hub, which only some roles can open; the link shows for them. */}
          {canOpenSafeguarding && onNavigate && (
            <button type="button" onClick={() => onNavigate('safeguarding', { openChildId: child.id })}
              style={{ marginTop: 8, minHeight: 44, width: '100%', padding: '0 12px', borderRadius: 10, border: '1px solid var(--warn-border)', background: 'var(--surface)', color: 'var(--warn-text)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
              Open safeguarding file <Icon name="→" />
            </button>
          )}
        </div>
        <div style={{ background: 'var(--ok-bg)', border: '1px solid var(--ok-border)', borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--ok-text)', marginBottom: 6 }}><Icon name="🚗" /> Collection / Travel</div>
          {child.collection_hidden ? <AskAdminLock compact /> : <div style={{ fontSize: 11.5, color: 'var(--ok-text)' }}>{child.travel_consent ? 'Can travel home' : 'Must be collected'}</div>}
          {child.collection_restricted && <div style={{ fontSize: 11, color: 'var(--danger-text)', marginTop: 4, fontWeight: 700 }}>⚠ Collection restricted{child.collection_restriction_note ? `: ${child.collection_restriction_note}` : child.collection_hidden ? ' — check with an admin before they leave' : ''}</div>}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }}>
        {/* About */}
        <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}><Icon name="👤" /> About</div>
          {(detailsHidden || medicalHidden) && <div style={{ margin: '4px 0 6px' }}><AskAdminLock compact>{detailsHidden ? 'School, background and notes hidden' : 'SEND and disability hidden'}</AskAdminLock></div>}
          <Row label="School / Setting" value={child.school} />
          <Row label="SEN" value={child.sen} />
          {aboutLines(child).map(([l, v]) => <Row key={l} label={l} value={v} />)}
          {area?.ward && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '6px 0', fontSize: 12.5 }}>
              <span style={{ color: 'var(--text3)' }}>Area</span>
              <span style={{ textAlign: 'right' }}>
                <span style={{ display: 'block', fontWeight: 700, color: 'var(--text)' }}>{area.ward}{area.council ? `, ${area.council}` : ''}</span>
                {canOpenMap && (
                  <button type="button" onClick={() => onNavigate?.('reports', { mapFocus: { childId: child.id } })}
                    style={{ border: 'none', background: 'none', padding: '2px 0 0', color: 'var(--org-ink)', fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>
                    See their area on the map ›
                  </button>
                )}
              </span>
            </div>
          )}
          <Row label="Membership" value={child.is_walk_in ? 'Walk-in' : 'Standard'} />
          {child.notes && <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--border-soft)' }}>{child.notes}</div>}
        </div>

        {siblings.length > 0 && (
          <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16, gridColumn: '1 / -1' }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}><Icon name="👥" /> Brothers and sisters here</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {siblings.map(s => (
                <button key={s.id} type="button" onClick={() => onOpenChild?.(s.id)}
                  style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 8, padding: '0 14px 0 6px', borderRadius: 99, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                  <Avatar name={`${s.first_name} ${s.last_name}`} photoUrl={s.photo_url} size={30} />
                  {s.first_name}{ageOf(s, age) != null ? <span style={{ color: 'var(--text3)', fontWeight: 600 }}>{ageOf(s, age)}</span> : null}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Contacts */}
        <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}><Icon name="📞" /> Contacts</div>
            {!editingContact && !detailsHidden && (
              <button onClick={() => setEditingContact(true)} style={{ background: 'none', border: 'none', color: 'var(--org-ink)', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}><Icon name="✏️" /> Edit</button>
            )}
          </div>
          {detailsHidden ? <AskAdminLock compact /> : editingContact ? (
            <div>
              {[['parent_name', `${contactLabel(child)} name`, 'text'], ['parent_phone', 'Phone', 'text'], ['parent_email', 'Email', 'email']].map(([key, lbl, type]) => (
                <div key={key} style={{ marginBottom: 8 }}>
                  <label style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-faint)', display: 'block', marginBottom: 3 }}>{lbl}</label>
                  <input type={type} value={contact[key]} onChange={e => setContact(c => ({ ...c, [key]: e.target.value }))}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 12.5, outline: 'none' }} />
                </div>
              ))}
              <div style={{ fontSize: 11.5, lineHeight: 1.45, color: 'var(--text3)', margin: '10px 0 8px' }}>
                For direct messages to older young people (13+). Leave blank if all contact goes through parents/carers.
              </div>
              {[['young_person_phone', "Young person's mobile (optional)", 'tel'], ['young_person_email', "Young person's email (optional)", 'email']].map(([key, lbl, type]) => (
                <div key={key} style={{ marginBottom: 8 }}>
                  <label htmlFor={`contact-${key}`} style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-faint)', display: 'block', marginBottom: 3 }}>{lbl}</label>
                  <input id={`contact-${key}`} type={type} inputMode={type === 'tel' ? 'tel' : 'email'} value={contact[key]}
                    aria-invalid={!!contactErrors[key]} aria-describedby={contactErrors[key] ? `contact-${key}-error` : undefined}
                    onChange={e => { setContact(c => ({ ...c, [key]: e.target.value })); setContactErrors(errs => ({ ...errs, [key]: undefined })) }}
                    style={{ width: '100%', boxSizing: 'border-box', padding: '7px 10px', borderRadius: 8, border: `1.5px solid ${contactErrors[key] ? 'var(--danger-border, #FECACA)' : 'var(--border)'}`, fontSize: 12.5, outline: 'none' }} />
                  {contactErrors[key] && <div id={`contact-${key}-error`} role="alert" style={{ fontSize: 11.5, color: 'var(--danger-text, #B91C1C)', marginTop: 3 }}>{contactErrors[key]}</div>}
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                <button onClick={() => { setContact(blankContact()); setContactErrors({}); setEditingContact(false) }}
                  style={{ flex: 1, padding: '7px 0', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text3)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
                <button onClick={saveContact} disabled={savingContact}
                  style={{ flex: 1, padding: '7px 0', borderRadius: 8, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>{savingContact ? 'Saving…' : 'Save'}</button>
              </div>
            </div>
          ) : (
            <>
              <Row label={contactLabel(child)} value={child.parent_name} />
              <Row label="Phone" value={child.parent_phone} />
              <Row label="Email" value={child.parent_email} />
              <Row label="Young person's mobile" value={child.young_person_phone} />
              <Row label="Young person's email" value={child.young_person_email} />
              <Row label="Emergency contact" value={child.emergency_contact_name} />
              <Row label="Emergency phone" value={child.emergency_contact_phone} />
              {!child.parent_email && <div style={{ fontSize: 11, color: 'var(--warn-text)', marginTop: 4 }}><Icon name="⚠" /> No email on file — add one to enable emailing this parent.</div>}
              {child.parent_phone && (
                <a href={`tel:${child.parent_phone}`} style={{ display: 'inline-block', marginTop: 8, padding: '7px 14px', borderRadius: 9, border: `1px solid var(--org-a20)`, color: 'var(--org-ink)', fontSize: 12, fontWeight: 700, textDecoration: 'none' }}><Icon name="📞" /> Call parent</a>
              )}
            </>
          )}
        </div>

        {/* Consents */}
        <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}><Icon name="✅" /> Permissions & Consents</div>
          {detailsHidden ? <AskAdminLock compact /> : CONSENT_TYPES.map(t => {
            const rec = consentRec[t.key]
            const granted = rec?.status === 'granted'
            return (
              <div key={t.key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0' }}>
                <span style={{ fontSize: 12.5, color: 'var(--text2)' }}>{t.label}</span>
                <button onClick={() => toggleConsent(t.key)} disabled={savingConsent === t.key}
                  style={{ fontSize: 11, fontWeight: 800, borderRadius: 99, padding: '3px 10px', border: 'none', cursor: 'pointer', color: granted ? 'var(--ok-text)' : 'var(--text-faint)', background: granted ? 'var(--ok-bg)' : 'var(--border-soft)' }}>
                  {savingConsent === t.key ? '…' : granted ? '✓ Granted' : 'Not granted'}
                </button>
              </div>
            )
          })}
        </div>

        {/* Medical & Safety */}
        <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}><Icon name="🩹" /> Medical & Safety</div>
          {medicalHidden && <AskAdminLock compact />}
          <Row label="Allergies" value={child.allergies} />
          <Row label="Medical notes" value={child.medical_notes} />
          <Row label="Medication" value={child.medication_details} />
        </div>

        {/* Session Notes */}
        <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 8 }}><Icon name="📝" /> Session Notes</div>
          {notes.length === 0 ? <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>No notes recorded yet.</div> : notes.map(n => (
            <div key={n.id} style={{ padding: '7px 0', borderTop: '1px solid var(--border-soft)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text2)' }}>{n.content}</div>
              <div style={{ fontSize: 10, color: 'var(--text-faint)', marginTop: 2 }}>{new Date(n.created_at).toLocaleDateString('en-GB')}</div>
            </div>
          ))}
        </div>

        {/* Session Summary */}
        <div style={{ background: 'var(--surface2)', borderRadius: 14, padding: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}><Icon name="📊" /> Session Summary</div>
          <Row label="Total attended" value={signedInCount} />
          <Row label="Absences" value={absenceCount} />
          {latestAtt && <Row label="Last activity" value={new Date(latestAtt.created_at).toLocaleDateString('en-GB')} />}
        </div>

        {/* Payments */}
        <ChildPaymentsCard org={org} session={session} child={child} />

        {/* Asking the family to check their details, and what they sent back */}
        {!detailsHidden && <DetailsCheckCard child={child} requests={checks} onChanged={onChecksChanged} />}
      </div>

      {editing && (
        <EditYoungPersonSheet child={child} consentRec={consentRec} siblings={siblings} everyone={everyone} groups={groups} orgId={org.id}
          onClose={() => setEditing(false)}
          onSaved={opts => { onReload?.(); if (!opts?.keepOpen) setEditing(false) }} />
      )}

      {child.parent_phone && (
        <a href={`sms:${child.parent_phone}`} style={{ display: 'inline-block', marginTop: 16, padding: '10px 18px', borderRadius: 10, textDecoration: 'none', ...btnPrimary('var(--org-solid)'), color: 'var(--org-on-solid)' }}><Icon name="✉️" /> Message parent</a>
      )}
    </div>
  )
}

// Kept under this name: the Hub opens the same form.
export function AddChildQuickModal(props) {
  return <AddYoungPeopleModal {...props} />
}

function OnSiteTab({ children, onSiteAttByChild, groupLabel, primary, org, authUserId, onReload }) {
  const onSite = children.filter(c => onSiteAttByChild[c.id])

  const signOut = async (childId) => {
    const att = onSiteAttByChild[childId]
    if (!att) return
    await supabase.from('attendance').update({ status: 'signed_out', signed_out_at: new Date().toISOString(), signed_out_by: authUserId }).eq('id', att.id)
    onReload()
  }

  return (
    <div style={glass({ padding: 0, overflow: 'hidden' })}>
      <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-soft)', fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
        {onSite.length} young {onSite.length === 1 ? 'person' : 'people'} currently on site
      </div>
      {onSite.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-faint)', fontSize: 13 }}>Nobody is currently signed in anywhere.</div>
      ) : onSite.map(c => {
        const att = onSiteAttByChild[c.id]
        return (
          <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--border-soft)' }}>
            <Avatar name={`${c.first_name} ${c.last_name}`} photoUrl={c.photo_url} size={36} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{c.first_name} {c.last_name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{groupLabel(c.group_name) || 'Ungrouped'} · Signed in {att?.signed_in_at ? new Date(att.signed_in_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}</div>
            </div>
            {hasMedicalAlert(c) && <span style={{ fontSize: 9.5, fontWeight: 800, color: 'var(--danger-text)', background: 'var(--danger-bg)', borderRadius: 99, padding: '2px 8px' }}><Icon name="❤️" /> Alert</span>}
            <button onClick={() => signOut(c.id)} style={{ padding: '7px 14px', borderRadius: 9, border: `1px solid var(--org-a20)`, background: 'var(--surface)', color: 'var(--org-ink)', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Sign out</button>
          </div>
        )
      })}
    </div>
  )
}

function GroupsTab({ children, orgGroups, onSiteIds, primary, onSelectGroup }) {
  const groups = (orgGroups || [])
  const ungroupedCount = children.filter(c => !groups.some(g => (g.label || '').toLowerCase() === (c.group_name || '').toLowerCase())).length

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 14 }}>
      {groups.map(g => {
        const members = children.filter(c => (c.group_name || '').toLowerCase() === (g.label || '').toLowerCase())
        const onSiteCount = members.filter(c => onSiteIds.has(c.id)).length
        return (
          <div key={g.id || g.label} onClick={() => onSelectGroup(g.label)} style={{ ...glass({ padding: 18 }), cursor: 'pointer' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: g.color || primary }} />
              <span style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>{g.label}</span>
            </div>
            <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--org-ink)' }}>{members.length}</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>young {members.length === 1 ? 'person' : 'people'}{onSiteCount > 0 ? ` · ${onSiteCount} on site` : ''}</div>
          </div>
        )
      })}
      {ungroupedCount > 0 && (
        <div onClick={() => onSelectGroup('')} style={{ ...glass({ padding: 18 }), cursor: 'pointer', opacity: 0.85 }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text3)', marginBottom: 10 }}>Ungrouped</div>
          <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text-faint)' }}>{ungroupedCount}</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>young {ungroupedCount === 1 ? 'person' : 'people'}</div>
        </div>
      )}
      {groups.length === 0 && ungroupedCount === 0 && (
        <div style={{ gridColumn: '1/-1', textAlign: 'center', padding: 40, color: 'var(--text-faint)', fontSize: 13 }}>No groups configured yet — set these up from Registers.</div>
      )}
    </div>
  )
}

function ConsentsTab({ children, consentsByChild, groupLabel, primary, onOpenChild }) {
  return (
    <div style={glass({ padding: 0, overflow: 'hidden' })}>
      <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-soft)', fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
        {children.length} {children.length === 1 ? 'record needs' : 'records need'} consent follow-up
      </div>
      {children.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-faint)', fontSize: 13 }}><Icon name="✅" /> All consents are up to date.</div>
      ) : children.map(c => {
        const rec = consentsByChild[c.id] || {}
        const missing = CONSENT_TYPES.filter(t => rec[t.key]?.status !== 'granted')
        return (
          <div key={c.id} onClick={() => onOpenChild(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--border-soft)', cursor: 'pointer' }}>
            <Avatar name={`${c.first_name} ${c.last_name}`} photoUrl={c.photo_url} size={36} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{c.first_name} {c.last_name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{groupLabel(c.group_name) || 'Ungrouped'}{c.parent_name ? ` · ${c.parent_name}` : ''}</div>
            </div>
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 220 }}>
              {missing.map(t => <span key={t.key} style={{ fontSize: 9.5, fontWeight: 800, color: 'var(--violet-text)', background: 'var(--violet-bg)', borderRadius: 99, padding: '2px 8px' }}>{t.label}</span>)}
            </div>
            <span style={{ color: 'var(--org-ink)', fontSize: 12, fontWeight: 700 }}>View <Icon name="→" /></span>
          </div>
        )
      })}
    </div>
  )
}

function MedicalTab({ children, groupLabel, primary, onOpenChild }) {
  return (
    <div style={glass({ padding: 0, overflow: 'hidden' })}>
      <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-soft)', fontWeight: 800, fontSize: 15, color: 'var(--text)' }}>
        {children.length} {children.length === 1 ? 'record has' : 'records have'} a medical alert
      </div>
      {children.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-faint)', fontSize: 13 }}>No medical alerts recorded.</div>
      ) : children.map(c => (
        <div key={c.id} onClick={() => onOpenChild(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--border-soft)', cursor: 'pointer' }}>
          <Avatar name={`${c.first_name} ${c.last_name}`} photoUrl={c.photo_url} size={36} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{c.first_name} {c.last_name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{groupLabel(c.group_name) || 'Ungrouped'}</div>
          </div>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 220 }}>
            {medicalAlerts(c).map(ch => <span key={ch.label} style={{ fontSize: 9.5, fontWeight: 800, color: ch.color, background: ch.bg, borderRadius: 99, padding: '2px 8px' }}>{ch.label}</span>)}
          </div>
          <span style={{ color: 'var(--org-ink)', fontSize: 12, fontWeight: 700 }}>View <Icon name="→" /></span>
        </div>
      ))}
    </div>
  )
}

function RegistrationRequestsTab({ registrations, org, authUserId, primary, onReload }) {
  const [openId, setOpenId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [rejectReasonFor, setRejectReasonFor] = useState(null)
  const [reason, setReason] = useState('')

  const pending = registrations.filter(r => r.status === 'pending')
  const reviewed = registrations.filter(r => r.status !== 'pending')
  const open = registrations.find(r => r.id === openId)

  const approve = async (req) => {
    setBusy(true)
    try {
      await approveRegistration({ supabase, req, orgId: org.id, authUserId })
    } catch (error) {
      setBusy(false)
      window.alert(readableDbError(error, 'Could not create the child record.'))
      return
    }
    setBusy(false)
    setOpenId(null)
    onReload()
  }

  const reject = async (req) => {
    setBusy(true)
    await supabase.from('child_registration_requests').update({
      status: 'rejected', reviewed_by: authUserId, reviewed_at: new Date().toISOString(), rejection_reason: reason.trim() || null,
    }).eq('id', req.id)
    setBusy(false)
    setRejectReasonFor(null)
    setReason('')
    setOpenId(null)
    onReload()
  }

  const Row = ({ label, value }) => value ? (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '6px 0', fontSize: 12.5, borderBottom: '1px solid var(--border-soft)' }}>
      <span style={{ color: 'var(--text3)' }}>{label}</span><span style={{ fontWeight: 700, color: 'var(--text)', textAlign: 'right' }}>{String(value)}</span>
    </div>
  ) : null

  return (
    <div style={{ display: 'grid', gridTemplateColumns: open ? '1fr 1.3fr' : '1fr', gap: 16, alignItems: 'start' }}>
      <div style={glass({ padding: 0, overflow: 'hidden' })}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border-soft)', fontWeight: 800, fontSize: 15, color: pending.length ? 'var(--danger-text)' : 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>
          {pending.length > 0 && <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#DC2626', animation: 'pulse-live 1.5s infinite', flexShrink: 0 }} />}
          {pending.length} pending registration{pending.length === 1 ? '' : 's'}
        </div>
        {pending.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-faint)', fontSize: 13 }}>No pending registrations.</div>
        ) : pending.map(r => (
          <div key={r.id} onClick={() => setOpenId(r.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--border-soft)', cursor: 'pointer', background: openId === r.id ? 'var(--org-a05)' : 'var(--surface)', borderLeft: '3px solid var(--danger-border)' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>{r.first_name} {r.last_name}</div>
              <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>Submitted {new Date(r.submitted_at).toLocaleDateString('en-GB')} · {r.self_registered ? 'Signed up themselves (18+)' : r.parent_name}</div>
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10, fontWeight: 800, color: 'var(--warn-text)', background: 'var(--warn-bg)', borderRadius: 99, padding: '2px 9px' }}>
              <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#D97706', animation: 'pulse-live 1.5s infinite', flexShrink: 0 }} />
              Pending
            </span>
          </div>
        ))}
        {reviewed.length > 0 && (
          <>
            <div style={{ padding: '10px 18px', fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5, borderTop: '1px solid var(--border-soft)' }}>Reviewed</div>
            {reviewed.slice(0, 20).map(r => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 18px', borderBottom: '1px solid var(--border-soft)' }}>
                <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--text2)' }}>{r.first_name} {r.last_name}</div>
                <span style={{ fontSize: 10, fontWeight: 800, color: r.status === 'approved' ? 'var(--ok-text)' : 'var(--danger-text)', background: r.status === 'approved' ? 'var(--ok-bg)' : 'var(--danger-bg)', borderRadius: 99, padding: '2px 9px' }}>{r.status}</span>
              </div>
            ))}
          </>
        )}
      </div>

      {open && (
        <div style={glass({ padding: 20 })}>
          <div style={{ fontSize: 17, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>{open.first_name} {open.last_name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 16 }}>Submitted {new Date(open.submitted_at).toLocaleDateString('en-GB')}</div>

          <Row label="Date of birth" value={open.date_of_birth} />
          <Row label="School" value={open.school} />
          {open.family_id && <Row label="Family" value={(() => { const sibs = registrations.filter(r => r.family_id === open.family_id && r.id !== open.id).map(r => r.first_name); return sibs.length ? `Registered with ${sibs.join(', ')}` : null })()} />}
          {open.self_registered
            ? <Row label="Signed up" value="Themselves, 18 or over" />
            : <Row label={contactLabel(open)} value={open.parent_name} />}
          <Row label="Phone" value={open.parent_phone} />
          <Row label="Email" value={open.parent_email} />
          <Row label="Emergency contact" value={[open.emergency_contact_name, open.emergency_contact_phone].filter(Boolean).join(' · ')} />
          {aboutLines(open).map(([k, v]) => <Row key={k} label={k} value={v} />)}
          <Row label="Allergies" value={open.allergies} />
          <Row label="SEN" value={open.sen} />
          <Row label="Medical notes" value={open.medical_notes} />
          <Row label="Medical flags" value={[open.has_asthma && 'Asthma', open.has_diabetes && 'Diabetes', open.takes_medication && 'Medication', open.has_epipen && 'EpiPen'].filter(Boolean).join(', ') || null} />
          <Row label="Support plan" value={open.has_behaviour_plan ? (open.behaviour_plan_notes || 'Yes') : null} />
          {!open.self_registered && <Row label="Relationship" value={open.parent_relationship} />}
          <Row label="May collect" value={open.authorised_collectors} />
          <Row label="Consents given" value={[(open.consent_photo_internal ?? open.consent_photo) && 'Photos (internal)', open.consent_photo_public && 'Photos (public)', open.consent_trip && 'Trip', open.consent_medical && 'Medical', open.consent_data_sharing && 'Data sharing', open.travel_consent && 'Independent travel'].filter(Boolean).join(', ') || 'None selected'} />
          <Row label="News and events" value={open.marketing_consent ? 'Yes, keep me updated' : null} />
          <Row label="Additional notes" value={open.notes} />

          {open.status === 'pending' ? (
            rejectReasonFor === open.id ? (
              <div style={{ marginTop: 16 }}>
                <textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason for declining (optional, shown internally only)" style={{ width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 9, border: '1px solid var(--border)', fontSize: 12.5, minHeight: 60, marginBottom: 10 }} />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button onClick={() => setRejectReasonFor(null)} style={{ flex: 1, ...btnGhost }}>Cancel</button>
                  <button onClick={() => reject(open)} disabled={busy} style={{ flex: 1, padding: '10px', borderRadius: 9, border: 'none', background: '#DC2626', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>{busy ? 'Declining…' : 'Confirm decline'}</button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                <button onClick={() => setRejectReasonFor(open.id)} style={{ flex: 1, padding: '11px', borderRadius: 10, border: '1px solid var(--danger-border)', background: 'var(--danger-bg)', color: 'var(--danger-text)', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Decline</button>
                <button onClick={() => approve(open)} disabled={busy} style={{ flex: 1, padding: '11px', borderRadius: 10, border: 'none', background: '#16A34A', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>{busy ? 'Approving…' : '✓ Approve & create profile'}</button>
              </div>
            )
          ) : (
            <div style={{ marginTop: 16, fontSize: 12.5, fontWeight: 700, color: open.status === 'approved' ? 'var(--ok-text)' : 'var(--danger-text)' }}>
              {open.status === 'approved' ? '✓ Approved — profile created.' : `✕ Declined${open.rejection_reason ? `: ${open.rejection_reason}` : '.'}`}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function InviteParentModal({ org, onClose }) {
  const link = `${window.location.origin}/register-child/${org.slug}`
  const [copied, setCopied] = useState(false)
  const [parentEmail, setParentEmail] = useState('')
  const [parentName, setParentName] = useState('')
  const [sending, setSending] = useState(false)
  const [sendResult, setSendResult] = useState(null) // { ok: true } | { error: '...' }

  const [waiting, setWaiting] = useState([])
  const [refresh, setRefresh] = useState(0)
  const email = parentEmail.trim().toLowerCase()
  const resend = waiting.some(row => row.email === email)

  useEffect(() => {
    let current = true
    supabase.from('registration_invites').select('email, sent_at').eq('org_id', org.id)
      .order('sent_at', { ascending: false }).then(({ data }) => {
        if (current) setWaiting(data || [])
      })
    return () => { current = false }
  }, [org.id, refresh])

  const copy = () => {
    navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const sendEmail = async () => {
    if (sending || !email || !confirmInvite(org, { email, name: parentName }, resend)) return
    setSending(true)
    setSendResult(null)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch('/api/send-form-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ type: 'registration', emails: [email], parent_name: parentName.trim() || null }),
      })
      const data = await res.json()
      if (!res.ok || data.error || data.sent !== 1 || (data.failed || []).length > 0) {
        setSendResult({ error: data.error || 'Could not send that email — please try again.' })
      } else {
        setSendResult({ ok: true, email })
        setRefresh(n => n + 1)
        setParentEmail('')
        setParentName('')
      }
    } catch {
      setSendResult({ error: 'Could not reach the server — please try again.' })
    }
    setSending(false)
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', backdropFilter: 'blur(4px)', zIndex: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div onClick={e => e.stopPropagation()} style={{ background: 'var(--surface)', borderRadius: 20, padding: 24, width: '100%', maxWidth: 460, maxHeight: '90dvh', overflowY: 'auto' }}>
        <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text)', marginBottom: 6 }}>Invite a parent to register their child</div>
        <div style={{ fontSize: 12.5, color: 'var(--text3)', marginBottom: 18 }}>Every submission lands in Registration Requests for you to approve first; nothing is added automatically.</div>

        <div style={{ fontSize: 11.5, fontWeight: 800, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>Send a branded email</div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input disabled={sending} value={parentName} onChange={e => setParentName(e.target.value)} placeholder="Parent's name (optional)" style={{ ...inputStyle, flex: 1, minWidth: 0, minHeight: 44, fontSize: 16 }} />
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input disabled={sending} value={parentEmail} onChange={e => setParentEmail(e.target.value)} type="email" placeholder="parent@example.com" style={{ ...inputStyle, flex: 1, minWidth: 0, minHeight: 44, fontSize: 16 }} />
          <button onClick={sendEmail} disabled={sending || !parentEmail.trim()}
            style={{ padding: '0 18px', borderRadius: 10, border: 'none', background: 'var(--org-solid, #7C5CFC)', color: 'var(--org-on-solid, #fff)', fontWeight: 700, fontSize: 12.5, cursor: sending ? 'default' : 'pointer', opacity: sending || !parentEmail.trim() ? 0.6 : 1, whiteSpace: 'nowrap' }}>
            {sending ? 'Sending…' : resend ? 'Resend' : 'Send'}
          </button>
        </div>
        {sendResult?.ok && <div role="status" style={{ fontSize: 12, overflowWrap: 'anywhere', color: 'var(--ok-text)', fontWeight: 700, marginBottom: 14 }}>{sendResult.email} · {SENT}</div>}
        {waiting.length > 0 && (
          <details style={{ margin: '14px 0', fontSize: 13, color: 'var(--text2)' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 750, padding: '12px 0' }}>Awaiting response ({waiting.length})</summary>
            <p>Addresses leave this list when a registration comes in using the same email.</p>
            {waiting.map(row => (
              <button key={row.email} type="button" disabled={sending}
                onClick={() => { setParentEmail(row.email); setParentName(''); setSendResult(null) }}
                style={{ ...btnGhost, display: 'block', textAlign: 'left', width: '100%', overflowWrap: 'anywhere', marginBottom: 6, minHeight: 44 }}>
                {row.email}
                <span style={{ display: 'block', fontSize: 12, color: 'var(--text3)' }}>{SENT} · {new Date(row.sent_at).toLocaleDateString('en-GB', { timeZone: 'Europe/London' })}</span>
              </button>
            ))}
          </details>
        )}
        {sendResult?.error && <div style={{ fontSize: 12, color: 'var(--danger-text)', fontWeight: 700, marginBottom: 14 }}>{sendResult.error}</div>}

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '4px 0 16px' }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} /><span style={{ fontSize: 11, color: 'var(--text-faint)', fontWeight: 700 }}>OR</span><div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
          <input readOnly value={link} style={{ ...inputStyle, flex: 1, minWidth: 0, minHeight: 44, fontSize: 16 }} onFocus={e => e.target.select()} />
          <button onClick={copy} style={{ padding: '0 16px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap' }}>{copied ? '✓ Copied' : 'Copy link'}</button>
        </div>
        <button onClick={onClose} style={{ width: '100%', ...btnGhost }}>Close</button>
      </div>
    </div>
  )
}
