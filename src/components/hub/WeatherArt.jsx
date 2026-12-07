import React, { useId } from 'react'

// The large character and the five forecast buttons share the same silhouettes.
function Face({ sleepy, surprised }) {
  return <g stroke="#173655" strokeWidth="2.7" strokeLinecap="round" fill="none">
    <g stroke="none" fill="#ff9196" opacity=".85">
      <ellipse cx="34" cy="52" rx="5.5" ry="3.2" />
      <ellipse cx="66" cy="52" rx="5.5" ry="3.2" />
    </g>
    {sleepy ? <path d="M35 45q4 5 8 0m14 0q4 5 8 0" /> :
      <path d="M39 44v3m22-3v3" strokeWidth="4" />}
    {surprised ? <circle cx="50" cy="51" r="2.6" /> : <path d="M46 51q4 6 8 0" />}
  </g>
}

export function WeatherIcon({ kind, night = false, large = false }) {
  const id = useId()
  const fill = name => `url(#${id}-${name})`
  const clear = kind === 'sun'
  const rain = kind === 'rain' || kind === 'showers'
  const storm = kind === 'storm'
  const snowy = kind === 'snow'
  const mist = kind === 'fog'
  const falling = rain || storm || snowy || mist
  const behind = kind === 'partly' || kind === 'showers' || (night && !falling)
  const shadow = storm ? '#8790c6' : rain ? '#99bce2' : '#bfd7f2'
  return <svg aria-hidden="true" focusable="false" width={large ? '100%' : 48} height={large ? '100%' : 48}
    viewBox="0 0 100 92" style={{ display: 'block', maxWidth: '100%', overflow: 'visible',
      filter: large ? 'drop-shadow(0 7px 5px rgba(33,62,102,.15))' : 'drop-shadow(0 2px 2px rgba(33,62,102,.15))' }}>
    <defs>
      <radialGradient id={`${id}-light`} cx=".35" cy=".25" r=".75">
        <stop stopColor="#fff596" /><stop offset=".55" stopColor="#ffda4d" /><stop offset="1" stopColor="#ffab24" />
      </radialGradient>
      <linearGradient id={`${id}-cloud`} x2="0" y2="1">
        <stop stopColor={storm ? '#e1e0fa' : '#fff'} /><stop offset=".55" stopColor={storm ? '#bcc5ec' : '#f5fbff'} /><stop offset="1" stopColor={shadow} />
      </linearGradient>
    </defs>
    {(clear || behind) && <g transform={clear ? '' : 'translate(41 -5) scale(.61)'}>
      {night ? <>
        <path d="M69 13A35 35 0 1 0 85 59Q46 65 69 13Z" fill={fill('light')} stroke="#ffe496" strokeWidth="2" />
        {clear && <g transform="translate(5 9) scale(.72)"><Face sleepy /></g>}
        <path d="M78 27l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#fff8c9" />
      </> : <>
        <g stroke="#ffb423" strokeWidth="5.5" strokeLinecap="round">
          {Array.from({ length: 12 }, (_, i) => <path key={i} d="M50 5v6" transform={`rotate(${i * 30} 50 46)`} />)}
        </g>
        <circle cx="50" cy="46" r="28" fill={fill('light')} stroke="#ffc342" strokeWidth="1.3" />
        {clear && <Face />}
      </>}
    </g>}
    {!clear && <g transform={falling ? 'translate(0 -5)' : behind ? 'translate(0 7)' : ''}>
      <path d="M24 71C1 71 0 38 22 36C25 9 65 5 72 33C100 29 103 71 78 71Z"
        fill={fill('cloud')} stroke={shadow} strokeWidth="1.1" />
      <path d="M28 34Q32 20 47 20" stroke="white" opacity=".8" strokeWidth="3.2" strokeLinecap="round" fill="none" />
      <Face sleepy={night || mist} surprised={storm} />
      {rain && <g className={large ? 'ls-weather-drops' : undefined} stroke={night ? '#68d6ff' : '#218ce3'} strokeWidth="5" strokeLinecap="round">
        <path d="M32 78l-4 8m23-4-4 8m23-12-4 8" />
      </g>}
      {storm && <path d="M51 63h13L53 76h9L41 96l5-15h-9Z" fill="#ffce37" stroke="#efa322" strokeLinejoin="round" />}
      {mist && <path d="M19 78h45m-27 9h45" fill="none" stroke="#8aa4bd" strokeWidth="4.5" strokeLinecap="round" />}
      {snowy && <g className={large ? 'ls-weather-drops' : undefined} stroke="#58b4e3" strokeWidth="2.7" strokeLinecap="round">
        {[28, 50, 72].map(x => <path key={x} transform={`translate(${x} ${x === 50 ? 87 : 81})`} d="M0-5V5m-4-7.5 8 5m0-5-8 5" />)}
      </g>}
    </g>}
  </svg>
}

function Tree({ x, y, scale, colour, snow }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <ellipse cy="1" rx="17" ry="3" fill="#173c58" opacity=".17" />
    <path d="M0-12C-33-12-16-68 0-68S33-12 0-12" fill={colour} />
    <path d="M0-68C15-65 32-12 0-12Q15-35 0-68" fill="#123a63" opacity=".17" />
    {snow && <path d="M-14-49Q0-87 14-49Q8-46 3-50Q-6-43-14-49" fill="#fff" />}
    <path d="M0 0v-40m0 18-8-9m8 3 7-8" fill="none" stroke="#23495a" strokeWidth="3" strokeLinecap="round" />
  </g>
}

// Anchor the park at the right edge. Narrow cards crop the distant hills,
// keeping the goal and trees in view without stretching the character.
function Park({ night, snow }) {
  const far = night ? '#515998' : snow ? '#b7d8ed' : '#85c6bc'
  const mid = night ? '#324f81' : snow ? '#d9edf8' : '#62bd99'
  const field = night ? '#24636e' : snow ? '#f4fbff' : '#99d965'
  const bank = night ? '#174c5c' : snow ? '#cce7f3' : '#57b971'
  const dark = night ? '#113552' : '#15746b'
  const light = night ? '#267770' : '#36a774'
  return <svg viewBox="0 0 780 116" preserveAspectRatio="none" aria-hidden="true"
    style={{ position: 'absolute', right: 0, bottom: 0, width: 'max(100%, 650px)', height: 104, pointerEvents: 'none' }}>
    <path fill={far} d="M0 65Q95 9 235 65T474 70Q550 36 644 67Q718 18 780 30V116H0Z" />
    <path fill={mid} d="M0 56Q156 103 282 76T533 76Q683 93 780 48V116H0Z" />
    <g fill={dark} opacity=".6">
      {[513,532,549,569,668,686,705,729].map((x,i) => <circle key={x} cx={x} cy={83 - (i % 3) * 3} r={10 + i % 4 * 2} />)}
    </g>
    <path fill={field} d="M0 76Q223 55 385 82T780 64V116H0Z" />
    <path fill={bank} d="M0 73Q198 70 433 109Q551 132 780 79V116H0Z" />
    <path fill={night ? '#729599' : '#ffe7ac'} d="M508 84C411 88 590 96 451 116H525C608 93 448 90 518 84Z" />
    <Tree x={718} y={81} scale={.84} colour={light} snow={snow} />
    <Tree x={756} y={85} scale={1.22} colour={dark} snow={snow} />
    <Tree x={687} y={80} scale={.48} colour={dark} snow={snow} />
    <Tree x={92} y={80} scale={.65} colour={dark} snow={snow} />
    <Tree x={116} y={79} scale={.45} colour={light} snow={snow} />
    {/* A little five-a-side pitch, with a net, touchline and ball. */}
    <ellipse cx="623" cy="93" rx="57" ry="4" fill="#14496b" opacity=".13" />
    <path d="M547 106l30-16h112l17 8M581 101l11-7h63l5 4" stroke="#fff" opacity=".72" fill="none" strokeWidth="1.5" />
    <g transform="translate(595 57)" stroke="#fff" strokeLinejoin="round" fill="none">
      <path d="M0 35V0h56v35m0-35 11 31H56M0 0l10 31h46" strokeWidth="3" />
      <path d="M3 9h56M6 17h56M8 25h56M8 0l7 31m2-31 6 31m3-31 5 31m4-31 4 31m5-31 3 31m5-31 2 31" opacity=".7" />
    </g>
    <g transform="translate(578 101)">
      <ellipse cx="2" cy="7" rx="11" ry="2" fill="#153954" opacity=".23" />
      <circle r="7" fill="#fff" /><path fill="#1d4055" d="M0-4l3 2-1 4h-4l-1-4ZM-7-1l2 1v4l-2-2ZM4-5l2 2-1 1-2-3ZM-2 6l3-2 3 1-2 2h-4Z" />
    </g>
    <path d="M0 94Q109 75 249 116H0ZM628 116Q735 77 780 84V116" fill={snow ? '#fff' : light} />
    {[48,172,269,349,398,553,688,719,763].map((x,i) => <g key={x} transform={`translate(${x} ${100 + (i * 7) % 15})`}>
      <path d="M-4-4l4 5 3-7" stroke={dark} opacity=".55" strokeWidth="2" fill="none" strokeLinecap="round" />
      {!snow && <circle cx="6" cy="-4" r="2" fill={i % 2 ? '#ffdd5b' : '#fff3ea'} />}
    </g>)}
  </svg>
}

export function skyColour(kind, night) {
  if (night) return 'linear-gradient(155deg, #17284f, #394583 58%, #987eb5)'
  if (kind === 'storm' || kind === 'rain') return 'linear-gradient(150deg, #e2ecff, #99b9e2 68%, #c3d4ed)'
  if (kind === 'snow' || kind === 'fog') return 'linear-gradient(145deg, #edfaff, #b1d4ea)'
  if (kind === 'cloud') return 'linear-gradient(155deg, #d8efff, #9dcef4 60%, #f4efdc)'
  return 'linear-gradient(155deg, #c0efff, #67c7ff 60%, #fff0b5)'
}

export function WeatherScene({ kind, night }) {
  return <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    <svg viewBox="0 0 260 150" style={{ position: 'absolute', right: 0, top: 0, width: '55%', height: '71%' }}>
      {night ? <g fill="#ffefb4">
        {[[18,55],[49,17],[226,34],[200,98],[28,119],[239,124],[115,9]].map(([x,y],i) =>
          <path key={x} className={x < 50 ? 'ls-weather-sky-detail' : undefined} transform={`translate(${x} ${y}) scale(${i % 2 ? .6 : 1})`} d="M0-7L2-2 6 0 2 2 0 7-2 2-6 0-2-2Z" />)}
      </g> : <>
        <path className="ls-weather-sky-detail" d="M8 58q7-3 12 5 2-10 11-10m1-14q5-2 9 4 2-7 8-7" fill="none" stroke="#315f84" strokeWidth="2.3" strokeLinecap="round" />
        <path className="ls-weather-sky-detail" d="M199 52q5-13 16-9 9-23 30-9 11 6 11 18ZM-12 112q5-10 15-8 14-20 28 0 9-2 14 8Z" fill="#fff" opacity=".48" />
        {['sun','partly','cloud'].includes(kind) && <g transform="translate(219 84) rotate(18)">
          <path d="M0 18q17 8 4 20t8 21" fill="none" stroke="#536f91" strokeWidth="1.4" />
          <path d="M0-16L15-3 0 19-15-3Z" fill="#ff645e" />
          <path d="M0-16L15-3H0v22L-15-3H0Z" fill="#ffcc43" />
          <path d="M1 28l8 4 6-5-1 10-6-4-7 4ZM-5 43l7 3 7-4v8l-7-3-7 4Z" fill="#f45857" />
        </g>}
      </>}
    </svg>
    <Park night={night} snow={kind === 'snow'} />
    <div className="ls-weather-float" style={{ position: 'absolute', top: '4%', right: '11%', width: '34%', height: '56%' }}>
      <WeatherIcon kind={kind} night={night} large />
    </div>
  </div>
}
