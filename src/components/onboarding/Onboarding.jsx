import React, { useEffect, useState } from 'react'
import { savePolicy, checkPolicyFile, titleFromFileName, defaultReviewDate, POLICY_ACCEPT } from '../../lib/policies'
import { motion, AnimatePresence } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import OnboardingLayout, { ActionBar, useReducedMotion } from '../auth/onboarding/OnboardingLayout'
import ProgressHeader from '../auth/onboarding/ProgressHeader'
import SelectionCard from '../auth/onboarding/SelectionCard'
import AnimatedInput from '../auth/onboarding/AnimatedInput'
import Icon from '../../lib/icons'
import { getTerms } from '../../lib/terminology'

// Same 12-option list and icon keys as the sign-up flow, for a consistent
// vocabulary across both onboarding surfaces. Values are free text on
// organisations.type, so this needs no migration.
const ORG_TYPES = [
  { value: 'charity',           label: 'Charity',                  icon: 'heart',     description: 'Delivering community or charitable programmes' },
  { value: 'sports_club',       label: 'Sports Club',               icon: 'ball',      description: 'Running coaching, training or team sessions' },
  { value: 'community_centre',  label: 'Community Centre',          icon: 'building',  description: 'Managing local groups, programmes and events' },
  { value: 'after_school',      label: 'After-School Club',         icon: 'backpack',  description: 'Running activities outside normal school hours' },
  { value: 'youth_club',        label: 'Youth Club',                icon: 'users',     description: 'Providing regular activities and youth support' },
  { value: 'faith_community',   label: 'Faith or Community Group',  icon: 'handshake', description: 'Faith groups and grassroots organisations' },
  { value: 'holiday_club',      label: 'Holiday Club',              icon: 'sun',       description: 'School holiday activity camps' },
  { value: 'mentoring',         label: 'Mentoring Programme',       icon: 'compass',   description: 'Supporting young people through structured mentoring' },
  { value: 'education',         label: 'Education Provider',        icon: 'cap',       description: 'Schools, tutors and training providers' },
  { value: 'local_authority',   label: 'Local Authority',           icon: 'columns',   description: 'Councils and public-sector youth services' },
  { value: 'social_enterprise', label: 'Social Enterprise',         icon: 'leaf',      description: 'Mission-driven, trading for impact' },
  { value: 'other',             label: 'Other',                     icon: 'sparkle',   description: 'Tell us what you run' },
]

const YOUNG_PEOPLE_RANGES = ['1–25', '26–50', '51–100', '101–250', '251–500', '500+']
const STAFF_RANGES = ['Just me', '2–5', '6–15', '16–30', '30+']

const FOCUSES = [
  { value: 'sports',     label: 'Sports & Physical Activity',    icon: 'ball' },
  { value: 'arts',       label: 'Arts & Creative',                icon: 'sparkle' },
  { value: 'education',  label: 'Education & Learning',           icon: 'cap' },
  { value: 'wellbeing',  label: 'Wellbeing & Mental Health',      icon: 'heart' },
  { value: 'multiple',   label: 'Multiple Focus Areas',           icon: 'compass' },
]

const STEP_TITLES = { welcome: 'Welcome', type: 'Organisation type', size: 'Organisation size', location: 'Location', focus: 'Primary focus', groups: 'Groups', safeguarding: 'Safeguarding policy', contact: 'Main contact' }

export default function Onboarding({ session, org, onComplete }) {
  const isMobile = useIsMobile()
  const reducedMotion = useReducedMotion()
  const [step, setStep] = useState(0)
  // The founder chose a type at sign-up, and approve_trial_request() saved it
  // on the organisation, so asking again was a repeat question. Workspaces
  // made some other way still get the step. It can be changed in Settings.
  const [askType] = useState(() => !org?.type)
  const keys = ['welcome', ...(askType ? ['type'] : []), 'size', 'location', 'focus', 'groups', 'safeguarding', 'contact']
  const key = keys[step]
  const TOTAL_STEPS = keys.length
  const [orgType, setOrgType] = useState(org?.type || '')
  const [orgTypeOther, setOrgTypeOther] = useState('')
  const [youngPeopleRange, setYoungPeopleRange] = useState('')
  const [staffRange, setStaffRange] = useState('')
  const [city, setCity] = useState('')
  const [country, setCountry] = useState('United Kingdom')
  const [postcode, setPostcode] = useState('')
  const [focus, setFocus] = useState('')
  const [customGroups, setCustomGroups] = useState([])
  const [newGroupLabel, setNewGroupLabel] = useState('')
  const [newGroupColor, setNewGroupColor] = useState('#4F6EF7')
  const [contactName, setContactName] = useState(org?.contact_name || '')
  const [contactEmail, setContactEmail] = useState(org?.contact_email || session?.user?.email || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  // The safeguarding policy goes straight into the Policies library, as the
  // organisation's chosen one, the moment a file is picked.
  const [sgFile, setSgFile] = useState(null)
  const [sgBusy, setSgBusy] = useState(false)
  const [sgError, setSgError] = useState('')
  const uploadSafeguarding = async file => {
    if (!file) return
    const problem = checkPolicyFile(file)
    if (problem) { setSgError(problem); return }
    setSgBusy(true); setSgError('')
    try {
      await savePolicy({ orgId: org.id, policy: null, file, fields: {
        title: titleFromFileName(file.name) || 'Safeguarding policy', category: 'safeguarding',
        is_safeguarding_policy: true, audience: 'everyone', review_due: defaultReviewDate(),
      } })
      setSgFile(file.name)
    } catch (e) { setSgError(e.message) }
    setSgBusy(false)
  }

  // The main contact is usually the founder, who typed their name and email
  // at sign-up: start from those rather than an empty form.
  useEffect(() => {
    if (!session?.user?.id) return
    let cancelled = false
    supabase.from('user_profiles').select('full_name').eq('id', session.user.id).maybeSingle()
      .then(({ data }) => { if (!cancelled && data?.full_name) setContactName(n => n || data.full_name) })
    return () => { cancelled = true }
  }, [session?.user?.id])

  const terms = getTerms(orgType || org?.type)
  const next = () => setStep(s => Math.min(s + 1, TOTAL_STEPS - 1))
  const back = () => setStep(s => Math.max(s - 1, 0))
  const timezone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch (e) { return null } })()

  const handleComplete = async () => {
    setSaving(true)
    setError('')

    const resolvedOrgType = (orgType === 'other' && orgTypeOther.trim()) ? orgTypeOther.trim() : orgType

    const { error: orgError } = await supabase
      .from('organisations')
      .update({
        type: resolvedOrgType,
        city,
        country,
        size: youngPeopleRange,
        focus,
        contact_name: contactName,
        contact_email: contactEmail,
        onboarding_data: {
          org_type: resolvedOrgType, size: youngPeopleRange, staff_range: staffRange,
          city, country, postcode: postcode || null, timezone,
          focus, contact_name: contactName, contact_email: contactEmail,
          completed_at: new Date().toISOString(),
        },
        onboarding_complete: true,
        ...(customGroups.length > 0 ? { custom_groups: customGroups } : {})
      })
      .eq('id', org.id)

    if (orgError) { setError('Could not save organisation details.'); setSaving(false); return }

    const { error: profileError } = await supabase
      .from('user_profiles')
      .update({ onboarding_complete: true })
      .eq('id', session.user.id)

    if (profileError) { setError('Could not mark onboarding complete.'); setSaving(false); return }

    setSaving(false)
    onComplete()
  }

  const canContinue = {
    welcome: true,
    type: !!orgType,
    size: !!youngPeopleRange && !!staffRange,
    location: city.trim().length > 0,
    focus: !!focus,
    groups: true,                      // optional
    safeguarding: true,                // optional, but asked for
    contact: contactName.trim().length > 0,
  }[key]

  const stepVariants = reducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1, transition: { duration: 0.12 } }, exit: { opacity: 0, transition: { duration: 0.1 } } }
    : { initial: { opacity: 0, x: 14 }, animate: { opacity: 1, x: 0, transition: { duration: 0.32, ease: [0.16, 1, 0.3, 1] } }, exit: { opacity: 0, x: -10, transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] } } }

  if (key === 'welcome') return (
    <OnboardingLayout wide={false}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 18 }}><Icon name="🚀" /></div>
        <h2 style={cardTitle}>Welcome to {org.name}!</h2>
        <p style={cardSub}>{TOTAL_STEPS - 1} quick questions to set up your workspace — about a minute. Nothing here is final; you can change all of it in Settings.</p>
        <button className="ls-primary-btn" style={primaryBtn} onClick={next}>Let's go <span className="ls-btn-arrow"><Icon name="→" /></span></button>
      </div>
    </OnboardingLayout>
  )

  const stepWide = key === 'type'
  const disabledReason = {
    type: 'Select an organisation type to continue.', size: 'Choose both ranges to continue.',
    location: 'Add a town or city to continue.', focus: 'Choose a primary focus to continue.',
    contact: 'Add a name for the main contact to continue.',
  }[key] || ''

  return (
    <OnboardingLayout wide signedIn>
      <ProgressHeader stepNumber={step + 1} totalSteps={TOTAL_STEPS} title={STEP_TITLES[key]} showBack onBack={back} />

      {error && (
        <div role="alert" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--danger-text)', borderRadius: 12, padding: '12px 16px', marginBottom: 20, fontSize: 13, fontWeight: 600 }}>
          ⚠️ {error}
        </div>
      )}

      <div style={{ maxWidth: stepWide ? 'none' : 460, margin: stepWide ? 0 : '0 auto' }}>
        <AnimatePresence mode="wait">
          <motion.div key={key} variants={stepVariants} initial="initial" animate="animate" exit="exit">

            {key === 'type' && (
              <div>
                <h2 style={cardTitle}>What type of organisation is {org.name}?</h2>
                <p style={cardSub}>We'll tailor your workspace, terminology and suggested modules.</p>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)', gap: 12 }}>
                  {ORG_TYPES.map(t => (
                    <SelectionCard key={t.value} icon={t.icon} title={t.label} description={t.description} selected={orgType === t.value} onClick={() => setOrgType(t.value)} />
                  ))}
                </div>
                {orgType === 'other' && (
                  <div style={{ marginTop: 14, maxWidth: 460 }}>
                    <AnimatedInput
                      label="Tell us what type of organisation you run"
                      autoFocus
                      valid={orgTypeOther.trim().length > 1}
                      inputProps={{ placeholder: 'e.g. Scout group, arts collective...', value: orgTypeOther, onChange: e => setOrgTypeOther(e.target.value) }}
                    />
                  </div>
                )}
              </div>
            )}

            {key === 'size' && (
              <div>
                <h2 style={cardTitle}>Approximately how many {terms.people} do you support?</h2>
                <p style={cardSub}>This helps us recommend the right setup. An estimate is fine.</p>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)', gap: 10, marginBottom: 26 }}>
                  {YOUNG_PEOPLE_RANGES.map(r => (
                    <SelectionCard key={r} compact title={r} selected={youngPeopleRange === r} onClick={() => setYoungPeopleRange(r)} icon={<span style={{ fontSize: 16, fontWeight: 900 }}>#</span>} />
                  ))}
                </div>

                <h3 style={{ fontSize: 14.5, fontWeight: 800, color: '#fff', margin: '0 0 4px' }}>How many staff and volunteers will use LaunchSession?</h3>
                <p style={{ ...cardSub, marginBottom: 14 }}>You'll invite them from Team once you're in.</p>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(3,1fr)', gap: 10 }}>
                  {STAFF_RANGES.map(r => (
                    <SelectionCard key={r} compact title={r} selected={staffRange === r} onClick={() => setStaffRange(r)} icon={<span style={{ fontSize: 16, fontWeight: 900 }}>#</span>} />
                  ))}
                </div>
              </div>
            )}

            {key === 'location' && (
              <div style={{ maxWidth: 460 }}>
                <h2 style={cardTitle}>Where is {org.name} based?</h2>
                <p style={cardSub}>We'll use this for regional settings, dates and safeguarding guidance.</p>
                <div style={{ marginBottom: 14 }}>
                  <AnimatedInput label="Town or city" autoFocus valid={city.trim().length > 1} inputProps={{ placeholder: 'e.g. London', value: city, onChange: e => setCity(e.target.value) }} />
                </div>
                <div style={{ marginBottom: 14 }}>
                  <AnimatedInput label="Country" valid={country.trim().length > 1} inputProps={{ value: country, onChange: e => setCountry(e.target.value) }} />
                </div>
                <div>
                  <AnimatedInput label="Postcode (optional)" valid={false} inputProps={{ placeholder: 'e.g. SW1A 1AA', value: postcode, onChange: e => setPostcode(e.target.value) }} />
                </div>
                <Teach>📍 You can add individual venue addresses later. {timezone ? `We've detected your time zone as ${timezone}.` : ''}</Teach>
              </div>
            )}

            {key === 'focus' && (
              <div>
                <h2 style={cardTitle}>What's your primary focus?</h2>
                <p style={cardSub}>What does {org.name} mainly deliver?</p>
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2,1fr)', gap: 12 }}>
                  {FOCUSES.map(f => (
                    <SelectionCard key={f.value} icon={f.icon} title={f.label} selected={focus === f.value} onClick={() => setFocus(f.value)} />
                  ))}
                </div>
              </div>
            )}

            {key === 'groups' && (
              <div style={{ maxWidth: 460 }}>
                <h2 style={cardTitle}>Set up your groups</h2>
                <p style={cardSub}>Add the groups your {terms.people} are organised into — like "Under 10s" or "Beginners". You can skip this and set it up later in Settings → Registers.</p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, marginBottom: 20 }}>
                  {PRESET_GROUPS.map(label => (
                    <button key={label} type="button" aria-pressed={!!customGroups.find(g => g.label === label)} onClick={() => {
                      if (!customGroups.find(g => g.label === label)) setCustomGroups(prev => [...prev, { id: 'g-' + Date.now() + label, label, color: newGroupColor }])
                    }} style={{ minHeight: 44, padding: '8px 14px', borderRadius: 22, border: '1.5px solid rgba(255,255,255,0.15)', background: customGroups.find(g => g.label === label) ? 'rgba(79,110,247,0.3)' : 'rgba(255,255,255,0.05)', color: customGroups.find(g => g.label === label) ? '#93C5FD' : 'rgba(255,255,255,0.6)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                      + {label}
                    </button>
                  ))}
                </div>

                {customGroups.length > 0 && (
                  <div style={{ marginBottom: 16 }}>
                    {customGroups.map(g => (
                      <div key={g.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                        <div style={{ width: 12, height: 12, borderRadius: '50%', background: g.color, flexShrink: 0 }} />
                        <span style={{ flex: 1, fontSize: 14, color: '#fff' }}>{g.label}</span>
                        <button type="button" aria-label={`Remove ${g.label}`} onClick={() => setCustomGroups(prev => prev.filter(x => x.id !== g.id))} style={{ width: 44, height: 44, background: 'none', border: 'none', color: 'rgba(255,255,255,0.45)', cursor: 'pointer', fontSize: 16 }}><Icon name="✕" /></button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ flex: 1 }}>
                    <AnimatedInput valid={false} inputProps={{ 'aria-label': 'Custom group name', placeholder: 'Custom group name...', value: newGroupLabel, onChange: e => setNewGroupLabel(e.target.value), onKeyDown: e => e.key === 'Enter' && addGroup() }} />
                  </div>
                  <label title="Pick a colour" aria-label="Group colour" style={{ position: 'relative', width: 52, height: 52, borderRadius: 14, flexShrink: 0, background: newGroupColor, border: '2px solid rgba(255,255,255,0.25)', cursor: 'pointer', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <input type="color" value={newGroupColor} onChange={e => setNewGroupColor(e.target.value)} style={{ position: 'absolute', inset: -4, width: 'calc(100% + 8px)', height: 'calc(100% + 8px)', border: 'none', padding: 0, cursor: 'pointer', opacity: 0 }} />
                    <span style={{ fontSize: 16, pointerEvents: 'none' }}><Icon name="🎨" /></span>
                  </label>
                </div>
                <button type="button" onClick={addGroup} style={{ width: '100%', padding: '13px 16px', borderRadius: 12, border: 'none', background: '#3D5AFE', color: '#fff', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}>+ Add Group</button>
              </div>
            )}

            {key === 'safeguarding' && (
              <div style={{ maxWidth: 460 }}>
                <h2 style={cardTitle}>Upload your safeguarding policy</h2>
                <p style={cardSub}>Every member of staff and every volunteer at {org.name} will be able to open it: from the Safeguarding Hub, and from the volunteer portal when they sign up. You can do this later in Office → Policies.</p>
                <label style={{ display: 'flex', alignItems: 'center', gap: 14, padding: 18, borderRadius: 16, cursor: sgBusy ? 'default' : 'pointer', border: `1.5px dashed ${sgFile ? 'rgba(74,222,128,0.6)' : 'rgba(255,255,255,0.25)'}`, background: sgFile ? 'rgba(74,222,128,0.08)' : 'rgba(255,255,255,0.05)' }}>
                  <input type="file" accept={POLICY_ACCEPT} disabled={sgBusy} onChange={e => uploadSafeguarding(e.target.files?.[0])} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} aria-label="Choose your safeguarding policy" />
                  <span aria-hidden="true" style={{ width: 46, height: 46, borderRadius: 14, display: 'grid', placeItems: 'center', fontSize: 20, flexShrink: 0, background: sgFile ? 'rgba(74,222,128,0.18)' : 'rgba(255,255,255,0.1)', color: sgFile ? '#86EFAC' : '#fff' }}><Icon name={sgFile ? '✓' : '🛡️'} /></span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontSize: 15, fontWeight: 800, color: '#fff', overflowWrap: 'anywhere' }}>{sgBusy ? 'Uploading…' : sgFile ? sgFile : 'Choose a file'}</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: 'rgba(255,255,255,0.6)' }}>{sgFile ? 'Uploaded. Pick another file to replace it.' : 'PDF or Word, up to 20MB'}</span>
                  </span>
                </label>
                {sgError && <div role="alert" style={{ marginTop: 10, fontSize: 13, color: '#FCA5A5', fontWeight: 700 }}>{sgError}</div>}
                <Teach>🛡️ Don't have one yet? The NSPCC publishes guidance on writing a safeguarding policy. Skip this step and upload it whenever it's ready.</Teach>
              </div>
            )}

            {key === 'contact' && (
              <div style={{ maxWidth: 460 }}>
                <h2 style={cardTitle}>Who's the main contact?</h2>
                <p style={cardSub}>We'll use this for important workspace communications. We've started with your details — change them if someone else should hear from us.</p>
                <div style={{ marginBottom: 14 }}>
                  <AnimatedInput label="Full name" autoFocus valid={contactName.trim().length > 1} inputProps={{ placeholder: 'e.g. Jane Smith', value: contactName, onChange: e => setContactName(e.target.value) }} />
                </div>
                <AnimatedInput label="Work email" valid={/\S+@\S+\.\S+/.test(contactEmail.trim())} inputProps={{ type: 'email', placeholder: 'jane@organisation.org', value: contactEmail, onChange: e => setContactEmail(e.target.value) }} />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <ActionBar mobile={isMobile} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 24, maxWidth: stepWide ? 460 : 'none' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={back} style={ghostBtn}><Icon name="←" /> Back</button>
          {key === 'groups' || key === 'safeguarding' ? (
            <button type="button" onClick={next} disabled={sgBusy} className="ls-primary-btn" style={{ ...primaryBtn, flex: 1, opacity: sgBusy ? 0.6 : 1 }}>{key === 'safeguarding' && !sgFile ? 'Skip for now' : 'Continue'} <span className="ls-btn-arrow"><Icon name="→" /></span></button>
          ) : key === 'contact' ? (
            <button type="button" onClick={handleComplete} disabled={!canContinue || saving} className="ls-primary-btn" style={{ ...primaryBtn, flex: 1, opacity: !canContinue || saving ? 0.6 : 1 }}>
              {saving ? 'Setting up…' : <>Launch My Workspace <span className="ls-btn-arrow"><Icon name="🚀" /></span></>}
            </button>
          ) : (
            <button type="button" onClick={next} disabled={!canContinue} className="ls-primary-btn" style={{ ...primaryBtn, flex: 1, opacity: canContinue ? 1 : 0.4 }}>Continue <span className="ls-btn-arrow"><Icon name="→" /></span></button>
          )}
        </div>
        {!canContinue && disabledReason && <div style={{ fontSize: 11.5, color: 'rgba(255,255,255,0.6)', textAlign: 'center' }}>{disabledReason}</div>}
      </ActionBar>
      {isMobile && <div style={{ height: 104 }} />}
    </OnboardingLayout>
  )

  function addGroup() {
    const label = newGroupLabel.trim()
    if (!label || customGroups.find(g => g.label === label)) return
    setCustomGroups(prev => [...prev, { id: 'g-' + Date.now(), label, color: newGroupColor }])
    setNewGroupLabel('')
  }
}

const PRESET_GROUPS = ['Under 7s', 'Under 10s', 'Under 12s', 'Under 14s', 'Under 16s', 'Beginners', 'Intermediate', 'Advanced', 'Team A', 'Team B']

function Teach({ children }) {
  return (
    <div style={{ marginTop: 18, background: 'rgba(139,92,246,0.08)', border: '1px solid rgba(139,92,246,0.25)', borderRadius: 12, padding: '12px 14px', fontSize: 12.5, color: 'rgba(255,255,255,0.7)', lineHeight: 1.6 }}>
      {children}
    </div>
  )
}

const cardTitle = { fontSize: 22, margin: '0 0 8px', fontWeight: 900, color: '#fff', lineHeight: 1.3 }
const cardSub = { color: 'rgba(255,255,255,0.55)', margin: '0 0 20px', fontSize: 14, lineHeight: 1.6, maxWidth: 460 }
const primaryBtn = { padding: '15px 26px', borderRadius: 14, border: 'none', color: '#fff', fontWeight: 900, fontSize: 15, cursor: 'pointer', boxShadow: '0 12px 40px rgba(59,130,246,0.35)', fontFamily: 'inherit' }
const ghostBtn = { padding: '15px 18px', borderRadius: 14, border: '1.5px solid rgba(255,255,255,0.15)', background: 'transparent', color: 'rgba(255,255,255,0.7)', fontWeight: 700, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }
