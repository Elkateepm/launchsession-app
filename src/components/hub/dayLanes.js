// Rows for Home's day spine. Sessions drawn at their times on one row sat on
// top of each other when they overlapped: two clubs at 15:00-17:00 rendered as
// one block of unreadable, superimposed text. Each session now goes on the
// first row free at its start, so overlapping ones stack and the rest share.
//
// `minMinutes` is how much of the day a block's minimum on-screen width
// covers, so two short sessions that do not overlap in time but would touch
// on screen are kept apart too.

const toMin = t => {
  if (!t) return null
  const [h, m] = String(t).split(':').map(Number)
  return Number.isFinite(h) ? h * 60 + (Number.isFinite(m) ? m : 0) : null
}

export function dayLanes(sessions = [], { minMinutes = 0, defaultLength = 90 } = {}) {
  const items = sessions
    .map(s => ({ id: s.id, start: toMin(s.start_time), end: toMin(s.end_time) }))
    .filter(x => x.start != null)
    .map(x => ({ ...x, end: Math.max(x.end != null && x.end > x.start ? x.end : x.start + defaultLength, x.start + minMinutes) }))
    .sort((a, b) => a.start - b.start || a.end - b.end)
  const laneEnds = []
  const laneOf = {}
  for (const it of items) {
    let lane = laneEnds.findIndex(end => end <= it.start)
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(it.end) } else laneEnds[lane] = it.end
    laneOf[it.id] = lane
  }
  return { laneOf, lanes: Math.max(1, laneEnds.length) }
}
