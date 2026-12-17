import { createHash } from 'crypto'
import { mailingListEmail } from '../lib/mailingListEmail.js'

// The public mailing-list form (/subscribe/<slug>) posts here.
//
// Nothing from the browser decides who is emailed or what it says: the
// address only ever receives a confirmation, the link's token is made and read
// in the database (join_mailing_list is service_role only), and the copy is
// built here. Every accepted request gets the same answer, so the form cannot
// be used to find out who is already on a list.

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i
const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,79}$/i
const invalid = 'Please check your first name and email address.'
const unavailable = 'We could not send the confirmation email just now. Please try again in a few minutes.'

export async function joinMailingList(req, res, client, appUrl = 'https://app.launchsession.co.uk') {
  const { origin, host, 'content-type': contentType } = req.headers
  if (!host || origin !== 'https://' + host || !/^application\/json(?:;|$)/i.test(contentType || '')) {
    return res.status(403).json({ error: 'Please use the sign-up form.' })
  }
  const { slug, email, first_name: firstName, consent, website } = req.body || {}
  const name = typeof firstName === 'string' ? firstName.trim() : ''
  const address = typeof email === 'string' ? email.trim() : ''
  // website is the hidden field only a bot fills in.
  if (website || consent !== true || typeof slug !== 'string' || !SLUG_RE.test(slug) ||
      !name || name.length > 80 || /[\r\n<>]/.test(name) ||
      address.length > 254 || /[\r\n]/.test(address) || !EMAIL_RE.test(address)) {
    return res.status(400).json({ error: invalid })
  }

  try {
    // Shared across server instances, without keeping anyone's IP address.
    const ip = (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim()
    const hash = createHash('sha256').update(ip).digest('hex')
    for (const [bucket, max] of [['ip:' + hash, 10], ['all', 300]]) {
      const { data, error } = await client.rpc('check_rate_limit', {
        p_bucket: 'mailing-list-web:' + bucket, p_max: max, p_window_secs: 900,
      })
      if (error || typeof data !== 'boolean') throw new Error('Limit unavailable')
      if (!data) return res.status(429).json({ error: 'Too many sign-ups just now. Please try again in 15 minutes.' })
    }

    const { data, error } = await client.rpc('join_mailing_list', {
      p_org_slug: slug, p_email: address, p_first_name: name,
    })
    if (error) {
      const said = String(error.message || '')
      if (/not available/i.test(said)) return res.status(404).json({ error: 'This mailing list is not available.' })
      if (/a lot of people/i.test(said)) return res.status(429).json({ error: said })
      if (/does not look valid|longer than/i.test(said)) return res.status(400).json({ error: invalid })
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
  } catch {
    return res.status(503).json({ error: unavailable })
  }
}
