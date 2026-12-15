/**
 * @jest-environment node
 *
 * The service worker is a hand-written static file, not a module, so it is
 * loaded into a vm with mocked `self`, `caches` and `fetch` and its fetch
 * handler is driven directly. These tests pin the two failures seen live
 * in Chrome on 12 Dec 2026: Cache.put throwing on 206 partial responses,
 * and respondWith settling on undefined ("Failed to convert value to
 * 'Response'") when the network failed with an empty cache.
 */
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const ORIGIN = 'https://app.launchsession.co.uk'

// Jest's sandbox does not expose Node's fetch globals, so the worker gets
// this stand-in: the fetch handler only reads status/ok and clones.
class FakeResponse {
  constructor(body = '', { status = 200 } = {}) {
    this.body = body
    this.status = status
    this.ok = status >= 200 && status < 300
  }
  clone() { return new FakeResponse(this.body, { status: this.status }) }
}

function loadWorker({ cached, putImpl } = {}) {
  const handlers = {}
  const cache = { put: jest.fn(putImpl || (() => Promise.resolve())) }
  const caches = {
    open: jest.fn(() => Promise.resolve(cache)),
    match: jest.fn(() => Promise.resolve(cached)),
    keys: jest.fn(() => Promise.resolve([])),
    delete: jest.fn(() => Promise.resolve(true)),
  }
  const self = {
    addEventListener: (type, fn) => { handlers[type] = fn },
    location: { origin: ORIGIN },
    registration: { showNotification: jest.fn() },
    clients: { matchAll: jest.fn(() => Promise.resolve([])), claim: jest.fn(), openWindow: jest.fn() },
    skipWaiting: jest.fn(),
  }
  const sandbox = { self, caches, fetch: jest.fn(), URL, Response: FakeResponse, console }
  vm.createContext(sandbox)
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../public/service-worker.js'), 'utf8'), sandbox)
  return { handlers, cache, caches, fetchMock: sandbox.fetch }
}

const request = (over = {}) => ({
  method: 'GET',
  url: `${ORIGIN}/static/js/main.js`,
  mode: 'cors',
  headers: { has: () => false },
  ...over,
})

const dispatch = (handlers, req) => {
  let settled
  handlers.fetch({ request: req, respondWith: (p) => { settled = Promise.resolve(p) } })
  return settled
}

const flush = () => new Promise((r) => setImmediate(r))

test('a 206 partial response is served but never cached (navigate)', async () => {
  const { handlers, cache, fetchMock } = loadWorker()
  fetchMock.mockResolvedValue(new FakeResponse('partial', { status: 206 }))
  const res = await dispatch(handlers, request({ mode: 'navigate', url: `${ORIGIN}/dashboard` }))
  await flush()
  expect(res.status).toBe(206)
  expect(cache.put).not.toHaveBeenCalled()
})

test('a 206 partial response is served but never cached (static asset)', async () => {
  const { handlers, cache, fetchMock } = loadWorker()
  fetchMock.mockResolvedValue(new FakeResponse('partial', { status: 206 }))
  const res = await dispatch(handlers, request())
  await flush()
  expect(res.status).toBe(206)
  expect(cache.put).not.toHaveBeenCalled()
})

test('a complete 200 response is cached', async () => {
  const { handlers, cache, fetchMock } = loadWorker()
  fetchMock.mockResolvedValue(new FakeResponse('ok', { status: 200 }))
  const res = await dispatch(handlers, request())
  await flush()
  expect(res.status).toBe(200)
  expect(cache.put).toHaveBeenCalledTimes(1)
})

test('a range request is never cached, even on a 200', async () => {
  const { handlers, cache, fetchMock } = loadWorker()
  fetchMock.mockResolvedValue(new FakeResponse('ok', { status: 200 }))
  await dispatch(handlers, request({ headers: { has: (h) => h === 'range' } }))
  await flush()
  expect(cache.put).not.toHaveBeenCalled()
})

test('a failing cache.put does not break the response', async () => {
  const { handlers, fetchMock } = loadWorker({ putImpl: () => Promise.reject(new Error('put refused')) })
  fetchMock.mockResolvedValue(new FakeResponse('ok', { status: 200 }))
  const res = await dispatch(handlers, request())
  await flush()
  expect(res.status).toBe(200)
})

test('offline navigation with an empty cache resolves a real 503 Response', async () => {
  const { handlers, fetchMock } = loadWorker({ cached: undefined })
  fetchMock.mockRejectedValue(new Error('offline'))
  const res = await dispatch(handlers, request({ mode: 'navigate', url: `${ORIGIN}/dashboard` }))
  expect(res).toBeInstanceOf(FakeResponse)
  expect(res.status).toBe(503)
})

test('offline static asset with an empty cache resolves a real 504 Response', async () => {
  const { handlers, fetchMock } = loadWorker({ cached: undefined })
  fetchMock.mockRejectedValue(new Error('offline'))
  const res = await dispatch(handlers, request())
  expect(res).toBeInstanceOf(FakeResponse)
  expect(res.status).toBe(504)
})

test('offline static asset falls back to the cached copy', async () => {
  const cached = new FakeResponse('cached', { status: 200 })
  const { handlers, fetchMock } = loadWorker({ cached })
  fetchMock.mockRejectedValue(new Error('offline'))
  const res = await dispatch(handlers, request())
  expect(res).toBe(cached)
})
