import React, { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import Icon from '../../lib/icons'
import { withAlpha } from '../../lib/withAlpha'
import { OrgLogo, orgBrand } from '../shared/OrgPageHero'
import { useNow } from '../../hooks/useNow'
import { formatDuration, formatHours, summariseHours } from '../../lib/volunteerHours'
import { LEVELS, levelFor, weeklyBuckets, weekStreak, bestStreak, favouriteDay, longestStint, comparisons } from '../../lib/hourTracker'
import { activityTheme } from './vp_shared'

// The volunteer's hour tracker.
//
// Every number on this screen comes from the LaunchSession register: time
// runs from when the session lead signs the volunteer in to when they sign
// them out (lib/volunteerHours.js). Nothing is typed in by the volunteer,
// which is what makes the total worth putting on a CV, a DofE record or a
// reference, and what lets the fun parts (levels, streaks, confetti) be fun
// without being gameable.
//
// Dressed in the organisation's colours: the counter sits on its hero, the
// bars and badges use its ink, and secondary/accent appear only as crisp
// details so a pale secondary never muddies the banner.

const fmtDay = d => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' })
const fmtTime = d => new Date(d).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: 'numeric', minute: '2-digit' })
const fmtMonth = day => new Date(`${day.slice(0, 7)}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
const fmtWeek = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

const CARD = { background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18 }
const SECTION_TITLE = { margin: 0, fontSize: 13, fontWeight: 900, letterSpacing: 0.6, textTransform: 'uppercase', color: 'var(--text3)' }

// Counts up from zero the first time the tracker opens, then follows the value
// directly so a live total ticks rather than re-animating every second.
function useCountUpOnce(value, reduceMotion, duration = 900) {
  const [shown, setShown] = useState(reduceMotion ? value : 0)
  const done = useRef(!!reduceMotion)
  useEffect(() => {
    // A hidden tab never runs animation frames, so it would stay part-way.
    if (done.current || document.visibilityState === 'hidden') { done.current = true; setShown(value); return undefined }
    let raf
    const start = performance.now()
    const tick = t => {
      const p = Math.min(1, (t - start) / duration)
      setShown(value * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
      else done.current = true
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return shown
}

function ProgressRing({ progress, size = 150, stroke = 12, reduceMotion, children }) {
  const r = (size - stroke) / 2
  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#ffffff2e" strokeWidth={stroke} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#fff" strokeWidth={stroke} strokeLinecap="round"
          initial={{ pathLength: reduceMotion ? progress : 0 }} animate={{ pathLength: Math.max(0.001, progress) }}
          transition={{ duration: reduceMotion ? 0 : 1.1, ease: 'easeOut' }} />
      </svg>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
        {children}
      </div>
    </div>
  )
}

// A short burst of the organisation's colours when a new level is reached.
function Confetti({ colours }) {
  const pieces = useMemo(() => Array.from({ length: 34 }, (_, i) => ({
    id: i,
    x: (Math.random() - 0.5) * 340,
    y: 160 + Math.random() * 180,
    rotate: (Math.random() - 0.5) * 720,
    delay: Math.random() * 0.25,
    size: 6 + Math.random() * 6,
    round: Math.random() > 0.6,
    colour: colours[i % colours.length],
  })), []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 3 }}>
      {pieces.map(p => (
        <motion.span key={p.id}
          initial={{ x: 0, y: -10, opacity: 1, rotate: 0 }}
          animate={{ x: p.x, y: p.y, opacity: 0, rotate: p.rotate }}
          transition={{ duration: 1.8, delay: p.delay, ease: [0.2, 0.7, 0.4, 1] }}
          style={{ position: 'absolute', left: '50%', top: 24, width: p.size, height: p.round ? p.size : p.size * 0.45, borderRadius: p.round ? 99 : 2, background: p.colour }} />
      ))}
    </div>
  )
}

export default function VPHours({ org, profile, teamRows = [], sessionsById = {}, onNavigate, wide = false }) {
  const brand = orgBrand(org)
  const reduceMotion = useReducedMotion()
  const live = teamRows.some(row => row.signed_in_at && !row.signed_out_at)
  const now = useNow(live, 1000)
  const summary = useMemo(() => summariseHours(teamRows, sessionsById, now), [teamRows, sessionsById, now])
  const level = levelFor(summary.totalMinutes)
  const weeks = useMemo(() => weeklyBuckets(summary.entries, now), [summary.entries, now])
  const streak = weekStreak(summary.entries, now)
  const best = bestStreak(summary.entries)
  const favourite = favouriteDay(summary.entries)
  const longest = longestStint(summary.entries)
  const pictures = comparisons(summary.totalMinutes)
  const shownMinutes = useCountUpOnce(summary.totalMinutes, reduceMotion)
  const [copied, setCopied] = useState('')

  // Celebrate a level the volunteer has not seen on this device yet.
  const storeKey = `ls-vp-level:${org?.id || ''}:${profile?.id || ''}`
  const [celebrate, setCelebrate] = useState(null)
  useEffect(() => {
    if (!summary.entries.length) return undefined
    let seen = -1
    try { seen = Number(window.localStorage.getItem(storeKey) ?? -1) } catch (e) { /* private mode */ }
    try { window.localStorage.setItem(storeKey, String(level.index)) } catch (e) { /* private mode */ }
    if (level.index > 0 && level.index > seen) {
      setCelebrate(level.level)
      const timer = setTimeout(() => setCelebrate(null), 4200)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [level.index, storeKey, summary.entries.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const months = useMemo(() => {
    const groups = []
    summary.entries.forEach(entry => {
      const key = entry.day.slice(0, 7)
      if (!groups.length || groups[groups.length - 1].key !== key) groups.push({ key, label: fmtMonth(entry.day), minutes: 0, entries: [] })
      const group = groups[groups.length - 1]
      group.entries.push(entry)
      group.minutes += entry.minutes
    })
    return groups
  }, [summary.entries])

  const name = profile?.full_name || 'I'
  const first = summary.entries.length ? summary.entries[summary.entries.length - 1].day : null
  const statement = `${name} has volunteered ${formatHours(summary.totalMinutes)} hours with ${org?.name || 'us'} across ${summary.sessionCount} session${summary.sessionCount === 1 ? '' : 's'}${first ? ` since ${fmtMonth(first)}` : ''}, as recorded on the session registers.`
  const copy = async () => {
    try { await navigator.clipboard.writeText(statement); setCopied('Copied. Paste it into a CV, a DofE record or an email.') }
    catch (e) { setCopied(statement) }
  }
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: `My volunteering with ${org?.name || 'us'}`, text: statement }); return }
      catch (e) { if (e?.name === 'AbortError') return }
    }
    copy()
  }

  const maxWeek = Math.max(60, ...weeks.map(w => w.minutes))
  const liveSeconds = summary.live ? Math.floor((now - new Date(summary.live.row.signed_in_at)) / 1000) % 60 : 0
  const hoursShown = formatHours(shownMinutes)

  return (
    <div style={{ padding: '18px 16px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: 'var(--text)', letterSpacing: -0.4, fontFamily: 'var(--font-display, inherit)' }}>Your hours</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.5 }}>Counted from the register at every session you help with.</p>
      </header>

      {/* The tracker */}
      <section aria-label="Hours volunteered" style={{ position: 'relative', overflow: 'hidden', borderRadius: 24, background: brand.hero, color: '#fff', padding: '20px 18px 18px', boxShadow: `0 22px 44px -26px ${withAlpha(brand.primary, 'CC')}` }}>
        <div aria-hidden="true" style={{ position: 'absolute', width: 280, height: 280, right: -120, top: -150, borderRadius: '50%', border: `2px solid ${withAlpha(brand.secondary, '99')}` }} />
        <div aria-hidden="true" style={{ position: 'absolute', width: 210, height: 210, left: -130, bottom: -150, borderRadius: '50%', border: `2px solid ${withAlpha(brand.accent, '99')}` }} />
        <AnimatePresence>{celebrate && !reduceMotion && <Confetti key="confetti" colours={['#fff', brand.secondary, brand.accent, brand.primary]} />}</AnimatePresence>

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 16 }}>
          <ProgressRing progress={level.progress} reduceMotion={reduceMotion}>
            <span style={{ fontSize: hoursShown.length > 4 ? 32 : 40, lineHeight: 1, fontWeight: 900, letterSpacing: -1.5, fontVariantNumeric: 'tabular-nums' }}>{hoursShown}</span>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#ffffffd9', marginTop: 4, letterSpacing: 0.6, textTransform: 'uppercase' }}>{formatHours(summary.totalMinutes) === '1' ? 'hour' : 'hours'}</span>
          </ProgressRing>

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: 1.1, textTransform: 'uppercase', color: '#ffffffcc' }}>Your level</div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 6, background: '#fff', color: brand.ink, borderRadius: 99, padding: '6px 12px 6px 9px', fontSize: 15, fontWeight: 900, boxShadow: '0 6px 16px #00000026', maxWidth: '100%' }}>
              <Icon name={level.level.icon} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{level.level.name}</span>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.45, color: '#ffffffe6', marginTop: 8 }}>
              {level.next
                ? <><strong>{formatDuration(level.toGoMinutes)}</strong> to {level.next.name} <Icon name={level.next.icon} /></>
                : 'Every level reached. Thank you!'}
            </div>
            {streak > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, fontSize: 12.5, fontWeight: 800, background: '#ffffff1f', border: '1px solid #ffffff38', borderRadius: 99, padding: '4px 10px' }}>
                <motion.span aria-hidden="true" animate={reduceMotion ? undefined : { scale: [1, 1.18, 1] }} transition={{ duration: 1.4, repeat: Infinity }} style={{ display: 'inline-flex', color: '#FDBA74' }}><Icon name="🔥" /></motion.span>
                {streak} week{streak === 1 ? '' : 's'} in a row
              </div>
            )}
          </div>
        </div>

        <AnimatePresence>
          {celebrate && (
            <motion.div aria-live="polite" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
              style={{ position: 'relative', marginTop: 14, background: '#fff', color: brand.ink, borderRadius: 14, padding: '10px 12px', fontSize: 13.5, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Icon name="🎉" /> New level: {celebrate.name}! {celebrate.line}
            </motion.div>
          )}
        </AnimatePresence>

        {summary.live && (
          <div role="status" style={{ position: 'relative', marginTop: 14, display: 'flex', alignItems: 'center', gap: 10, background: '#ffffff1f', border: '1px solid #ffffff38', borderRadius: 14, padding: '10px 12px' }}>
            <motion.span aria-hidden="true" animate={reduceMotion ? undefined : { opacity: [1, 0.3, 1], scale: [1, 1.25, 1] }} transition={{ duration: 1.6, repeat: Infinity }}
              style={{ width: 10, height: 10, borderRadius: 99, background: '#4ADE80', flexShrink: 0, boxShadow: '0 0 0 4px #4ADE8033' }} />
            <span style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 1.4 }}>
              Signed in at <strong>{summary.live.session?.title || 'a session'}</strong> since {fmtTime(summary.live.row.signed_in_at)}
            </span>
            <span style={{ fontSize: 16, fontWeight: 900, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
              {formatDuration(summary.live.minutes)}<span aria-hidden="true" style={{ fontSize: 11, opacity: 0.75, marginLeft: 3 }}>{String(liveSeconds).padStart(2, '0')}s</span>
            </span>
          </div>
        )}
      </section>

      {/* Quick numbers: one row of four when there is room */}
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${wide ? 4 : 2}, minmax(0, 1fr))`, gap: 8 }}>
        {[
          ['📅', 'This month', `${formatHours(summary.monthMinutes)}h`],
          ['📈', 'This year', `${formatHours(summary.yearMinutes)}h`],
          ['✅', 'Sessions', summary.sessionCount],
          ['🔥', 'Best streak', best ? `${best} wk${best === 1 ? '' : 's'}` : '–'],
        ].map(([icon, label, value]) => (
          <div key={label} style={{ ...CARD, borderRadius: 16, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 11, background: 'var(--org-a10, #1B9AAA1a)', color: 'var(--org-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name={icon} /></span>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 19, fontWeight: 900, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{value}</span>
              <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text3)', marginTop: 2 }}>{label}</span>
            </span>
          </div>
        ))}
      </div>

      {/* Twelve-week strip */}
      <section aria-labelledby="vp-weeks" style={{ ...CARD, padding: '14px 14px 12px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
          <h2 id="vp-weeks" style={{ margin: 0, fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Last 12 weeks</h2>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text3)' }}>{formatDuration(weeks.reduce((t, w) => t + w.minutes, 0))} in all</span>
        </div>
        <div role="img" aria-label={`Hours per week for the last 12 weeks. ${weeks.filter(w => w.minutes > 0).length} active weeks.`}
          style={{ display: 'grid', gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`, alignItems: 'end', gap: 5, height: 86, marginTop: 14 }}>
          {weeks.map((w, i) => {
            const current = i === weeks.length - 1
            const pct = w.minutes ? Math.max(12, (w.minutes / maxWeek) * 100) : 6
            return (
              <motion.div key={w.start} title={`Week of ${fmtWeek(w.start)}: ${w.minutes ? formatDuration(w.minutes) : 'no sessions'}`}
                initial={{ height: reduceMotion ? `${pct}%` : '6%' }} animate={{ height: `${pct}%` }} transition={{ duration: reduceMotion ? 0 : 0.6, delay: reduceMotion ? 0 : i * 0.035, ease: 'easeOut' }}
                style={{ borderRadius: 7, background: !w.minutes ? 'var(--org-a10, #1B9AAA1a)' : current ? 'var(--org-solid, #1B9AAA)' : 'var(--org-primary, #1B9AAA)', boxShadow: current && w.minutes ? '0 0 0 2px var(--surface), 0 0 0 4px var(--org-a35, #1B9AAA59)' : 'none' }} />
            )
          })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 11.5, fontWeight: 700, color: 'var(--text-faint)' }}>
          <span>{fmtWeek(weeks[0].start)}</span><span>This week</span>
        </div>
      </section>

      {/* Level journey */}
      <section aria-labelledby="vp-levels" style={{ ...CARD, padding: '14px 0 14px' }}>
        <h2 id="vp-levels" style={{ margin: '0 14px', fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Your journey</h2>
        <p style={{ margin: '3px 14px 0', fontSize: 13, color: 'var(--text3)', lineHeight: 1.45 }}>{level.level.line}</p>
        <ol className="ls-scroll" style={{ listStyle: 'none', margin: '14px 0 0', padding: '4px 14px 6px', display: 'flex', gap: 0, overflowX: 'auto' }}>
          {LEVELS.map((l, i) => {
            const done = i < level.index
            const current = i === level.index
            return (
              <li key={l.name} aria-current={current ? 'step' : undefined} style={{ display: 'flex', alignItems: 'flex-start', flexShrink: 0 }}>
                <div style={{ width: 74, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                  <motion.span aria-hidden="true"
                    animate={current && !reduceMotion ? { boxShadow: [`0 0 0 0px ${withAlpha(brand.ink, '55')}`, `0 0 0 8px ${withAlpha(brand.ink, '00')}`] } : undefined}
                    transition={{ duration: 1.8, repeat: Infinity }}
                    style={{ width: 46, height: 46, borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20,
                      background: done ? 'var(--org-solid, #1B9AAA)' : current ? 'var(--surface)' : 'var(--surface2)',
                      color: done ? 'var(--org-on-solid, #fff)' : current ? 'var(--org-ink)' : 'var(--text-faint)',
                      border: current ? '2.5px solid var(--org-ink)' : `1.5px solid ${done ? 'transparent' : 'var(--border)'}` }}>
                    <Icon name={done ? '✓' : l.icon} />
                  </motion.span>
                  <span style={{ fontSize: 12, fontWeight: 800, color: done || current ? 'var(--text)' : 'var(--text3)', marginTop: 6, lineHeight: 1.2 }}>{l.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-faint)', marginTop: 1 }}>{l.at}h</span>
                </div>
                {i < LEVELS.length - 1 && <span aria-hidden="true" style={{ width: 18, height: 3, borderRadius: 3, marginTop: 22, background: done ? 'var(--org-solid, #1B9AAA)' : 'var(--border)' }} />}
              </li>
            )
          })}
        </ol>
      </section>

      {/* Fun facts */}
      {(pictures.length > 0 || favourite || longest) && (
        <section aria-labelledby="vp-facts" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 id="vp-facts" style={SECTION_TITLE}>Your time, pictured</h2>
          <div style={{ display: 'grid', gap: 8 }}>
            {pictures.map(p => (
              <div key={p.label} style={{ ...CARD, borderRadius: 14, padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                <span aria-hidden="true" style={{ color: 'var(--org-ink)', fontSize: 18, display: 'inline-flex' }}><Icon name={p.icon} /></span>
                <span style={{ fontSize: 14, color: 'var(--text2)' }}>That is about <strong style={{ color: 'var(--text)' }}>{p.count} {p.label}</strong></span>
              </div>
            ))}
            {longest && longest.minutes > 0 && (
              <div style={{ ...CARD, borderRadius: 14, padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                <span aria-hidden="true" style={{ color: 'var(--org-ink)', fontSize: 18, display: 'inline-flex' }}><Icon name="🏆" /></span>
                <span style={{ fontSize: 14, color: 'var(--text2)' }}>Longest stint: <strong style={{ color: 'var(--text)' }}>{`${formatDuration(longest.minutes)} at ${longest.session?.title || 'a session'}`}</strong></span>
              </div>
            )}
            {favourite && (
              <div style={{ ...CARD, borderRadius: 14, padding: '11px 14px', display: 'flex', alignItems: 'center', gap: 12 }}>
                <span aria-hidden="true" style={{ color: 'var(--org-ink)', fontSize: 18, display: 'inline-flex' }}><Icon name="🗓️" /></span>
                <span style={{ fontSize: 14, color: 'var(--text2)' }}>Your favourite day to help: <strong style={{ color: 'var(--text)' }}>{favourite}</strong></span>
              </div>
            )}
          </div>
        </section>
      )}

      {/* History */}
      <section aria-labelledby="vp-history" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 id="vp-history" style={SECTION_TITLE}>Your sessions</h2>
        {months.length === 0 ? (
          <div style={{ ...CARD, padding: '24px 18px', textAlign: 'center' }}>
            <div aria-hidden="true" style={{ width: 54, height: 54, margin: '0 auto 10px', borderRadius: 18, background: 'var(--org-a10, #1B9AAA1a)', color: 'var(--org-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24 }}><Icon name="⏱️" /></div>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>No hours yet</div>
            <p style={{ margin: '6px auto 0', maxWidth: 300, fontSize: 13.5, color: 'var(--text3)', lineHeight: 1.5 }}>
              When your session lead signs you in on the register, your time starts counting here, and your first level is ten hours away.
            </p>
            <button onClick={() => onNavigate?.('sessions')} style={{ marginTop: 14, minHeight: 44, padding: '0 18px', borderRadius: 12, border: 'none', background: 'var(--org-primary, #1B9AAA)', color: 'var(--org-on-primary, #fff)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Find a session</button>
          </div>
        ) : months.map(month => (
          <div key={month.key} style={{ ...CARD, borderRadius: 16, overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 14px', background: 'var(--surface2)', fontSize: 12.5, fontWeight: 800, color: 'var(--text2)' }}>
              <span>{month.label}</span>
              <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatDuration(month.minutes)}</span>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {month.entries.map(entry => (
                <li key={entry.row.id || entry.row.session_id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 14px', borderTop: '1px solid var(--border-soft)' }}>
                  <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--org-a10, #1B9AAA1a)', color: 'var(--org-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name={activityTheme(entry.session?.session_type).icon} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.session?.title || 'Session'}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text3)', marginTop: 2 }}>
                      {fmtDay(entry.row.signed_in_at)} · {fmtTime(entry.row.signed_in_at)}{entry.live ? ' until now' : entry.row.signed_out_at ? ` to ${fmtTime(entry.row.signed_out_at)}` : ''}
                    </div>
                  </div>
                  {entry.live && <span style={{ fontSize: 11, fontWeight: 800, color: 'var(--ok-text)', background: 'var(--ok-bg)', borderRadius: 99, padding: '3px 8px' }}>Counting</span>}
                  <span style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{formatDuration(entry.minutes)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      {/* Proof card */}
      {summary.totalMinutes > 0 && (
        <section aria-labelledby="vp-proof" style={{ ...CARD, padding: 16 }}>
          <h2 id="vp-proof" style={{ margin: 0, fontSize: 15, fontWeight: 900, color: 'var(--text)' }}>Need proof of your hours?</h2>
          <div style={{ position: 'relative', overflow: 'hidden', marginTop: 12, borderRadius: 16, border: '1px solid var(--border)', background: 'var(--surface2)' }}>
            <div aria-hidden="true" style={{ height: 6, background: brand.stripe }} />
            <div style={{ padding: '14px 14px 12px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <OrgLogo org={org} height={40} maxWidth={110} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: 'var(--text)', lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{formatHours(summary.totalMinutes)} hours</div>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--org-ink)', marginTop: 2 }}><Icon name={level.level.icon} /> {level.level.name} volunteer</div>
              </div>
            </div>
            <p style={{ margin: 0, padding: '0 14px 12px', fontSize: 13.5, color: 'var(--text2)', lineHeight: 1.5 }}>{statement}</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderTop: '1px solid var(--border)', fontSize: 11.5, fontWeight: 700, color: 'var(--text3)' }}>
              <span aria-hidden="true" style={{ color: 'var(--ok-text)', display: 'inline-flex' }}><Icon name="✅" /></span>
              Recorded on the session register · LaunchSession
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={share} style={{ flex: 1, minHeight: 46, borderRadius: 12, border: 'none', background: 'var(--org-primary, #1B9AAA)', color: 'var(--org-on-primary, #fff)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Icon name="📡" /> Share</button>
            <button onClick={copy} style={{ flex: 1, minHeight: 46, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', fontSize: 14, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>Copy this summary</button>
          </div>
          {copied && <p aria-live="polite" style={{ margin: '8px 0 0', fontSize: 12.5, color: 'var(--text3)' }}>{copied}</p>}
        </section>
      )}

      <section style={{ display: 'grid', gap: 10 }}>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text3)', lineHeight: 1.55 }}>
          Your hours run from when your session lead signs you in on the register until they sign you out. If you were not signed out, they stop when the register closes. If something looks wrong, the team can correct the times.
        </p>
        <button onClick={() => onNavigate?.('messages')} style={{ minHeight: 44, borderRadius: 12, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--org-ink)', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>Message the team</button>
      </section>
    </div>
  )
}
