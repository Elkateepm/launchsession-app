import React from 'react'
import { withAlpha } from '../../lib/withAlpha'
import { toneOf, outOfTen } from './reviewRules'

// ─── a face for a score ──────────────────────────────────────────────

/** A face whose mouth turns from a frown (0) to a grin (1); a plain ring when unknown. */
export default function MoodFace({ score, size = 44, ring }) {
  const tone = toneOf(score)
  const color = tone?.color || 'var(--text3)'
  const curve = score == null ? 0 : (score - 0.5) * 2 // -1 frown … 1 smile
  const mouthY = 31 - curve * 1.5
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label={tone ? `${tone.label}, ${outOfTen(score)} out of 10` : 'No mood yet'} style={{ flexShrink: 0, display: 'block' }}>
      <circle cx="24" cy="24" r="22" fill={ring ? 'rgba(255,255,255,0.95)' : tone ? withAlpha(tone.color, '22') : 'var(--surface-hover)'} stroke={color} strokeWidth="2.5" />
      {score == null ? (
        <text x="24" y="30" textAnchor="middle" fontSize="18" fontWeight="900" fill={color}>?</text>
      ) : (
        <>
          <circle cx="17" cy="19" r="2.8" fill={color} />
          <circle cx="31" cy="19" r="2.8" fill={color} />
          <path d={`M14 ${mouthY} Q24 ${mouthY + curve * 9} 34 ${mouthY}`} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" />
        </>
      )}
    </svg>
  )
}

