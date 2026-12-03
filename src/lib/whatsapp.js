// WhatsApp rules shared by the screens and the server. No imports: the API
// route loads this file directly.

/**
 * A phone number as WhatsApp wants it: digits only, with the country code.
 * Numbers are typed every way there is, and nearly all are UK mobiles. Null
 * when it could not be a WhatsApp number, including UK landlines.
 */
export function toWaNumber(raw) {
  const text = String(raw || '').trim()
  let n = text.replace(/\(0\)/g, '').replace(/\D/g, '')
  if (!n) return null
  const international = text.startsWith('+') || n.startsWith('00')
  if (n.startsWith('00')) n = n.slice(2)
  else if (!international && n.startsWith('0')) n = `44${n.slice(1)}`
  else if (!international && n.length === 10 && n.startsWith('7')) n = `44${n}`
  if (n.startsWith('440')) n = `44${n.slice(3)}`
  if (n.startsWith('44')) return /^447\d{9}$/.test(n) ? n : null
  return international && /^[1-9]\d{7,14}$/.test(n) ? n : null
}

/** What lands in the chat when someone sends it from their own WhatsApp. */
export const formMessage = ({ orgName, formName, sessionTitle, url }) =>
  `Hello, this is ${orgName}. Please fill in our form${sessionTitle ? ` about ${sessionTitle}` : ''}: ${formName}\n${url}`

/** Opens WhatsApp with the message written; with no number, it asks who to send it to. */
export const waLink = (number, text) => `https://wa.me/${number || ''}?text=${encodeURIComponent(text)}`
