import { createCoalescedReload } from './coalescedReload'

// A controllable clock and timer queue, so the rules can be checked exactly.
function harness(gap = 10000) {
  let t = 0
  const timers = []
  const calls = []
  const resolvers = []
  const run = () => { calls.push(t); return new Promise(r => resolvers.push(r)) }
  const req = createCoalescedReload(run, gap, {
    now: () => t,
    setTimer: (fn, ms) => { const h = { at: t + ms, fn }; timers.push(h); return h },
    clearTimer: h => { const i = timers.indexOf(h); if (i >= 0) timers.splice(i, 1) },
  })
  const advance = async ms => {
    t += ms
    for (;;) {
      timers.sort((a, b) => a.at - b.at)
      if (!timers.length || timers[0].at > t) break
      timers.shift().fn()
      await Promise.resolve()
    }
  }
  const finish = async () => { resolvers.shift()(); for (let i = 0; i < 5; i++) await Promise.resolve() }
  return { req, calls, advance, finish, timers }
}

test('the first request runs straight away', () => {
  const h = harness()
  h.req()
  expect(h.calls).toEqual([0])
})

test('a burst while running becomes one trailing reload, after the gap', async () => {
  const h = harness()
  h.req()
  for (let i = 0; i < 40; i++) h.req()   // a register being taken
  await h.advance(500)
  await h.finish()                       // first reload done at 0.5s
  expect(h.calls).toEqual([0])           // not yet: too soon after the last start
  await h.advance(9500)
  expect(h.calls).toEqual([0, 10000])
  await h.finish()
  await h.advance(60000)
  expect(h.calls).toEqual([0, 10000])    // nothing more was asked for
})

test('requests after a quiet spell run at once', async () => {
  const h = harness()
  h.req(); await h.finish()
  await h.advance(15000)
  h.req()
  expect(h.calls).toEqual([0, 15000])
})

test('a request soon after a finished reload waits for the gap, once', async () => {
  const h = harness()
  h.req(); await h.finish()
  await h.advance(2000)
  h.req(); h.req(); h.req()
  expect(h.calls).toEqual([0])
  await h.advance(8000)
  expect(h.calls).toEqual([0, 10000])
})

test('a slow reload never overlaps the next one', async () => {
  const h = harness()
  h.req()
  await h.advance(20000)                 // still running after 20s
  h.req()
  expect(h.calls).toEqual([0])
  await h.finish()
  expect(h.calls).toEqual([0, 20000])
})

test('a failed reload does not stop later ones', async () => {
  let t = 0
  const calls = []
  const req = createCoalescedReload(() => { calls.push(t); return Promise.reject(new Error('504')) }, 1000, { now: () => t })
  req()
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve()
  t = 5000
  req()
  expect(calls).toEqual([0, 5000])
})

test('stop cancels a scheduled reload', async () => {
  const h = harness()
  h.req(); await h.finish()
  await h.advance(1000)
  h.req()
  h.req.stop()
  await h.advance(20000)
  expect(h.calls).toEqual([0])
})
