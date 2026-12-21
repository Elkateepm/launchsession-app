import assert from 'node:assert/strict'
import test from 'node:test'
import { renderWorkspaceEmail } from './workspace.mjs'

const sample = {
  org_name: 'Riverside Club', org_slug: 'riverside-club', full_name: 'Alex Morgan',
  email: 'alex@example.com', role: 'volunteer', existing_user: true,
}

test('the existing account notice links directly to its workspace without a setup link', () => {
  const { subject, html, text } = renderWorkspaceEmail({
    ...sample, token: 'unused-setup', redirect_to: 'https://example.org/unused',
    org_logo: 'https://example.org/branding.png', org_color: '#abcdef',
  })
  assert.equal(subject, "You've been added to Riverside Club on LaunchSession")
  assert.match(html, /app\.launchsession\.co\.uk\/logo\.png/)
  assert.match(html, /orbit\/onboarding\.webp/)
  for (const content of [html, text]) {
    for (const value of ['Welcome, Alex!', 'Riverside Club', sample.email, 'Volunteer', 'update your availability',
      'Open workspace', 'https://app.launchsession.co.uk/?org=riverside-club', 'support@launchsession.co.uk']) {
      assert.ok(content.includes(value), value)
    }
    assert.doesNotMatch(content, /create-password|set password|24 hours|unused|example\.org|#abcdef/i)
  }
  const buttons = html.match(/href="https:\/\/app\.launchsession\.co\.uk\/\?org=riverside-club"/g)
  assert.equal(buttons.length, 2) // Standard button and the Outlook-only fallback.
})

test('long or punctuated values stay text and the slug is one query value', () => {
  const { subject, html, text } = renderWorkspaceEmail({
    ...sample, full_name: "  O'Neil Taylor ", org_name: 'Sport & Art\n<Club>',
    email: 'member&plus@example.com', role: 'coordinator<1>', org_slug: 'space & club',
  })
  assert.equal(subject, "You've been added to Sport & Art <Club> on LaunchSession")
  assert.match(html, /Welcome, O&#39;Neil!/)
  assert.match(html, /Sport &amp; Art &lt;Club&gt;/)
  assert.match(html, /Coordinator&lt;1&gt;/)
  assert.match(html, /member&amp;plus@example.com/)
  assert.match(text, /member&plus@example.com/)
  assert.ok(text.includes('?org=space%20%26%20club'))
  assert.ok(html.includes('?org=space%20%26%20club'))
})

test('an absent name or workspace identifier still gives a useful sign-in route', () => {
  const { html, text } = renderWorkspaceEmail({ email: sample.email })
  for (const content of [html, text]) {
    assert.match(content, /Welcome to the team!/)
    assert.match(content, /Member/)
    assert.match(content, /app\.launchsession\.co\.uk\/org-search/)
    assert.doesNotMatch(content, /undefined|null|\?org=/)
  }
})

test('staff and administrator guidance matches their role in both formats', () => {
  for (const [role, phrase] of [['staff', 'plan your next session'], ['admin', 'manage your team'], ['manager', 'open your new workspace']]) {
    const { html, text } = renderWorkspaceEmail({ ...sample, role })
    for (const content of [html, text]) {
      assert.ok(content.includes(phrase))
      assert.ok(!content.includes('your availability'))
    }
  }
})
