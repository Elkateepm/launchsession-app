import React from 'react'
import Icon from '../../lib/icons'
import { categoryMeta } from '../../lib/resourceHelpers'
import { isBookable } from '../../lib/resourceBoard'
import { brandBtn, smallBtn, Pill, ResourceThumb, MoreMenu } from './resourceUi'

/**
 * One resource: what it is, where it is, and whether it is free right now.
 * `now` comes from resourceNow() so every card answers the same question.
 */
export default function ResourceCard({ resource, now, venueName, onBook, onOpen, onEdit, onToggleAvailable, onMaintenance }) {
  const cat = categoryMeta(resource.category)
  const place = venueName || resource.location
  const ok = isBookable(resource)
  const facts = [
    cat.label,
    place,
    resource.capacity ? `Seats ${resource.capacity}` : null,
    (resource.quantity_total || 1) > 1 ? `${resource.quantity_available} of ${resource.quantity_total} in` : null,
  ].filter(Boolean)

  return (
    <article style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, padding: 14, display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <button type="button" onClick={() => onOpen(resource)} aria-label={`${resource.name} details`} style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer', borderRadius: 14 }}>
          <ResourceThumb resource={resource} size={52} />
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <button type="button" onClick={() => onOpen(resource)} style={{ padding: 0, border: 'none', background: 'none', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', maxWidth: '100%' }}>
            <span style={{ display: 'block', fontSize: 15, fontWeight: 900, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{resource.name}</span>
          </button>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 2, lineHeight: 1.4 }}>{facts.join(' · ')}</div>
        </div>
        <MoreMenu label={`More for ${resource.name}`} items={[
          { label: 'Details and history', icon: '👁️', onClick: () => onOpen(resource) },
          { label: 'Edit', icon: '✏️', onClick: () => onEdit(resource) },
          resource.status !== 'maintenance' && { label: 'Send for maintenance', icon: '🔧', onClick: () => onMaintenance(resource) },
          { label: resource.status === 'unavailable' || resource.status === 'maintenance' ? 'Back in service' : 'Switch off booking', icon: resource.status === 'unavailable' || resource.status === 'maintenance' ? '✓' : '✕', onClick: () => onToggleAvailable(resource) },
        ]} />
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 'auto' }}>
        <div style={{ minWidth: 0 }}>
          <Pill tone={now.tone}>{now.label}</Pill>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{now.detail}</div>
        </div>
        {ok && (
          <button type="button" onClick={() => onBook(resource)} style={{ ...brandBtn, ...smallBtn, minHeight: 38 }} aria-label={`Book ${resource.name}`}>
            <Icon name="add" size={14} />Book
          </button>
        )}
      </div>
      {resource.requires_approval && ok && <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: -6 }}><Icon name="🔒" size={11} /> Bookings need approval</div>}
    </article>
  )
}
