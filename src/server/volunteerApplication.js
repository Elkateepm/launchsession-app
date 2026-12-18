// Website → Enquiries → "Send full application", server-side.
//
// A Volunteering enquiry from a website's short "Volunteer here" form is only
// a first hello. When the team like the sound of someone, this emails them the
// organisation's full volunteer application (the LaunchSession sign-up that
// makes their volunteer account) through the same edge function as every other
// email, under the organisation's own branding.
//
// The browser names only the enquiry. It is read with the caller's own JWT, so
// the website_enquiries RLS (can_manage_website) decides who may send; the
// address, wording and link are all decided here.

import { volunteerApplicationEmail } from '../lib/website.js'
import { broadcastBodyHtml } from '../lib/sessionBroadcast.js'

const ORG_EMAIL_COLUMNS = 'name, slug, primary_color, logo_url, email_logo_url, branding_enabled, email_sender_name, email_footer_text, contact_email'
const isEmail = v => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)

export async function sendVolunteerApplication(adminClient, userClient, profile, userId, { enquiryId } = {}) {
  if (typeof enquiryId !== 'string' || !enquiryId) return { status: 400, body: { error: 'Which enquiry?' } }

  const { data: e, error } = await userClient.from('website_enquiries')
    .select('id, org_id, name, email, topic, status, assigned_to, note').eq('id', enquiryId).maybeSingle()
  if (error || !e) return { status: 404, body: { error: 'That enquiry could not be found.' } }
  if (e.org_id !== profile.org_id) return { status: 403, body: { error: 'You do not have access to this enquiry.' } }
  if (e.topic !== 'Volunteering') return { status: 400, body: { error: 'Only volunteering enquiries get the full application.' } }
  if (!isEmail(e.email)) return { status: 400, body: { error: 'This enquiry has no email address to send to.' } }

  const { data: org } = await adminClient.from('organisations').select(ORG_EMAIL_COLUMNS).eq('id', e.org_id).single()
  const appUrl = process.env.PUBLIC_APP_URL || 'https://app.launchsession.co.uk'
  const mail = volunteerApplicationEmail(e, org, appUrl)

  let ok = false
  try {
    const { data, error: fnErr } = await adminClient.functions.invoke('send-volunteer-broadcast', {
      body: {
        recipients: [{ email: e.email, first_name: mail.firstName }],
        app_url: appUrl,
        subject: mail.subject,
        body_html: broadcastBodyHtml(mail.text) +
          `<p style="margin:6px 0 18px;"><a href="${mail.url}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:${org?.primary_color || '#3B82F6'};color:#ffffff;font-weight:700;text-decoration:none;">Start your application</a></p>`,
        org_name: org?.name || 'Your organisation',
        org_color: org?.primary_color,
        org_logo: org?.email_logo_url || org?.logo_url,
        sender_name: profile.full_name,
        branded: org?.branding_enabled === true,
        org_sender_name: org?.email_sender_name || '',
        org_footer_text: org?.email_footer_text || '',
        ...(isEmail(org?.contact_email) ? { reply_to: org.contact_email } : {}),
      },
    })
    ok = !fnErr && data?.results?.[0]?.ok === true
    if (!ok) console.error('volunteer application: not sent', fnErr || data?.results?.[0])
  } catch (err) {
    console.error('volunteer application: edge function failed', err)
  }
  if (!ok) return { status: 502, body: { error: 'The email didn’t send. Please try again in a moment.' } }

  const stamp = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' })
  const patch = {
    status: e.status === 'new' ? 'in_progress' : e.status,
    assigned_to: e.assigned_to || userId,
    note: [e.note, `Full application emailed ${stamp}.`].filter(Boolean).join('\n'),
  }
  await userClient.from('website_enquiries').update(patch).eq('id', e.id)
  return { status: 200, body: { success: true, sentTo: e.email, enquiry: patch } }
}
