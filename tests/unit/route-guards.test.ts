import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { decideAccess, decideStart, safeReturnPath } from '../../src/utils/route-guards.ts'

const signedOut = { loading: false, authenticated: false, isRecovery: false }
const signedIn = { loading: false, authenticated: true, isRecovery: false }
const recovering = { loading: false, authenticated: true, isRecovery: true }
const restoring = { loading: true, authenticated: false, isRecovery: false }

describe('protected pages (dashboard, calendar, progress, settings)', () => {
  it('send signed-out users to /login', () => {
    assert.deepEqual(decideAccess('protected', signedOut), { kind: 'redirect', to: '/login' })
  })
  it('allow signed-in users', () => {
    assert.deepEqual(decideAccess('protected', signedIn), { kind: 'allow' })
  })
  it('wait (no redirect flash) while the saved session is being restored', () => {
    assert.deepEqual(decideAccess('protected', restoring), { kind: 'wait' })
  })
})

describe('guest pages (login, register, forgot password)', () => {
  it('are open to signed-out users', () => {
    assert.deepEqual(decideAccess('guest', signedOut), { kind: 'allow' })
  })
  it('send signed-in users to the dashboard', () => {
    assert.deepEqual(decideAccess('guest', signedIn), { kind: 'redirect', to: '/dashboard' })
  })
  it('return signed-in users to where they were going', () => {
    assert.deepEqual(decideAccess('guest', signedIn, '/settings'), {
      kind: 'redirect',
      to: '/settings',
    })
  })
  it('send a user mid-reset back to the reset page', () => {
    assert.deepEqual(decideAccess('guest', recovering), { kind: 'redirect', to: '/reset-password' })
  })
})

describe('reset password page', () => {
  it('is open during a password reset', () => {
    assert.deepEqual(decideAccess('recovery', recovering), { kind: 'allow' })
  })
  it('is open to signed-out users (page shows "invalid link" or verifies a token)', () => {
    assert.deepEqual(decideAccess('recovery', signedOut), { kind: 'allow' })
  })
  it('sends normally signed-in users to the dashboard', () => {
    assert.deepEqual(decideAccess('recovery', signedIn), { kind: 'redirect', to: '/dashboard' })
  })
})

describe('safeReturnPath', () => {
  it('blocks redirects to other sites', () => {
    assert.equal(safeReturnPath('https://evil.example'), '/dashboard')
    assert.equal(safeReturnPath('//evil.example'), '/dashboard')
  })
  it('never returns to an auth page', () => {
    assert.equal(safeReturnPath('/login'), '/dashboard')
    assert.equal(safeReturnPath('/reset-password'), '/dashboard')
  })
  it('keeps normal in-app paths', () => {
    assert.equal(safeReturnPath('/calendar?day=2026-12-10'), '/calendar?day=2026-12-10')
  })
})

describe('start page "/" (landing page only for first-time visitors)', () => {
  const base = { loading: false, authenticated: false, knownDevice: false, installed: false }
  it('shows the landing page on a first visit in a browser', () => {
    assert.deepEqual(decideStart(base), { kind: 'allow' })
  })
  it('sends signed-in users to the dashboard', () => {
    assert.deepEqual(decideStart({ ...base, authenticated: true }), { kind: 'redirect', to: '/dashboard' })
    assert.deepEqual(decideStart({ ...base, authenticated: true, knownDevice: true, installed: true }), {
      kind: 'redirect',
      to: '/dashboard',
    })
  })
  it('sends signed-out users on a device that has had an account to log in', () => {
    assert.deepEqual(decideStart({ ...base, knownDevice: true }), { kind: 'redirect', to: '/login' })
  })
  it('never shows the landing page in the installed app', () => {
    assert.deepEqual(decideStart({ ...base, installed: true }), { kind: 'redirect', to: '/login' })
  })
  it('waits while the saved session is restored (no landing-page flash)', () => {
    assert.deepEqual(decideStart({ ...base, loading: true }), { kind: 'wait' })
  })
})
