import React from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { withAlpha } from '../../lib/withAlpha'
import { toneOf, outOfTen } from './reviewRules'

// ─── a face for a score ──────────────────────────────────────────────

/** A face whose mouth turns from a frown (0) to a grin (1); three dots while waiting for a score. */
export default function MoodFace({ score, size = 44, ring }) {
  const still = useReducedMotion()
  const tone = toneOf(score)
  const color = tone?.color || 'var(--org-ink, var(--text3))'
  const curve = score == null ? 0 : (score - 0.5) * 2 // -1 frown … 1 smile
  const mouthY = 31 - curve * 1.5
  return (
    <motion.svg initial={still ? false : { scale: 0.8, rotate: -8 }} animate={{ scale: 1, rotate: 0 }}
      transition={{ type: 'spring', stiffness: 320, damping: 15 }}
      whileHover={still || score == null || score < 0.55 ? undefined : { rotate: [0, -8, 6, 0], y: [0, -3, -1, 0], transition: { duration: 0.5 } }}
      width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={tone ? `${tone.label}, ${outOfTen(score)} out of 10` : 'No mood yet'} style={{ flexShrink: 0, display: 'block' }}>
      <circle cx="24" cy="24" r="22" fill={ring ? 'rgba(255,255,255,0.95)' : tone ? withAlpha(tone.color, '22') : 'var(--surface-hover)'} stroke={color} strokeWidth="2.5" />
      {score == null ? (
        [0, 1, 2].map(i => <motion.circle key={i} cx={15 + i * 9} cy="24" r="2.6" fill={color}
          animate={still ? undefined : { y: [0, -4, 0] }} transition={{ duration: 0.55, delay: 0.12 * i, repeat: 1 }} />)
      ) : (
        <>
          <motion.g animate={still ? undefined : { scaleY: [1, 0.12, 1] }} transition={{ delay: 0.7, duration: 0.2 }} style={{ transformOrigin: '24px 19px' }}>
            <circle cx="17" cy="19" r="2.8" fill={color} />
            <circle cx="31" cy="19" r="2.8" fill={color} />
          </motion.g>
          <path d={`M14 ${mouthY} Q24 ${mouthY + curve * 9} 34 ${mouthY}`} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
        </>
      )}
    </motion.svg>
  )
}

