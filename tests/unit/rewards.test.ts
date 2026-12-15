import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { BADGES, levelFor, newBadges } from '../../src/lib/rewards/catalog.ts'

describe('levels', () => {
  it('starts at level 1 and moves up at the thresholds', () => {
    assert.deepEqual(levelFor(0), { level: 1, name: 'Getting started', next: 100, progress: 0 })
    assert.equal(levelFor(99).level, 1)
    assert.equal(levelFor(100).level, 2)
    assert.equal(levelFor(150).progress, 0.25) // 50 of the 200 between 100 and 300
    assert.equal(levelFor(1500).name, 'Legend')
  })
  it('has no next level at the top and ignores bad input', () => {
    assert.deepEqual(levelFor(99_999), { level: 5, name: 'Legend', next: null, progress: 1 })
    assert.equal(levelFor(-5).level, 1)
  })
})

describe('badges', () => {
  it('finds badges that are new since last time, ignoring unknown ids', () => {
    assert.deepEqual(newBadges(['first_task', 'tasks_10', 'made_up'], ['first_task']), ['tasks_10'])
    assert.deepEqual(newBadges(['first_task'], ['first_task']), [])
  })
  it('match the list the database allows', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/20261215000003_rewards_open_invites.sql', import.meta.url), 'utf8')
    const block = sql.slice(sql.indexOf("check (badge in ("), sql.indexOf('earned_at'))
    const allowed = [...block.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]).sort()
    assert.deepEqual(allowed, BADGES.map((b) => b.id).sort())
  })
})
