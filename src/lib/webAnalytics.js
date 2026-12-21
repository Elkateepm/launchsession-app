// Vercel Web Analytics: page-view counts, no cookies, nothing stored on the
// device. The Privacy and Cookie policies describe exactly this, so change
// them too if this changes.
//
// The script is served from our own origin (/_vercel/insights), which the CSP
// already allows under 'self'. It only runs on the real LaunchSession hosts:
// not on localhost, branch previews or inside the installed (Capacitor) app,
// where /_vercel does not exist.
//
// Many links carry a personal token or a record id (/fees/<token>,
// /update-details/<token>, /forms/<org>/<form>). Before anything is sent the
// address is cut to its first part, with every later part replaced by ":id",
// and the query string and #hash are dropped. Statistics then say "someone
// opened a fees page", never whose.

const HOSTS = /(^|\.)launchsession\.co\.uk$/i

// Later path parts that are fixed words, not ids, and are safe to keep.
const FIXED_PARTS = new Set(['accept-invite'])

// A first part that looks like an id or token rather than a page name.
const LOOKS_LIKE_ID = /^[0-9a-f-]{16,}$|^[A-Za-z0-9_-]{24,}$|\d{4,}/

export function redactUrl(href) {
  let url
  try {
    url = new URL(href)
  } catch {
    return null
  }
  const parts = url.pathname.split('/').filter(Boolean).map((part, i) => {
    if (i === 0) return LOOKS_LIKE_ID.test(part) ? ':id' : part
    return FIXED_PARTS.has(part) ? part : ':id'
  })
  return `${url.origin}/${parts.join('/')}`
}

export function beforeSend(event) {
  const url = redactUrl(event && event.url)
  return url ? { ...event, url } : null
}

export function shouldLoadAnalytics(win = typeof window !== 'undefined' ? window : undefined) {
  if (!win || !win.location) return false
  if (win.Capacitor?.isNativePlatform?.()) return false
  return HOSTS.test(win.location.hostname)
}

export function initWebAnalytics(win = typeof window !== 'undefined' ? window : undefined) {
  if (!shouldLoadAnalytics(win)) return false
  const doc = win.document
  if (doc.querySelector('script[data-ls-analytics]')) return true
  // The queue the script reads when it loads; beforeSend must be in it first.
  win.va = win.va || function va() { (win.vaq = win.vaq || []).push(arguments) }
  win.va('beforeSend', beforeSend)
  const script = doc.createElement('script')
  script.src = '/_vercel/insights/script.js'
  script.defer = true
  script.setAttribute('data-ls-analytics', '')
  doc.head.appendChild(script)
  return true
}
