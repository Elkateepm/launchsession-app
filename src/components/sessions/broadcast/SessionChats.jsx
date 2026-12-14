import React, { useEffect, useState } from 'react'
import { Check, MessagesSquare } from 'lucide-react'
import { supabase } from '../../../lib/supabase'
import { flowButton } from '../SessionSheet'

const audiences = ['event_staff', 'event_volunteers']

// Only offer conversations already attached to this session. A general
// staff thread or a volunteer's private message is never a substitute.
function linked(orgId, sessionId) {
  return supabase.from('message_threads').select('id,subject,audience')
    .eq('org_id', orgId).eq('session_id', sessionId).in('audience', audiences)
}

export function useSessionChats(orgId, sessionId, teamAudience) {
  const [snapshot, setSnapshot] = useState(null)
  useEffect(() => {
    if (!teamAudience) return undefined
    let active = true
    async function load() {
      try {
        const { data, error } = await linked(orgId, sessionId)
        if (error) throw error
        if (active) setSnapshot({ orgId, sessionId, threads: data || [] })
      } catch {
        if (active) setSnapshot({ orgId, sessionId, threads: [], unavailable: true })
      }
    }
    load()
    return () => { active = false }
  }, [orgId, sessionId, teamAudience])
  if (!teamAudience || snapshot?.orgId !== orgId || snapshot?.sessionId !== sessionId) return { threads: [] }
  return snapshot
}

export default function SessionChats({ threads, orgId, sessionId, text, busy, setBusy, posted, onPost }) {
  const [error, setError] = useState('')
  const [posting, setPosting] = useState(null)
  async function post(thread) {
    if (busy || posting || posted[thread.id] === text) return
    setError('')
    setPosting(thread.id)
    setBusy(true)
    try {
      const { data: auth } = await supabase.auth.getUser()
      const senderId = auth?.user?.id
      const { data: current, error: lookupError } = await linked(orgId, sessionId).eq('id', thread.id).maybeSingle()
      if (lookupError || !senderId || current?.audience !== thread.audience || current?.subject !== thread.subject) {
        setError('The linked chat changed. Reopen Broadcast Station to check it.')
        return
      }
      const { data: recent, error: recentError } = await supabase.from('message_thread_messages')
        .select('body').eq('org_id', orgId).eq('thread_id', thread.id).eq('sender_id', senderId)
        .gte('created_at', new Date(Date.now() - 120000).toISOString()).order('created_at', { ascending: false }).limit(10)
      if (recentError) throw recentError
      if (recent?.some(m => m.body === text)) {
        onPost(thread.id)
        return
      }
      const { error: postError } = await supabase.from('message_thread_messages')
        .insert({ thread_id: thread.id, org_id: orgId, sender_id: senderId, body: text })
      if (postError) throw postError
      onPost(thread.id)
      // Bump only this conversation. The normal role-wide notification
      // lookup would contact people who are not on the session.
      await supabase.from('message_threads').update({ updated_at: new Date().toISOString() })
        .eq('org_id', orgId).eq('session_id', sessionId).eq('id', thread.id)
        .then(() => {}, () => {})
    } catch {
      setError('Couldn’t confirm the post. Check Messaging before trying again.')
    } finally {
      setBusy(false)
      setPosting(null)
    }
  }

  return <section style={{ display: 'grid', gap: 9 }}>
    <h3 style={{ fontSize: 16, margin: 0 }}>Linked chats</h3>
    <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text3)', lineHeight: 1.55 }}>Each post is visible to everyone with access to that chat, including staff who can read it in Messaging.</p>
    {threads.map(t => {
      const done = posted[t.id] === text
      const label = t.audience === 'event_volunteers' ? 'Volunteers' : 'Staff'
      return <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', border: '1px solid var(--border)', padding: 12, borderRadius: 12 }}>
        <div style={{ flex: '1 1 132px', overflowWrap: 'anywhere' }}>
          <strong style={{ fontSize: 13.5 }}>{t.subject}</strong>
          <div style={{ fontSize: 12, color: 'var(--text3)' }}>{label}</div>
        </div>
        <button type="button" aria-label={done ? `Posted in ${t.subject}` : `Post to ${t.subject}`} disabled={busy || done} onClick={() => post(t)}
          style={{ ...flowButton, display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, color: done ? 'var(--ok-text)' : 'var(--org-ink)' }}>
          {done ? <Check size={16} /> : <MessagesSquare size={16} />}{done ? 'Posted' : posting === t.id ? 'Posting…' : 'Post to chat'}
        </button>
      </div>
    })}
    {error && <p role="alert" style={{ fontSize: 13, color: 'var(--danger-text)', margin: 0 }}>{error}</p>}
  </section>
}
