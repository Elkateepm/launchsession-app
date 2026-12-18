import React, { useState, useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { supabase } from '../../lib/supabase'
import { Card, SectionTitle, Avatar, PURPLE } from './vh_shared'
import { useVetting } from '../../lib/jurisdiction'
import Icon from '../../lib/icons'
import { dbsInfo } from './volunteerDbs'
import { ApplicationVerdict } from './NewApplicationSpotlight'

const STAGES = [
  { key: 'new', label: 'New', color: '#6366F1' },
  { key: 'reviewing', label: 'Reviewing', color: '#F59E0B' },
  { key: 'interview', label: 'Interview', color: '#8B5CF6' },
  { key: 'accepted', label: 'Accepted', color: '#22C55E' },
  { key: 'rejected', label: 'Rejected', color: '#EF4444' },
  { key: 'withdrawn', label: 'Withdrawn', color: 'var(--text-faint)' },
]

// What the team know about a sign-up's DBS (or PVG / AccessNI): 'none' when
// the applicant said they don't have one, or gave no number and no photo.
export { dbsInfo }

// The certificate photo, opened through a short-lived signed link: the
// volunteer-dbs bucket is private to the organisation's team.
async function openDbsPhoto(path) {
  const win = window.open('', '_blank')
  const { data, error } = await supabase.storage.from('volunteer-dbs').createSignedUrl(path, 120)
  if (error || !data?.signedUrl) {
    if (win) win.close()
    window.alert('That photo could not be opened. You may need permission to see personal details.')
    return
  }
  if (win) win.location.href = data.signedUrl
  else window.location.href = data.signedUrl
}

export default function VolunteersApplications({ org, applicants, onDataChange, publicApplications = [], onApprovePublic, onAcceptPublic, onRejectPublic, reviewFor, focusId, unseen, onSeen }) {
  const vet = useVetting()
  // The application the Overview's "See full application" opened: scrolled
  // to and outlined. Opening this tab counts as having seen every sign-up.
  const focusRef = useRef(null)
  useEffect(() => {
    if (!focusId) return undefined
    // After the tab's entrance animation, or the scroll lands short.
    const t = setTimeout(() => focusRef.current?.scrollIntoView?.({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 450)
    return () => clearTimeout(t)
  }, [focusId])
  useEffect(() => {
    if (!onSeen) return undefined
    const t = setTimeout(() => publicApplications.forEach(a => { if (unseen?.has(a.id)) onSeen(a) }), 1500)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const primary = org?.primary_color || PURPLE
  const [dragId, setDragId] = useState(null)

  async function moveTo(id, stage) {
    const update = { application_status: stage }
    if (stage === 'accepted') update.status = 'active'
    if (stage === 'rejected') update.status = 'rejected'
    if (stage === 'withdrawn') update.status = 'rejected'
    await supabase.from('user_profiles').update(update).eq('id', id)
    onDataChange?.()
  }

  return (
    <div>
      {publicApplications.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <SectionTitle icon="📱" title="New Sign-Ups" subtitle={`${publicApplications.length} waiting from your volunteer QR code / link`} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {publicApplications.map(a => {
              const review = reviewFor?.(a)
              const focused = a.id === focusId
              return (
              <Card key={a.id} data-testid={`signup-${a.id}`} style={{ padding: 14, ...(focused ? { outline: '2.5px solid var(--org-solid)', outlineOffset: 2 } : {}) }}>
                <div ref={focused ? focusRef : undefined} style={{ scrollMarginTop: 90 }} />
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <Avatar name={`${a.first_name} ${a.last_name || ''}`} size={36} color={primary} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)' }}>
                      {a.first_name} {a.last_name}
                      {unseen?.has(a.id) && (
                        <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 900, color: '#fff', background: '#DC2626', borderRadius: 99, padding: '2px 8px', verticalAlign: 'middle' }}>NEW</span>
                      )}
                      {dbsInfo(a) === 'none' && (
                        <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, color: 'var(--danger-text)', background: 'var(--danger-bg, rgba(239,68,68,0.1))', borderRadius: 99, padding: '2px 9px', verticalAlign: 'middle' }}>No {vet.scheme} info</span>
                      )}
                      {a.junior_volunteer && (
                        <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 800, color: 'var(--warn-text)', background: 'var(--warn-bg)', borderRadius: 99, padding: '2px 9px', verticalAlign: 'middle' }}>Under 18 — junior volunteer</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 1 }}>{[a.phone, a.email].filter(Boolean).join(' · ') || 'No contact provided'}</div>
                    {review && <div style={{ marginTop: 8 }}><ApplicationVerdict review={review} compact /></div>}
                    {(a.address || a.postcode) && <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 1 }}>{[a.address, a.postcode].filter(Boolean).join(', ')}</div>}
                    {(a.skills || []).length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
                        {a.skills.map(s => (
                          <span key={s} style={{ fontSize: 10, fontWeight: 700, color: 'var(--org-ink)', background: 'var(--org-a05)', borderRadius: 6, padding: '2px 7px' }}>{s}</span>
                        ))}
                      </div>
                    )}
                    {(a.availability || []).length > 0 && (
                      <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 4 }}>Available: {a.availability.join(', ')}</div>
                    )}
                    {a.dbs_number
                      ? <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 2 }}>{vet.scheme}: {a.dbs_number}{a.dbs_expiry ? ` (expires ${new Date(a.dbs_expiry).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })})` : ''}</div>
                      : a.dbs_status && <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 2 }}>{vet.scheme} check: {{ yes: `Yes${a.dbs_expiry_year ? ` (expires ${a.dbs_expiry_year})` : ''}`, no: 'No', in_progress: 'In progress' }[a.dbs_status] || a.dbs_status}</div>}
                    {a.dbs_certificate_path && (
                      <button type="button" onClick={() => openDbsPhoto(a.dbs_certificate_path)}
                        style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 32, padding: '0 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: 11.5, fontWeight: 800, color: 'var(--org-ink)', cursor: 'pointer', fontFamily: 'inherit' }}>
                        <Icon name="📷" /> View {vet.scheme} photo
                      </button>
                    )}
                    {(a.referral_source || a.referral_detail) && <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 2 }}>Found us: {a.referral_source === 'Other' ? a.referral_detail : a.referral_source}</div>}
                    {a.marketing_consent && <div style={{ fontSize: 10.5, color: 'var(--text-faint)', marginTop: 2 }}>Happy to receive news and events</div>}
                    {a.notes && <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 6, fontStyle: 'italic' }}>"{a.notes}"</div>}
                    <div style={{ fontSize: 10, color: 'var(--text-faint)', marginTop: 6 }}>Applied {new Date(a.submitted_at || a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
                    {onAcceptPublic && (
                      <button onClick={() => onAcceptPublic(a)} title="Puts them on your directory. Nothing is sent to them." style={{ minHeight: 44, fontSize: 12, fontWeight: 800, padding: '0 12px', borderRadius: 8, border: 'none', background: 'var(--org-solid)', color: 'var(--org-on-solid)', cursor: 'pointer', whiteSpace: 'nowrap' }}><Icon name="✓" /> Add to directory</button>
                    )}
                    <button onClick={() => onApprovePublic?.(a)} disabled={!a.email} style={{ minHeight: 44, fontSize: 12, fontWeight: 800, padding: '0 12px', borderRadius: 8, border: 'none', background: 'rgba(34,197,94,0.12)', color: a.email ? 'var(--ok-text)' : 'var(--text-faint)', cursor: a.email ? 'pointer' : 'not-allowed', whiteSpace: 'nowrap' }}>{onAcceptPublic ? '✉️ Add & invite' : <><Icon name="✓" /> Approve & Invite</>}</button>
                    <button onClick={() => onRejectPublic?.(a.id)} style={{ minHeight: 44, fontSize: 12, fontWeight: 800, padding: '0 12px', borderRadius: 8, border: 'none', background: 'rgba(239,68,68,0.1)', color: 'var(--danger-text)', cursor: 'pointer' }}>Decline</button>
                  </div>
                </div>
              </Card>
              )
            })}
          </div>
        </div>
      )}

      <SectionTitle icon="📮" title="Applications" subtitle={`${applicants.length} applicant${applicants.length !== 1 ? 's' : ''} in the pipeline`} />
      {applicants.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: '48px 24px' }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}>📮</div>
          <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>No applications yet</div>
          <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 4 }}>New volunteer sign-ups from your portal will land here.</div>
        </Card>
      ) : (
        <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
          {STAGES.map(stage => {
            const items = applicants.filter(a => (a.application_status || 'new') === stage.key)
            return (
              <div key={stage.key}
                onDragOver={e => e.preventDefault()}
                onDrop={() => { if (dragId) moveTo(dragId, stage.key); setDragId(null) }}
                style={{ minWidth: 240, flex: '0 0 240px', background: 'rgba(255,255,255,0.55)', borderRadius: 18, padding: 12, border: '1px solid rgba(15,23,42,0.05)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, padding: '0 4px' }}>
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: stage.color }}>{stage.label}</div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text-faint)', background: 'var(--surface-hover)', borderRadius: 99, padding: '1px 8px' }}>{items.length}</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minHeight: 60 }}>
                  {items.map(a => (
                    <motion.div key={a.id} layout draggable onDragStart={() => setDragId(a.id)}
                      whileHover={{ y: -2 }} style={{ background: 'var(--surface)', borderRadius: 14, padding: 12, boxShadow: '0 2px 10px rgba(15,23,42,0.06)', cursor: 'grab' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <Avatar name={a.full_name} photoUrl={a.photo_url} size={30} color={primary} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}>{a.full_name || '—'}</div>
                          <div style={{ fontSize: 10.5, color: 'var(--text-faint)' }}>{new Date(a.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</div>
                        </div>
                      </div>
                      {(a.experience || []).length > 0 && (
                        <div style={{ fontSize: 10.5, color: 'var(--text3)', marginBottom: 8 }}>{a.experience.slice(0, 2).join(', ')}</div>
                      )}
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                        {stage.key !== 'accepted' && stage.key !== 'rejected' && (
                          <button onClick={() => moveTo(a.id, 'accepted')} style={{ fontSize: 10.5, fontWeight: 800, padding: '4px 8px', borderRadius: 7, border: 'none', background: 'rgba(34,197,94,0.12)', color: 'var(--ok-text)', cursor: 'pointer' }}>Accept</button>
                        )}
                        {stage.key !== 'rejected' && stage.key !== 'accepted' && (
                          <button onClick={() => moveTo(a.id, 'rejected')} style={{ fontSize: 10.5, fontWeight: 800, padding: '4px 8px', borderRadius: 7, border: 'none', background: 'rgba(239,68,68,0.1)', color: 'var(--danger-text)', cursor: 'pointer' }}>Reject</button>
                        )}
                        {stage.key === 'new' && (
                          <button onClick={() => moveTo(a.id, 'reviewing')} style={{ fontSize: 10.5, fontWeight: 800, padding: '4px 8px', borderRadius: 7, border: 'none', background: 'var(--surface-hover)', color: 'var(--text2)', cursor: 'pointer' }}>Review <Icon name="→" /></button>
                        )}
                        {stage.key === 'reviewing' && (
                          <button onClick={() => moveTo(a.id, 'interview')} style={{ fontSize: 10.5, fontWeight: 800, padding: '4px 8px', borderRadius: 7, border: 'none', background: 'var(--surface-hover)', color: 'var(--text2)', cursor: 'pointer' }}>Interview <Icon name="→" /></button>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
