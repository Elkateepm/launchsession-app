import React, { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useIsMobile } from '../../hooks/useIsMobile'
import Icon from '../../lib/icons'
import { RequestAddon } from '../website/WebsiteHub'
import { WEBSITE_ADDON_NAME } from '../../lib/website'

// Settings > LaunchSession Connect. Organisations without the add-on can ask
// for it here as well as on the Website page: the same request, through
// request_website_addon, so LaunchSession sees one queue in Command Centre.
// Once it is switched on, this points to the Website page, where it is run.
export default function ConnectSection({ org, onOpenWebsite }) {
  const mobile = useIsMobile()
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.rpc('my_website_state')
    if (e) { setError(`${WEBSITE_ADDON_NAME} couldn't load. Check your connection and refresh.`); setState({}); return }
    setError(''); setState(data || {})
  }, [])
  useEffect(() => { load() }, [load, org?.id])

  if (!state) return <div role="status" style={{ padding: 24, color: 'var(--text3)', fontSize: 14 }}>Loading…</div>
  if (error) return <div role="alert" style={{ padding: 18, borderRadius: 14, background: 'var(--danger-bg)', color: 'var(--danger-text)', fontSize: 14, fontWeight: 700 }}>{error}</div>

  if (state.enabled) {
    return (
      <section aria-labelledby="connect-on" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 18, padding: mobile ? 18 : 24, display: 'flex', flexDirection: mobile ? 'column' : 'row', gap: 16, alignItems: mobile ? 'flex-start' : 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, display: 'grid', placeItems: 'center', background: 'var(--ok-bg)', color: 'var(--ok-text)', flexShrink: 0 }}><Icon name="website" /></span>
          <div>
            <h2 id="connect-on" style={{ margin: 0, fontSize: 17, fontWeight: 850, color: 'var(--text)' }}>{WEBSITE_ADDON_NAME} is on</h2>
            <p style={{ margin: '3px 0 0', fontSize: 14, color: 'var(--text3)' }}>Your timetable, site notice and enquiries are run from the Website page.</p>
          </div>
        </div>
        {onOpenWebsite && (
          <button type="button" onClick={onOpenWebsite} style={{ minHeight: 44, padding: '0 18px', borderRadius: 12, border: 'none', background: 'var(--org-solid, var(--org-primary))', color: 'var(--org-on-solid, #fff)', fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>
            Open Website
          </button>
        )}
      </section>
    )
  }

  return (
    <>
      {notice && <div role="status" style={{ marginBottom: 14, padding: '12px 16px', borderRadius: 12, background: 'var(--ok-bg)', color: 'var(--ok-text)', fontSize: 14, fontWeight: 750 }}>{notice}</div>}
      <RequestAddon state={state} mobile={mobile} isAdmin orgWebsite={state.website || org?.website}
        onDone={msg => { setNotice(msg); load() }} />
    </>
  )
}
