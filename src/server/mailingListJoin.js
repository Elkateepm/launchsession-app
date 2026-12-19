import { createHash, timingSafeEqual } from 'crypto'
import { mailingListEmail } from '../lib/mailingListEmail.js'
import { privacyUrl } from '../lib/privacyLink.js'

// The public mailing-list form (/subscribe/<slug>) posts here, and so do
// the pop-up an organisation embeds on its own website
// (public/embed/mailing-list.js) and the sign-up form on a website run from
// the Website tab (joinMailingListFromWebsite, server to server with the
// website's key).
//
// Nothing from the browser decides who is emailed or what it says: the
// address only ever receives a confirmation, the link's token is made and read
// in the database (join_mailing_list is service_role only), and the copy is
// built here. Every accepted request gets the same answer, so neither form
// can be used to find out who is already on a list.
//
// The pop-up is cross-origin by design -- it runs on the organisation's own
// website -- so its two types answer CORS preflights and reflect the calling
// origin, never with credentials. When the organisation has named its
// website in "Your mailing list", only that origin (and its www/non-www
// twin) is answered; otherwise any https origin may embed the pop-up, which
// is safe because joining still needs the emailed link clicked and the
// consent tick names the organisation. The sign-up page keeps its original
// same-origin rule.

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/i
const invalid = 'Please check your first name and email address.'
const invalidPopup = 'Please check your email address.'
const unavailable = 'We could not send the confirmation email just now. Please try again in a few minutes.'

// An origin we will talk to at all: https anywhere, or http on localhost so
// an organisation (or we) can test the pop-up before it goes live.
export function popupOriginAllowed(origin) {
  if (typeof origin !== 'string') return false
  if (/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(origin)) return true
  return /^http:\/\/(localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/i.test(origin)
}

const bareHost = (origin) => String(origin || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').toLowerCase()

// Does this calling origin match the website the organisation named?
// www.example.org and example.org are the same website to everyone except
// a string comparison.
export function originMatchesWebsite(origin, websiteOrigin) {
  if (!websiteOrigin) return true
  return bareHost(origin) === bareHost(websiteOrigin)
}

function cors(res, origin) {
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Max-Age', '86400')
  res.setHeader('Vary', 'Origin')
}

// The organisation and its pop-up settings, or null when there is no such
// mailing list. Settings come back null when the organisation has never
// saved any, which means the pop-up is off.
async function popupOrg(client, slug) {
  const { data: org, error } = await client.from('organisations')
    .select('id, name, slug, status, primary_color, secondary_color, logo_url, privacy_url')
    .eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!org || !['active', 'trial'].includes(org.status)) return null
  const { data: settings, error: settingsErr } = await client.from('mailing_list_popup_settings')
    .select('enabled, delay_seconds, scroll_percent, quiet_days, website_origin')
    .eq('org_id', org.id).maybeSingle()
  if (settingsErr) throw settingsErr
  return { org, settings: settings || null }
}

// What the embedded script needs to draw itself, and nothing more: the
// organisation's public name, colours and logo (the same fields
// organisations_public already shows on the sign-up page), its privacy
// link, and the trigger settings. A pop-up that is off, or called from a
// website the organisation did not name, is told so plainly and the script
// quietly does nothing.
export async function mailingListPopupConfig(req, res, client) {
  const origin = req.headers.origin
  if (!popupOriginAllowed(origin)) return res.status(403).json({ error: 'Please use the sign-up form.' })
  const slug = typeof req.query?.slug === 'string' ? req.query.slug : ''
  if (!SLUG_RE.test(slug)) { cors(res, origin); return res.status(200).json({ enabled: false }) }
  try {
    const found = await popupOrg(client, slug)
    if (!found || !found.settings?.enabled || !originMatchesWebsite(origin, found.settings.website_origin)) {
      cors(res, origin)
      return res.status(200).json({ enabled: false })
    }
    const { org, settings } = found
    cors(res, origin)
    res.setHeader('Cache-Control', 'public, max-age=60')
    return res.status(200).json({
      enabled: true,
      slug: org.slug,
      org_name: org.name,
      primary_color: org.primary_color || '#1B9AAA',
      secondary_color: org.secondary_color || '#123B30',
      logo_url: org.logo_url || null,
      privacy_url: privacyUrl(org),
      delay_seconds: settings.delay_seconds,
      scroll_percent: settings.scroll_percent,
      quiet_days: settings.quiet_days,
    })
  } catch {
    cors(res, origin)
    return res.status(503).json({ enabled: false })
  }
}

// The CORS preflight for the pop-up join. It cannot know which organisation
// is being embedded (the slug is in the POST body), so it answers any
// https origin; the POST itself checks the organisation's named website
// before anything is recorded or emailed.
export function mailingListPopupPreflight(req, res) {
  const origin = req.headers.origin
  if (!popupOriginAllowed(origin)) return res.status(403).json({ error: 'Please use the sign-up form.' })
  cors(res, origin)
  return res.status(204).end()
}

export async function joinMailingList(req, res, client, appUrl = 'https://app.launchsession.co.uk', popup = false) {
  const { origin, host, 'content-type': contentType } = req.headers
  if (popup) {
    if (!popupOriginAllowed(origin) || !/^application\/json(?:;|$)/i.test(contentType || '')) {
      return res.status(403).json({ error: 'Please use the sign-up form.' })
    }
    cors(res, origin)
  } else if (!host || origin !== 'https://' + host || !/^application\/json(?:;|$)/i.test(contentType || '')) {
    return res.status(403).json({ error: 'Please use the sign-up form.' })
  }
  const { slug, email, first_name: firstName, consent, website } = req.body || {}
  const name = typeof firstName === 'string' ? firstName.trim() : ''
  const address = typeof email === 'string' ? email.trim() : ''
  // website is the hidden field only a bot fills in. The pop-up asks for an
  // email address only, so a first name is required on the sign-up page and
  // optional (and ignored when malformed) from the pop-up.
  if (website || consent !== true || typeof slug !== 'string' || !SLUG_RE.test(slug) ||
      (!popup && !name) || name.length > 80 || /[\r\n<>]/.test(name) ||
      address.length > 254 || /[\r\n]/.test(address) || !EMAIL_RE.test(address)) {
    return res.status(400).json({ error: popup ? invalidPopup : invalid })
  }

  try {
    if (popup) {
      // The pop-up only joins people while it is switched on, and only from
      // the website the organisation named when they named one. The answer
      // is the same either way, so this cannot be used to probe settings.
      const found = await popupOrg(client, slug)
      if (!found || !found.settings?.enabled || !originMatchesWebsite(origin, found.settings.website_origin)) {
        return res.status(404).json({ error: 'This mailing list is not available.' })
      }
    }
    // Shared across server instances, without keeping anyone's IP address.
    const ip = (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim()
    const hash = createHash('sha256').update(ip).digest('hex')
    const bucketPrefix = popup ? 'mailing-list-popup:' : 'mailing-list-web:'
    return await finishJoin(res, client, appUrl, {
      slug, address, name,
      source: popup ? 'website_popup' : 'sign_up_page',
      limits: [[bucketPrefix + 'ip:' + hash, 10], [bucketPrefix + 'all', 300]],
      invalidMessage: popup ? invalidPopup : invalid,
    })
  } catch {
    return res.status(503).json({ error: unavailable })
  }
}

// An organisation's own website, server to server. A website run from the
// Website tab keeps the key LaunchSession issued there in its server, and
// its own sign-up form posts to that server, which sends the sign-up here
// with the key, the same way its contact form saves enquiries. So only that
// website can use this door, and the people it adds are marked as joining on
// the website. No browser calls this, so it answers no CORS. The person still
// has to tap the emailed link before they are on the list, and the website's
// tick box must show the same consent sentence the database records.
export async function joinMailingListFromWebsite(req, res, client, appUrl = 'https://app.launchsession.co.uk') {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) {
    return res.status(400).json({ error: invalid })
  }
  const key = req.headers['x-launchsession-website-key']
  const { slug, email, first_name: firstName, consent, website, visitor } = req.body || {}
  const name = typeof firstName === 'string' ? firstName.trim() : ''
  const address = typeof email === 'string' ? email.trim() : ''
  if (website || consent !== true || typeof slug !== 'string' || !SLUG_RE.test(slug) ||
      !name || name.length > 80 || /[\r\n<>]/.test(name) ||
      address.length > 254 || /[\r\n]/.test(address) || !EMAIL_RE.test(address)) {
    return res.status(400).json({ error: invalid })
  }
  try {
    // The same answer for a wrong key, a switched-off add-on or an unknown
    // organisation, so the door can't be used to probe any of them.
    const org = await websiteOrg(client, slug, key)
    if (!org) return res.status(404).json({ error: 'This mailing list is not available.' })
    // Every request comes from the website's server, so its address says
    // nothing about the visitor. The website sends a hash of its visitor's
    // address instead; it is only ever a rate-limit bucket name.
    const limits = [['mailing-list-site:org:' + org.id, 120], ['mailing-list-site:all', 300]]
    if (typeof visitor === 'string' && /^[a-f0-9]{64}$/.test(visitor)) limits.unshift(['mailing-list-site:visitor:' + visitor, 10])
    return await finishJoin(res, client, appUrl, { slug, address, name, source: 'website_form', limits, invalidMessage: invalid })
  } catch {
    return res.status(503).json({ error: unavailable })
  }
}

// The organisation a website key belongs to: the Website add-on switched on
// and the key's hash matching the one the Website tab issued. Null for
// anything else. Like an enquiry, a good key marks the connection used.
async function websiteOrg(client, slug, key) {
  if (typeof key !== 'string' || key.length < 16 || key.length > 256) return null
  const { data: org, error } = await client.from('organisations')
    .select('id, website_enabled').eq('slug', slug).maybeSingle()
  if (error) throw error
  if (!org?.id || org.website_enabled !== true) return null
  const { data: conn, error: connErr } = await client.from('website_connections')
    .select('key_hash').eq('org_id', org.id).maybeSingle()
  if (connErr) throw connErr
  const stored = Buffer.from(typeof conn?.key_hash === 'string' ? conn.key_hash : '', 'hex')
  const given = createHash('sha256').update(key, 'utf8').digest()
  if (stored.length !== given.length || !timingSafeEqual(stored, given)) return null
  try {
    await client.from('website_connections').update({ last_used_at: new Date().toISOString() }).eq('org_id', org.id)
  } catch { /* a missed timestamp never stops a sign-up */ }
  return org
}

// Rate limits, the database join and the confirmation email: the same for
// every door. Throws when something it relies on is down; each door turns
// that into its own 503.
async function finishJoin(res, client, appUrl, { slug, address, name, source, limits, invalidMessage }) {
  for (const [bucket, max] of limits) {
    const { data, error } = await client.rpc('check_rate_limit', {
      p_bucket: bucket, p_max: max, p_window_secs: 900,
    })
    if (error || typeof data !== 'boolean') throw new Error('Limit unavailable')
    if (!data) return res.status(429).json({ error: 'Too many sign-ups just now. Please try again in 15 minutes.' })
  }

  const { data, error } = await client.rpc('join_mailing_list', {
    p_org_slug: slug, p_email: address, p_first_name: name || null,
    p_source: source,
  })
  if (error) {
    const said = String(error.message || '')
    if (/not available/i.test(said)) return res.status(404).json({ error: 'This mailing list is not available.' })
    if (/a lot of people/i.test(said)) return res.status(429).json({ error: said })
    if (/does not look valid|longer than/i.test(said)) return res.status(400).json({ error: invalidMessage })
    throw error
  }
  const row = Array.isArray(data) ? data[0] : data
  if (!row?.kind) throw new Error('No result')

  if (row.kind === 'confirm' || row.kind === 'already') {
    const { data: org } = await client.from('organisations')
      .select('name, primary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email')
      .eq('id', row.org_id).maybeSingle()
    const base = String(appUrl || '').replace(/\/$/, '')
    const mail = mailingListEmail({
      kind: row.kind,
      orgName: org?.name || row.org_name,
      firstName: row.first_name,
      primaryColor: org?.primary_color,
      confirmUrl: row.kind === 'confirm'
        ? `${base}/subscribe/${encodeURIComponent(row.org_slug)}/confirm/${encodeURIComponent(row.confirm_token)}`
        : null,
    })
    const { data: sent, error: sendErr } = await client.functions.invoke('send-volunteer-broadcast', {
      body: {
        recipients: [{ email: row.email }],
        subject: mail.subject,
        preheader: mail.preheader,
        body_html: mail.html,
        prerendered: true,
        org_name: org?.name || row.org_name,
        org_color: org?.primary_color,
        org_logo: org?.email_logo_url || org?.logo_url,
        branded: org?.branding_enabled === true,
        org_sender_name: org?.email_sender_name || '',
        org_footer_text: org?.email_footer_text || '',
        ...(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(org?.contact_email || '') ? { reply_to: org.contact_email } : {}),
      },
    })
    if (sendErr || sent?.results?.[0]?.ok !== true) return res.status(502).json({ error: unavailable })
  }
  return res.status(200).json({ success: true })
}
