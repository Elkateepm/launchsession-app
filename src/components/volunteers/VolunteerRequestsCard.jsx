import React, { useState } from 'react'
import { Card, SectionTitle } from './vh_shared'
import { acceptVolunteerRequest, declineVolunteerRequest, ago } from '../sessions/VolunteerRequestStrip'
import { sessionWhen, volunteerName } from '../../lib/volunteerRequests'

// Top of Volunteers: every volunteer who has asked to help at a session still
// to come, with Accept and Decline right here. Accept puts them on that
// session's team, the same as on the session's card in Sessions.

const initials = name => name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()

export default function VolunteerRequestsCard({ requests, names = {}, fullSessionIds = new Set(), userId, onChanged }) {
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState(null)
  if (!requests?.length) return null

  const act = async (r, kind) => {
    setBusy(r.id); setNote(null)
    const msg = kind === 'accept' ? await acceptVolunteerRequest(r, r.session) : await declineVolunteerRequest(r, userId)
    setBusy('')
    const who = volunteerName(names, r.user_id)
    if (msg) { setNote({ ok: false, text: `${who}: ${msg}` }); return }
    setNote({ ok: true, text: kind === 'accept' ? `${who} is on the team for ${r.session.title || 'that session'}.` : `Request from ${who} declined.` })
    onChanged?.()
  }

  const btn = { minHeight: 44, padding: '0 14px', borderRadius: 10, fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap' }
  const n = requests.length

  return (
    <Card style={{ marginBottom: 20, border: '1.5px solid var(--warn-border)', boxShadow: '0 10px 28px -18px rgba(180,83,9,.55)' }}>
      <section aria-label="Volunteers asking to help">
        <SectionTitle icon="🙋" title="Asking to help"
          subtitle={`${n === 1 ? '1 request' : `${n} requests`} from volunteers. Say yes or no so they know where they stand.`}
          right={<span style={{ minWidth: 28, height: 28, padding: '0 9px', borderRadius: 999, background: 'var(--warn-bg)', color: 'var(--warn-text)', border: '1px solid var(--warn-border)', fontSize: 13, fontWeight: 900, display: 'inline-grid', placeItems: 'center' }}>{n}</span>} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {requests.map(r => {
            const who = volunteerName(names, r.user_id)
            const full = fullSessionIds.has(r.session_id)
            return (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderTop: '1px solid var(--border-soft, var(--border))', paddingTop: 12 }}>
                <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: '50%', background: 'var(--org-solid)', color: 'var(--org-on-solid)', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 800, flexShrink: 0 }}>{initials(who)}</span>
                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{who}</div>
                  <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 1 }}>
                    wants to help at <strong>{r.session.title || 'a session'}</strong>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2 }}>
                    {sessionWhen(r.session)}{r.session.location ? ` · ${r.session.location.split(',')[0]}` : ''}{r.created_at ? ` · asked ${ago(r.created_at)}` : ''}
                  </div>
                  {full && <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--warn-text)', marginTop: 3 }}>Volunteer places for this session are already full.</div>}
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={() => act(r, 'accept')} disabled={!!busy} aria-label={`Accept ${who} for ${r.session.title || 'this session'}`}
                    style={{ ...btn, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', opacity: busy ? 0.6 : 1 }}>{busy === r.id ? 'Saving…' : 'Accept'}</button>
                  <button type="button" onClick={() => act(r, 'decline')} disabled={!!busy} aria-label={`Decline ${who} for ${r.session.title || 'this session'}`}
                    style={{ ...btn, border: '1.5px solid var(--border)', background: 'var(--surface)', color: 'var(--text2)', opacity: busy ? 0.6 : 1 }}>Decline</button>
                </div>
              </div>
            )
          })}
        </div>
        {note && (
          <div role="status" style={{ marginTop: 12, fontSize: 12.5, fontWeight: 700, borderRadius: 10, padding: '8px 12px',
            color: note.ok ? 'var(--ok-text)' : 'var(--danger-text)', background: note.ok ? 'var(--ok-bg)' : 'var(--danger-bg)' }}>{note.text}</div>
        )}
      </section>
    </Card>
  )
}
