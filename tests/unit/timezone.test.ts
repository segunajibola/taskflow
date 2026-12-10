import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { detectTimeZone, formatTimeZone, isValidTimeZone, listTimeZones } from '../../src/utils/timezone.ts'

describe('time zones', () => {
  it('detects a valid zone from the runtime', () => {
    assert.equal(isValidTimeZone(detectTimeZone()), true)
  })
  it('lists zones with UTC first and includes Lagos', () => {
    const zones = listTimeZones()
    assert.equal(zones[0], 'UTC')
    assert.ok(zones.includes('Africa/Lagos'))
    assert.equal(new Set(zones).size, zones.length)
  })
  it('validates names', () => {
    assert.equal(isValidTimeZone('Europe/London'), true)
    assert.equal(isValidTimeZone('Mars/Olympus'), false)
    assert.equal(isValidTimeZone(''), false)
  })
  it('formats with offset', () => {
    assert.equal(formatTimeZone('Africa/Lagos', new Date('2026-06-01T00:00:00Z')), 'Africa/Lagos (GMT+1)')
    assert.equal(formatTimeZone('America/New_York', new Date('2026-01-15T00:00:00Z')), 'America/New York (GMT-5)')
  })
})
