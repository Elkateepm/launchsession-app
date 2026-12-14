import React, { useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { darken, lighten } from '../../lib/brandColors'

// Keep the desk in the organisation's colours. Motion settles after arrival so
// there's nothing looping next to the task list while someone is working.
export default function OfficeIllustration({ brand, today }) {
  const still = useReducedMotion()
  const id = useId()
  const paint = key => `url(#${id}-${key})`
  const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', month: 'short' })
    .format(new Date(`${today}T12:00:00Z`)).toUpperCase()
  const arrive = (delay, y) => ({
    initial: still ? false : { opacity: 0, y },
    animate: { opacity: 1, y: 0 },
    transition: { delay: still ? 0 : delay, duration: still ? 0 : .55, ease: [.18, .9, .28, 1.12] },
  })

  return (
    <svg viewBox="0 0 520 200" width="100%" height="100%" aria-hidden="true" focusable="false" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`${id}-paper`} x2=".35" y2="1">
          <stop stopColor="#fff" /><stop offset="1" stopColor={lighten(brand.secondary, .79)} />
        </linearGradient>
        <linearGradient id={`${id}-folder`} x2=".25" y2="1">
          <stop stopColor="#ffe39a" /><stop offset=".5" stopColor="#ffc34d" /><stop offset="1" stopColor="#f59b28" />
        </linearGradient>
        <linearGradient id={`${id}-mail`} x2=".3" y2="1">
          <stop stopColor={lighten(brand.secondary, .62)} /><stop offset="1" stopColor={brand.secondaryInk} />
        </linearGradient>
        <linearGradient id={`${id}-tick`} x2=".6" y2="1">
          <stop stopColor="#75f2cc" /><stop offset="1" stopColor="#10ab8d" />
        </linearGradient>
        <radialGradient id={`${id}-shadow`}>
          <stop stopColor="#000" stopOpacity=".35" /><stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="302" cy="178" rx="192" ry="18" fill={paint('shadow')} />
      <path d="M-70 122Q33 176 53 109C67 62 16 67 28 107S107 122 147 57M377 44C475 0 505 166 595 40"
        fill="none" stroke="#ffffff80" strokeWidth="1.6" strokeDasharray="4 7" strokeLinecap="round" />
      <g fill="#fff" opacity=".8">
        <path d="M205 26q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9M469 115q1 9 9 10-8 1-9 10-1-9-9-10 8-1 9-10" />
        <circle cx="84" cy="45" r="2.5" /><circle cx="490" cy="74" r="2" /><circle cx="361" cy="24" r="2" />
      </g>

      <motion.g {...arrive(.18, 15)}>
        <g transform="rotate(9 395 100)">
          <rect x="346" y="56" width="98" height="100" rx="14" fill={darken(brand.primary, .62)} opacity=".6" />
          <rect x="348" y="50" width="98" height="100" rx="14" fill={paint('paper')} />
          <path d="M348 77V63q0-13 14-13h70q14 0 14 13v14z" fill="#ff786b" />
          {[369, 397, 425].map(x => <g key={x}>
            <circle cx={x} cy="61" r="5.5" fill="#ad4745" />
            <path d={`M${x} 60V45`} stroke="#f1f5fd" strokeWidth="6" strokeLinecap="round" />
          </g>)}
          <g fill="#192b48" textAnchor="middle" fontFamily="var(--font)" fontWeight="800">
            <text x="398" y="94" fontSize="11" letterSpacing="1.2">{month}</text>
            <text x="397" y="134" fontSize="42">{Number(today.slice(-2))}</text>
          </g>
        </g>
      </motion.g>

      <motion.g {...arrive(0, 20)}>
        <g transform="rotate(-5 271 114)">
          <path d="M184 161V66q0-11 11-11h47l14 14h87q13 0 13 13v79q0 13-13 13H197q-13 0-13-13" fill="#e78c22" />
          <g transform="rotate(10 283 104)">
            <rect x="224" y="29" width="122" height="115" rx="10" fill={lighten(brand.secondary, .58)} />
          </g>
          <motion.g {...arrive(.15, 26)}>
            <rect x="217" y="21" width="118" height="124" rx="10" fill={paint('paper')} />
            <rect x="231" y="35" width="46" height="6" rx="3" fill={darken(brand.secondaryInk, .32)} />
            {[56, 76].map((y, i) => <g key={y}>
              <rect x="231" y={y - 6} width="13" height="13" rx="4" fill="#18b599" />
              <motion.path d={`M234 ${y}l2.5 3 4.5-5`} stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none"
                initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: still ? 0 : .6 + i * .22, duration: still ? 0 : .24 }} />
              <rect x="251" y={y - 2} width={i ? 50 : 66} height="5" rx="2.5" fill={lighten(brand.primary, .56)} />
            </g>)}
          </motion.g>
          <path d="M187 164l10-52q2-10 13-10h52l16-12h82q12 0 10 13l-11 59q-2 12-16 12H197q-12 0-10-10" fill={paint('folder')} stroke="#ffdd87" strokeWidth="2" />
          <path d="M208 118h39m-41 10h25" stroke="#fff" strokeOpacity=".75" strokeWidth="4" strokeLinecap="round" />
        </g>
      </motion.g>

      <motion.g {...arrive(.31, 13)}>
        <g transform="rotate(-14 173 139)">
          <rect x="126" y="110" width="96" height="64" rx="10" fill={paint('mail')} />
          <path d="M128 170l41-33q5-4 10 0l41 33q-2 4-9 4h-75q-6 0-8-4" fill="#fff" opacity=".3" />
          <path d="M128 116q1-6 9-6h74q8 0 9 6l-40 31q-6 5-12 0z" fill={paint('paper')} />
        </g>
      </motion.g>
      <motion.g {...arrive(.84, -12)}>
        <circle cx="349" cy="151" r="29" fill="#112846" opacity=".2" />
        <circle cx="350" cy="147" r="28" fill={paint('tick')} stroke="#abf6e1" strokeWidth="2" />
        <motion.path d="m337 147 9 9 17-19" fill="none" stroke="white" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"
          initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: still ? 0 : 1.05, duration: still ? 0 : .32 }} />
      </motion.g>
      <motion.g initial={still ? false : { x: -102, y: 50, opacity: 0 }} animate={{ x: 0, y: 0, opacity: 1 }}
        transition={{ delay: still ? 0 : .22, duration: still ? 0 : .95, ease: [.18, .7, .26, 1] }}>
        <path d="m116 49 64-23-24 52-12-20z" fill={paint('paper')} />
        <path d="m144 58 36-32-42 28 2 16z" fill={brand.secondaryInk} />
        <path d="m140 70 10-3-6-9z" fill={lighten(brand.secondary, .55)} />
      </motion.g>
    </svg>
  )
}
