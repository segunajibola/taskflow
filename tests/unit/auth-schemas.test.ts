import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  loginSchema,
  profileSchema,
  registerSchema,
  resetPasswordSchema,
} from '../../src/lib/validation/auth-schemas.ts'

const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.error?.issues[0]?.message

describe('registration form', () => {
  const valid = {
    fullName: '  Ada Lovelace ',
    email: ' Ada@Example.com ',
    password: 'analytical1',
    confirmPassword: 'analytical1',
  }

  it('accepts valid input and trims name / email', () => {
    const r = registerSchema.safeParse(valid)
    assert.equal(r.success, true)
    assert.equal(r.data?.fullName, 'Ada Lovelace')
    assert.equal(r.data?.email, 'Ada@Example.com')
  })

  it('requires a name', () => {
    assert.equal(firstError(registerSchema.safeParse({ ...valid, fullName: '   ' })), 'Enter your name')
  })

  it('rejects a bad email', () => {
    assert.equal(
      firstError(registerSchema.safeParse({ ...valid, email: 'not-an-email' })),
      'Enter a valid email address',
    )
  })

  it('rejects weak passwords', () => {
    const cases: [string, string][] = [
      ['short1', 'Use at least 8 characters'],
      ['onlyletters', 'Include at least one number'],
      ['12345678', 'Include at least one letter'],
      ['a1'.repeat(37), 'Use 72 characters or fewer'],
    ]
    for (const [password, message] of cases) {
      const r = registerSchema.safeParse({ ...valid, password, confirmPassword: password })
      assert.equal(firstError(r), message, password)
    }
  })

  it('requires matching passwords', () => {
    const r = registerSchema.safeParse({ ...valid, confirmPassword: 'different1' })
    assert.equal(r.success, false)
    assert.deepEqual(r.error?.issues[0]?.path, ['confirmPassword'])
    assert.equal(firstError(r), "Passwords don't match")
  })
})

describe('login form', () => {
  it('does not apply strength rules to existing passwords', () => {
    assert.equal(loginSchema.safeParse({ email: 'a@b.co', password: 'x' }).success, true)
  })
  it('requires a password', () => {
    assert.equal(firstError(loginSchema.safeParse({ email: 'a@b.co', password: '' })), 'Enter your password')
  })
})

describe('reset password form', () => {
  it('requires a strong, confirmed password', () => {
    assert.equal(
      resetPasswordSchema.safeParse({ password: 'newpass123', confirmPassword: 'newpass123' }).success,
      true,
    )
    assert.equal(
      resetPasswordSchema.safeParse({ password: 'newpass123', confirmPassword: 'newpass124' }).success,
      false,
    )
  })
})

describe('profile form', () => {
  it('accepts a real time zone', () => {
    assert.equal(profileSchema.safeParse({ fullName: 'Ada', timezone: 'Africa/Lagos' }).success, true)
  })
  it('rejects an unknown time zone', () => {
    assert.equal(
      firstError(profileSchema.safeParse({ fullName: 'Ada', timezone: 'Mars/Olympus' })),
      'Choose a valid time zone',
    )
  })
  it('rejects a name over 120 characters', () => {
    assert.equal(profileSchema.safeParse({ fullName: 'x'.repeat(121), timezone: 'UTC' }).success, false)
  })
})
