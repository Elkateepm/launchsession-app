import React, { useEffect, useId, useRef, useState } from 'react'
import { Bookmark, Check, ChevronRight, Clock3, Copy, Grid2X2, Layers, Pause, Play, RotateCcw, Shuffle, Sparkles, Timer, Users, X } from 'lucide-react'
import { useIsMobile } from '../../hooks/useIsMobile'
import { asPlanActivity, dailyCard, deck, drawCard, themes } from '../../lib/activityDeck'
import OverlayPortal from '../shared/OverlayPortal'

const row = { display: 'flex', alignItems: 'center', gap: 8 }
const button = {
  ...row, justifyContent: 'center', minHeight: 44, minWidth: 44, padding: '0 14px', borderRadius: 12,
  border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--text)', cursor: 'pointer',
  fontFamily: 'inherit', fontSize: 13.5, fontWeight: 750, lineHeight: 1.25,
}
const primary = { ...button, color: 'var(--org-on-solid, #fff)', background: 'var(--org-solid, var(--org-primary))', borderColor: 'transparent' }
const square = { ...button, padding: 0 }
const small = { fontSize: 13, lineHeight: 1.5, color: 'var(--text2)' }
const title = { margin: 0, color: 'var(--text)', fontFamily: 'var(--font-display, inherit)', lineHeight: 1.15, fontWeight: 850, letterSpacing: '-.025em' }
const icon = { size: 17, 'aria-hidden': true }
const byId = id => deck.find(a => a.id === id)
const read = (area, key) => { try { return JSON.parse(window[area].getItem(key)) } catch { return null } }
const write = (area, key, value) => {
  try { window[area].setItem(key, JSON.stringify(value)); return true } catch { return false }
}

// The front playing card changes suit with the activity. Only a new draw
// moves the cards, so ordinary Home refreshes leave them still.
const suits = {
  meet: 'M40 7 Q44 7 50 25 L68 26 Q75 27 70 33 L56 46 L61 64 Q62 71 55 68 L40 58 L24 68 Q17 71 19 64 L24 46 L10 33 Q5 27 12 26 L30 25 Q36 7 40 7Z',
  move: 'M45 5 L12 43 Q9 48 15 48 L34 48 L29 71 Q29 76 34 72 L68 32 Q71 27 65 27 L47 27 L50 8 Q50 3 45 5Z',
  team: 'M40 70 C34 65 7 47 7 27 C7 7 31 4 40 22 C49 4 73 7 73 27 C73 47 46 65 40 70Z',
  calm: 'M51 8 C21 2 4 28 13 51 C23 76 58 78 70 51 C42 58 31 27 51 8Z',
}
function CardFan({ activity, compact }) {
  const ref = useRef(null)
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const animation = ref.current?.animate?.([
      { transform: 'translate(15px, 9px) rotate(16deg)', opacity: .5 },
      { transform: 'translate(-3px, -3px) rotate(-4deg)', opacity: 1, offset: .72 },
      { transform: 'none', opacity: 1 },
    ], { duration: 380, easing: 'ease-out' })
    return () => animation?.cancel()
  }, [activity.id])
  const theme = themes[activity.theme]
  const other = Object.values(themes).filter(t => t !== theme)
  const ink = '#252039'
  return <svg aria-hidden="true" viewBox="0 0 220 154" width={compact ? 104 : 190} style={{ display: 'block', flexShrink: 0, maxWidth: '100%' }}>
    <ellipse cx="109" cy="138" rx="68" ry="7" fill={theme.ink} opacity=".1" />
    {[[-23, 73, other[0]], [21, 144, other[1]]].map(([angle, x, t]) => (
      <g key={x} transform={`translate(${x} 82) rotate(${angle})`} stroke={ink} strokeWidth="2.7">
        <rect x="-37" y="-49" width="74" height="100" rx="11" fill={ink} />
        <rect x="-37" y="-53" width="74" height="100" rx="11" fill={t.face} />
        <rect x="-30" y="-46" width="60" height="86" rx="7" fill="none" strokeWidth="1.6" />
        <path d="M-22 -40v12m-6 -6h12M22 34V22m6 6H16" strokeWidth="3" strokeLinecap="round" />
      </g>
    ))}
    <g ref={ref} style={{ transformOrigin: '110px 115px' }}>
      <g transform="rotate(-6 110 76)" stroke={ink} strokeWidth="3" strokeLinejoin="round">
        <rect x="67" y="19" width="87" height="114" rx="13" fill={ink} />
        <rect x="67" y="15" width="87" height="114" rx="13" fill="#FFFDF3" />
        <path d="M80 25v12m-6-6h12m55 76v12m-6-6h12" strokeLinecap="round" />
        <g transform="translate(70 31)">
          <path d={suits[activity.theme]} fill={theme.face} />
          <g transform={activity.theme === 'calm' ? 'translate(-12 6) scale(.79)' : activity.theme === 'move' ? 'translate(12 9) scale(.69)' : ''}>
            <path d="M33 33v4m13-4v4m-13 6q6 8 13 0" fill="none" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </g>
    <g fill={theme.face} stroke={ink} strokeWidth="2" strokeLinejoin="round">
      <path d="M25 20l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM195 91l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
      <circle cx="178" cy="16" r="4" /><circle cx="16" cy="102" r="3" />
    </g>
    <path d="M50 16l-5-8m13 6 1-7m139 43 8-4m-6 13 9 1" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
  </svg>
}

function Tag({ theme }) {
  const t = themes[theme]
  return <span style={{ display: 'inline-flex', alignItems: 'center', background: t.paper, color: t.ink, fontSize: 11, fontWeight: 850, letterSpacing: '.04em', borderRadius: 30, padding: '4px 10px', textTransform: 'uppercase' }}>{t.label}</span>
}

function Meta({ activity }) {
  return <div style={{ ...row, ...small, flexWrap: 'wrap', columnGap: 15, rowGap: 4, fontWeight: 650 }}>
    <span style={row}><Clock3 {...icon} />{activity.minutes} min</span>
    <span style={row}><Users {...icon} />{activity.group}</span>
    <span style={row}><Check {...icon} />No kit</span>
  </div>
}

function Favourite({ saved, toggle }) {
  const label = saved ? 'Remove from favourites' : 'Save to favourites'
  return <button type="button" title={label} aria-label={label} aria-pressed={saved} onClick={toggle} style={{ ...square, color: saved ? 'var(--org-ink)' : 'var(--text2)' }}>
    <Bookmark size={19} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
  </button>
}

function Sheet({ label, close, children, mobile }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    const previous = document.activeElement
    el.showModal()
    return () => { el.close(); previous?.focus?.({ preventScroll: true }) }
  }, [])
  return <OverlayPortal>
    <dialog ref={ref} aria-label={label} onCancel={e => { e.preventDefault(); close() }}
      onClick={e => { if (e.target === e.currentTarget) close() }}
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', maxWidth: 'none', maxHeight: 'none', margin: 0, padding: mobile ? 0 : 20, border: 0, background: 'rgba(12,18,35,.54)', display: 'flex', justifyContent: 'center', alignItems: mobile ? 'flex-end' : 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', width: '100%', maxWidth: 610, maxHeight: mobile ? '94dvh' : '90vh', borderRadius: mobile ? '22px 22px 0 0' : 22, background: 'var(--surface)', color: 'var(--text)', overflow: 'hidden', boxShadow: '0 18px 70px #0004', paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div style={{ ...row, justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
          <strong style={{ ...row, fontSize: 15 }}><Layers {...icon} />{label}</strong>
          <button type="button" aria-label="Close activity window" style={square} onClick={close}><X size={19} /></button>
        </div>
        {children}
      </div>
    </dialog>
  </OverlayPortal>
}

function Browse({ saved, choose, toggle, notice, filters, setFilters }) {
  const { theme, duration, onlySaved } = filters
  const matches = deck.filter(a => (!onlySaved || saved.includes(a.id)) && (!theme || theme === a.theme) && (!duration || a.minutes <= duration))
  const select = { ...button, flex: '1 1 130px', minWidth: 0, fontSize: 15, padding: '0 8px' }
  return <>
    <div style={{ padding: '14px 16px 10px', borderBottom: '1px solid var(--border)' }}>
      <div style={{ ...row, flexWrap: 'wrap' }}>
        <select aria-label="Activity type" style={select} value={theme} onChange={e => setFilters({ ...filters, theme: e.target.value })}>
          <option value="">All activities</option>
          {Object.entries(themes).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
        </select>
        <select aria-label="Time available" style={select} value={duration} onChange={e => setFilters({ ...filters, duration: Number(e.target.value) })}>
          <option value={0}>Any length</option><option value={2}>Up to 2 min</option><option value={5}>Up to 5 min</option>
        </select>
      </div>
      <div style={{ ...row, justifyContent: 'space-between', marginTop: 8 }}>
        <button type="button" aria-pressed={onlySaved} onClick={() => setFilters({ ...filters, onlySaved: !onlySaved })} style={onlySaved ? primary : button}><Bookmark {...icon} />Favourites ({saved.length})</button>
        <span role="status" style={small}>{matches.length} {matches.length === 1 ? 'idea' : 'ideas'}</span>
      </div>
      <p style={{ ...small, marginTop: 7 }}>{notice || 'Favourites are saved in this browser.'}</p>
    </div>
    <div style={{ overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 16px 16px' }}>
      {!matches.length && <p style={{ ...small, padding: '22px 0' }}>{onlySaved && !saved.length ? 'Tap the bookmark on an activity to find it here.' : 'Try another activity type or a longer time.'}</p>}
      {matches.map(a => <div key={a.id} style={{ ...row, borderBottom: '1px solid var(--border)', padding: '8px 0' }}>
        <button type="button" onClick={() => choose(a)} style={{ ...button, flex: 1, minWidth: 0, padding: '6px 0', border: 0, textAlign: 'left', justifyContent: 'space-between' }}>
          <span><Tag theme={a.theme} /><strong style={{ display: 'block', margin: '5px 0 2px', fontSize: 16 }}>{a.title}</strong>
            <span style={{ ...small, fontWeight: 500 }}>{a.minutes} min · {a.group}</span></span>
          <ChevronRight {...icon} />
        </button>
        <Favourite saved={saved.includes(a.id)} toggle={() => toggle(a.id)} />
      </div>)}
    </div>
  </>
}

function Guide({ activity, saved, toggle, canPlan, notice, browse, children }) {
  const [copied, setCopied] = useState('')
  const copyId = useId()
  const plan = asPlanActivity(activity)
  const instructions = [activity.title + ' · ' + activity.minutes + ' min', plan.details, 'Another way to play', activity.variation].join('\n\n')
  const copy = async () => {
    try { await navigator.clipboard.writeText(instructions); setCopied('Copied') }
    catch { setCopied('manual') }
  }
  return <>
    <div style={{ overflowY: 'auto', overscrollBehavior: 'contain', padding: '18px 20px 22px' }}>
      <div style={{ ...row, justifyContent: 'space-between' }}>
        <Tag theme={activity.theme} /><Favourite saved={saved} toggle={toggle} />
      </div>
      <h2 style={{ ...title, fontSize: 26, marginBottom: 10 }}>{activity.title}</h2>
      <Meta activity={activity} />
      <ol style={{ listStyle: 'none', padding: 0, margin: '20px 0' }}>
        {activity.steps.map((step, i) => <li key={step} style={{ ...row, alignItems: 'flex-start', gap: 12, marginBottom: 14, fontSize: 15, lineHeight: 1.5 }}>
          <span aria-hidden="true" style={{ flex: '0 0 28px', lineHeight: '28px', textAlign: 'center', fontWeight: 850, fontSize: 13, background: 'var(--org-a10)', color: 'var(--org-ink)', borderRadius: '50%' }}>{i + 1}</span>{step}
        </li>)}
      </ol>
      <div style={{ ...small, padding: 14, borderRadius: 14, background: 'var(--surface2)' }}>
        <strong style={{ ...row, marginBottom: 4, color: 'var(--text)' }}><Sparkles {...icon} />Another way to play</strong>{activity.variation}
      </div>
      {canPlan && <p style={{ ...small, marginTop: 14 }}>Planning ahead? Choose “From the library” in your plan and search for “{activity.title}”.</p>}
      <div style={{ ...row, flexWrap: 'wrap', marginTop: 14 }}>
        <button type="button" style={button} onClick={copy}><Copy {...icon} />{copied === 'Copied' ? copied : 'Copy instructions'}</button>
        <button type="button" style={button} onClick={browse}><Grid2X2 {...icon} />Browse activities</button>
      </div>
      {copied === 'manual' && <div style={{ marginTop: 10 }}>
        <label htmlFor={copyId} style={small}>Select the instructions below and copy them.</label>
        <textarea id={copyId} readOnly value={instructions} onFocus={e => e.target.select()} style={{ width: '100%', height: 110, fontSize: 16, padding: 8 }} />
      </div>}
      {notice && <p role="status" style={small}>{notice}</p>}
    </div>
    {children}
  </>
}

const clock = ms => {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}
const remaining = t => t.until ? Math.max(0, t.until - Date.now()) : t.left

// Use the deadline, so a sleeping phone or a trip to the register doesn't
// freeze the countdown. Only this small display needs a once-a-second render.
function Countdown({ timer, onFinish }) {
  const [ms, setMs] = useState(() => remaining(timer))
  useEffect(() => {
    const tick = () => {
      const left = remaining(timer)
      setMs(left)
      if (!left && timer.until) onFinish(timer)
    }
    tick()
    if (!timer.until) return undefined
    const id = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick) }
  }, [timer, onFinish])
  return <span role="timer" style={{ fontVariantNumeric: 'tabular-nums' }}>{ms ? clock(ms) : 'Time’s up!'}</span>
}

function TimerControls({ activity, timer, change, finish, returnToTimer }) {
  if (timer && timer.id !== activity.id) return <div style={{ padding: 16 }}>
    <button type="button" style={{ ...button, width: '100%' }} onClick={returnToTimer}><Timer {...icon} />Return to {byId(timer.id).title} timer</button>
  </div>
  const full = activity.minutes * 60000
  const done = timer && !timer.until && !timer.left
  const running = !!timer?.until
  const start = () => change({ id: activity.id, until: Date.now() + (timer?.left || full) })
  return <div style={{ ...row, flexWrap: 'wrap', padding: '14px 18px', borderTop: '1px solid var(--border)', background: 'var(--surface2)' }}>
    <strong style={{ ...row, marginRight: 'auto', fontSize: 20 }}><Timer size={21} />{timer ? <Countdown timer={timer} onFinish={finish} /> : clock(full)}</strong>
    {done && <button type="button" style={button} onClick={() => change(null)}>Finish</button>}
    {timer && !done && <button type="button" title="Reset timer" aria-label="Reset timer" style={square} onClick={() => change(null)}><RotateCcw {...icon} /></button>}
    <button type="button" style={primary} onClick={running ? () => change({ id: activity.id, left: remaining(timer) }) : start}>
      {running ? <Pause {...icon} /> : <Play {...icon} />}{running ? 'Pause' : done ? 'Go again' : timer ? 'Resume' : 'Start timer'}
    </button>
    {done && <span role="status" style={{ ...small, width: '100%' }}>Round complete.</span>}
  </div>
}

export default function ActivityShuffle({ orgId, userId, today, canPlan }) {
  const mobile = useIsMobile()
  const scope = JSON.stringify([orgId, userId])
  const favouritesKey = 'ls_activity_favourites:' + scope
  const timerKey = 'ls_activity_timer:' + scope
  const [saved, setSaved] = useState(() => {
    const ids = read('localStorage', favouritesKey)
    return deck.filter(a => Array.isArray(ids) && ids.includes(a.id)).map(a => a.id)
  })
  const [timer, setTimer] = useState(() => {
    const t = read('sessionStorage', timerKey)
    return byId(t?.id) && (Number.isFinite(t.until) || Number.isFinite(t.left)) ? t : null
  })
  const [pick, setPick] = useState({ id: timer?.id, seen: [] })
  const [panel, setPanel] = useState(null)
  const [filters, setFilters] = useState({ theme: '', duration: 0, onlySaved: false })
  const [notice, setNotice] = useState('')
  const a = byId(pick.id) || dailyCard(today, orgId)
  const theme = themes[a.theme]
  const choose = item => {
    setPick({ id: item.id, seen: [...new Set([...pick.seen, a.id])] })
    setPanel('guide')
  }
  const toggle = id => {
    const next = saved.includes(id) ? saved.filter(k => k !== id) : [...saved, id]
    setSaved(next)
    setNotice(write('localStorage', favouritesKey, next) ? '' : 'This browser can only keep favourites while Home is open.')
  }
  useEffect(() => { write('sessionStorage', timerKey, timer) }, [timer, timerKey])
  const finish = React.useCallback(expired => {
    setTimer(current => current === expired ? { id: expired.id, left: 0 } : current)
  }, [])
  const returnToTimer = () => choose(byId(timer.id))
  const bookmark = <Favourite saved={saved.includes(a.id)} toggle={() => toggle(a.id)} />
  return <section aria-label="Activity shuffle" style={{
    border: '1px solid var(--border)', borderRadius: 20, background: 'var(--surface)', overflow: 'hidden',
    boxShadow: '0 4px 18px -10px rgba(15,23,42,.18)',
  }}>
    <div style={{ ...row, padding: mobile ? '10px 14px' : '10px 20px', borderBottom: '1px solid var(--border)' }}>
      <h2 style={{ ...title, ...row, fontSize: mobile ? 16 : 18, flex: 1 }}><Layers size={19} color="var(--org-ink)" aria-hidden="true" />Activity shuffle</h2>
      <button type="button" style={{ ...button, border: 0, padding: '0 4px', color: 'var(--org-ink)' }} onClick={() => setPanel('browse')}><Grid2X2 {...icon} />Browse {deck.length}</button>
    </div>
    <div style={{ display: 'flex', alignItems: 'stretch' }}>
      {!mobile && <div style={{ display: 'grid', placeItems: 'center', width: '21%', minWidth: 168, maxWidth: 250, padding: 8, background: theme.paper, transition: 'background-color .3s' }}><CardFan activity={a} /></div>}
      <div style={{ ...row, flex: 1, minWidth: 0, flexWrap: 'wrap', gap: 16, padding: mobile ? '14px 16px 16px' : '20px 24px' }}>
        <div style={{ flex: '1 1 340px', minWidth: 0 }}>
          <div aria-live="polite" aria-atomic="true">
            <div style={{ ...row, justifyContent: 'space-between' }}>
              <div><Tag theme={a.theme} /><h3 style={{ ...title, fontSize: mobile ? 22 : 25, marginTop: 8 }}>{a.title}</h3></div>
              {mobile && <CardFan activity={a} compact />}
            </div>
            <p style={{ ...small, fontSize: 14.5, margin: '8px 0 12px', maxWidth: '64ch' }}>{a.intro}</p>
            <Meta activity={a} />
          </div>
        </div>
        <div style={{ ...row, flexWrap: 'wrap', width: mobile ? '100%' : undefined }}>
          <button type="button" style={{ ...primary, flex: mobile ? 1 : undefined, padding: mobile ? '0 7px' : button.padding }} onClick={() => setPanel('guide')}>How to play{!mobile && <ChevronRight {...icon} />}</button>
          <button type="button" style={button} onClick={() => setPick(drawCard(a.id, pick.seen))}><Shuffle {...icon} />Shuffle</button>
          {bookmark}
        </div>
      </div>
    </div>
    {notice && <p role="status" style={{ ...small, padding: '0 16px 12px' }}>{notice}</p>}
    {timer && <button type="button" onClick={returnToTimer} style={{ ...button, width: '100%', border: 0, borderRadius: 0, background: 'var(--org-a10)', color: 'var(--org-ink)', padding: 12 }}>
      <Timer {...icon} />{byId(timer.id).title}{!timer.until && timer.left > 0 ? ' · Paused' : ''} · <Countdown timer={timer} onFinish={finish} /><ChevronRight {...icon} />
    </button>}
    {panel && <Sheet key={panel + a.id} label={panel === 'browse' ? 'Browse activities' : 'How to play'} close={() => setPanel(null)} mobile={mobile}>
      {panel === 'browse' ? <Browse filters={filters} setFilters={setFilters} saved={saved} choose={choose} toggle={toggle} notice={notice} /> :
        <Guide browse={() => setPanel('browse')} activity={a} saved={saved.includes(a.id)} toggle={() => toggle(a.id)} canPlan={canPlan} notice={notice}>
          <TimerControls activity={a} timer={timer} change={setTimer} finish={finish} returnToTimer={returnToTimer} />
        </Guide>}
    </Sheet>}
  </section>
}
