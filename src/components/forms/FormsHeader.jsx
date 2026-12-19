import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { orgBrand, heroButtons } from '../shared/OrgPageHero'
import OrbitIcon from '../orbit/OrbitIcon'
import Icon from '../../lib/icons'
import { BTN } from './FormsLibrary'
import { londonDate } from '../../lib/sessionPhase'
import { statusCounts } from './formsRules'

const stars = [[11, 29, 4], [21, 77, 2], [48, 20, 3], [61, 72, 6], [87, 21, 2], [94, 62, 4]]

function Sky({ still, mobile }) {
  return (
    <div aria-hidden="true" style={{ pointerEvents: 'none', position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: 'inherit' }}>
      <svg width={mobile ? '68%' : '52%'} height="100%" viewBox="0 0 460 116" preserveAspectRatio="xMidYMid slice"
        style={{ position: 'absolute', left: mobile ? '42%' : '25%', top: 0 }} fill="none">
        <path d="M-18 87C95 50 170 162 337 90S442 -14 502 -8" stroke="#fff" strokeWidth="1.5" opacity=".18" strokeDasharray="4 7" strokeLinecap="round" />
        {stars.map(([x, y, r], i) => (
          <g key={x} transform={`translate(${x * 4.6} ${y * 1.16}) scale(${r / 5})`}>
            <motion.path d="M0 -6 Q.6 -.6 6 0 Q.6 .6 0 6 Q-.6 .6 -6 0 Q-.6 -.6 0 -6" fill={i % 2 ? '#fff' : '#FFDC86'}
              initial={false} animate={still ? { opacity: 0.75 } : { opacity: [0.55, 1, 0.55], scale: [0.86, 1.22, 0.86] }}
              transition={{ duration: 2.1, delay: i * 0.28, repeat: 1 }} />
          </g>
        ))}
      </svg>
    </div>
  )
}

export default function FormsHeader({ org, section, library, unreadCount, reviews, loading, mobile, terms, onHelp, onReport, onBack, children }) {
  const brand = orgBrand(org)
  const still = useReducedMotion()
  const template = section === 'templates'
  const inbox = section === 'replies'
  const feedback = section === 'reviews'
  const counts = statusCounts(library, londonDate())
  const summary = template ? 'Pick a starting point'
    : inbox ? (unreadCount ? `${unreadCount} unread` : 'All caught up')
      : feedback ? `${reviews.length} finished ${reviews.length === 1 ? terms.session : terms.sessions}`
        : [`${counts.active} live`, counts.draft && `${counts.draft} draft${counts.draft === 1 ? '' : 's'}`, counts.closed && `${counts.closed} closed`, counts.archived && `${counts.archived} archived`].filter(Boolean).join(' · ')
  const buttons = heroButtons(brand, { ...BTN, padding: mobile ? '0 6px' : '0 16px', minHeight: 46 })
  return (
    <div style={{ position: 'relative', display: 'flex', flexWrap: 'wrap', gap: mobile ? 12 : 18, alignItems: 'center', borderRadius: mobile ? 19 : 23,
      padding: mobile ? 14 : '18px 22px', marginBottom: 10, color: '#fff', background: `radial-gradient(ellipse at 12% 120%, #ffffff20, transparent 50%), ${brand.hero}`,
      boxShadow: '0 10px 22px -18px var(--org-solid)' }}>
      <Sky still={still || inbox} mobile={mobile} />
      <div style={{ position: 'relative', flex: '1 1 auto', display: 'flex', alignItems: 'center', minWidth: 0, gap: mobile ? 10 : 16 }}>
        {!inbox && <OrbitIcon key={section} name={feedback ? 'love' : template ? 'idea' : 'checklist'} size={mobile ? 58 : 76} float={!still}
          style={{ filter: 'drop-shadow(0 5px 7px #14093844)' }} />}
        <div>
          <h1 style={{ margin: 0, color: '#fff', fontSize: mobile ? 24 : 30, fontWeight: 850, letterSpacing: -0.7 }}>{template ? 'Templates' : 'Forms'}</h1>
          <div style={{ fontSize: 13, lineHeight: 1.5, minHeight: 20, marginTop: 2, color: '#ffffffe0', fontWeight: 600 }}>{!loading && summary}</div>
        </div>
        <button type="button" aria-label="How Forms works" title="How Forms works" onClick={onHelp}
          style={{ ...buttons.shortcut, width: 44, padding: 0, marginLeft: mobile ? 'auto' : 0 }}><Icon name="help" size={19} /></button>
      </div>
      {template ? <button type="button" onClick={onBack} style={{ ...buttons.quiet, position: 'relative' }}><Icon name="←" /> Your forms</button> : (
        <div style={{ display: 'flex', position: 'relative', gap: 8, flexWrap: 'wrap', width: mobile ? '100%' : undefined }}>
          <motion.button whileTap={still ? undefined : { scale: 0.97 }} type="button" onClick={onReport}
            style={{ ...buttons.quiet, flex: '1 1 auto', whiteSpace: 'normal', overflowWrap: 'anywhere' }}><Icon name="insights" size={17} /> {terms.Session} report</motion.button>
          {children && children(buttons.main)}
        </div>
      )}
    </div>
  )
}
