import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { isRecoveryLanding, parseAuthRedirect } from '../../src/utils/auth-redirect.ts'

describe('reading email-link info from the URL', () => {
  it('detects a password-reset link (hash style)', () => {
    const info = parseAuthRedirect('/reset-password', '', '#access_token=abc&type=recovery')
    assert.equal(info.type, 'recovery')
    assert.equal(isRecoveryLanding(info), true)
  })

  it('detects a password-reset link (token_hash style)', () => {
    const info = parseAuthRedirect('/reset-password', '?token_hash=xyz&type=recovery', '')
    assert.equal(info.tokenHash, 'xyz')
    assert.equal(isRecoveryLanding(info), true)
  })

  it('detects an expired link', () => {
    const info = parseAuthRedirect(
      '/reset-password',
      '',
      '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired',
    )
    assert.equal(info.errorCode, 'otp_expired')
    assert.equal(info.errorDescription, 'Email link is invalid or has expired')
    assert.equal(isRecoveryLanding(info), false)
  })

  it('ignores ordinary pages', () => {
    const info = parseAuthRedirect('/dashboard', '', '')
    assert.equal(info.type, null)
    assert.equal(info.errorCode, null)
  })
})
