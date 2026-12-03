import { useEffect, useMemo, useRef } from 'react'

// Turns "reload now" requests into at most one reload in flight and at most
// one start every `minGapMs`. Requests that arrive while a reload is running,
// or too soon after one started, collapse into a single trailing reload.
//
// Why: Home reloads a dozen org-wide queries (every session, attendance row
// and young person) whenever any of eight tables changes. Taking a register
// changes attendance once per tick, so on 30 Nov 2026 every open Home page
// fired the whole set several times a second for Livity (1,700 attendance
// rows, 300 young people) and the database queue overflowed into 504s for
// half an hour.
export function createCoalescedReload(run, minGapMs, { now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let running = false
  let pending = false
  let lastStart = -Infinity
  let timer = null
  let stopped = false

  const start = () => {
    timer = null
    if (stopped) return
    if (running) { pending = true; return }
    const wait = lastStart + minGapMs - now()
    if (wait > 0) { timer = setTimer(start, wait); return }
    running = true
    pending = false
    lastStart = now()
    let result
    try { result = run() } catch (e) { result = null }
    Promise.resolve(result).catch(() => {}).then(() => {
      running = false
      if (pending && !stopped) request()
    })
  }

  function request() {
    if (stopped) return
    if (running) { pending = true; return }
    if (timer) return            // a reload is already scheduled
    start()
  }

  request.stop = () => { stopped = true; if (timer) clearTimer(timer); timer = null }
  return request
}

// The hook: a stable request function for the latest `run`.
export function useCoalescedReload(run, minGapMs) {
  const runRef = useRef(run)
  runRef.current = run
  const request = useMemo(() => createCoalescedReload(() => runRef.current(), minGapMs), [minGapMs])
  useEffect(() => () => request.stop(), [request])
  return request
}
