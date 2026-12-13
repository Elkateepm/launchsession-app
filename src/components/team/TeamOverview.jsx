import React from 'react'
import { ArrowUpRight, Clock3, HeartHandshake, MailPlus, QrCode, UserRoundCheck } from 'lucide-react'
import { darken, lighten, rgba } from '../../lib/brandColors'
import { heroButtons, orgBrand, OrgLogo } from '../shared/OrgPageHero'

// The clothes, backdrop and orbit pick up the organisation's palette. These
// are illustrations, so even a new team has a banner without using member photos.
function TeamArtwork({ brand }) {
  const { primary, secondary, accent, base } = brand
  const light = lighten(primary, .74)
  const warm = lighten(accent, .32)
  const ink = darken(base, .65)

  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 500 210" width="100%" height="100%"
      preserveAspectRatio="xMidYMax meet" style={{ display: 'block', overflow: 'visible' }}>
      <ellipse cx="257" cy="208" rx="215" ry="186" fill={secondary} opacity=".18" />
      <ellipse cx="262" cy="211" rx="167" ry="161" fill={light} opacity=".16" />
      <g fill="none" strokeWidth="1.4">
        <ellipse cx="257" cy="123" rx="251" ry="72" stroke="white" opacity=".33" transform="rotate(-13 257 123)" />
        <path d="M-130 218Q14 28 250 106T660 16" stroke={warm} opacity=".65" />
        <path d="M-138 218Q14 20 250 99T660 9" stroke={warm} opacity=".2" />
      </g>
      <g fill={warm}>
        <path d="M55 55q1 13 13 14-12 1-13 14-1-13-13-14 12-1 13-14M404 23q1 9 10 10-9 1-10 10-1-9-10-10 9-1 10-10" />
        <circle cx="471" cy="68" r="5" />
        <circle cx="20" cy="139" r="4" />
      </g>
      <g fill="white">
        <circle cx="87" cy="34" r="3" />
        <circle cx="309" cy="36" r="3" />
        <path d="M456 129q1 11 11 12-10 1-11 12-1-11-11-12 10-1 11-12M344 49q1 7 8 8-7 1-8 8-1-7-8-8 7-1 8-8" />
      </g>

      <g transform="rotate(-8 135 132)">
        <path fill={ink} d="M83 128C76 77 105 65 139 67c37 2 46 36 42 68l15 52-123 6z" />
        <circle cx="110" cy="69" r="28" fill={ink} />
        <path d="M94 71q15-10 34-4" stroke={warm} strokeWidth="6" strokeLinecap="round" fill="none" />
        <path fill={warm} d="M39 235q14-67 60-77l35-9 42 8q34 9 53 78" />
        <path d="M101 157q15 58 64-2l-27-8z" fill="white" />
        <path fill="#ed9a73" d="M117 128v22l-11 6q17 36 54-2l-12-6v-20" />
        <path fill="#c8664f" d="M117 132v10l31 15v-27z" />
        <circle cx="102" cy="117" r="10" fill="#ffb993" />
        <path fill="#ffb993" d="M103 108q21-4 40-26 6 15 23 20v15q0 31-28 31c-21 0-35-13-35-40" />
        <path d="M117 109q5-5 10-1m19 0q5-4 10 0" stroke={ink} fill="none" strokeWidth="2.8" strokeLinecap="round" />
        <ellipse cx="124" cy="117" rx="2.5" ry="3.8" fill={ink} />
        <ellipse cx="151" cy="117" rx="2.5" ry="3.8" fill={ink} />
        <path d="M139 117l2 7-4 1" stroke="#cd6f51" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M129 130q10 4 20-1-9 16-20 1" fill="white" />
        <path d="M103 121a7 7 0 1 0 6 10" stroke={warm} strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M81 187l-4 44" stroke={base} opacity=".23" strokeWidth="3" />
      </g>

      <g transform="rotate(8 368 128)">
        <path fill={darken(primary, .4)} d="M304 170q13-12 15-54c1-35 24-53 50-53 35 0 52 22 54 62q2 42 19 56l-61 35z" />
        <path fill={lighten(secondary, .56)} d="M286 230q4-64 56-77l59-1q51 3 62 78" />
        <path fill={lighten(primary, .32)} d="M297 181q20-14 24-66c4-34 16-52 50-52 32 0 48 28 47 53q-3 46 14 64l-65 10z" />
        <path d="M333 105q22-7 37-23 13 19 29 25l-4 15q-7 25-29 25-34-1-33-42" fill="#a8563c" />
        <path d="M341 108q5-4 10 0m20 0q6-5 11 0" stroke={ink} fill="none" strokeWidth="2.8" strokeLinecap="round" />
        <ellipse cx="347" cy="117" rx="2.5" ry="3.8" fill={ink} />
        <ellipse cx="376" cy="117" rx="2.5" ry="3.8" fill={ink} />
        <path d="M361 116l-3 8 4 1" stroke="#783524" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <path d="M351 129q10 4 21-1-8 15-21 1" fill="white" />
        <path d="M334 120q9 37 80 47l-40 18-56-24z" fill={primary} opacity=".64" />
        <path d="M398 117q-6 32-75 64l38 34q43-42 46-62" fill={light} />
        <path d="M403 137q-4 28-50 53" stroke={base} strokeWidth="3" opacity=".19" fill="none" strokeLinecap="round" />
        <path d="M430 186l6 43" stroke={base} strokeWidth="3" opacity=".22" />
      </g>

      <path fill={light} d="M147 218q7-68 64-81l39-10 43 11q53 13 63 80z" />
      <path fill="#84442e" d="M230 103v25l-13 9q29 40 66 0l-13-9v-25z" />
      <path fill="#562718" d="M230 106v14q12 13 40 17v-31z" />
      <path d="M215 137q30 45 70 0" stroke="white" strokeWidth="7" fill="none" />
      <path d="M198 174l-5 42m109-42 5 42" stroke={primary} strokeWidth="4" strokeLinecap="round" fill="none" opacity=".25" />
      <path d="M209 138l32 72m50-72-32 72" stroke={base} strokeWidth="9" fill="none" />
      <rect x="232" y="194" width="36" height="29" rx="4" fill="white" />
      <rect x="243" y="192" width="14" height="6" rx="2" fill={warm} />
      <path fill={ink} d="M206 89q-9-42 14-51l58-3q26 7 16 55" />
      <g fill="#97543a">
        <circle cx="211" cy="88" r="11" /><circle cx="289" cy="88" r="11" />
        <rect x="214" y="37" width="72" height="89" rx="34" />
      </g>
      <g fill={ink}>
        <circle cx="211" cy="56" r="16" /><circle cx="220" cy="42" r="16" /><circle cx="237" cy="34" r="17" />
        <circle cx="254" cy="32" r="17" /><circle cx="273" cy="36" r="16" /><circle cx="285" cy="47" r="15" />
        <circle cx="290" cy="60" r="12" /><circle cx="237" cy="46" r="14" /><circle cx="262" cy="45" r="13" />
        <path d="M214 88q9 17 20 16l17-3 17 3q11 0 18-16c1 22-11 39-36 39-22 0-37-17-36-39" />
        <circle cx="234" cy="83" r="3" /><circle cx="266" cy="83" r="3" />
      </g>
      <path d="M225 67q8-5 15-1m19 0q8-4 16 1" stroke={ink} strokeWidth="3.5" fill="none" strokeLinecap="round" />
      <g stroke={ink} strokeWidth="3" fill="none">
        <circle cx="233" cy="83" r="13" /><circle cx="267" cy="83" r="13" />
        <path d="M220 81l-8-3m68 3 8-3m-42 4q4-3 8 0" />
      </g>
      <path d="M250 87l-3 7 5 1" stroke="#642f20" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M237 104q13 3 26 0-12 18-26 0" fill="white" />
    </svg>
  )
}

const metrics = [
  ['active', 'Active accounts', UserRoundCheck, 'ok'],
  ['volunteers', 'Volunteers', HeartHandshake, 'violet'],
  ['approvals', 'Awaiting approval', Clock3, 'warn'],
  ['invited', 'Pending invites', MailPlus, 'info'],
]

export default function TeamOverview({ org, mobile, counts, current, onFilter, onInvite, loading }) {
  const brand = orgBrand(org)
  const actions = heroButtons(brand, {
    minHeight: 46, padding: mobile ? '0 5px' : '0 18px', borderRadius: 'var(--radius)', border: '1px solid',
    fontSize: mobile ? 'clamp(12px, 3.4vw, 13px)' : 14, fontWeight: 750, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    gap: mobile ? 4 : 9, flex: mobile ? '1 1 auto' : undefined,
  })
  return (
    <section className="team-enter" aria-label="Team overview" style={{
      background: 'var(--surface)', overflow: 'hidden', borderRadius: 'calc(var(--radius-lg, 18px) + 4px)',
      boxShadow: `0 10px 30px -18px ${rgba(brand.base, .28)}, 0 0 0 1px var(--border)`, marginBottom: mobile ? 14 : 20,
    }}>
      <div style={{
        background: brand.hero, color: '#fff', position: 'relative', overflow: 'hidden',
        padding: mobile ? 16 : '30px 32px', display: 'grid', gap: mobile ? 18 : 25,
      }}>
        <div style={{
          position: 'absolute', right: 0, top: 0, bottom: mobile && onInvite ? 62 : 0,
          width: mobile ? '48%' : '60%', pointerEvents: 'none',
          maskImage: mobile ? 'linear-gradient(black 70%, transparent)' : 'linear-gradient(to right, transparent, black 22%)',
        }}>
          <div style={{ position: 'absolute', inset: mobile ? '0 -6% 0 6%' : '0 5% 0 17%' }}>
            <TeamArtwork brand={brand} />
          </div>
        </div>
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: mobile ? 10 : 18, width: mobile ? '59%' : '54%' }}>
          <OrgLogo org={org} height={mobile ? 38 : 62} maxWidth={mobile ? '36%' : '32%'} />
          <div style={{ minWidth: 0 }}>
            <div style={{ color: '#ffffffeb', fontSize: mobile ? 10 : 12, fontWeight: 750, letterSpacing: '0.1em', textTransform: 'uppercase', overflowWrap: 'anywhere', lineHeight: 1.4 }}>{org?.name || 'Your organisation'}</div>
            <h1 style={{ font: `800 ${mobile ? 30 : 44}px/1.1 var(--font-display)`, color: '#fff', letterSpacing: '-.04em', marginTop: 3 }}>Team</h1>
          </div>
        </div>
        {onInvite && <div style={{ display: mobile ? 'grid' : 'flex', gridTemplateColumns: '1.08fr 1fr', position: 'relative', gap: mobile ? 6 : 12 }}>
          <button type="button" className="team-action" onClick={() => onInvite('email')} style={actions.main}>
            <span style={{ fontSize: 21, fontWeight: 500, lineHeight: 1 }}>+</span> Invite someone
          </button>
          <button type="button" className="team-action" onClick={() => onInvite('link')} style={actions.quiet}>
            <QrCode size={18} aria-hidden="true" />Join link &amp; QR
          </button>
        </div>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${mobile ? 2 : 4}, minmax(0, 1fr))` }}>
        {metrics.map(([key, label, Symbol, tone], index) => {
          const selected = current === key
          return (
            <button type="button" key={key} className="team-metric" aria-pressed={selected}
              aria-label={loading ? label : `${counts[key]} ${label}${key === 'volunteers' ? ' in your delivery team' : ''}`}
              disabled={loading} onClick={() => onFilter(key)} style={{
                display: 'flex', alignItems: 'center', gap: mobile ? 8 : 13, textAlign: 'left', position: 'relative',
                padding: mobile ? '13px 10px' : '20px clamp(14px, 1.7vw, 30px)', border: 0,
                borderLeft: index % (mobile ? 2 : 4) ? '1px solid var(--border)' : 0,
                borderTop: mobile && index > 1 ? '1px solid var(--border)' : 0,
                background: selected ? 'var(--org-tint)' : 'transparent', color: 'var(--text)',
                boxShadow: selected ? 'inset 0 -3px var(--org-ink)' : undefined,
              }}>
              <span style={{ display: 'grid', placeItems: 'center', flexShrink: 0, borderRadius: '32%',
                width: mobile ? 32 : 44, height: mobile ? 32 : 44, color: `var(--${tone}-text)`, background: `var(--${tone}-bg)` }}>
                <Symbol size={mobile ? 18 : 23} aria-hidden="true" />
              </span>
              <span>
                <span style={{ display: 'block', fontFamily: 'var(--font-display)', fontSize: mobile ? 20 : 26, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-.03em' }}>{loading ? '–' : counts[key]}</span>
                <span style={{ display: 'block', marginTop: 4, fontSize: mobile ? 11.5 : 13, lineHeight: 1.25, color: 'var(--text2)', fontWeight: 650 }}>{label}</span>
              </span>
              {!mobile && <ArrowUpRight className="team-jump" aria-hidden="true" size={16} style={{ marginLeft: 'auto', color: 'var(--text-faint)', flexShrink: 0 }} />}
            </button>
          )
        })}
      </div>
    </section>
  )
}
