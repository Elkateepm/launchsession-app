import { supabase } from './supabase'

/** Ask the server to do something with WhatsApp. Never throws: { ok, ...answer }. */
export async function whatsappApi(type, body = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const res = await fetch('/api/send-form-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
      body: JSON.stringify({ type, ...body }),
    })
    const data = await res.json().catch(() => ({}))
    return { ...data, ok: res.ok, ...(res.ok || data.error ? {} : { error: 'Something went wrong. Please try again.' }) }
  } catch (e) {
    return { ok: false, error: 'Could not connect. Check your internet and try again.' }
  }
}
