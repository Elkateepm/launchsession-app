import { createHash } from 'crypto'
import { cleanSupportMessage, MESSAGE_MAX, supportEmail } from '../lib/supportMessage.js'

const invalid = 'Please check your email address and question.'
// Buttons on the marketing site can say what the question is about. Only these
// names are accepted; the subject and page line come from here, never the browser.
const TOPICS = {
  general: { page: 'Public website (signed out)', subject: 'New question from the LaunchSession website' },
  connect: { page: 'Public website: LaunchSession Connect', subject: 'LaunchSession Connect enquiry from the website' },
}
const unavailable = 'We could not send your question. Please try again or email us directly.'

export async function sendPublicEnquiry(req, res, client, inbox) {
  const { origin, host, 'content-type': contentType } = req.headers
  if (!host || origin !== 'https://' + host || !/^application\/json(?:;|$)/i.test(contentType || '')) {
    return res.status(403).json({ error: 'Please use the contact form on our website.' })
  }
  const { email, message, website } = req.body
  const topic = TOPICS[Object.hasOwn(TOPICS, req.body.topic) ? req.body.topic : 'general']
  if (website || typeof email !== 'string' || email.length > 254 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email.trim()) ||
      /[\r\n]/.test(email) || typeof message !== 'string' || message.length > MESSAGE_MAX) {
    return res.status(400).json({ error: invalid })
  }
  const question = cleanSupportMessage({ kind: 'question', page: topic.page, message })
  if (question.error) return res.status(400).json({ error: invalid })
  const reply = email.trim()
  try {
    // Share limits across server instances without recording raw visitor IPs.
    const ip = (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim()
    const hash = createHash('sha256').update(ip).digest('hex')
    for (const [bucket, max] of [['ip:' + hash, 5], ['all', 100]]) {
      const { data, error } = await client.rpc('check_rate_limit', {
        p_bucket: 'website-help:' + bucket, p_max: max, p_window_secs: 900,
      })
      if (error || typeof data !== 'boolean') throw new Error('Limit unavailable')
      if (!data) return res.status(429).json({ error: 'Too many questions just now. Please try again in 15 minutes or email us directly.' })
    }

    // Treat the visitor's address as unverified. Never accept a recipient,
    // sender, organisation identity, subject or HTML from the browser.
    const { html } = supportEmail(question, { name: 'Website visitor (unverified)', email: reply })
    const { data, error } = await client.functions.invoke('send-volunteer-broadcast', {
      body: {
        recipients: [{ email: inbox }],
        reply_to: reply,
        subject: topic.subject,
        body_html: html,
        prerendered: true,
        org_name: 'LaunchSession',
      },
    })
    if (error || data?.results?.[0]?.ok !== true) return res.status(502).json({ error: unavailable })
    return res.status(200).json({ success: true })
  } catch {
    return res.status(503).json({ error: unavailable })
  }
}
