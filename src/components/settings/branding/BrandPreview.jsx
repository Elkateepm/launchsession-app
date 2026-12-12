import React from 'react'
import { LayoutDashboard, CalendarDays, Users, Check, ArrowRight, Mail, Home, ClipboardList, MoreHorizontal, Search, HeartHandshake, Wallet } from 'lucide-react'
import { fontByKey, densityByKey } from '../../../lib/brandTheme'
import { brandPalette, darken } from '../../../lib/brandColors'
import { orgBrand } from '../../shared/OrgPageHero'
import { readableInk } from './brandingModel'
import { withAlpha } from '../../../lib/withAlpha'

export function BrandMark({ src, name, size = 42, dark = false, padding = 6 }) {
  const inset = Math.min(40, Math.max(0, Number(padding) || 0))
  return <div style={{ width: size, height: size, flexShrink: 0, borderRadius: size * 0.24, display: 'grid', placeItems: 'center', background: dark ? 'rgba(255,255,255,.08)' : '#fff', border: '1px solid rgba(128,128,128,.14)', overflow: 'hidden', boxSizing: 'border-box', padding: Math.round(size * inset / 100) }}>
    {src
      ? <img src={src} alt={`${name || 'Organisation'} logo`} style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
      : <span style={{ fontSize: size * .34, fontWeight: 800, color: dark ? '#fff' : '#24342D' }}>{(name || 'Your organisation').split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase()}</span>}
  </div>
}

// The shipped bottom bar in miniature: flush navy, five tabs, the raised
// Launch disc carrying the org logo in the deepened brand colour with
// "Launch" beneath it. The disc is the tightest logo well in the app, so
// it is the one the safe-space slider is judged against.
function MiniBottomBar({ draft, active = 'home' }) {
  const palette = brandPalette(draft.primary_color, false)
  const logo = draft.logo_url || draft.icon_url
  const inset = Math.min(40, Math.max(0, Number(draft.logo_padding) || 0))
  const tab = (key, label, Glyph, badge) => (
    <div key={key} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, paddingBottom: 6, color: active === key ? '#fff' : 'rgba(255,255,255,.72)' }}>
      <span style={{ position: 'relative', display: 'grid', placeItems: 'center', width: 34, height: 24, borderRadius: 12, background: active === key ? 'rgba(255,255,255,.14)' : 'transparent' }}>
        <Glyph size={16} />
        {badge && <span style={{ position: 'absolute', top: -5, right: 1, minWidth: 14, height: 14, padding: '0 3px', borderRadius: 8, background: '#D64541', color: '#fff', fontSize: 8.5, fontWeight: 800, display: 'grid', placeItems: 'center', boxSizing: 'border-box' }}>{badge}</span>}
      </span>
      <span style={{ fontSize: 8.5, fontWeight: 700 }}>{label}</span>
    </div>
  )
  return <div aria-hidden="true" style={{ display: 'flex', alignItems: 'flex-end', background: '#0A1E2E', padding: '0 4px', marginTop: 'auto' }}>
    {tab('home', 'Home', Home, '1')}
    {tab('sessions', 'Sessions', CalendarDays)}
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, paddingBottom: 6 }}>
      <span style={{ marginTop: -16, width: 46, height: 46, borderRadius: '50%', flexShrink: 0, background: logo ? palette.solid : '#33475C', border: '3px solid #0A1E2E', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', boxSizing: 'border-box' }}>
        {logo
          ? <span style={{ width: 35, height: 35, borderRadius: '50%', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', boxSizing: 'border-box', padding: Math.round(35 * inset / 100) }}>
              <img src={logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
            </span>
          : <svg width="44%" height="44%" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" /></svg>}
      </span>
      <span style={{ fontSize: 8.5, fontWeight: 800, color: 'rgba(255,255,255,.85)' }}>Launch</span>
    </div>
    {tab('registers', 'Registers', ClipboardList)}
    {tab('more', 'More', MoreHorizontal)}
  </div>
}

// Deterministic sample QR pattern, labelled as a sample in the preview: a
// real poster carries the organisation's own sign-up code, and a preview
// that scanned somewhere real would be a trap.
function SampleQr({ colour }) {
  const cells = []
  let seed = 42
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13)
    const on = finder
      ? (x === 0 || x === 6 || y === 0 || y === 6 || x === 14 || x === 20 || y === 14 || y === 20 || (x >= 2 && x <= 4 && y >= 2 && y <= 4) || (x >= 16 && x <= 18 && y >= 2 && y <= 4) || (x >= 2 && x <= 4 && y >= 16 && y <= 18))
      : rand() > 0.52
    if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={colour} />)
  }
  return <svg viewBox="0 0 21 21" width="118" height="118" role="img" aria-label="Sample QR code" style={{ display: 'block' }}>{cells}</svg>
}

// Representative touchpoints, never live records or interactive forms.
// Every surface renders from the draft, so an edit is visible everywhere
// at once -- that is the centre's whole argument.
export default function BrandPreview({ draft, surface, device, terms = {} }) {
  const font = fontByKey(draft.brand_font), palette = brandPalette(draft.primary_color, false)
  const brand = orgBrand(draft)
  const radius = densityByKey(draft.ui_density).radius
  const mobile = device === 'mobile'
  const name = draft.name || 'Your organisation'
  const primary = palette.primary, accent = draft.accent_color
  const button = { background: palette.solid, color: '#fff', padding: '11px 17px', borderRadius: radius, fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }
  const panel = { padding: 16, borderRadius: radius, background: 'var(--surface)', border: '1px solid #E5E9E6' }
  const phoneBody = { display: 'flex', flexDirection: 'column', minHeight: mobile ? 450 : 398, background: '#F5F7F5' }

  return <div data-testid="brand-preview" style={{ width: mobile ? 290 : '100%', maxWidth: '100%', margin: '0 auto', fontFamily: font.body, border: mobile ? '7px solid #222B29' : '1px solid #D9DEDB', borderRadius: mobile ? 32 : 15, overflow: 'hidden', boxShadow: '0 22px 50px rgba(21,42,32,.12)', background: 'var(--surface)', color: '#1E2D27' }}>
    <div style={{ height: 32, padding: '0 13px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: mobile ? '#222B29' : '#F6F7F6', color: mobile ? '#fff' : '#7B847F', fontSize: 9, borderBottom: mobile ? 'none' : '1px solid #E4E8E5' }}>
      {mobile ? <><span>9:41</span><div style={{ width: 64, height: 13, background: '#111715', borderRadius: 20 }} /><span>▰</span></> : <><span style={{ letterSpacing: 4 }}>●●●</span><span>{surface === 'email' ? 'Inbox · Email preview' : `${name} · LaunchSession`}</span><span style={{ width: 25 }} /></>}
    </div>

    {surface === 'home' && <div style={phoneBody}>
      <div style={{ padding: '14px 16px 16px', background: '#06091A', color: '#fff', borderRadius: '0 0 18px 18px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <BrandMark src={draft.logo_url} name={name} size={30} padding={draft.logo_padding} />
          <span style={{ fontSize: 9, fontWeight: 800, letterSpacing: 1.4, textTransform: 'uppercase', overflowWrap: 'anywhere' }}>{name}</span>
        </div>
        <div style={{ fontFamily: font.display, fontSize: 21, fontWeight: 750, letterSpacing: -.5, margin: '14px 0 4px' }}>Good evening</div>
        <p style={{ margin: 0, fontSize: 10.5, lineHeight: 1.55, color: 'rgba(255,255,255,.72)' }}>{draft.slogan || draft.welcome_message || 'Your team, your community. Everything in one place.'}</p>
        <div style={{ ...button, marginTop: 14, padding: '10px 14px', fontSize: 11.5 }}>Open today's register <ArrowRight size={13} /></div>
      </div>
      <div style={{ padding: 14, display: 'grid', gap: 10 }}>
        <div style={panel}>
          <strong style={{ fontSize: 11.5 }}>This week</strong>
          <span style={{ display: 'block', fontSize: 9.5, color: '#728178', margin: '3px 0 10px' }}>6 {terms.sessions || 'sessions'} · tap a day to open it</span>
          <div style={{ display: 'flex', gap: 5 }}>
            {['M 7', 'T 8', 'W 9', 'T 10', 'F 11', 'S 12', 'S 13'].map((d, i) => (
              <span key={d} style={{ flex: 1, textAlign: 'center', padding: '7px 0', borderRadius: 9, fontSize: 9, fontWeight: 750, background: i === 5 ? palette.solid : '#EEF1EE', color: i === 5 ? '#fff' : '#5C6B62' }}>{d}</span>
            ))}
          </div>
        </div>
        <div style={{ ...panel, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 13 }}>
          <div><strong style={{ fontSize: 11.5 }}>Everything ready for today</strong><div style={{ fontSize: 9.5, color: '#728178', marginTop: 3 }}>Your daily overview</div></div>
          <span style={{ color: palette.ink }}><Check size={17} /></span>
        </div>
        <div style={{ padding: '10px 14px', borderRadius: radius, background: accent, color: readableInk(accent), fontSize: 11.5, fontWeight: 800, textAlign: 'center' }}>Sign-up QR poster</div>
      </div>
      <MiniBottomBar draft={draft} active="home" />
    </div>}

    {surface === 'more' && <div style={phoneBody}>
      <div style={{ padding: 16, background: brand.base, color: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <BrandMark src={draft.logo_url} name={name} size={34} padding={draft.logo_padding} />
          <div style={{ minWidth: 0 }}>
            <strong style={{ display: 'block', fontSize: 13.5, overflowWrap: 'anywhere' }}>{name}</strong>
            <span style={{ fontSize: 10, color: 'rgba(255,255,255,.78)' }}>Everything in one place</span>
          </div>
        </div>
        <div style={{ marginTop: 13, display: 'flex', alignItems: 'center', gap: 7, background: 'rgba(255,255,255,.14)', borderRadius: 999, padding: '8px 12px', fontSize: 10.5, color: 'rgba(255,255,255,.85)' }}>
          <Search size={12} /> Find anything
        </div>
      </div>
      <div style={{ padding: 14, display: 'grid', gap: 10 }}>
        <div style={{ background: '#0A1E2E', color: '#fff', borderRadius: 13, borderLeft: `4px solid ${accent}`, padding: '12px 14px' }}>
          <strong style={{ fontSize: 11.5 }}>Needs you · 1</strong>
          <span style={{ display: 'block', fontSize: 10, color: 'rgba(255,255,255,.75)', marginTop: 3 }}>One register still open from today</span>
        </div>
        {[['Today', '6 sessions this week', LayoutDashboard], [terms.People || 'Young People', 'Profiles, contacts and consents', Users], ['Volunteers', '2 cover gaps', HeartHandshake], ['Fundraising', 'Gift Aid ready to reclaim', Wallet]].map(([title, detail, Glyph]) => (
          <div key={title} style={{ display: 'flex', alignItems: 'center', gap: 11, background: 'var(--surface)', border: '1px solid #E5E9E6', borderRadius: 13, padding: '10px 12px' }}>
            <span style={{ width: 32, height: 32, borderRadius: 10, background: palette.tint, color: palette.ink, display: 'grid', placeItems: 'center', flexShrink: 0 }}><Glyph size={15} /></span>
            <span style={{ minWidth: 0 }}><strong style={{ display: 'block', fontSize: 11.5 }}>{title}</strong><span style={{ fontSize: 9.5, color: '#728178' }}>{detail}</span></span>
          </div>
        ))}
      </div>
      <MiniBottomBar draft={draft} active="more" />
    </div>}

    {surface === 'poster' && <div style={{ ...phoneBody, padding: 16, boxSizing: 'border-box' }}>
      <div style={{ background: 'var(--surface)', border: '1px solid #E5E9E6', borderRadius: 16, overflow: 'hidden' }}>
        <div style={{ background: brand.base, color: '#fff', padding: '18px 16px', textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 9 }}><BrandMark src={draft.logo_url} name={name} size={46} padding={draft.logo_padding} /></div>
          <strong style={{ fontFamily: font.display, fontSize: 17, overflowWrap: 'anywhere' }}>Join {name}</strong>
          {draft.slogan && <span style={{ display: 'block', fontSize: 10.5, color: 'rgba(255,255,255,.82)', marginTop: 4 }}>{draft.slogan}</span>}
        </div>
        <div style={{ padding: 16, textAlign: 'center' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginBottom: 15 }}>
            {[`A ${terms.person || 'young person'}`, 'A parent or carer', 'An adult participant (18+)'].map((label, i) => (
              <span key={label} style={{ fontSize: 9.5, fontWeight: 750, padding: '6px 10px', borderRadius: 999, background: i === 1 ? accent : '#EEF1EE', color: i === 1 ? readableInk(accent) : '#5C6B62' }}>{label}</span>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', padding: 12, border: '1px solid #E5E9E6', borderRadius: 13, width: 'fit-content', margin: '0 auto' }}>
            <SampleQr colour={darken(palette.solid, 0.25)} />
          </div>
          <strong style={{ display: 'block', fontSize: 13, marginTop: 13 }}>Scan to sign up</strong>
          <span style={{ fontSize: 10, color: '#728178' }}>Takes about two minutes on your phone · sample code</span>
        </div>
        <div style={{ background: accent, color: readableInk(accent), textAlign: 'center', fontSize: 10.5, fontWeight: 800, padding: '9px 12px' }}>{draft.slogan || name}</div>
      </div>
    </div>}

    {surface === 'login' && <div style={{ minHeight: mobile ? 450 : 398, padding: mobile ? '35px 24px' : '37px 45px', boxSizing: 'border-box', color: '#fff', textAlign: 'center', backgroundColor: '#090F21', backgroundImage: draft.login_background_url && draft.login_background_style !== 'tint' ? `linear-gradient(rgba(6,9,26,${draft.login_background_style === 'muted' ? '.86' : '.62'}),rgba(6,9,26,.85)), url(${JSON.stringify(draft.login_background_url)})` : `radial-gradient(ellipse at 15% 0%, ${withAlpha(primary, '55')}, transparent 70%)`, backgroundSize: 'cover', backgroundPosition: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><BrandMark src={draft.logo_url} name={name} size={58} padding={draft.logo_padding} /></div>
      <strong style={{ fontFamily: font.display, fontSize: 18, overflowWrap: 'anywhere' }}>{name}</strong>
      {draft.slogan && <div style={{ fontSize: 11, color: 'rgba(255,255,255,.72)', marginTop: 5 }}>{draft.slogan}</div>}
      <div style={{ textAlign: 'left', margin: '23px auto 0', maxWidth: 290, background: 'rgba(255,255,255,.045)', border: '1px solid rgba(255,255,255,.13)', borderRadius: radius + 4, padding: 20 }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 20 }}>Welcome back</div>
        {['Email address', 'Password'].map(label => <div key={label} style={{ marginBottom: 13 }}><div style={{ fontSize: 10, color: '#B6BECE', marginBottom: 7 }}>{label}</div><div style={{ height: 33, borderRadius: radius, border: '1px solid #FFFFFF24', background: '#FFFFFF09' }} /></div>)}
        <div style={{ ...button }}>Sign in <ArrowRight size={14} /></div>
      </div>
      <div style={{ fontSize: 9.5, color: 'rgba(255,255,255,.55)', marginTop: 18 }}>Powered by LaunchSession</div>
    </div>}

    {surface === 'email' && <div style={{ minHeight: mobile ? 450 : 398, padding: mobile ? 16 : 28, background: '#F0F2F1' }}>
      <div style={{ fontSize: 10, color: '#67746B', display: 'flex', gap: 8, alignItems: 'center', marginBottom: 17 }}><Mail size={13} /><span>From: <strong>{draft.email_sender_name || name}</strong></span></div>
      <div style={{ background: 'var(--surface)', borderRadius: 12, overflow: 'hidden', border: '1px solid #E0E5E1' }}>
        <div style={{ background: brand.base, padding: 24, textAlign: 'center' }}><div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}><BrandMark src={draft.email_logo_url || draft.logo_url} name={name} size={47} padding={draft.logo_padding} /></div><strong style={{ fontSize: 15, color: '#fff' }}>{name}</strong>{draft.slogan && <span style={{ display: 'block', fontSize: 10, color: 'rgba(255,255,255,.8)', marginTop: 4 }}>{draft.slogan}</span>}</div>
        <div style={{ padding: 26, textAlign: 'center', fontFamily: 'Arial, sans-serif' }}><h3 style={{ margin: '0 0 12px', fontSize: 19 }}>You're invited.</h3><p style={{ fontSize: 12, lineHeight: 1.7, color: '#69756D' }}>Welcome to the team. Your workspace is ready when you are.</p><div style={{ ...button, marginTop: 20 }}>Get started</div></div>
        <div style={{ padding: '15px 20px', borderTop: '1px solid #EEF1EF', textAlign: 'center', fontSize: 9, lineHeight: 1.6, color: '#738076' }}>{draft.email_footer_text || `${name} · Powered by LaunchSession`}</div>
      </div>
    </div>}

    {surface === 'icon' && <div style={{ minHeight: mobile ? 450 : 398, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 16, padding: 25, background: `radial-gradient(circle at 30% 20%,${withAlpha(primary, '35')},transparent 70%),#EEF1EB` }}><BrandMark src={draft.icon_url || draft.logo_url} name={name} size={90} padding={draft.logo_padding} /><strong style={{ fontSize: 13 }}>{name}</strong><span style={{ fontSize: 11, color: '#64746A', textAlign: 'center', maxWidth: 240, lineHeight: 1.7 }}>Your organisation, right on your team's home screen.</span><div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 26, padding: '10px 15px', borderRadius: 10, border: '1px solid #D6DFD7', background: 'var(--surface)', fontSize: 10 }}><BrandMark src={draft.icon_url || draft.logo_url} name={name} size={17} padding={draft.logo_padding} />{name}<span style={{ color: '#809087', marginLeft: 10 }}>×</span></div><span style={{ fontSize: 9, color: '#718077' }}>Browser tab preview</span></div>}
  </div>
}
