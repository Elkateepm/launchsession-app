import { isChunkLoadError, shouldAttemptRecovery, installChunkRecovery } from './appUpdate'

describe('isChunkLoadError', () => {
  it('recognises webpack/CRA chunk failures', () => {
    expect(isChunkLoadError('Loading chunk 58 failed.')).toBe(true)
    expect(isChunkLoadError('ChunkLoadError: Loading chunk vendors failed')).toBe(true)
  })

  it('recognises dynamic import failures', () => {
    expect(isChunkLoadError('Failed to fetch dynamically imported module: https://app.launchsession.co.uk/static/js/58.js')).toBe(true)
    expect(isChunkLoadError('Importing a module script failed.')).toBe(true)
  })

  it('ignores unrelated errors', () => {
    expect(isChunkLoadError('Network request failed')).toBe(false)
    expect(isChunkLoadError('')).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
  })
})

describe('shouldAttemptRecovery', () => {
  it('allows the first attempt', () => {
    expect(shouldAttemptRecovery(100000, 0)).toBe(true)
    expect(shouldAttemptRecovery(100000, null)).toBe(true)
  })

  it('blocks a second attempt inside the guard window', () => {
    expect(shouldAttemptRecovery(100000, 90000)).toBe(false)
  })

  it('allows a new attempt after the guard window', () => {
    expect(shouldAttemptRecovery(200000, 100000)).toBe(true)
  })
})

describe('installChunkRecovery', () => {
  const originalReload = window.location.reload

  beforeEach(() => {
    jest.useFakeTimers()
    window.sessionStorage.clear()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: jest.fn() },
    })
  })

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: originalReload },
    })
    jest.useRealTimers()
  })

  it('reloads once when a retired /static/ asset fails, then guards against loops', () => {
    installChunkRecovery()
    const script = document.createElement('script')
    script.src = 'https://app.launchsession.co.uk/static/js/58.abc123.chunk.js'
    document.body.appendChild(script)
    script.dispatchEvent(new Event('error'))
    expect(window.location.reload).toHaveBeenCalledTimes(1)

    // A second failure straight away must not reload again.
    script.dispatchEvent(new Event('error'))
    expect(window.location.reload).toHaveBeenCalledTimes(1)
  })

  it('ignores asset errors outside /static/', () => {
    installChunkRecovery()
    const img = document.createElement('img')
    img.src = 'https://app.launchsession.co.uk/logo.png'
    document.body.appendChild(img)
    img.dispatchEvent(new Event('error'))
    expect(window.location.reload).not.toHaveBeenCalled()
  })
})
