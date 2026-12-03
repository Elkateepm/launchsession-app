import { supabase } from './supabase'

// The organisation's policies & procedures library (org_policies, files in
// the private org-policies bucket). Shared by the Office page, the
// Safeguarding Hub, Settings, the volunteer portal and sign-up, so the
// safeguarding policy is the same document wherever someone opens it.

export const POLICY_BUCKET = 'org-policies'

export const POLICY_CATEGORIES = [
  { key: 'safeguarding', label: 'Safeguarding', icon: '🛡️' },
  { key: 'health_safety', label: 'Health & safety', icon: '⚠️' },
  { key: 'first_aid', label: 'First aid & medical', icon: '💊' },
  { key: 'behaviour', label: 'Behaviour', icon: '🤝' },
  { key: 'online_safety', label: 'Online safety', icon: '💻' },
  { key: 'data_protection', label: 'Data protection & privacy', icon: '🔒' },
  { key: 'equality', label: 'Equality & inclusion', icon: '❤️' },
  { key: 'staff_conduct', label: 'Staff & volunteer conduct', icon: '🧑‍💼' },
  { key: 'complaints', label: 'Complaints', icon: '💬' },
  { key: 'whistleblowing', label: 'Whistleblowing', icon: '📣' },
  { key: 'other', label: 'Other', icon: '📄' },
]
export const categoryOf = key => POLICY_CATEGORIES.find(c => c.key === key) || POLICY_CATEGORIES[POLICY_CATEGORIES.length - 1]

// What the bucket accepts (it refuses anything else), for the file picker.
export const POLICY_ACCEPT = '.pdf,.doc,.docx,.odt,.rtf,.txt,.png,.jpg,.jpeg,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.oasis.opendocument.text,application/rtf,text/plain,image/png,image/jpeg'
export const POLICY_MAX_BYTES = 20 * 1024 * 1024

const MANAGERS = ['owner', 'admin', 'manager']
export const canManagePolicies = role => MANAGERS.includes(role)

export function checkPolicyFile(file) {
  if (!file) return 'Choose a file first.'
  if (file.size > POLICY_MAX_BYTES) return 'That file is over 20MB. Save it as a PDF, or make it smaller, and try again.'
  const ok = /\.(pdf|docx?|odt|rtf|txt|png|jpe?g)$/i.test(file.name || '')
  if (!ok) return 'That kind of file can\'t be added. Use a PDF or a Word document.'
  return null
}

// "Safeguarding_Policy_v3 (final).pdf" -> "Safeguarding Policy v3 (final)"
export function titleFromFileName(name = '') {
  return name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)
}

const safeName = name => (name || 'policy').normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-120) || 'policy'
const newId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

const contentTypeFor = file => file.type || ({
  pdf: 'application/pdf', doc: 'application/msword', rtf: 'application/rtf', txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
}[(file.name || '').split('.').pop().toLowerCase()] || 'application/octet-stream')

// Uploads to a folder of its own, so a replacement never overwrites the file
// someone may have open, and stores what the row needs.
export async function uploadPolicyFile(orgId, file) {
  const problem = checkPolicyFile(file)
  if (problem) throw new Error(problem)
  const path = `${orgId}/${newId()}/${safeName(file.name)}`
  const contentType = contentTypeFor(file)
  const { error } = await supabase.storage.from(POLICY_BUCKET).upload(path, file, { contentType, upsert: false })
  if (error) throw new Error(friendlyError(error))
  return { file_path: path, file_name: (file.name || 'policy').slice(0, 255), file_type: contentType, file_size: file.size ?? null }
}

export function friendlyError(error) {
  const msg = String(error?.message || error || '')
  if (/ORG_BILLING_LOCKED|read-only/i.test(msg)) return 'Your organisation is read-only because its plan has ended. An owner or admin can choose a plan in Settings → Billing.'
  if (/row-level security|not allowed|permission|42501|Unauthorized|403/i.test(msg)) return 'Only owners, admins and managers can change policies.'
  if (/mime|type/i.test(msg)) return 'That kind of file can\'t be added. Use a PDF or a Word document.'
  if (/size|too large|413/i.test(msg)) return 'That file is over 20MB.'
  return 'That didn\'t save. Check your connection and try again.'
}

export async function loadPolicies(orgId) {
  const { data, error } = await supabase.from('org_policies').select('*').eq('org_id', orgId)
    .order('is_safeguarding_policy', { ascending: false }).order('title')
  if (error) throw error
  return data || []
}

export async function loadSafeguardingPolicy(orgId) {
  if (!orgId) return null
  const { data } = await supabase.from('org_policies').select('*').eq('org_id', orgId).eq('is_safeguarding_policy', true).maybeSingle()
  return data || null
}

const PICK = ['title', 'category', 'summary', 'audience', 'is_safeguarding_policy', 'version_label', 'approved_on', 'review_due']
const clean = fields => Object.fromEntries(PICK.filter(k => k in fields).map(k => {
  const v = fields[k]
  return [k, typeof v === 'string' ? (v.trim() || null) : v]
}))

// Adds a policy, or updates one. A new file replaces the old one, which is
// removed once the row points at the new file.
export async function savePolicy({ orgId, policy, fields, file }) {
  let uploaded = null
  if (file) uploaded = await uploadPolicyFile(orgId, file)
  const row = { ...clean(fields), ...(uploaded || {}) }
  if (row.is_safeguarding_policy) { row.audience = 'everyone'; row.category = row.category || 'safeguarding' }
  if (!row.title) row.title = titleFromFileName(uploaded?.file_name || policy?.file_name) || 'Policy'
  const query = policy
    ? supabase.from('org_policies').update(row).eq('id', policy.id).select().single()
    : supabase.from('org_policies').insert({ org_id: orgId, ...row }).select().single()
  const { data, error } = await query
  if (error) {
    if (uploaded) await supabase.storage.from(POLICY_BUCKET).remove([uploaded.file_path]).catch(() => {})
    throw new Error(friendlyError(error))
  }
  if (uploaded && policy?.file_path && policy.file_path !== uploaded.file_path) {
    await supabase.storage.from(POLICY_BUCKET).remove([policy.file_path]).catch(() => {})
  }
  return data
}

export async function deletePolicy(policy) {
  const { error } = await supabase.from('org_policies').delete().eq('id', policy.id)
  if (error) throw new Error(friendlyError(error))
  await supabase.storage.from(POLICY_BUCKET).remove([policy.file_path]).catch(() => {})
}

export async function makeSafeguardingPolicy(policy) {
  const { error } = await supabase.from('org_policies').update({ is_safeguarding_policy: true, audience: 'everyone' }).eq('id', policy.id)
  if (error) throw new Error(friendlyError(error))
}

// Opens the document in a new tab and records that this person read it.
// The tab is opened before the link is signed: Safari blocks a window opened
// after an await.
export async function openPolicy(policy) {
  if (!policy?.file_path) return false
  let win = null
  try { win = window.open('', '_blank') } catch (e) { win = null }
  const { data, error } = await supabase.storage.from(POLICY_BUCKET).createSignedUrl(policy.file_path, 300)
  if (error || !data?.signedUrl) { try { win?.close() } catch (e) { /* already gone */ } return false }
  if (win) { try { win.opener = null } catch (e) { /* cross-origin */ } win.location.href = data.signedUrl }
  else window.location.assign(data.signedUrl)
  try { Promise.resolve(supabase.rpc('mark_policy_read', { p_policy: policy.id })).catch(() => {}) } catch (e) { /* recording a read never blocks reading */ }
  return true
}

const DAY = 86400000
// 'overdue' once the review date has passed, 'soon' within 30 days.
export function reviewState(policy, today = new Date()) {
  if (!policy?.review_due) return null
  const due = new Date(`${policy.review_due}T00:00:00`)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.round((due - start) / DAY)
  if (days < 0) return { kind: 'overdue', days, label: 'Review overdue' }
  if (days <= 30) return { kind: 'soon', days, label: days === 0 ? 'Review due today' : `Review in ${days} day${days === 1 ? '' : 's'}` }
  return null
}

// Who should read a policy, and who has read the current file.
export function readStatus(policy, members = [], reads = []) {
  const forStaff = ['owner', 'admin', 'manager', 'staff']
  const audience = members.filter(m => policy.audience === 'staff' ? forStaff.includes(m.role) : true)
  const since = new Date(policy.file_updated_at || policy.created_at || 0)
  const readers = new Map(reads.filter(r => r.policy_id === policy.id && new Date(r.read_at) >= since).map(r => [r.user_id, r.read_at]))
  return {
    total: audience.length,
    read: audience.filter(m => readers.has(m.id)).map(m => ({ ...m, read_at: readers.get(m.id) })),
    notRead: audience.filter(m => !readers.has(m.id)),
  }
}

export function defaultReviewDate(from = new Date()) {
  const d = new Date(from.getFullYear() + 1, from.getMonth(), from.getDate())
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const ukDate = iso => (iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
