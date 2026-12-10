import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { isSessionError, toFriendlyError } from '../../src/utils/auth-errors.ts'

const kind = (e: unknown) => toFriendlyError(e).kind

describe('friendly error messages', () => {
  it('maps Supabase auth error codes', () => {
    assert.equal(kind({ code: 'invalid_credentials', status: 400 }), 'invalid_credentials')
    assert.equal(kind({ code: 'email_not_confirmed' }), 'email_not_confirmed')
    assert.equal(kind({ code: 'user_already_exists' }), 'email_taken')
    assert.equal(kind({ code: 'email_exists' }), 'email_taken')
    assert.equal(kind({ code: 'weak_password' }), 'weak_password')
    assert.equal(kind({ code: 'same_password' }), 'same_password')
    assert.equal(kind({ code: 'over_email_send_rate_limit', status: 429 }), 'rate_limited')
    assert.equal(kind({ code: 'otp_expired' }), 'link_expired')
  })

  it('maps network failures (Chrome, Safari, supabase-js)', () => {
    assert.equal(kind(new TypeError('Failed to fetch')), 'network')
    assert.equal(kind(new TypeError('Load failed')), 'network')
    assert.equal(kind({ name: 'AuthRetryableFetchError', message: '{}' }), 'network')
  })

  it('maps database errors from the profile form', () => {
    assert.equal(kind({ code: '22023', message: 'Unknown time zone: X' }), 'invalid_timezone')
    assert.equal(kind({ code: '42501' }), 'permission')
  })

  it('falls back to message text for older servers', () => {
    assert.equal(kind({ message: 'Invalid login credentials', status: 400 }), 'invalid_credentials')
    assert.equal(kind({ message: 'User already registered' }), 'email_taken')
  })

  it('never shows raw technical text for unknown errors', () => {
    const r = toFriendlyError(new Error('relation "x" does not exist at character 15'))
    assert.equal(r.kind, 'unknown')
    assert.equal(r.message, 'Something went wrong. Please try again.')
  })
})

describe('isSessionError', () => {
  it('recognises expired / invalid sessions', () => {
    assert.equal(isSessionError({ code: 'PGRST303', message: 'JWT expired' }), true)
    assert.equal(isSessionError({ code: 'PGRST301' }), true)
    assert.equal(isSessionError({ status: 401 }), true)
    assert.equal(isSessionError({ code: 'refresh_token_not_found' }), true)
    assert.equal(isSessionError({ code: 'session_not_found' }), true)
  })
  it('ignores ordinary errors', () => {
    assert.equal(isSessionError({ code: '23505' }), false)
    assert.equal(isSessionError(new TypeError('Failed to fetch')), false)
    assert.equal(isSessionError(null), false)
  })
})
