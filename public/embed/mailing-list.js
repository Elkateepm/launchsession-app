/*
 * LaunchSession mailing-list pop-up.
 *
 * An organisation pastes one tag into its own website:
 *   <script src="https://app.launchsession.co.uk/embed/mailing-list.js"
 *           data-org="their-slug" async></script>
 *
 * Everything else -- whether the pop-up is on, the organisation's name,
 * colours and logo, when it appears and how long a dismissal quiets it --
 * comes from LaunchSession, where the organisation controls it in
 * "Your mailing list". Joining asks for an email address and the same
 * unticked consent tick as the sign-up page, and nobody is on the list
 * until they click the link emailed to that address.
 *
 * The pop-up remembers, in this browser only:
 *   joined / don't show again  -> never appears again
 *   dismissed (close, Esc, backdrop) -> quiet for the organisation's
 *                                       quiet period (30 days by default)
 */
(function () {
  'use strict'
  var script = document.currentScript
  if (!script || window.__launchSessionMailingPopup) return
  window.__launchSessionMailingPopup = true

  var slug = (script.getAttribute('data-org') || '').trim()
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/i.test(slug)) return
  var apiBase
  try { apiBase = new URL(script.src).origin } catch (e) { return }

  var storeKey = 'launchsession-mailing-popup:' + slug
  function readMemory() {
    try { return JSON.parse(window.localStorage.getItem(storeKey) || 'null') } catch (e) { return null }
  }
  function writeMemory(state, until) {
    try { window.localStorage.setItem(storeKey, JSON.stringify({ state: state, until: until || null })) } catch (e) { /* private mode: the pop-up simply may ask again */ }
  }
  var memory = readMemory()
  if (memory && (memory.state === 'joined' || memory.state === 'never')) return
  if (memory && memory.state === 'dismissed' && memory.until && Date.now() < memory.until) return

  fetch(apiBase + '/api/send-form-email?type=mailing_list_popup_config&slug=' + encodeURIComponent(slug), { credentials: 'omit' })
    .then(function (r) { return r.ok ? r.json() : null })
    .then(function (config) {
      if (!config || !config.enabled) return
      arm(config)
    })
    .catch(function () { /* a mailing list must never break the page it sits on */ })

  function arm(config) {
    var shown = false
    var delay = Math.max(0, Number(config.delay_seconds == null ? 12 : config.delay_seconds)) * 1000
    var scrollAt = Math.min(100, Math.max(0, Number(config.scroll_percent == null ? 50 : config.scroll_percent)))
    var timer = window.setTimeout(show, delay)

    function onScroll() {
      var doc = document.documentElement
      var height = Math.max(doc.scrollHeight, document.body ? document.body.scrollHeight : 0)
      var seen = window.scrollY + window.innerHeight
      if (height > 0 && (seen / height) * 100 >= scrollAt) show()
    }
    if (scrollAt > 0) window.addEventListener('scroll', onScroll, { passive: true })

    function show() {
      if (shown) return
      shown = true
      window.clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
      // Somebody may have joined in another tab while this one waited.
      var again = readMemory()
      if (again && (again.state === 'joined' || again.state === 'never')) return
      render(config)
    }
  }

  function esc(text) {
    return String(text == null ? '' : text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }
  function safeColour(value, fallback) {
    return /^#[0-9a-f]{3,8}$/i.test(value || '') ? value : fallback
  }

  function render(config) {
    var primary = safeColour(config.primary_color, '#1B9AAA')
    var secondary = safeColour(config.secondary_color, '#123B30')
    var orgName = config.org_name || 'us'
    // Identical to the sign-up page, and to the sentence stored with the
    // sign-up as the record of consent. Change all three together.
    var consent = 'Yes, I would like news and updates from ' + orgName + ' by email. I can unsubscribe at any time.'
    var privacy = /^https:\/\/[^\s]+$/i.test(config.privacy_url || '') ? config.privacy_url : 'https://www.launchsession.co.uk/privacy.html'
    var logo = /^https:\/\/[^\s]+$/i.test(config.logo_url || '')
      ? '<img class="logo" src="' + esc(config.logo_url) + '" alt="">' : ''

    var host = document.createElement('div')
    host.setAttribute('data-launchsession-mailing-popup', slug)
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host
    root.innerHTML =
      '<style>' +
      ':host{all:initial}' +
      '.backdrop{position:fixed;inset:0;background:rgba(15,20,25,.55);z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:20px;box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;animation:ls-fade .25s ease both}' +
      '.card{background:#fff;color:#17212b;width:100%;max-width:420px;border-radius:20px;overflow:hidden;box-shadow:0 30px 70px -25px rgba(0,0,0,.55);animation:ls-rise .4s cubic-bezier(.2,.8,.25,1) both;max-height:calc(100dvh - 40px);overflow-y:auto}' +
      '.stripe{height:6px;background:linear-gradient(90deg,' + primary + ',' + secondary + ')}' +
      '.body{padding:24px 24px 20px;position:relative}' +
      '.close{position:absolute;top:10px;right:10px;width:44px;height:44px;border:none;background:transparent;font-size:22px;line-height:1;color:#68707a;cursor:pointer;border-radius:50%}' +
      '.close:hover{background:#f1f3f5;color:#17212b}' +
      '.logo{width:52px;height:52px;object-fit:contain;border-radius:12px;background:#f6f7f8;padding:5px;box-sizing:border-box;display:block;margin-bottom:12px}' +
      'h2{margin:0 34px 6px 0;font-size:22px;line-height:1.2;letter-spacing:-.01em}' +
      '.lede{margin:0 0 16px;font-size:14.5px;line-height:1.55;color:#4b5563}' +
      'label.field{display:block;font-size:12.5px;font-weight:700;color:#374151;margin-bottom:6px}' +
      'input[type=email]{width:100%;box-sizing:border-box;min-height:48px;padding:12px 14px;border-radius:12px;border:1.5px solid #d4d9de;font-size:16px;font-family:inherit;outline:none;background:#fff;color:#17212b}' +
      'input[type=email]:focus{border-color:' + primary + ';box-shadow:0 0 0 3px ' + primary + '33}' +
      '.consent{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:12px;background:#f8f9fa;border:1.5px solid #e3e7ea;cursor:pointer;margin:14px 0}' +
      '.consent input{width:22px;height:22px;margin:1px 0 0;flex-shrink:0;accent-color:' + primary + ';cursor:pointer}' +
      '.consent span{font-size:13.5px;line-height:1.55;color:#374151}' +
      '.error{display:none;margin-bottom:14px;padding:10px 14px;border-radius:10px;background:#fdf0ef;color:#9c2b1f;font-size:13.5px;font-weight:600}' +
      '.join{width:100%;min-height:50px;padding:13px 18px;border-radius:12px;border:none;background:' + primary + ';color:#fff;font-weight:800;font-size:15px;font-family:inherit;cursor:pointer;transition:filter .15s ease,transform .15s ease}' +
      '.join:not(:disabled):hover{filter:brightness(1.06);transform:translateY(-1px)}' +
      '.join:disabled{opacity:.7;cursor:default}' +
      '.join:focus-visible,.close:focus-visible,.quiet button:focus-visible,.consent input:focus-visible{outline:3px solid ' + primary + '66;outline-offset:2px}' +
      '.note{margin:12px 0 0;font-size:12px;color:#68707a;text-align:center;line-height:1.5}' +
      '.quiet{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:14px;padding-top:12px;border-top:1px solid #eef0f2}' +
      '.quiet a,.quiet button{font-size:12px;color:#68707a;background:none;border:none;padding:6px 2px;cursor:pointer;font-family:inherit;text-decoration:underline}' +
      '.done{text-align:center;padding:8px 0 4px}' +
      '.badge{width:60px;height:60px;border-radius:50%;background:' + primary + ';color:#fff;display:grid;place-items:center;margin:0 auto 14px;font-size:27px;animation:ls-pop .5s cubic-bezier(.2,.9,.3,1.3) .05s both}' +
      '.honeypot{position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden}' +
      '@keyframes ls-fade{from{opacity:0}to{opacity:1}}' +
      '@keyframes ls-rise{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}' +
      '@keyframes ls-pop{from{opacity:0;transform:scale(.6)}to{opacity:1;transform:none}}' +
      '@media (max-width:640px){.backdrop{align-items:flex-end;padding:0}.card{max-width:none;border-radius:20px 20px 0 0;max-height:92dvh;animation:ls-sheet .4s cubic-bezier(.2,.8,.25,1) both}@keyframes ls-sheet{from{opacity:0;transform:translateY(60px)}to{opacity:1;transform:none}}}' +
      '@media (prefers-reduced-motion:reduce){.backdrop,.card,.badge{animation:none}.join{transition:none}.join:not(:disabled):hover{transform:none}}' +
      '</style>' +
      '<div class="backdrop"><div class="card" role="dialog" aria-modal="true" aria-labelledby="ls-ml-title">' +
      '<div class="stripe"></div><div class="body">' +
      '<button type="button" class="close" aria-label="Close">&times;</button>' +
      logo +
      '<h2 id="ls-ml-title">Join the ' + esc(orgName) + ' mailing list</h2>' +
      '<p class="lede">News, events and updates from ' + esc(orgName) + ', straight to your inbox. No spam, and you can unsubscribe at any time.</p>' +
      '<form novalidate>' +
      '<label class="field" for="ls-ml-email">Email address</label>' +
      '<input id="ls-ml-email" type="email" inputmode="email" autocomplete="email" maxlength="254" required>' +
      '<div class="honeypot" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"></label></div>' +
      '<label class="consent" for="ls-ml-consent"><input id="ls-ml-consent" type="checkbox"><span>' + esc(consent) + '</span></label>' +
      '<div class="error" role="alert"></div>' +
      '<button type="submit" class="join">Join the mailing list</button>' +
      '<p class="note">We\'ll email you a link to confirm. You\'re only added once you click it.</p>' +
      '</form>' +
      '<div class="quiet"><a href="' + esc(privacy) + '" target="_blank" rel="noopener noreferrer">How we use your information</a>' +
      '<button type="button" class="never">Don\'t show this again</button></div>' +
      '</div></div></div>'

    document.body.appendChild(host)
    var previouslyFocused = document.activeElement
    var backdrop = root.querySelector('.backdrop')
    var card = root.querySelector('.card')
    var form = root.querySelector('form')
    var emailInput = root.querySelector('#ls-ml-email')
    var consentInput = root.querySelector('#ls-ml-consent')
    var honeypot = root.querySelector('input[name=website]')
    var errorBox = root.querySelector('.error')
    var joinButton = root.querySelector('.join')
    var finished = false

    function close(state) {
      if (finished) return
      finished = true
      var quietDays = Math.max(1, Number(config.quiet_days == null ? 30 : config.quiet_days))
      if (state === 'never') writeMemory('never')
      else if (state === 'joined') writeMemory('joined')
      else writeMemory('dismissed', Date.now() + quietDays * 24 * 60 * 60 * 1000)
      document.removeEventListener('keydown', onKey, true)
      if (host.parentNode) host.parentNode.removeChild(host)
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus()
    }

    function onKey(event) {
      if (event.key === 'Escape') { event.preventDefault(); close('dismissed') }
      if (event.key === 'Tab') {
        var focusable = Array.prototype.slice.call(card.querySelectorAll('button, input, a[href]'))
          .filter(function (el) { return !el.disabled && el.tabIndex !== -1 })
        if (!focusable.length) return
        var first = focusable[0]
        var last = focusable[focusable.length - 1]
        var active = root.activeElement || document.activeElement
        if (event.shiftKey && active === first) { event.preventDefault(); last.focus() }
        else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
      }
    }
    document.addEventListener('keydown', onKey, true)
    root.querySelector('.close').addEventListener('click', function () { close('dismissed') })
    root.querySelector('.never').addEventListener('click', function () { close('never') })
    backdrop.addEventListener('mousedown', function (event) { if (event.target === backdrop) close('dismissed') })
    emailInput.focus()

    function fail(message) {
      errorBox.textContent = message
      errorBox.style.display = 'block'
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault()
      var email = emailInput.value.trim()
      errorBox.style.display = 'none'
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fail('Please check your email address.'); emailInput.focus(); return }
      if (!consentInput.checked) { fail('Please tick the box to say you would like our emails.'); consentInput.focus(); return }
      joinButton.disabled = true
      joinButton.textContent = 'Sending…'
      fetch(apiBase + '/api/send-form-email', {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'mailing_list_popup_join', slug: slug, email: email,
          consent: true, website: honeypot.value,
        }),
      }).then(function (r) {
        return r.json().catch(function () { return {} }).then(function (body) { return { ok: r.ok, body: body } })
      }).then(function (result) {
        if (!result.ok) {
          joinButton.disabled = false
          joinButton.textContent = 'Join the mailing list'
          fail(result.body.error || 'Something went wrong. Please try again.')
          return
        }
        // Joined (pending the emailed link): never ask this browser again.
        writeMemory('joined')
        card.querySelector('.body').innerHTML =
          '<button type="button" class="close" aria-label="Close">&times;</button>' +
          '<div class="done" role="status"><div class="badge" aria-hidden="true">&#128236;</div>' +
          '<h2 style="margin-right:0">Check your inbox</h2>' +
          '<p class="lede" style="margin-bottom:8px">We\'ve sent an email to <strong>' + esc(email) + '</strong>. ' +
          'Tap the link in it to confirm, and you\'re on the ' + esc(orgName) + ' mailing list.</p>' +
          '<p class="note">Nothing there? Check your spam or junk folder.</p></div>'
        var doneClose = card.querySelector('.close')
        doneClose.addEventListener('click', function () { close('joined') })
        doneClose.focus()
      }).catch(function () {
        joinButton.disabled = false
        joinButton.textContent = 'Join the mailing list'
        fail('We could not reach the server. Check your connection and try again.')
      })
    })
  }
})()
