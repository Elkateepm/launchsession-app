import React, { useState } from 'react'
import { motion } from 'framer-motion'

// The centre "Launch" button: the raised disc the app already ships, but
// carrying the organisation's own logo in the organisation's colour
// instead of a generic purple plus that belonged to nobody. "Launch" sits
// beneath the disc, on the same baseline as the other tab labels, so the
// bar reads as five tabs rather than four tabs and a widget.
//
// An organisation with no logo uploaded gets a clean slate disc with a
// plus — never a broken image, never LaunchSession purple. The whole
// centre slot is the tap target, not just the disc.
export default function LaunchActionButton({ open, onClick, reducedMotion, logoUrl = null, logoPadding = 6 }) {
  const logoInset = Math.min(40, Math.max(0, Number(logoPadding) || 0))
  const [pressed, setPressed] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const showLogo = !!logoUrl && !logoFailed

  return (
    <button
      onClick={onClick}
      aria-label={open ? 'Close quick actions' : 'Open quick actions'}
      aria-expanded={open}
      aria-haspopup="menu"
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      style={{
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end',
        gap: 2, flexShrink: 0, minWidth: 0, minHeight: 44, height: '100%',
        background: 'transparent', border: 'none', padding: '0 2px 6px',
        cursor: 'pointer', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation',
      }}
    >
      <motion.span
        aria-hidden="true"
        animate={reducedMotion ? undefined : { scale: pressed ? 0.94 : 1 }}
        transition={{ type: 'spring', stiffness: 520, damping: 26 }}
        style={{
          // Raised clear of the bar's top edge, ringed in the bar colour so
          // it reads as part of the bar rather than pasted over it. 58px
          // disc: big enough to be the obvious tap target Moe asked for,
          // still inside its slot on a 320px phone (62px columns), so it
          // never crowds Sessions or Registers. The label beneath anchors
          // the column, so growing the disc only raises it further clear
          // of the bar — the label baseline does not move.
          marginTop: -20,
          width: 58, height: 58, borderRadius: '50%', flexShrink: 0,
          background: showLogo ? 'var(--org-solid, #33475c)' : '#33475c',
          border: '4px solid var(--org-sidebar, #0a1e2e)',
          boxShadow: '0 6px 18px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.18)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          overflow: 'hidden', boxSizing: 'border-box',
          filter: pressed ? 'brightness(0.92)' : 'none',
        }}
      >
        {showLogo ? (
          <span style={{
            width: 44, height: 44, borderRadius: '50%', background: '#fff',
            display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
            boxSizing: 'border-box', padding: `${logoInset}%`,
          }}>
            <img
              src={logoUrl}
              alt=""
              onError={() => setLogoFailed(true)}
              style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
            />
          </span>
        ) : (
          <svg width="44%" height="44%" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 5v14M5 12h14" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        )}
      </motion.span>
      <span style={{
        fontSize: 10.5, fontWeight: 800, lineHeight: 1.1, whiteSpace: 'nowrap',
        color: open ? '#fff' : 'rgba(255,255,255,0.85)',
      }}>
        Launch
      </span>
    </button>
  )
}
