import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { signActionToken, verifyActionToken } from '../../supabase/functions/_shared/action-token.ts'

const SECRET = 'test-secret-not-real-0123456789'
const claims = { u: '11111111-2222-4333-8444-555555555555', t: '66666666-7777-4888-9999-aaaaaaaaaaaa', exp: 2_000_000_000 }
const NOW = 1_900_000_000

describe('notification action tokens', () => {
  it('round-trips', async () => {
    const token = await signActionToken(SECRET, claims)
    assert.deepEqual(await verifyActionToken(SECRET, token, NOW), claims)
  })

  it('rejects a different secret', async () => {
    const token = await signActionToken(SECRET, claims)
    assert.equal(await verifyActionToken('another-secret', token, NOW), null)
  })

  it('rejects tampering', async () => {
    const token = await signActionToken(SECRET, claims)
    const [, sig] = token.split('.')
    const forged = Buffer.from(JSON.stringify({ ...claims, t: '00000000-0000-4000-8000-000000000000' })).toString('base64url')
    assert.equal(await verifyActionToken(SECRET, `${forged}.${sig}`, NOW), null)
    assert.equal(await verifyActionToken(SECRET, token.slice(0, -2) + 'AA', NOW), null)
  })

  it('rejects expired tokens', async () => {
    const token = await signActionToken(SECRET, claims)
    assert.equal(await verifyActionToken(SECRET, token, claims.exp), null)
  })

  it('rejects junk', async () => {
    for (const junk of [undefined, 42, '', 'a.b', 'a.b.c', 'x'.repeat(2000), '!!!.???']) {
      assert.equal(await verifyActionToken(SECRET, junk, NOW), null)
    }
  })

  it('rejects well-signed tokens with invalid ids', async () => {
    const token = await signActionToken(SECRET, { ...claims, u: 'not-a-uuid' })
    assert.equal(await verifyActionToken(SECRET, token, NOW), null)
  })
})
