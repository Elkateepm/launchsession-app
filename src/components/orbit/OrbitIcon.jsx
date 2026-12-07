import React, { useState } from 'react'
import { useOrg } from '../../context/OrgContext'
import { orbitShown } from './Orbit'
import { orbitIconSrc } from './orbitIcons'

// One Orbit icon, sized for UI spots (chips, empty states, headers) where
// the full Orbit artwork would be too much. Same contract as Orbit: when an
// organisation has turned Orbit off, when the icon name is unknown, or when
// the image fails to load, the fallback renders instead — usually the glyph
// the spot showed before, so Orbit-off organisations keep today's look.
// Decorative by default (aria-hidden, empty alt): the text beside it always
// carries the meaning. Pass label only when the icon itself is the content.

const keyframes = `
@keyframes lsOrbitIconFloat{0%,100%{transform:translateY(0) rotate(-1.4deg)}50%{transform:translateY(-3px) rotate(1.4deg)}}
.ls-orbit-icon-float{animation:lsOrbitIconFloat 3.4s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.ls-orbit-icon-float{animation:none!important}}
`

export default function OrbitIcon({ name, size = 24, float = false, fallback = null, label = '', style }) {
  const orgCtx = useOrg()
  const [failed, setFailed] = useState(false)
  const src = orbitIconSrc(name)
  if (!orbitShown(orgCtx?.org) || !src || failed) return fallback
  const decorative = !label
  return (
    <>
      {float && <style>{keyframes}</style>}
      <img
        data-orbit-icon={name}
        className={float ? 'ls-orbit-icon-float' : undefined}
        src={src}
        alt={decorative ? '' : label}
        aria-hidden={decorative || undefined}
        role={decorative ? undefined : 'img'}
        width={size}
        height={size}
        onError={() => setFailed(true)}
        style={{ display: 'inline-block', width: size, height: size, objectFit: 'contain', flexShrink: 0, ...style }}
      />
    </>
  )
}
