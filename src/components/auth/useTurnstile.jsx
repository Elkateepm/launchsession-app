import React, { useCallback, useRef } from 'react'

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const RETRY = 'The security check could not finish. Check your connection, allow challenges.cloudflare.com and try again.'
let loading

export function verificationMessage(error) {
  return error?.code === 'captcha_failed' || /captcha/i.test(error?.message || '') ? RETRY : ''
}

function loadTurnstile() {
  if (window.turnstile?.render) return Promise.resolve(window.turnstile)
  if (loading) return loading
  const script = document.createElement('script')
  script.src = SCRIPT
  script.async = true
  loading = new Promise((resolve, reject) => {
    const timer = setTimeout(fail, 15000)
    function fail() {
      clearTimeout(timer)
      script.remove()
      reject(new Error('captcha'))
    }
    script.onerror = fail
    script.onload = () => {
      if (!window.turnstile?.render) return fail()
      clearTimeout(timer)
      resolve(window.turnstile)
    }
    document.head.appendChild(script)
  }).finally(() => { loading = null })
  return loading
}

// Render on submit. Only the public widget key belongs in this build.
// Supabase Auth validates each one-use token using its own secret.
export function useTurnstile(action) {
  const sitekey = process.env.REACT_APP_TURNSTILE_SITE_KEY?.trim()
  const container = useRef(null)
  const pending = useRef(null)
  const attach = useCallback(node => {
    if (!node) pending.current?.cancel()
    container.current = node
  }, [])

  async function verify() {
    // During rollout, unconfigured builds keep the existing Auth request.
    if (!sitekey) return {}
    const node = container.current
    if (!node || pending.current) throw new Error('captcha')
    const request = {}
    pending.current = request
    try {
      const token = await new Promise((resolve, reject) => {
        const fail = () => {
          request.cancelled = true
          reject(new Error('captcha'))
          return true
        }
        request.cancel = fail
        request.timer = setTimeout(fail, 120000)
        loadTurnstile().then(api => {
          if (request.cancelled) return
          request.api = api
          request.id = api.render(node, {
            sitekey, action, appearance: 'interaction-only',
            size: node.clientWidth >= 300 ? 'flexible' : 'compact',
            retry: 'never', 'response-field': false,
            callback: value => value ? resolve(value) : fail(),
            'error-callback': fail, 'expired-callback': fail,
            'timeout-callback': fail, 'unsupported-callback': fail,
          })
          if (request.id == null) fail()
        }).catch(fail)
      })
      if (request.cancelled || container.current !== node) throw new Error('captcha')
      return { options: { captchaToken: token } }
    } finally {
      clearTimeout(request.timer)
      pending.current = null
      if (request.id != null) {
        try { request.api.remove(request.id) } catch { node.replaceChildren() }
      }
    }
  }

  const widget = sitekey ? <div ref={attach} style={{ width: '100%', minWidth: 0 }} /> : null
  return { verify, widget }
}
