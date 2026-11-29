import React, { useMemo, useState } from 'react'
import Icon from '../../lib/icons'
import { CATEGORIES } from '../../lib/resourceHelpers'
import { resourceNow } from '../../lib/resourceBoard'
import ResourceCard from './ResourceCard'
import { card, SectionHead, field, quietBtn, smallBtn, softBtn } from './resourceUi'

/**
 * Every resource as a card. Search and category chips only appear once there
 * are enough resources to need them; a club with a minibus and a hall does
 * not need five dropdowns.
 */
export default function ResourceInventory({ resources, bookings, checkouts, venues, isMobile, onBook, onOpen, onEdit, onToggleAvailable, onMaintenance, onAdd }) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const venueNames = useMemo(() => new Map((venues || []).map(v => [v.id, v.name])), [venues])
  const venueName = id => venueNames.get(id)
  const cats = useMemo(() => CATEGORIES.filter(c => resources.some(r => r.category === c.key)), [resources])
  const many = resources.length > 6
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return resources
      .filter(r => category === 'all' || r.category === category)
      .filter(r => !q || `${r.name} ${r.description || ''} ${r.location || ''} ${venueNames.get(r.venue_id) || ''}`.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [resources, category, search, venueNames])
  const now = new Date()

  return (
    <section aria-labelledby="rc-all" style={card}>
      <SectionHead id="rc-all" title="Your resources" count={resources.length}
        action={<button type="button" onClick={onAdd} style={{ ...quietBtn, ...smallBtn }}><Icon name="add" size={14} />Add</button>} />

      {many && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 14 }}>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by name or place…" aria-label="Search resources" style={field} />
          {cats.length > 1 && (
            <div role="group" aria-label="Category" style={{ display: 'flex', gap: 6, flexWrap: isMobile ? 'nowrap' : 'wrap', overflowX: isMobile ? 'auto' : undefined, paddingBottom: 2 }}>
              {[{ key: 'all', label: 'All' }, ...cats].map(c => (
                <button key={c.key} type="button" aria-pressed={category === c.key} onClick={() => setCategory(c.key)}
                  style={{ ...(category === c.key ? softBtn : quietBtn), ...smallBtn, flexShrink: 0 }}>
                  {c.icon && <Icon name={c.icon} size={14} />}{c.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {shown.length === 0 ? (
        <div style={{ fontSize: 13, color: 'var(--text3)', padding: 8 }}>Nothing matches. <button type="button" onClick={() => { setSearch(''); setCategory('all') }} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--org-strong, var(--text2))', fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>Show everything</button></div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
          {shown.map(r => (
            <ResourceCard key={r.id} resource={r} now={resourceNow(r, bookings, checkouts, now)} venueName={venueName(r.venue_id)}
              onBook={onBook} onOpen={onOpen} onEdit={onEdit} onToggleAvailable={onToggleAvailable} onMaintenance={onMaintenance} />
          ))}
        </div>
      )}
    </section>
  )
}
