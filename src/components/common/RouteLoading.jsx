import React from 'react'
import { useOrg } from '../../context/OrgContext'

export default function RouteLoading() {
  // Orbit keeps people company while a screen loads, but only inside the
  // organisation's own app (under OrgProvider) and only if it hasn't switched
  // him off. The public pages -- forms, donations, fees, sign-ups, the
  // volunteer portal, password reset -- render outside OrgProvider. They
  // belong to the organisation and are seen by the public, so they keep the
  // plain spinner.
  //
  // Plain <img>, no import of the Orbit component, so this fallback stays out
  // of the lazy chunks it is waiting for.
  const org = useOrg()?.org
  const orbit = !!org && org.show_orbit !== false
  if (!orbit) {
    return (
      <div role="status" aria-label="Loading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#0A0A1A' }}>
        <div style={{ width: 40, height: 40, border: '3px solid #1B9AAA', borderTop: '3px solid transparent', borderRadius: '50%', animation: 'ls-route-spin 0.8s linear infinite' }} />
        <style>{`@keyframes ls-route-spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    )
  }
  return (
    <div role="status" aria-label="Loading" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 14, height: '100vh', background: '#0A0A1A' }}>
      {/* Three dots circle Orbit while the screen loads: he is named for
          an orbit, so the wait may as well show one. Transform-only. */}
      <div style={{ position: 'relative', width: 104, height: 104, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <img src="/orbit/focused.webp" alt="" width="72" height="72" className="ls-route-orbit" style={{ width: 72, height: 72, objectFit: 'contain' }} />
        <span aria-hidden="true" className="ls-route-ring" style={{ position: 'absolute', inset: 0 }}>
          {[0, 120, 240].map((deg, i) => (
            <span key={deg} className="ls-route-dot" style={{
              position: 'absolute', left: '50%', top: '50%', width: 8, height: 8, marginLeft: -4, marginTop: -4,
              borderRadius: '50%', background: ['#8035D5', '#FF398D', '#FFB52D'][i],
              transform: `rotate(${deg}deg) translateY(-48px)`, animationDelay: `${i * 0.35}s`,
            }} />
          ))}
        </span>
      </div>
      <div style={{ width: 22, height: 22, border: '3px solid #8035D5', borderTop: '3px solid transparent', borderRadius: '50%', animation: 'ls-route-spin 0.8s linear infinite' }} />
      <style>{`@keyframes ls-route-spin { to { transform: rotate(360deg); } }
@keyframes ls-route-bob { 0%,100% { transform: translateY(0) rotate(-1.5deg) } 50% { transform: translateY(-5px) rotate(1.5deg) } }
@keyframes ls-route-dot-pulse { 0%,100% { opacity: .45 } 50% { opacity: 1 } }
.ls-route-orbit { animation: ls-route-bob 1.8s ease-in-out infinite }
.ls-route-ring { animation: ls-route-spin 2.6s linear infinite }
.ls-route-dot { animation: ls-route-dot-pulse 1.3s ease-in-out infinite }
@media (prefers-reduced-motion: reduce) { .ls-route-orbit, .ls-route-ring, .ls-route-dot { animation: none } }`}</style>
    </div>
  )
}
