// WhatsApp Business (Meta Cloud API), server only. Called by
// api/send-form-email.js, which has already worked out who is asking.
//
// WhatsApp will only let a business start a conversation with a message Meta
// has approved, so connecting also submits one: it names the organisation and
// the form, and its button opens the form.

import { toWaNumber } from './whatsapp.js'

const GRAPH = 'https://graph.facebook.com/v25.0'
export const TEMPLATE = {
  name: 'launchsession_form_link',
  language: 'en_GB',
  category: 'utility',
  parameter_format: 'positional',
  components: [
    {
      type: 'body',
      text: 'Hello, this is {{1}}.\n\nHere is a form for you to fill in: {{2}}\n\nTap the button below to open it.',
      example: { body_text: [['Riverside Youth Club', 'How was it? Football Fridays']] },
    },
    { type: 'buttons', buttons: [{ type: 'url', text: 'Open the form', url: 'https://app.launchsession.co.uk/forms/{{1}}', example: ['riverside/form'] }] },
  ],
}

class MetaError extends Error {}

async function graph(path, token, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(`${GRAPH}/${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
  } catch {
    throw new MetaError('WhatsApp could not be reached. Please try again in a minute.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data.error) {
    const e = data.error || {}
    if (e.code === 190) throw new MetaError('The access token is not valid or has expired. Make a new one in Meta Business settings.')
    if (e.code === 10 || (e.code >= 200 && e.code < 300)) throw new MetaError('The access token does not have permission for this WhatsApp account.')
    throw new MetaError(e.error_user_msg || e.message || 'WhatsApp refused the request.')
  }
  return data
}

async function readTemplate(wabaId, token) {
  const { data = [] } = await graph(`${wabaId}/message_templates?fields=name,language,status,category&name=${TEMPLATE.name}&limit=200`, token)
  return data.find(t => t.name === TEMPLATE.name && t.language === TEMPLATE.language) || null
}

const view = row => (row
  ? { connected: true, phone: row.display_phone, name: row.verified_name, ready: row.template_status === 'APPROVED', template_status: row.template_status, template_category: row.template_category }
  : { connected: false, ready: false })

// Variables may not hold line breaks, tabs or runs of spaces.
const oneLine = (text, max) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, max)

export async function handleWhatsapp({ body, res, userClient, admin, profile, user }) {
  const org = profile.org_id
  // Asked with the caller's own token, so suspended accounts, missing two-step
  // sign-in and lapsed support access are all refused by the database's rules.
  const { data: myOrg } = await userClient.rpc('get_my_org_id')
  if (!myOrg || myOrg !== org) return res.status(403).json({ error: 'You do not have access to this.' })

  const table = () => admin.from('whatsapp_connections')
  const { data: row, error: readErr } = await table().select('*').eq('org_id', org).maybeSingle()
  if (readErr) return res.status(503).json({ error: 'WhatsApp is not switched on yet.', connected: false, ready: false })
  const tokenFor = async () => {
    const { data } = await admin.rpc('whatsapp_connection_token', { p_org: org })
    if (!data) throw new MetaError('WhatsApp needs connecting again in Settings.')
    return data
  }

  try {
    if (body.type === 'whatsapp_status') {
      // Approval takes Meta minutes to a day, so ask again until it is settled.
      if (row && (row.template_status !== 'APPROVED' || body.refresh)) {
        try {
          const t = await readTemplate(row.waba_id, await tokenFor())
          Object.assign(row, { template_status: t?.status || 'MISSING', template_category: t?.category || null })
          await table().update({ template_status: row.template_status, template_category: row.template_category, checked_at: new Date().toISOString() }).eq('org_id', org)
        } catch (e) {
          if (!(e instanceof MetaError)) throw e
          return res.status(200).json({ ...view(row), error: e.message })
        }
      }
      return res.status(200).json(view(row))
    }

    if (body.type === 'whatsapp_form') {
      const { data: canEdit } = await userClient.rpc('module_can_edit', { p_module: 'forms' })
      if (canEdit !== true) return res.status(403).json({ error: 'You need edit access to Forms to send one.' })
      if (!row || row.template_status !== 'APPROVED') return res.status(409).json({ error: 'WhatsApp is not ready to send yet. Check it in Settings.' })
      const numbers = [...new Set((Array.isArray(body.phones) ? body.phones : []).map(toWaNumber).filter(Boolean))]
      if (!numbers.length) return res.status(400).json({ error: 'There are no mobile numbers to send to.' })
      if (numbers.length > 100) return res.status(400).json({ error: 'Too many people at once. Send to 100 or fewer.' })

      const { data: form } = await admin.from('org_forms').select('id, name, status, visibility').eq('id', body.form_id).eq('org_id', org).maybeSingle()
      if (!form || form.status !== 'active' || form.visibility !== 'public') return res.status(404).json({ error: 'That form is not live.' })
      let ran = null
      if (body.session_id) {
        ({ data: ran } = await admin.from('sessions').select('id, title').eq('id', body.session_id).eq('org_id', org).maybeSingle())
        if (!ran) return res.status(404).json({ error: 'Session not found for your organisation.' })
      }
      const { data: o } = await admin.from('organisations').select('name, slug').eq('id', org).maybeSingle()
      const token = await tokenFor()
      const template = {
        name: TEMPLATE.name, language: { code: TEMPLATE.language },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: oneLine(o.name, 100) }, { type: 'text', text: oneLine(`${form.name}${ran ? ` (${ran.title})` : ''}`, 200) }] },
          // The session goes in the path: a "?" in a button's link may be escaped.
          { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: [o.slug, form.id, ran?.id].filter(Boolean).join('/') }] },
        ],
      }
      const failed = []
      let reason = null
      for (let i = 0; i < numbers.length; i += 20) {
        await Promise.all(numbers.slice(i, i + 20).map(to =>
          graph(`${row.phone_number_id}/messages`, token, { method: 'POST', body: { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'template', template } })
            .catch(e => { failed.push(to); reason = reason || e.message })))
      }
      if (failed.length === numbers.length) return res.status(502).json({ error: reason })
      return res.status(200).json({ success: true, sent: numbers.length - failed.length, failed, reason })
    }

    // Everything below changes the organisation's connection.
    const { data: isAdmin } = await userClient.rpc('is_org_admin')
    if (isAdmin !== true) return res.status(403).json({ error: 'Only an admin can change the WhatsApp connection.' })

    if (body.type === 'whatsapp_disconnect') {
      const { error } = await table().delete().eq('org_id', org)
      if (error) return res.status(500).json({ error: 'WhatsApp could not be disconnected. Please try again.' })
      return res.status(200).json(view(null))
    }

    if (body.type === 'whatsapp_connect') {
      const [phoneId, wabaId, token, pin] = ['phone_number_id', 'waba_id', 'token', 'pin'].map(k => String(body[k] || '').trim())
      if (!/^\d{5,30}$/.test(phoneId) || !/^\d{5,30}$/.test(wabaId)) return res.status(400).json({ error: 'Both IDs are long numbers. Copy them from Meta again.' })
      if (token.length < 20 || /\s/.test(token)) return res.status(400).json({ error: 'That access token does not look complete.' })
      if (pin && !/^\d{6}$/.test(pin)) return res.status(400).json({ error: 'The PIN is 6 digits.', needs_pin: true })

      const { data: numbers = [] } = await graph(`${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,status&limit=100`, token)
      const phone = numbers.find(p => p.id === phoneId)
      if (!phone) return res.status(400).json({ error: 'That phone number is not in this WhatsApp Business account. Check both IDs.' })
      if (phone.status && phone.status !== 'CONNECTED') {
        if (!pin) return res.status(409).json({ needs_pin: true, error: 'This number still has to be switched on. Enter its 6-digit two-step PIN, or choose one if it has none.' })
        await graph(`${phoneId}/register`, token, { method: 'POST', body: { messaging_product: 'whatsapp', pin } })
      }
      const template = await readTemplate(wabaId, token) || await graph(`${wabaId}/message_templates`, token, { method: 'POST', body: TEMPLATE })
      const { error } = await admin.rpc('save_whatsapp_connection', {
        p_org: org, p_phone_number_id: phoneId, p_waba_id: wabaId, p_token: token,
        p_display_phone: phone.display_phone_number || null, p_verified_name: phone.verified_name || null,
        p_template_status: template.status || 'PENDING', p_template_category: template.category || null, p_user: user.id,
      })
      if (error) { console.error('whatsapp_connect: save failed', error.message); return res.status(500).json({ error: 'WhatsApp accepted the details but they could not be saved. Please try again.' }) }
      return res.status(200).json(view({ display_phone: phone.display_phone_number, verified_name: phone.verified_name, template_status: template.status || 'PENDING', template_category: template.category }))
    }
    return res.status(400).json({ error: 'Unknown request.' })
  } catch (e) {
    if (e instanceof MetaError) return res.status(502).json({ error: e.message })
    throw e
  }
}
