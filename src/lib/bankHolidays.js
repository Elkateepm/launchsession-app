// UK bank holidays, worked out from the rules that set them rather than kept
// as a list, so a weekly repeat planned half a year ahead never runs past the
// end of one. Each nation has its own: Scotland has 2 January and St Andrew's
// Day but not Easter Monday, and its summer one is in early August; Northern
// Ireland adds St Patrick's Day and 12 July. When one falls at a weekend, the
// next weekday that is not already a holiday takes its place.
//
// One-off holidays (a coronation, a jubilee) are set by proclamation and
// cannot be worked out. The session form names every date it leaves out, so a
// missing one is plain to see.

export const NATIONS = {
  'england-and-wales': 'England and Wales',
  scotland: 'Scotland',
  'northern-ireland': 'Northern Ireland',
}

// Where nothing else says, the largest towns settle it. Bangor is left out:
// there is one in Wales and one in Northern Ireland.
const SCOTTISH = ['edinburgh', 'glasgow', 'aberdeen', 'dundee', 'inverness', 'stirling', 'perth', 'paisley', 'livingston', 'kirkcaldy', 'dunfermline', 'ayr', 'kilmarnock', 'east kilbride', 'hamilton', 'falkirk', 'motherwell', 'cumbernauld', 'greenock', 'dumfries', 'elgin', 'oban', 'stornoway', 'kirkwall', 'lerwick']
const NORTHERN_IRISH = ['belfast', 'derry', 'londonderry', 'lisburn', 'newry', 'armagh', 'craigavon', 'ballymena', 'newtownabbey', 'omagh', 'enniskillen', 'coleraine']

/**
 * Which nation's bank holidays an organisation keeps. Its charity regulator
 * says for certain (OSCR is Scotland's, CCNI Northern Ireland's); then its
 * country, address or town; otherwise England and Wales.
 */
export function nationFor(org) {
  const regulator = String(org?.charity_regulator || '').toLowerCase()
  if (regulator === 'oscr') return 'scotland'
  if (regulator === 'ccni') return 'northern-ireland'
  if (regulator === 'ccew') return 'england-and-wales'
  const where = `${org?.country || ''} ${org?.address || ''}`.toLowerCase()
  if (/\bscotland\b/.test(where)) return 'scotland'
  if (/\bnorthern ireland\b/.test(where)) return 'northern-ireland'
  const town = String(org?.city || '').trim().toLowerCase()
  if (SCOTTISH.includes(town)) return 'scotland'
  if (NORTHERN_IRISH.includes(town)) return 'northern-ireland'
  return 'england-and-wales'
}

const DAY = 86400000
const utc = (y, m, d) => new Date(Date.UTC(y, m - 1, d))
const plus = (d, n) => new Date(d.getTime() + n * DAY)
const iso = d => d.toISOString().slice(0, 10)
const atWeekend = d => d.getUTCDay() === 0 || d.getUTCDay() === 6
const firstMonday = (y, m) => { const d = utc(y, m, 1); return plus(d, (8 - d.getUTCDay()) % 7) }
const lastMonday = (y, m) => { const d = utc(y, m + 1, 0); return plus(d, -((d.getUTCDay() + 6) % 7)) }

/** Easter Sunday in the Gregorian calendar (the anonymous algorithm). */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451)
  const n = h + l - 7 * m + 114
  return iso(utc(year, Math.floor(n / 31), (n % 31) + 1))
}

/** The bank holidays of one year in one nation, substitute days included: [{ date, name }] in date order. */
export function bankHolidays(year, nation = 'england-and-wales') {
  const easter = new Date(`${easterSunday(year)}T00:00:00Z`)
  const scotland = nation === 'scotland', ni = nation === 'northern-ireland'
  const days = [
    ['New Year’s Day', utc(year, 1, 1)],
    ...(scotland ? [['2nd January', utc(year, 1, 2)]] : []),
    ...(ni ? [['St Patrick’s Day', utc(year, 3, 17)]] : []),
    ['Good Friday', plus(easter, -2)],
    ...(scotland ? [] : [['Easter Monday', plus(easter, 1)]]),
    ['Early May bank holiday', firstMonday(year, 5)],
    ['Spring bank holiday', lastMonday(year, 5)],
    ...(ni ? [['Battle of the Boyne', utc(year, 7, 12)]] : []),
    ['Summer bank holiday', scotland ? firstMonday(year, 8) : lastMonday(year, 8)],
    ...(scotland ? [['St Andrew’s Day', utc(year, 11, 30)]] : []),
    ['Christmas Day', utc(year, 12, 25)],
    ['Boxing Day', utc(year, 12, 26)],
  ]
  const taken = new Set(days.filter(([, d]) => !atWeekend(d)).map(([, d]) => iso(d)))
  return days.map(([name, d]) => {
    if (!atWeekend(d)) return { date: iso(d), name }
    let sub = plus(d, 1)
    while (atWeekend(sub) || taken.has(iso(sub))) sub = plus(sub, 1)
    taken.add(iso(sub))
    return { date: iso(sub), name: `${name} (substitute day)` }
  }).sort((a, b) => a.date.localeCompare(b.date))
}

// The days themselves stay holidays when their bank holiday moves to a
// weekday: nobody runs a Saturday club on Christmas Day.
const ALWAYS = { '01-01': 'New Year’s Day', '12-25': 'Christmas Day', '12-26': 'Boxing Day' }

/**
 * Every day off from `from` to `to`, both included, as a Map of date to name:
 * the bank holidays, and New Year's Day, Christmas Day and Boxing Day (and 2
 * January in Scotland) whatever day of the week they fall on.
 */
export function holidaysBetween(from, to, nation = 'england-and-wales') {
  const off = new Map()
  if (!from || !to || to < from) return off
  for (let y = +from.slice(0, 4); y <= +to.slice(0, 4); y++) {
    const always = nation === 'scotland' ? { ...ALWAYS, '01-02': '2nd January' } : ALWAYS
    const all = [...bankHolidays(y, nation), ...Object.entries(always).map(([md, name]) => ({ date: `${y}-${md}`, name }))]
    for (const h of all) if (h.date >= from && h.date <= to && !off.has(h.date)) off.set(h.date, h.name)
  }
  return new Map([...off].sort(([a], [b]) => a.localeCompare(b)))
}
