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
      <img src="/orbit/focused.webp" alt="" width="72" height="72" className="ls-route-orbit" style={{ width: 72, height: 72, objectFit: 'contain' }} />
      <div style={{ width: 22, height: 22, border: '3px solid #8035D5', borderTop: '3px solid transparent', borderRadius: '50%', animation: 'ls-route-spin 0.8s linear infinite' }} />
      <style>{`@keyframes ls-route-spin { to { transform: rotate(360deg); } }
@keyframes ls-route-bob { 0%,100% { transform: translateY(0) rotate(-1.5deg) } 50% { transform: translateY(-5px) rotate(1.5deg) } }
.ls-route-orbit { animation: ls-route-bob 1.8s ease-in-out infinite }
@media (prefers-reduced-motion: reduce) { .ls-route-orbit { animation: none } }`}</style>
    </div>
  )
}
