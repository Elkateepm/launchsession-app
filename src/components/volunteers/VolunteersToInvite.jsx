import React, { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { Card, SectionTitle, Avatar } from './vh_shared'
import VolunteerInviteActions from './VolunteerInvites'
import { callInviteApi, confirmInvite, inviteReceipt } from '../../lib/invitations'
import { inviteStatus } from '../../lib/inviteStatus'
import VolunteerProfileWindow from './VolunteerProfileWindow'
import { dbsInfo } from './VolunteersApplications'
import { useVetting } from '../../lib/jurisdiction'

// Volunteers the organisation already has -- brought over from another
// system, or approved by staff -- who do not have a LaunchSession account yet.
// They are volunteer_applications rows with status 'approved'. Inviting one
// sends the usual branded invite; the server then links the new account to
// the row (status 'accepted', resulting_volunteer_id) and copies their phone,
// date of birth and emergency contact onto the profile.

const address = a => (a.email || '').trim().toLowerCase()
const fullName = a => a.full_name || `${a.first_name || ''} ${a.last_name || ''}`.trim()

export const inviteFromRecord = (org, a) =>
  callInviteApi({ email: a.email, name: fullName(a) || a.email, org_id: org.id, org_slug: org.slug, role: 'volunteer', application_id: a.id })

export default function VolunteersToInvite({ org, people, invited = [], onChanged, personalLocked = false }) {
  const [busy, setBusy] = useState(null)
  const [note, setNote] = useState(null)
  const vet = useVetting()
  const [open, setOpen] = useState(null)
  // Keep the same alphabetical position when an application becomes a
  // pending profile. Never include a pending address in the next bulk send.
  const pending = new Set(invited.map(address).filter(Boolean))
  const available = people.filter(a => !pending.has(address(a)))
  const rows = [...available, ...invited].sort((a, b) => fullName(a).localeCompare(fullName(b)))
  const withEmail = [...new Map(available.filter(address).map(a => [address(a), a])).values()]
  const selected = rows.find(a => a.id === open)
  if (!rows.length && !note) return null

  const inviteOne = async a => {
    if (busy || !confirmInvite(org, { email: a.email, name: fullName(a), role: 'volunteer' })) return false
    setBusy(a.id); setNote(null)
    try {
      const result = await inviteFromRecord(org, a)
      setNote({ ok: true, text: inviteReceipt(result, a.email) })
      setOpen(null)
    } catch (err) {
      setNote({ ok: false, text: fullName(a) + ': ' + err.message })
      if (open) throw err
    } finally {
      await onChanged?.()
      setBusy(null)
    }
    return false
  }

  const inviteAll = async () => {
    const n = withEmail.length
    if (busy || !window.confirm(`Send invite emails to ${n} volunteers for ${org.name || org.slug}?\n\n${withEmail.map(a => fullName(a) + ' (' + a.email + ')').join('\n')}`)) return
    setNote(null)
    const failed = []
    const active = []
    for (let i = 0; i < n; i++) {
      const a = withEmail[i]
      setBusy(`all-${i + 1}`)
      try {
        const result = await inviteFromRecord(org, a)
        if (result.existing_user) active.push(inviteReceipt(result, a.email))
      } catch (err) { failed.push(`${fullName(a)} (${err.message})`) }
    }
    const sent = n - failed.length - active.length
    const details = [sent + ' awaiting response.', ...active, failed.length ? 'Check ' + failed.join(', ') : '']
    setNote({ ok: !failed.length, text: details.filter(Boolean).join(' ') })
    await onChanged?.()
    setBusy(null)
  }

  const remove = async a => {
    if (!window.confirm(`Take ${fullName(a)} off this list? They won't be invited, and nothing is sent to them.`)) return false
    setBusy(a.id); setNote(null)
    const { error } = await supabase.from('volunteer_applications')
      .update({ status: 'rejected', rejection_reason: 'Taken off the to-invite list' }).eq('id', a.id)
    setBusy(null)
    if (error) { setNote({ ok: false, text: 'Only an admin can change this list.' }); throw new Error('Only an admin can change this list.') }
    setOpen(null)
    onChanged?.()
    return true
  }

  const btn = { minHeight: 44, padding: '0 12px', borderRadius: 10, fontSize: 12, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
  const allLabel = typeof busy === 'string' && busy.startsWith('all-') ? `Sending ${busy.slice(4)} of ${withEmail.length}…` : `Invite all (${withEmail.length})`

  return (
    <Card style={{ marginBottom: 20 }}>
      <SectionTitle icon="🙋" title={people.length ? 'Not on LaunchSession yet' : 'Invites waiting for a reply'}
        subtitle={people.length
          ? `${available.length} not invited · ${invited.length} pending${withEmail.length > 1 ? '. Invite all skips pending invitations.' : ''}`
          : `${invited.length} sent, not accepted yet`}
        right={withEmail.length > 1 && (
          <button type="button" onClick={inviteAll} disabled={!!busy}
            style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: busy ? 0.6 : 1 }}>{allLabel}</button>
        )} />
      {note && (
        <div role="status" style={{ marginBottom: 12, overflowWrap: 'anywhere', fontSize: 12.5, fontWeight: 700, borderRadius: 10, padding: '8px 12px',
          color: note.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: note.ok ? 'var(--ok-bg)' : 'var(--danger-bg)' }}>{note.text}</div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {rows.map(a => {
          const waiting = invited.includes(a)
          const name = fullName(a)
          return (
            <div key={a.id} style={{ borderTop: '1px solid var(--border-soft, var(--border))', paddingTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <Avatar name={name || a.email} size={32} color={org?.primary_color || undefined} />
                <div style={{ flex: '1 1 180px', minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                    {name}
                    {dbsInfo(a) === 'none' && (
                      <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, color: 'var(--danger-text)', background: 'var(--danger-bg)', borderRadius: 99, padding: '2px 9px', verticalAlign: 'middle' }}>No {vet.scheme} info</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {[a.email || 'No email', a.phone].filter(Boolean).join(' · ')}
                  </div>
                  {waiting && (
                    <span style={{ display: 'inline-block', fontSize: 11.5, fontWeight: 750, marginTop: 5, padding: '4px 8px', borderRadius: 8,
                      color: a.invite_email_status === 'failed' ? 'var(--danger-text)' : 'var(--info-text)',
                      background: a.invite_email_status === 'failed' ? 'var(--danger-bg)' : 'var(--info-bg)' }}>
                      {inviteStatus(a)}
                    </span>
                  )}
                  {(a.skills || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 }}>
                      {a.skills.map(s => (
                        <span key={s} style={{ fontSize: 10, fontWeight: 700, color: 'var(--org-ink)', background: 'var(--org-a05)', borderRadius: 6, padding: '2px 7px' }}>{s}</span>
                      ))}
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {waiting ? (
                    <VolunteerInviteActions org={org} person={a} btn={btn} disabled={!!busy} onChanged={onChanged} setNote={setNote} />
                  ) : address(a) ? (
                    <button type="button" onClick={() => inviteOne(a)} disabled={!!busy}
                      style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: busy ? 0.6 : 1 }}>
                      {busy === a.id ? 'Sending…' : 'Invite'}
                    </button>
                  ) : (
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-faint)', alignSelf: 'center' }}>Needs an email</span>
                  )}
                  <button type="button" disabled={!!busy} onClick={() => setOpen(a.id)} aria-haspopup="dialog"
                    style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)' }}>
                    Details
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      {selected && (
        <VolunteerProfileWindow org={org} kind={invited.includes(selected) ? 'profile' : 'application'} record={selected} personalLocked={personalLocked}
          onClose={() => setOpen(null)} onInvite={inviteOne} onRemove={remove} />
      )}
    </Card>
  )
}
