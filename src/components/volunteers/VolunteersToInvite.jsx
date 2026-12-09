import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Card, SectionTitle, Avatar } from './vh_shared'
import { callInviteApi } from './VolunteerInvites'

// Volunteers the organisation already has -- brought over from another
// system, or approved by staff -- who do not have a LaunchSession account yet.
// They are volunteer_applications rows with status 'approved'. Inviting one
// sends the usual branded invite; the server then links the new account to
// the row (status 'accepted', resulting_volunteer_id) and copies their phone,
// date of birth and emergency contact onto the profile.

const fullName = a => `${a.first_name || ''} ${a.last_name || ''}`.trim()

export const inviteFromRecord = (org, a) =>
  callInviteApi({ email: a.email, name: fullName(a) || a.email, org_id: org.id, org_slug: org.slug, role: 'volunteer', application_id: a.id })

export default function VolunteersToInvite({ org, people, onChanged }) {
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState(null)
  const [open, setOpen] = useState(null)
  if (!people.length) return null

  const withEmail = people.filter(a => a.email)

  const inviteOne = async a => {
    setBusy(a.id); setNote(null)
    try {
      await inviteFromRecord(org, a)
      setNote({ ok: true, text: `Invite sent to ${a.email}.` })
      onChanged?.()
    } catch (err) {
      setNote({ ok: false, text: `${fullName(a)}: ${err.message}` })
    }
    setBusy(null)
  }

  const inviteAll = async () => {
    const n = withEmail.length
    if (!window.confirm(`Send invite emails to ${n} volunteer${n === 1 ? '' : 's'}? Each gets a link to choose a password.`)) return
    setNote(null)
    const failed = []
    for (let i = 0; i < n; i++) {
      const a = withEmail[i]
      setBusy(`all-${i + 1}`)
      try { await inviteFromRecord(org, a) } catch (err) { failed.push(`${fullName(a)} (${err.message})`) }
    }
    setBusy(null)
    const sent = n - failed.length
    setNote(failed.length
      ? { ok: false, text: `Sent ${sent} of ${n}. Not sent: ${failed.join('; ')}` }
      : { ok: true, text: `Sent ${sent} invite${sent === 1 ? '' : 's'}.` })
    onChanged?.()
  }

  const remove = async a => {
    if (!window.confirm(`Take ${fullName(a)} off this list? They won't be invited, and nothing is sent to them.`)) return
    setBusy(a.id); setNote(null)
    const { error } = await supabase.from('volunteer_applications')
      .update({ status: 'rejected', rejection_reason: 'Taken off the to-invite list' }).eq('id', a.id)
    setBusy(null)
    if (error) setNote({ ok: false, text: 'Only an admin can change this list.' })
    else onChanged?.()
  }

  const btn = { minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
  const allLabel = typeof busy === 'string' && busy.startsWith('all-') ? `Sending ${busy.slice(4)} of ${withEmail.length}…` : `Invite all (${withEmail.length})`

  return (
    <Card style={{ marginBottom: 20 }}>
      <SectionTitle icon="🙋" title="Not on LaunchSession yet"
        subtitle={`${people.length} volunteer${people.length === 1 ? '' : 's'} from your records. Invite them to choose a password and use the volunteer app.`}
        right={withEmail.length > 1 && (
          <button type="button" onClick={inviteAll} disabled={!!busy}
            style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: busy ? 0.6 : 1 }}>{allLabel}</button>
        )} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {people.map(a => {
          const name = fullName(a)
          const isOpen = open === a.id
          return (
            <div key={a.id} style={{ borderTop: '1px solid var(--border-soft, var(--border))', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Avatar name={name || a.email} size={32} color={org?.primary_color || undefined} />
                <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>{name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {[a.email || 'No email', a.phone].filter(Boolean).join(' · ')}
                  </div>
                  {(a.skills || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                      {a.skills.map(s => (
                        <span key={s} style={{ fontSize: 10, fontWeight: 700, color: 'var(--org-ink)', background: 'var(--org-a05)', borderRadius: 6, padding: '2px 7px' }}>{s}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  {a.email ? (
                    <button type="button" onClick={() => inviteOne(a)} disabled={!!busy}
                      style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: busy ? 0.6 : 1 }}>
                      {busy === a.id ? 'Sending…' : 'Invite'}
                    </button>
                  ) : (
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-faint)', alignSelf: 'center' }}>Needs an email</span>
                  )}
                  <button type="button" onClick={() => setOpen(isOpen ? null : a.id)} aria-expanded={isOpen}
                    style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>
                    {isOpen ? 'Hide' : 'Details'}
                  </button>
                </div>
              </div>
              {isOpen && (
                <div style={{ marginTop: 10, marginLeft: 42, fontSize: 12, color: 'var(--text2)', lineHeight: 1.55 }}>
                  {a.dob && <div>Born {new Date(a.dob).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</div>}
                  {(a.address || a.postcode) && <div>Address: {[a.address, a.postcode].filter(Boolean).join(', ')}</div>}
                  {(a.availability || []).length > 0 && <div>Available: {a.availability.join(', ')}</div>}
                  {(a.emergency_contact_name || a.emergency_contact_phone) && (
                    <div>Emergency contact: {[a.emergency_contact_name, a.emergency_contact_phone].filter(Boolean).join(', ')}</div>
                  )}
                  {a.notes && <div style={{ whiteSpace: 'pre-line', marginTop: 4 }}>{a.notes}</div>}
                  <button type="button" onClick={() => remove(a)} disabled={!!busy}
                    style={{ marginTop: 8, padding: 0, border: 'none', background: 'none', color: 'var(--danger-text)', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
                    Take off this list
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>
      {note && (
        <div role="status" style={{ marginTop: 12, fontSize: 12.5, fontWeight: 700, borderRadius: 10, padding: '8px 12px',
          color: note.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: note.ok ? 'var(--ok-bg)' : 'var(--danger-bg)' }}>{note.text}</div>
      )}
    </Card>
  )
}
