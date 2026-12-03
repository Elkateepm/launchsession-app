// A reflection half-written on a phone survives the phone locking, the browser
// reloading or the lead walking away to lock up.
//
// Drafts live on this device only, per organisation and session, and go when
// the reflection is saved or after a week. They can hold notes about young
// people, so they are never kept longer than that, and storage that is blocked
// (private browsing, a locked-down work phone) simply means no draft.

const PREFIX = 'ls-reflect-draft:'
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000

const key = (orgId, sessionId) => `${PREFIX}${orgId}:${sessionId}`

const store = () => {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

/** Whether a draft has anything in it worth offering back. */
export function draftHasContent(form = {}, actions = []) {
  const typed = Object.entries(form).some(([k, v]) => {
    if (k.endsWith('_rating')) return Number(v) > 0
    if (Array.isArray(v)) return v.length > 0
    if (typeof v === 'boolean') return v
    return typeof v === 'string' && v.trim().length > 0
  })
  return typed || actions.some(a => a?.title?.trim())
}

export function saveDraft(orgId, sessionId, { form, actions, mode }, now = Date.now()) {
  const s = store()
  if (!s || !orgId || !sessionId) return
  try {
    if (!draftHasContent(form, actions)) { s.removeItem(key(orgId, sessionId)); return }
    s.setItem(key(orgId, sessionId), JSON.stringify({ form, actions, mode, savedAt: now }))
  } catch { /* full or blocked: the draft is a convenience */ }
}

/**
 * The draft for a session, or null. A draft older than the saved reflection
 * is stale (someone finished it on another device) and is thrown away.
 */
export function loadDraft(orgId, sessionId, { existingUpdatedAt = null, now = Date.now() } = {}) {
  const s = store()
  if (!s || !orgId || !sessionId) return null
  try {
    const raw = s.getItem(key(orgId, sessionId))
    if (!raw) return null
    const draft = JSON.parse(raw)
    const stale = !draft?.savedAt || now - draft.savedAt > DRAFT_TTL_MS
      || (existingUpdatedAt && new Date(existingUpdatedAt).getTime() >= draft.savedAt)
    if (stale || !draft.form) { s.removeItem(key(orgId, sessionId)); return null }
    return draft
  } catch { return null }
}

export function clearDraft(orgId, sessionId) {
  const s = store()
  if (!s || !orgId || !sessionId) return
  try { s.removeItem(key(orgId, sessionId)) } catch { /* nothing to do */ }
}

/** Sweep out every expired draft, so a shared phone does not keep old notes. */
export function pruneDrafts(now = Date.now()) {
  const s = store()
  if (!s) return
  try {
    const keys = []
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k?.startsWith(PREFIX)) keys.push(k) }
    keys.forEach(k => {
      try {
        const d = JSON.parse(s.getItem(k))
        if (!d?.savedAt || now - d.savedAt > DRAFT_TTL_MS) s.removeItem(k)
      } catch { s.removeItem(k) }
    })
  } catch { /* blocked storage */ }
}
