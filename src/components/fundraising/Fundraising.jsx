import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import { LS, useRowAtEnd, rowFade } from './fundraisingShared'
import { fundraisingTabs, buildFundraisingPrompts, capabilitiesFrom } from '../../lib/fundraisingAccess'
import { todayInLondon } from '../../lib/today'
import FundingMarketplace from './FundingMarketplace'
import FundraisingCalendar from './FundraisingCalendar'
import DocumentVault from './DocumentVault'
import ApplicationTracker from './ApplicationTracker'
import DonationsLedger from './donations/DonationsLedger'
import SupportersPanel from './donations/SupportersPanel'
import GiftAidPanel from './donations/GiftAidPanel'
import OnlineGivingPanel from './donations/OnlineGivingPanel'
import ImportPanel from './donations/ImportPanel'
import ReportsPanel from './donations/ReportsPanel'
import RecordDonationDrawer from './donations/RecordDonationDrawer'
import OrbitIcon from '../orbit/OrbitIcon'
import { usePrefersReducedMotion } from '../hub/MobileHomeNav'

// Fundraising v1: money in, supporters thanked, grants tracked. Capabilities
// come from the database (fundraising_capabilities) and are enforced there by
// RLS and RPCs — this screen only decides what to render. Managers see
// aggregates and the grants pipeline, never donor rows; staff cash recorders
// get one screen; donor details, exports, refunds and Gift Aid submission are
// admin-only behind step-up confirmation.

const money = (n) => `£${Number(n || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const field = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '10px 12px', borderRadius: 10, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 15, fontFamily: 'inherit' }
const label = { display: 'block', fontSize: 12.5, fontWeight: 700, color: 'var(--text2)', margin: '12px 0 6px' }
const btn = { minHeight: 44, padding: '10px 18px', borderRadius: 10, border: 'none', background: LS.primary, color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
const ghost = { ...btn, background: 'var(--surface)', color: 'var(--text)', border: '1.5px solid var(--border)', fontWeight: 700 }
const card = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 14, padding: 16 }
const pill = (bg, color) => ({ display: 'inline-block', padding: '2px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 800, background: bg, color })

const TAB_LABELS = { overview: 'Overview', campaigns: 'Donations & Campaigns', supporters: 'Supporters', gift_aid: 'Gift Aid', grants: 'Grants Pipeline' }

// Centres the active chip in a swipeable row so the current section is
// always on screen — the same approach as the Home shortcuts bar. Guarded
// because jsdom has no layout and older webviews may lack scrollTo.
function scrollChipIntoView(row, selector, reduced) {
  if (!row || typeof row.scrollTo !== 'function') return
  const chip = row.querySelector(selector)
  if (!chip) return
  row.scrollTo({
    left: chip.offsetLeft - row.clientWidth / 2 + chip.clientWidth / 2,
    behavior: reduced ? 'auto' : 'smooth',
  })
}

export function campaignSlug(orgName, campaignName) {
  const base = `${orgName || ''} ${campaignName || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'donate'
  const suffix = Math.random().toString(36).slice(2, 6)
  return `${base}-${suffix}`
}

// Publishing a campaign creates its public share link (the slug the /pay
// page resolves). Existing links are kept so shared URLs never break.
export async function ensurePaymentLink(org, campaign) {
  const { data: existing } = await supabase.from('fundraising_payment_links')
    .select('id').eq('campaign_id', campaign.id).eq('org_id', org.id).maybeSingle()
  if (existing) return existing
  const { data, error } = await supabase.from('fundraising_payment_links').insert({
    org_id: org.id, campaign_id: campaign.id, slug: campaignSlug(org.name, campaign.name),
    status: 'active', suggested_amounts: [10, 25, 50, 100], allow_custom_amount: true,
  }).select('id').single()
  if (error) throw error
  return data
}

export default function Fundraising({ org, session, isAdmin }) {
  const isMobile = useIsMobile()
  const [caps, setCaps] = useState(null)
  const [tab, setTab] = useState('overview')
  const [grantsSub, setGrantsSub] = useState('discover')
  const [loading, setLoading] = useState(true)
  const [campaigns, setCampaigns] = useState([])
  const [aggregates, setAggregates] = useState(null)
  const [donations, setDonations] = useState([])
  const [supporters, setSupporters] = useState([])
  const [declarations, setDeclarations] = useState([])
  const [batches, setBatches] = useState([])
  const [paymentLinks, setPaymentLinks] = useState([])
  const [grants, setGrants] = useState([])
  const [applications, setApplications] = useState([])
  const [savedGrantIds, setSavedGrantIds] = useState([])
  const [projects, setProjects] = useState([])
  const [showRecord, setShowRecord] = useState(false)
  const [recordCampaignId, setRecordCampaignId] = useState(null)
  const [showCreate, setShowCreate] = useState(false)
  const [detailId, setDetailId] = useState(null)
  const [trackerRefresh, setTrackerRefresh] = useState(0)
  const [sessionRecorded, setSessionRecorded] = useState(0)
  const reducedMotion = usePrefersReducedMotion()
  const tabBarRef = useRef(null)
  const tabRowRef = useRef(null)
  const grantsRowRef = useRef(null)
  const tabAtEnd = useRowAtEnd(tabRowRef, isMobile)
  const grantsAtEnd = useRowAtEnd(grantsRowRef, isMobile, tab)
  const [tabBarPinned, setTabBarPinned] = useState(false)

  const load = useCallback(async () => {
    if (!org?.id) return
    const { data: capData, error: capErr } = await supabase.rpc('fundraising_capabilities')
    const capabilities = capErr || !capData
      ? capabilitiesFrom({ role: isAdmin ? 'admin' : 'staff', level: isAdmin ? 'edit' : 'none' })
      : capData
    setCaps(capabilities)

    const queries = [
      supabase.from('fundraising_campaigns').select('*').eq('org_id', org.id).order('created_at', { ascending: false }),
      supabase.from('fundraising_payment_links').select('*').eq('org_id', org.id),
      supabase.from('projects').select('id, name').eq('org_id', org.id).order('name'),
    ]
    if (capabilities.aggregates) queries.push(supabase.rpc('fundraising_aggregates'))
    if (capabilities.donor_details) {
      queries.push(
        supabase.from('fundraising_donations').select('*').eq('org_id', org.id).order('donation_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000),
        supabase.from('fundraising_supporters').select('*').eq('org_id', org.id).is('merged_into_id', null).order('created_at', { ascending: false }),
        supabase.from('gift_aid_declarations').select('*').eq('org_id', org.id).order('declaration_date', { ascending: false }),
        supabase.from('gift_aid_claim_batches').select('*').eq('org_id', org.id).order('created_at', { ascending: false }),
      )
    }
    if (capabilities.grants_read) {
      queries.push(
        supabase.from('grants').select('id, name, funder_name, deadline_type, deadline_date, status, last_verified_at, review_due_at').neq('status', 'archived').limit(200),
        supabase.from('grant_applications').select('id, custom_name, stage, target_date, amount_awarded, report_due_date').eq('org_id', org.id),
        supabase.from('grant_saves').select('grant_id').eq('org_id', org.id),
      )
    }
    const results = await Promise.all(queries)
    let i = 0
    setCampaigns(results[i++]?.data || [])
    setPaymentLinks(results[i++]?.data || [])
    setProjects(results[i++]?.data || [])
    if (capabilities.aggregates) setAggregates(results[i++]?.data || null)
    if (capabilities.donor_details) {
      setDonations(results[i++]?.data || [])
      setSupporters(results[i++]?.data || [])
      setDeclarations(results[i++]?.data || [])
      setBatches(results[i++]?.data || [])
    }
    if (capabilities.grants_read) {
      setGrants(results[i++]?.data || [])
      setApplications(results[i++]?.data || [])
      setSavedGrantIds((results[i++]?.data || []).map(r => r.grant_id))
    }
    setLoading(false)
  }, [org?.id, isAdmin])

  useEffect(() => { load() }, [load])

  const supportersById = useMemo(() => Object.fromEntries(supporters.map(s => [s.id, s])), [supporters])
  const declarationsById = useMemo(() => Object.fromEntries(declarations.map(d => [d.id, d])), [declarations])
  const declarationsBySupporter = useMemo(() => {
    const map = {}
    for (const d of declarations) {
      if (!map[d.supporter_id]) {
        map[d.supporter_id] = { ...d, valid: !d.cancelled_at && d.tax_statement_confirmed && (d.postcode || (d.country && d.country !== 'United Kingdom')) }
      }
    }
    return map
  }, [declarations])

  const tabs = fundraisingTabs(caps)
  const activeTab = tabs.includes(tab) ? tab : tabs[0]
  const detail = campaigns.find(c => c.id === detailId)

  // On phones the tab rows swipe sideways instead of wrapping; keep the
  // active chip on screen whenever it changes. Desktop rows wrap, so
  // there is nothing to scroll there.
  useEffect(() => {
    if (isMobile) scrollChipIntoView(tabRowRef.current, `[data-tab="${activeTab}"]`, reducedMotion)
  }, [isMobile, activeTab, reducedMotion])
  useEffect(() => {
    if (isMobile) scrollChipIntoView(grantsRowRef.current, `[data-grants-sub="${grantsSub}"]`, reducedMotion)
  }, [isMobile, grantsSub, reducedMotion])

  // The mobile tab bar sticks to the top of the scroll region; once stuck
  // it picks up a blurred background and shadow (the Home shortcuts bar
  // treatment) so content sliding underneath stays readable.
  useEffect(() => {
    if (!isMobile) { setTabBarPinned(false); return }
    const scroller = document.getElementById('ls-main-scroll')
    if (!scroller) return
    let raf = 0
    const update = () => {
      raf = 0
      const bar = tabBarRef.current
      if (bar) setTabBarPinned(bar.getBoundingClientRect().top <= scroller.getBoundingClientRect().top + 1)
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    update()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => { scroller.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf) }
  }, [isMobile, loading, caps])

  const prompts = useMemo(() => {
    if (!caps?.aggregates) return []
    const aggCampaigns = Object.fromEntries((aggregates?.campaigns || []).map(c => [c.campaign_id, c]))
    const merged = campaigns.map(c => ({ ...c, last_donation_at: aggCampaigns[c.id]?.last_donation_at }))
    return buildFundraisingPrompts({
      campaigns: merged, aggregates, applications,
      grants: grants.filter(g => savedGrantIds.includes(g.id)),
      givingLive: !!org?.stripe_connect_charges_enabled && caps.online_giving_plan,
    })
  }, [caps, campaigns, aggregates, applications, grants, savedGrantIds, org?.stripe_connect_charges_enabled])

  if (loading || !caps) return <div style={{ textAlign: 'center', padding: 40, color: 'var(--text2)' }}>Loading fundraising…</div>

  if (!tabs.length) {
    return (
      <div style={{ maxWidth: 560, margin: '40px auto', ...card, textAlign: 'center' }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 19, fontWeight: 900, color: 'var(--text)' }}>Fundraising</h2>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)' }}>You do not have access to fundraising. An admin can turn it on in Settings → Team access.</p>
      </div>
    )
  }

  if (activeTab === 'record') {
    return (
      <div style={{ maxWidth: 560, margin: '24px auto', padding: '0 16px' }}>
        <h2 style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', margin: '0 0 6px' }}>Record event cash</h2>
        <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)' }}>
          Cash, transfers and cheques taken at events. Entries are anonymous and logged with your name; donor details and totals stay with admins.
          {sessionRecorded > 0 && ` You have recorded ${sessionRecorded} ${sessionRecorded === 1 ? 'entry' : 'entries'} this session.`}
        </p>
        <button type="button" style={{ ...btn, minHeight: 52, fontSize: 16, marginTop: 12 }} onClick={() => setShowRecord(true)}>Record cash</button>
        {showRecord && (
          <RecordDonationDrawer org={org} session={session} campaigns={campaigns} staffMode
            onClose={() => setShowRecord(false)}
            onSaved={() => { setSessionRecorded(n => n + 1); load() }} />
        )}
      </div>
    )
  }

  const freshStart = !campaigns.length && !(aggregates?.donation_count > 0)
  const goSettings = () => { window.location.href = '/?tab=settings' }

  // width/minWidth matter on the root below: it is a flex item, and
  // without them WebKit sizes it to its min-content — the nowrap chip
  // rows' full width — pushing the whole page wider than the phone.
  return (
    <div style={{ padding: isMobile ? '14px 12px 90px' : '20px 22px 40px', maxWidth: 1180, margin: '0 auto', width: '100%', minWidth: 0 }}>
      <div style={isMobile ? { marginBottom: 14 } : { display: 'flex', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: 'var(--text)' }}>Fundraising</h2>
          <div style={{ fontSize: 13.5, color: 'var(--text2)', marginTop: 3 }}>Money in, supporters thanked, grants tracked.</div>
          {!caps.donor_details && <div style={{ fontSize: 12.5, color: 'var(--text-faint)', marginTop: 3 }}>You see totals and the grants pipeline. Donor details, exports and refunds stay with admins.</div>}
        </div>
        {/* On phones the actions get their own row under the title: Record
            donation wide under the thumb, New campaign beside it. On
            desktop display:contents dissolves the wrapper, so the header
            layout is exactly as before. */}
        <div style={isMobile ? { display: 'flex', gap: 8, marginTop: 12 } : { display: 'contents' }}>
          {caps.record_donations && <button type="button" style={isMobile ? { ...btn, flex: 1, minHeight: 48 } : btn} onClick={() => { setRecordCampaignId(null); setShowRecord(true) }}>Record donation</button>}
          {caps.manage_campaigns && <button type="button" style={isMobile ? { ...ghost, minHeight: 48, flexShrink: 0, flex: caps.record_donations ? undefined : 1 } : ghost} onClick={() => setShowCreate(true)}>New campaign</button>}
        </div>
      </div>

      {/* Inline styles cannot hide a scrollbar in WebKit; the mobile rows
          still swipe sideways, they just do not show a track. */}
      <style>{'.ls-fundraising-row::-webkit-scrollbar{display:none}'}</style>
      <div ref={tabBarRef} style={isMobile ? {
        // Negative margins cancel the page padding so the stuck bar's
        // background runs edge to edge, like the Home shortcuts bar.
        position: 'sticky', top: 0, zIndex: 40, margin: '0 -12px 16px', padding: '8px 12px', minWidth: 0,
        // Solid background when pinned, no backdrop blur: blur over a
        // sticky bar is a known iOS scroll-jank trigger.
        background: tabBarPinned ? 'var(--bg)' : 'transparent',
        boxShadow: tabBarPinned ? '0 10px 18px -12px rgba(15,23,42,0.35)' : 'none',
        borderBottom: `1px solid ${tabBarPinned ? 'var(--border)' : 'transparent'}`,
        transition: reducedMotion ? 'none' : 'background .25s ease, box-shadow .25s ease, border-color .25s ease',
      } : { marginBottom: 16 }}>
        <div ref={tabRowRef} className={isMobile ? 'ls-fundraising-row' : undefined} role="tablist" aria-label="Fundraising sections" style={isMobile ? {
          display: 'flex', gap: 6, flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none', padding: '2px 2px 4px', minWidth: 0,
        } : { display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {tabs.map(t => (
            <button key={t} type="button" role="tab" data-tab={t} aria-selected={activeTab === t} onClick={() => { setTab(t); setDetailId(null) }}
              style={{ minHeight: 44, padding: '9px 16px', borderRadius: 999, border: `1.5px solid ${activeTab === t ? LS.primary : 'var(--border)'}`, background: activeTab === t ? LS.primary : 'var(--surface)', color: activeTab === t ? '#fff' : 'var(--text)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', fontFamily: 'inherit', ...(isMobile ? { flex: '0 0 auto', whiteSpace: 'nowrap' } : null) }}>
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>
        {isMobile && <div aria-hidden="true" style={rowFade(tabAtEnd)} />}
      </div>

      {activeTab === 'overview' && (
        <Overview org={org} caps={caps} campaigns={campaigns} aggregates={aggregates} prompts={prompts}
          freshStart={freshStart} savedGrantIds={savedGrantIds}
          onTab={(t) => { setTab(t); setDetailId(null) }}
          onRecord={() => setShowRecord(true)} onCreate={() => setShowCreate(true)}
          onCampaign={(id) => { setDetailId(id); setTab('campaigns') }} />
      )}

      {activeTab === 'campaigns' && (
        detail ? (
          <CampaignDetail org={org} session={session} campaign={detail} caps={caps} projects={projects}
            donations={donations} supportersById={supportersById} declarationsById={declarationsById}
            onBack={() => setDetailId(null)} onChanged={load}
            onRecord={() => { setRecordCampaignId(detail.id); setShowRecord(true) }} />
        ) : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12, marginBottom: 18 }}>
              {campaigns.map(c => <CampaignCard key={c.id} campaign={c} onOpen={() => setDetailId(c.id)} />)}
              {!campaigns.length && (
                <div style={{ ...card, borderStyle: 'dashed', color: 'var(--text2)', fontSize: 14, lineHeight: 1.65 }}>
                  <OrbitIcon name="searching" size={34} float style={{ display: 'block', marginBottom: 8 }} />
                  No campaigns yet. Create your first campaign, then record gifts against it — under 30 seconds each.
                  {caps.manage_campaigns && <div style={{ marginTop: 10 }}><button type="button" style={btn} onClick={() => setShowCreate(true)}>Create a campaign</button></div>}
                </div>
              )}
            </div>
            {caps.donor_details ? (
              <DonationsLedger org={org} session={session} campaigns={campaigns} donations={donations}
                supportersById={supportersById} declarationsById={declarationsById} onChanged={load} />
            ) : (
              <ManagerTotals campaigns={campaigns} aggregates={aggregates} />
            )}
            <div style={{ marginTop: 18 }}>
              <OnlineGivingPanel org={org} session={session} campaigns={campaigns} paymentLinks={paymentLinks} caps={caps} onChanged={load} goSettings={goSettings} />
            </div>
            <ImportPanel org={org} campaigns={campaigns} donations={donations} supporters={supporters} caps={caps} onChanged={load} />
            <ReportsPanel org={org} donations={donations} campaigns={campaigns} applications={applications} aggregates={aggregates} caps={caps} />
          </>
        )
      )}

      {activeTab === 'supporters' && caps.donor_details && (
        <SupportersPanel org={org} session={session} campaigns={campaigns} supporters={supporters}
          donations={donations} declarationsBySupporter={declarationsBySupporter} onChanged={load} />
      )}

      {activeTab === 'gift_aid' && (
        <GiftAidPanel org={org} session={session} donations={donations} supportersById={supportersById}
          declarationsById={declarationsById} batches={batches} aggregates={aggregates} caps={caps}
          onChanged={load} goSettings={goSettings} />
      )}

      {activeTab === 'grants' && (
        <>
          <div style={isMobile ? { position: 'relative', margin: '0 -12px 14px', minWidth: 0 } : {}}>
          <div ref={grantsRowRef} className={isMobile ? 'ls-fundraising-row' : undefined} style={isMobile ? {
            display: 'flex', gap: 6, flexWrap: 'nowrap', overflowX: 'auto', scrollbarWidth: 'none',
            padding: '2px 12px 6px', minWidth: 0,
          } : { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            {[['discover', 'Discover funding'], ['applications', 'Applications'], ['documents', 'Documents'], ['deadlines', 'Deadlines']].map(([k, text]) => (
              <button key={k} type="button" data-grants-sub={k} onClick={() => setGrantsSub(k)} aria-pressed={grantsSub === k}
                style={{ minHeight: 44, padding: '8px 14px', borderRadius: 999, border: `1.5px solid ${grantsSub === k ? LS.primary : 'var(--border)'}`, background: grantsSub === k ? LS.primary : 'var(--surface)', color: grantsSub === k ? '#fff' : 'var(--text)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', ...(isMobile ? { flex: '0 0 auto', whiteSpace: 'nowrap' } : null) }}>
                {text}
              </button>
            ))}
          </div>
          {isMobile && <div aria-hidden="true" style={rowFade(grantsAtEnd)} />}
          </div>
          {grantsSub === 'discover' && <FundingMarketplace org={org} primary={LS.primary} onTrack={() => { setTrackerRefresh(k => k + 1); load() }} />}
          {grantsSub === 'applications' && <ApplicationTracker org={org} refreshKey={trackerRefresh} />}
          {grantsSub === 'documents' && <DocumentVault org={org} isAdmin={caps.manage_grants} />}
          {grantsSub === 'deadlines' && <FundraisingCalendar org={org} />}
        </>
      )}

      {showRecord && (
        <RecordDonationDrawer org={org} session={session} campaigns={campaigns} supporters={supporters}
          declarationsBySupporter={declarationsBySupporter} initialCampaignId={recordCampaignId}
          onClose={() => setShowRecord(false)} onSaved={load} />
      )}
      {showCreate && (
        <CreateCampaign org={org} projects={projects} onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); load() }} />
      )}
    </div>
  )
}

function Overview({ org, caps, campaigns, aggregates, prompts, freshStart, savedGrantIds, onTab, onRecord, onCreate, onCampaign }) {
  const ready = aggregates?.gift_aid_ready
  const steps = [
    { done: campaigns.length > 0, title: 'Create a campaign', body: 'A named appeal with a target and a story supporters can share.', cta: 'Create campaign', action: onCreate },
    { done: (aggregates?.donation_count || 0) > 0, title: 'Record your first gifts', body: 'Cash, transfers and cheques take under 30 seconds each — or import past gifts from a spreadsheet in Donations & Campaigns.', cta: 'Record a donation', action: onRecord },
    { done: !!org?.stripe_connect_charges_enabled, title: 'Turn on online giving', body: caps.online_giving_plan ? 'Connect your own Stripe account so supporters can give by card from your public page.' : 'Online giving needs the Payments plan. Fundraising itself is included in Platform — public pages still work with bank-transfer giving.', cta: 'See online giving', action: () => onTab('campaigns') },
    { done: savedGrantIds.length > 0, title: 'Save your first grant', body: 'The Discover directory is curated and re-verified weekly. Save a grant to start an application.', cta: 'Discover funding', action: () => onTab('grants') },
  ]
  return (
    <div>
      {freshStart ? (
        <div style={{ ...card, marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 900, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 10 }}><OrbitIcon name="checklist" size={30} float />A fresh start, by design</h3>
          <p style={{ fontSize: 14, lineHeight: 1.65, color: 'var(--text2)', margin: '0 0 14px' }}>
            Fundraising starts clean: no old campaigns or half-finished records to untangle. Four steps and money can start coming in.
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            {steps.map((s, i) => (
              <div key={s.title} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }}>
                <span style={pill(s.done ? 'var(--ok-bg)' : 'var(--surface-hover)', s.done ? 'var(--ok-text)' : 'var(--text2)')}>{s.done ? 'Done' : `Step ${i + 1}`}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{s.title}</div>
                  <div style={{ fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.6, marginTop: 2 }}>{s.body}</div>
                </div>
                {!s.done && <button type="button" style={ghost} onClick={s.action}>{s.cta}</button>}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, marginBottom: 16 }}>
            <StatTile label="Raised in total" value={money(aggregates?.total)} sub={`${aggregates?.donation_count || 0} gifts`} onClick={() => onTab('campaigns')} />
            <StatTile label="This month" value={money(aggregates?.this_month)} sub="Net of refunds" onClick={() => onTab('campaigns')} />
            <StatTile label="Gift Aid ready to reclaim" value={money(ready?.reclaim)} sub={ready?.count ? `${ready.count} gifts with declarations` : 'No gifts waiting'} highlight={ready?.count > 0} onClick={() => onTab('gift_aid')} />
            <StatTile label="Supporters to thank" value={String(aggregates?.unthanked_count || 0)} sub="One tap each" onClick={() => caps.donor_details && onTab('supporters')} />
          </div>
          <div style={{ ...card, marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Needs attention</h3>
            {prompts.length ? prompts.map((p, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', borderTop: i ? '1px solid var(--border)' : 'none', padding: '10px 0' }}>
                {p.severity === 'urgent' && <OrbitIcon name="warning" size={26} />}
                <span style={pill(p.severity === 'urgent' ? 'var(--danger-bg)' : p.severity === 'ready' ? 'var(--ok-bg)' : 'var(--warn-bg)', p.severity === 'urgent' ? 'var(--danger-text)' : p.severity === 'ready' ? 'var(--ok-text)' : 'var(--warn-text)')}>
                  {p.severity === 'urgent' ? 'Urgent' : p.severity === 'ready' ? 'Ready' : 'Check'}
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text)' }}>{p.title}</div>
                  <div style={{ fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.6 }}>{p.body}</div>
                </div>
                <button type="button" style={ghost} onClick={() => onTab(p.tab)}>Open</button>
              </div>
            )) : <div style={{ fontSize: 14, color: 'var(--ok-text)' }}>All caught up. Nothing needs attention right now.</div>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
            {campaigns.slice(0, 4).map(c => <CampaignCard key={c.id} campaign={c} onOpen={() => onCampaign(c.id)} />)}
          </div>
        </>
      )}
    </div>
  )
}

function StatTile({ label: text, value, sub, highlight, onClick }) {
  return (
    <button type="button" onClick={onClick} style={{ ...card, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', borderColor: highlight ? 'var(--ok-border, var(--border))' : 'var(--border)' }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: 0.4 }}>{text}</div>
      <div style={{ fontSize: 26, fontWeight: 900, color: 'var(--text)', marginTop: 4 }}>{value}</div>
      <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 2 }}>{sub}</div>
    </button>
  )
}

function CampaignCard({ campaign: c, onOpen }) {
  const raised = Number(c.raised || 0)
  const target = Number(c.target_amount || 0)
  const pct = target > 0 ? Math.min(100, Math.round((raised / target) * 100)) : 0
  return (
    <button type="button" onClick={onOpen} style={{ ...card, textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <span style={pill(c.status === 'completed' ? 'var(--surface-hover)' : 'var(--ok-bg)', c.status === 'completed' ? 'var(--text2)' : 'var(--ok-text)')}>{c.status === 'completed' ? 'Completed' : 'Active'}</span>
        {c.public_status === 'public' && <span style={pill('var(--surface-hover)', 'var(--text2)')}>Public page on</span>}
        {c.restricted_fund_label && <span style={pill('var(--warn-bg)', 'var(--warn-text)')}>Restricted: {c.restricted_fund_label}</span>}
      </div>
      <div style={{ fontSize: 16, fontWeight: 900, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}>{target > 0 && raised >= target && <OrbitIcon name="trophy" size={26} float />}{c.name}</div>
      <div style={{ fontSize: 14, color: 'var(--text2)', marginTop: 4 }}>
        {money(raised)}{target ? ` of ${money(target)} · ${pct}%` : ''}{c.end_date ? ` · ends ${c.end_date}` : ''}
      </div>
      {target > 0 && (
        <div style={{ height: 8, borderRadius: 999, background: 'var(--surface-hover)', marginTop: 10, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${pct}%`, background: LS.primary, borderRadius: 999 }} />
        </div>
      )}
    </button>
  )
}

function ManagerTotals({ campaigns, aggregates }) {
  const byId = Object.fromEntries((aggregates?.campaigns || []).map(c => [c.campaign_id, c]))
  return (
    <div style={card}>
      <h3 style={{ margin: '0 0 6px', fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Campaign totals</h3>
      <p style={{ fontSize: 13.5, color: 'var(--text2)', margin: '0 0 10px' }}>Totals only — donor names and details stay with admins.</p>
      {campaigns.map(c => (
        <div key={c.id} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', borderTop: '1px solid var(--border)', padding: '10px 0', fontSize: 14 }}>
          <span style={{ flex: 1, fontWeight: 800, color: 'var(--text)' }}>{c.name}</span>
          <span style={{ color: 'var(--text2)' }}>{money(c.raised)} raised</span>
          <span style={{ color: 'var(--text2)' }}>{byId[c.id]?.donation_count || 0} gifts</span>
          <span style={{ color: 'var(--text2)' }}>{money(byId[c.id]?.gift_aid_ready_amount)} Gift Aid ready</span>
        </div>
      ))}
      {!campaigns.length && <div style={{ fontSize: 14, color: 'var(--text2)' }}>No campaigns yet.</div>}
    </div>
  )
}

function CampaignDetail({ org, session, campaign, caps, projects, donations, supportersById, declarationsById, onBack, onChanged, onRecord }) {
  const [form, setForm] = useState({
    name: campaign.name || '', description: campaign.description || '',
    target_amount: campaign.target_amount || '', end_date: campaign.end_date || '',
    linked_project_id: campaign.linked_project_id || '', restricted_fund_label: campaign.restricted_fund_label || '',
    public_status: campaign.public_status || 'private', allow_online_giving: !!campaign.allow_online_giving,
    bank_transfer_instructions: campaign.bank_transfer_instructions || '', thank_you_message: campaign.thank_you_message || '',
    status: campaign.status || 'active',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const set = (patch) => setForm(prev => ({ ...prev, ...patch }))
  const save = async () => {
    setBusy(true); setError(''); setNotice('')
    const { error: err } = await supabase.from('fundraising_campaigns').update({
      name: form.name.trim(), description: form.description.trim() || null,
      target_amount: Number(form.target_amount) || 0, end_date: form.end_date || null,
      linked_project_id: form.linked_project_id || null,
      restricted_fund_label: form.restricted_fund_label.trim() || null,
      public_status: form.public_status, allow_online_giving: form.allow_online_giving,
      bank_transfer_instructions: form.bank_transfer_instructions.trim() || null,
      thank_you_message: form.thank_you_message.trim() || null, status: form.status,
      updated_at: new Date().toISOString(),
    }).eq('id', campaign.id)
    if (!err && form.public_status === 'public') {
      try { await ensurePaymentLink(org, campaign) } catch (e) { setBusy(false); setError(`Campaign saved, but its share link could not be created: ${e.message}`); return }
    }
    setBusy(false)
    if (err) { setError(err.message); return }
    setNotice('Campaign saved.')
    if (onChanged) await onChanged()
  }
  return (
    <div>
      <button type="button" style={ghost} onClick={onBack}>← All campaigns</button>
      <div style={{ ...card, marginTop: 12 }}>
        <CampaignCard campaign={campaign} onOpen={() => {}} />
        {caps.manage_campaigns ? (
          <>
            <label style={label}>Campaign name</label>
            <input style={field} value={form.name} onChange={e => set({ name: e.target.value })} />
            <label style={label}>Story (shown on the public page)</label>
            <textarea style={{ ...field, minHeight: 90 }} value={form.description} onChange={e => set({ description: e.target.value })} />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <div><label style={label}>Target (£)</label><input style={field} inputMode="decimal" value={form.target_amount} onChange={e => set({ target_amount: e.target.value })} /></div>
              <div><label style={label}>End date</label><input style={field} type="date" value={form.end_date} onChange={e => set({ end_date: e.target.value })} /></div>
              <div>
                <label style={label}>Linked project</label>
                <select style={field} value={form.linked_project_id} onChange={e => set({ linked_project_id: e.target.value })}>
                  <option value="">No linked project</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div><label style={label}>Restricted fund label</label><input style={field} value={form.restricted_fund_label} onChange={e => set({ restricted_fund_label: e.target.value })} placeholder="e.g. Minibus appeal only" /></div>
            </div>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 14, fontSize: 14, color: 'var(--text)' }}>
              <input type="checkbox" checked={form.public_status === 'public'} onChange={e => set({ public_status: e.target.checked ? 'public' : 'private' })} />
              Public page on — supporters can view and give
            </label>
            <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 10, fontSize: 14, color: 'var(--text)' }}>
              <input type="checkbox" checked={form.allow_online_giving} onChange={e => set({ allow_online_giving: e.target.checked })} />
              Allow card giving on the public page (needs Payments plan + Stripe connected)
            </label>
            <label style={label}>Bank-transfer giving instructions</label>
            <textarea style={{ ...field, minHeight: 70 }} value={form.bank_transfer_instructions} onChange={e => set({ bank_transfer_instructions: e.target.value })} placeholder="Shown when card giving is off: account name, sort code, account number, reference…" />
            <label style={label}>Thank-you message</label>
            <textarea style={{ ...field, minHeight: 70 }} value={form.thank_you_message} onChange={e => set({ thank_you_message: e.target.value })} placeholder="Included in receipts and thank-you emails for this campaign." />
            {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--danger-text)', marginTop: 12 }}>{error}</div>}
            {notice && <div role="status" style={{ fontSize: 13.5, color: 'var(--ok-text)', marginTop: 12 }}>{notice}</div>}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
              <button type="button" style={btn} disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save campaign'}</button>
              <button type="button" style={ghost} onClick={() => set({ status: form.status === 'completed' ? 'active' : 'completed' })}>{form.status === 'completed' ? 'Reopen campaign' : 'Mark completed'}</button>
              {caps.record_donations && <button type="button" style={ghost} onClick={onRecord}>Record a donation</button>}
            </div>
          </>
        ) : (
          <p style={{ fontSize: 14, color: 'var(--text2)', lineHeight: 1.65 }}>{campaign.description || 'Campaign details are managed by admins.'}</p>
        )}
      </div>
      {caps.donor_details && (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ fontSize: 16, fontWeight: 900, color: 'var(--text)' }}>Gifts to this campaign</h3>
          <DonationsLedger org={org} session={session} campaigns={[campaign]} donations={donations}
            supportersById={supportersById} declarationsById={declarationsById} campaignFilter={campaign.id} onChanged={onChanged} />
        </div>
      )}
    </div>
  )
}

function CreateCampaign({ org, projects, onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', target_amount: '', end_date: '', linked_project_id: '', restricted_fund_label: '', publish: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (patch) => setForm(prev => ({ ...prev, ...patch }))
  const create = async () => {
    if (!form.name.trim()) { setError('Give the campaign a name.'); return }
    setBusy(true); setError('')
    const { data: created, error: err } = await supabase.from('fundraising_campaigns').insert({
      org_id: org.id, name: form.name.trim(), description: form.description.trim() || null,
      campaign_type: 'general', target_amount: Number(form.target_amount) || 0,
      start_date: todayInLondon(), end_date: form.end_date || null,
      linked_project_id: form.linked_project_id || null,
      restricted_fund_label: form.restricted_fund_label.trim() || null,
      public_status: form.publish ? 'public' : 'private', allow_online_giving: true, status: 'active',
    }).select().single()
    setBusy(false)
    if (err) { setError(err.message); return }
    if (form.publish && created) {
      try { await ensurePaymentLink(org, created) } catch (e) { setError(`Campaign created, but its share link could not be created: ${e.message}`); return }
    }
    onCreated()
  }
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 1100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Create campaign" style={{ background: 'var(--surface)', borderRadius: 16, padding: 22, maxWidth: 520, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 900, color: 'var(--text)' }}>New campaign</h3>
        <label style={label}>Campaign name</label>
        <input style={field} value={form.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Winter appeal" />
        <label style={label}>Story</label>
        <textarea style={{ ...field, minHeight: 80 }} value={form.description} onChange={e => set({ description: e.target.value })} placeholder="What will the money do? One or two sentences supporters can picture." />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div><label style={label}>Target (£)</label><input style={field} inputMode="decimal" value={form.target_amount} onChange={e => set({ target_amount: e.target.value })} /></div>
          <div><label style={label}>End date</label><input style={field} type="date" value={form.end_date} onChange={e => set({ end_date: e.target.value })} /></div>
        </div>
        <label style={label}>Linked project</label>
        <select style={field} value={form.linked_project_id} onChange={e => set({ linked_project_id: e.target.value })}>
          <option value="">No linked project</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <label style={label}>Restricted fund label (optional)</label>
        <input style={field} value={form.restricted_fund_label} onChange={e => set({ restricted_fund_label: e.target.value })} placeholder="Only if this money must be spent on one thing" />
        <label style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', marginTop: 14, fontSize: 14, color: 'var(--text)' }}>
          <input type="checkbox" checked={form.publish} onChange={e => set({ publish: e.target.checked })} />
          Publish the public page straight away
        </label>
        {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--danger-text)', marginTop: 12 }}>{error}</div>}
        <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
          <button type="button" style={btn} disabled={busy} onClick={create}>{busy ? 'Creating…' : 'Create campaign'}</button>
          <button type="button" style={ghost} onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
