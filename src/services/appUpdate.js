// Keeps installed/open copies of LaunchSession current after a deploy.
//
// Two failure modes this guards against, both seen in the wild:
//  1. An open tab keeps running the previous build indefinitely, missing
//     fixes (and eventually calling APIs the new build changed).
//  2. A tab from the previous build lazy-loads a JS chunk that the deploy
//     retired; the request 404s and the screen goes blank. The guarded
//     one-time reload below recovers instead of stranding the user.
//
// The service worker no longer activates a new version by itself: it waits,
// this module shows an "update available" prompt, and only the user's tap
// swaps versions (mid-register is the wrong moment to reload a shell).

const RECOVERY_KEY = 'ls-chunk-recovery-at'
const RECOVERY_WINDOW_MS = 60 * 1000
const UPDATE_CHECK_THROTTLE_MS = 15 * 60 * 1000

export function isChunkLoadError(message) {
  if (!message) return false
  const text = String(message)
  return /Loading chunk [\w-]+ failed/i.test(text) ||
    /ChunkLoadError/i.test(text) ||
    /Failed to fetch dynamically imported module/i.test(text) ||
    /Importing a module script failed/i.test(text) ||
    /error loading dynamically imported module/i.test(text)
}

export function shouldAttemptRecovery(now, lastAttemptAt) {
  if (!lastAttemptAt) return true
  return now - lastAttemptAt >= RECOVERY_WINDOW_MS
}

function attemptRecovery() {
  try {
    const last = Number(window.sessionStorage.getItem(RECOVERY_KEY)) || 0
    if (!shouldAttemptRecovery(Date.now(), last)) return
    window.sessionStorage.setItem(RECOVERY_KEY, String(Date.now()))
  } catch (e) {
    // sessionStorage unavailable (private mode quirks): still reload once —
    // a blank screen is worse than a possible second reload.
  }
  window.location.reload()
}

export function installChunkRecovery() {
  if (typeof window === 'undefined') return

  // A <script>/<link> for a retired hashed asset fails as an element error,
  // which does not bubble — capture phase is required to see it.
  window.addEventListener('error', (event) => {
    const target = event && event.target
    const url = target && (target.src || target.href)
    if (url && url.includes('/static/')) attemptRecovery()
  }, true)

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event && event.reason
    if (isChunkLoadError(reason && (reason.message || reason))) attemptRecovery()
  })

  // The app clearly loaded, so a future chunk failure is a new incident,
  // not a reload loop — clear the guard once we're safely up.
  window.setTimeout(() => {
    try { window.sessionStorage.removeItem(RECOVERY_KEY) } catch (e) {}
  }, 10000)
}

function showUpdatePrompt(worker) {
  if (typeof document === 'undefined') return
  if (document.getElementById('ls-update-prompt')) return

  const bar = document.createElement('div')
  bar.id = 'ls-update-prompt'
  bar.setAttribute('role', 'status')
  bar.style.cssText = [
    'position:fixed', 'left:12px', 'right:12px',
    'bottom:calc(env(safe-area-inset-bottom, 0px) + 84px)',
    'z-index:9999', 'display:flex', 'align-items:center', 'gap:12px',
    'background:#06091A', 'color:#FFFFFF', 'border-radius:14px',
    'padding:12px 14px', 'box-shadow:0 8px 30px rgba(0,0,0,0.35)',
    'font-family:inherit', 'font-size:14px', 'line-height:1.35',
    'max-width:520px', 'margin:0 auto',
  ].join(';')

  const text = document.createElement('div')
  text.style.cssText = 'flex:1;min-width:0'
  text.textContent = 'A new version of LaunchSession is ready.'

  const refresh = document.createElement('button')
  refresh.type = 'button'
  refresh.textContent = 'Refresh'
  refresh.style.cssText = [
    'min-height:44px', 'min-width:44px', 'padding:0 16px',
    'border:none', 'border-radius:10px', 'background:#FFFFFF',
    'color:#06091A', 'font-weight:700', 'font-size:14px', 'cursor:pointer',
  ].join(';')
  refresh.addEventListener('click', () => {
    refresh.disabled = true
    refresh.textContent = 'Updating…'
    // controllerchange (wired in initAppUpdates) performs the reload.
    worker.postMessage({ type: 'SKIP_WAITING' })
  })

  const dismiss = document.createElement('button')
  dismiss.type = 'button'
  dismiss.setAttribute('aria-label', 'Dismiss update prompt')
  dismiss.textContent = '✕'
  dismiss.style.cssText = [
    'min-height:44px', 'min-width:44px', 'border:none',
    'background:transparent', 'color:#FFFFFF', 'font-size:16px',
    'cursor:pointer',
  ].join(';')
  dismiss.addEventListener('click', () => bar.remove())

  bar.appendChild(text)
  bar.appendChild(refresh)
  bar.appendChild(dismiss)
  document.body.appendChild(bar)
}

export function initAppUpdates(registration) {
  if (!registration || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return

  // A worker may already be waiting (update found on a previous visit).
  if (registration.waiting && navigator.serviceWorker.controller) {
    showUpdatePrompt(registration.waiting)
  }

  registration.addEventListener('updatefound', () => {
    const worker = registration.installing
    if (!worker) return
    worker.addEventListener('statechange', () => {
      // 'installed' + an existing controller = an update is waiting.
      // Without a controller this is the first install — nothing to offer.
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        showUpdatePrompt(worker)
      }
    })
  })

  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return
    reloading = true
    window.location.reload()
  })

  // Browsers throttle their own update checks (up to 24h in some cases),
  // which is how a phone can sit on a retired build all day. Check when
  // the user comes back to the app, throttled so it stays cheap.
  let lastCheck = 0
  const checkForUpdate = () => {
    const now = Date.now()
    if (now - lastCheck < UPDATE_CHECK_THROTTLE_MS) return
    lastCheck = now
    registration.update().catch(() => {})
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkForUpdate()
  })
  window.addEventListener('focus', checkForUpdate)
}
