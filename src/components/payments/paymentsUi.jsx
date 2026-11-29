import React, { useEffect } from 'react'
import { createPortal } from 'react-dom'
import Icon from '../../lib/icons'
import SignedImg from '../shared/SignedImg'
import { status as chargeStatus, dueWords, money } from '../../lib/paymentsBoard'
import { card, brandBtn, quietBtn, softBtn, dangerBtn, smallBtn, field, Pill, SectionHead } from '../resources/resourceUi'

// Shared looks for Office -> Payments. The button and card styles are the
// Resource Centre's, so the two Office screens read as one product.
export { card, brandBtn, quietBtn, softBtn, dangerBtn, smallBtn, field, Pill, SectionHead }

const TONE = { paid: 'ok', part_paid: 'warn', unpaid: 'muted', overdue: 'danger', waived: 'out', refunded: 'info' }
const LABEL = { paid: 'Paid', part_paid: 'Part paid', unpaid: 'Unpaid', overdue: 'Overdue', waived: 'Waived', refunded: 'Refunded' }

export function StatusPill({ charge, today, style }) {
  const s = chargeStatus(charge, today)
  return <Pill tone={TONE[s]} style={style}>{LABEL[s]}</Pill>
}

export const statusLabel = s => LABEL[s] || s

export const personName = child => child ? `${child.first_name || ''} ${child.last_name || ''}`.trim() : 'Someone no longer listed'

export function Avatar({ child, size = 38 }) {
  if (child?.photo_url) {
    return <SignedImg bucket="gallery" src={child.photo_url} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  }
  const initials = child ? `${child.first_name?.[0] || ''}${child.last_name?.[0] || ''}`.toUpperCase() : ''
  return <span aria-hidden="true" style={{ width: size, height: size, borderRadius: '50%', background: 'var(--org-tint, var(--surface2))', color: 'var(--org-ink, var(--text2))', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(size * 0.36), fontWeight: 900, flexShrink: 0 }}>{initials}</span>
}

/** One charge as a tappable row: who, what, when, how much is left. */
export function ChargeRow({ charge, child, today, onOpen, showTitle = true }) {
  const s = chargeStatus(charge, today)
  const left = Number(charge.remaining) || 0
  const late = s === 'overdue'
  return (
    <button type="button" onClick={() => onOpen(charge)}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, minHeight: 60, padding: '8px 10px', borderRadius: 14, border: '1px solid transparent', background: 'transparent', cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', boxSizing: 'border-box' }}
      onMouseEnter={e => { e.currentTarget.style.background = 'var(--surface2)' }} onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}>
      <Avatar child={child} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{personName(child)}</span>
        <span style={{ display: 'block', fontSize: 12.5, color: late ? 'var(--danger-text)' : 'var(--text3)', fontWeight: late ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {showTitle ? `${charge.title} · ` : ''}{['paid', 'waived', 'refunded'].includes(s) ? statusLabel(s) : dueWords(charge.due_date, today)}
        </span>
      </span>
      <span style={{ textAlign: 'right', flexShrink: 0 }}>
        <span style={{ display: 'block', fontSize: 14.5, fontWeight: 900, color: late ? 'var(--danger-text)' : 'var(--text)' }}>{['paid', 'waived', 'refunded'].includes(s) ? money(charge.amount) : money(left)}</span>
        <span style={{ display: 'block', fontSize: 11, color: 'var(--text-faint)', fontWeight: 700 }}>{['paid', 'waived', 'refunded'].includes(s) ? 'charged' : s === 'part_paid' || (s === 'overdue' && Number(charge.paid_amount) > 0) ? `of ${money(charge.amount)}` : 'to pay'}</span>
      </span>
      <Icon name="▸" size={14} style={{ color: 'var(--text-faint)', flexShrink: 0 }} />
    </button>
  )
}

/**
 * A bottom sheet on phones, a side panel on wider screens. Portaled to <body>
 * above the phone dock (z-index 9999), so its buttons are never under it.
 */
export function Sheet({ title, subtitle, onClose, isMobile, children, footer, width = 460, labelledBy = 'pay-sheet-title' }) {
  useEffect(() => {
    const esc = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  return createPortal(
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.5)', zIndex: 10400 }} />
      <div role="dialog" aria-modal="true" aria-labelledby={labelledBy} onClick={e => e.stopPropagation()}
        style={{ position: 'fixed', zIndex: 10401, background: 'var(--surface)', display: 'flex', flexDirection: 'column', boxShadow: '0 30px 80px rgba(0,0,0,0.3)',
          ...(isMobile ? { left: 0, right: 0, bottom: 0, maxHeight: '92vh', borderRadius: '22px 22px 0 0' } : { top: 0, right: 0, bottom: 0, width }) }}>
        {isMobile && <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', padding: '10px 0 0' }}><span style={{ width: 38, height: 4, borderRadius: 4, background: 'var(--border)' }} /></div>}
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: isMobile ? '10px 18px 12px' : '20px 22px 14px', borderBottom: '1px solid var(--border-soft)' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id={labelledBy} style={{ margin: 0, fontSize: 18, fontWeight: 900, color: 'var(--text)' }}>{title}</h2>
            {subtitle && <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 3 }}>{subtitle}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ width: 40, height: 40, borderRadius: 12, border: 'none', background: 'var(--surface2)', color: 'var(--text3)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><Icon name="✕" size={16} /></button>
        </div>
        <div style={{ flex: 1, overflowY: 'auto', padding: isMobile ? 18 : 22 }}>{children}</div>
        {footer && <div style={{ padding: `14px ${isMobile ? 18 : 22}px calc(14px + env(safe-area-inset-bottom, 0px))`, borderTop: '1px solid var(--border-soft)', display: 'flex', gap: 10, flexWrap: 'wrap' }}>{footer}</div>}
      </div>
    </>,
    document.body
  )
}

export function Empty({ icon = '💳', title, children, action }) {
  return (
    <div style={{ textAlign: 'center', padding: '30px 16px', color: 'var(--text3)' }}>
      <div aria-hidden="true" style={{ width: 52, height: 52, borderRadius: 16, margin: '0 auto 12px', background: 'var(--org-tint, var(--surface2))', color: 'var(--org-ink, var(--text2))', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={24} /></div>
      <div style={{ fontSize: 15, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>{title}</div>
      {children && <div style={{ fontSize: 13.5, lineHeight: 1.55, maxWidth: 380, margin: '0 auto' }}>{children}</div>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  )
}

export function Notice({ tone = 'danger', children }) {
  const c = { danger: ['var(--danger-bg)', 'var(--danger-text)', 'var(--danger-border, var(--border))'], ok: ['var(--ok-bg)', 'var(--ok-text)', 'var(--border)'], info: ['var(--info-bg)', 'var(--info-text)', 'var(--border)'] }[tone]
  return <div role={tone === 'danger' ? 'alert' : 'status'} style={{ background: c[0], color: c[1], border: `1px solid ${c[2]}`, borderRadius: 12, padding: '10px 14px', fontSize: 13, fontWeight: 700, marginBottom: 14 }}>{children}</div>
}

export function ProgressBar({ value, late }) {
  return (
    <span aria-hidden="true" style={{ display: 'block', height: 8, borderRadius: 8, background: 'var(--surface2)', overflow: 'hidden' }}>
      <span style={{ display: 'block', height: '100%', width: `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`, background: late ? 'var(--danger-text)' : 'var(--org-solid)', borderRadius: 8, transition: 'width .4s ease' }} />
    </span>
  )
}
