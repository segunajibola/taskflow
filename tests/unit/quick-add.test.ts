import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { categoryKey, parseQuickAdd } from '../../src/utils/quick-add.ts'

// Thursday 10 Dec 2026, 10:00 in London (UTC in winter).
const now = new Date('2026-12-10T10:00:00Z')
const tz = 'Europe/London'
const parse = (s: string, ignore?: Set<'date' | 'time' | 'repeat' | 'priority' | 'category'>) =>
  parseQuickAdd(s, { now, tz, ignore })

describe('parseQuickAdd', () => {
  it('plain text is just a title', () => {
    const r = parse('Buy 2 apples')
    assert.equal(r.title, 'Buy 2 apples')
    assert.equal(r.dueDate, null)
    assert.equal(r.dueTime, null)
    assert.equal(r.repeatRule, null)
    assert.equal(r.priority, null)
    assert.equal(r.categoryName, null)
  })

  it('the full example', () => {
    const r = parse('Pay rent every month on the 1st at 9am #bills !high')
    assert.equal(r.title, 'Pay rent')
    assert.equal(r.repeatRule, 'monthly')
    assert.equal(r.dueDate, '2027-01-01')
    assert.equal(r.dueTime, '09:00')
    assert.equal(r.categoryName, 'bills')
    assert.equal(r.priority, 'high')
  })

  it('relative days and times', () => {
    assert.deepEqual(pick(parse('Gym tomorrow 7am')), ['Gym', '2026-12-11', '07:00'])
    assert.deepEqual(pick(parse('Report today')), ['Report', '2026-12-10', null])
    assert.deepEqual(pick(parse('Dinner tonight')), ['Dinner', '2026-12-10', '20:00'])
    assert.deepEqual(pick(parse('Run tomorrow morning')), ['Run', '2026-12-11', '09:00'])
    assert.deepEqual(pick(parse('Dentist the day after tomorrow at 14:30')), ['Dentist', '2026-12-12', '14:30'])
    assert.deepEqual(pick(parse('Visa in 3 days')), ['Visa', '2026-12-13', null])
    assert.deepEqual(pick(parse('Review in two weeks')), ['Review', '2026-12-24', null])
    assert.deepEqual(pick(parse('Taxes in a month')), ['Taxes', '2027-01-10', null])
  })

  it('weekdays', () => {
    assert.equal(parse('Call Sam friday').dueDate, '2026-12-11')
    assert.equal(parse('Call Sam on thursday').dueDate, '2026-12-10') // today
    assert.equal(parse('Call Sam next thursday').dueDate, '2026-12-17')
    assert.equal(parse('Submit by mon').dueDate, '2026-12-14')
    // A short form without a lead-in word stays in the title.
    const r = parse('Sat exam prep')
    assert.equal(r.title, 'Sat exam prep')
    assert.equal(r.dueDate, null)
  })

  it('calendar dates', () => {
    assert.equal(parse('Party on 25 dec').dueDate, '2026-12-25')
    assert.equal(parse('Party dec 25th').dueDate, '2026-12-25')
    assert.equal(parse('Trip march 3').dueDate, '2027-03-03') // already passed this year
    assert.equal(parse('Renew 2027-02-01').dueDate, '2027-02-01')
    assert.equal(parse('Invoice on the 15th').dueDate, '2026-12-15')
    assert.equal(parse('Invoice on the 5th').dueDate, '2027-01-05')
    assert.equal(parse('Nothing on feb 30').dueDate, null)
    assert.equal(parse('next week sync').dueDate, '2026-12-14')
    assert.equal(parse('Plan next month').dueDate, '2027-01-01')
    assert.equal(parse('Clean this weekend').dueDate, '2026-12-12')
  })

  it('times', () => {
    assert.equal(parse('Call mom at 5').dueTime, '17:00') // 1–6 without am/pm = afternoon
    assert.equal(parse('Call mom at 5').dueDate, '2026-12-10')
    assert.equal(parse('Standup 9:30').dueTime, '09:30')
    assert.equal(parse('Standup 9:30').dueDate, '2026-12-11') // 09:30 has passed today
    assert.equal(parse('Lunch at noon').dueTime, '12:00')
    assert.equal(parse('Meds 8.30pm').dueTime, '20:30')
    assert.equal(parse('Movie 12am').dueTime, '00:00')
    assert.equal(parse('Nothing at 25').dueTime, null)
  })

  it('repeats', () => {
    const daily = parse('Water plants every day')
    assert.equal(daily.repeatRule, 'daily')
    assert.equal(daily.dueDate, '2026-12-10')
    assert.equal(daily.title, 'Water plants')
    assert.equal(parse('Standup every weekday 9am').repeatRule, 'weekdays')
    const weekly = parse('Bins every tuesday')
    assert.equal(weekly.repeatRule, 'weekly')
    assert.equal(weekly.dueDate, '2026-12-15')
    assert.equal(parse('Report weekly').repeatRule, 'weekly')
    assert.equal(parse('Birthday yearly dec 20').repeatRule, 'yearly')
    assert.equal(parse('Birthday yearly dec 20').dueDate, '2026-12-20')
  })

  it('priority and category', () => {
    assert.equal(parse('Fix leak !!!').priority, 'urgent')
    assert.equal(parse('Fix leak !p2').priority, 'high')
    assert.equal(parse('Fix leak !low').priority, 'low')
    assert.equal(parse('Call mom!').priority, null)
    assert.equal(parse('Call mom!').title, 'Call mom!')
    const r = parse('Draft post #side-projects')
    assert.equal(r.categoryName, 'side-projects')
    assert.equal(r.title, 'Draft post')
    assert.equal(categoryKey('side-projects'), categoryKey('Side Projects'))
    assert.equal(parse('Issue#42 fix').categoryName, null)
  })

  it('ignored parts stay in the title', () => {
    const r = parse('Read Tomorrow Never Dies', new Set(['date']))
    assert.equal(r.title, 'Read Tomorrow Never Dies')
    assert.equal(r.dueDate, null)
  })

  it('reports what it understood', () => {
    const r = parse('Gym tomorrow at 7am #health !high')
    assert.deepEqual(r.found, { category: '#health', priority: '!high', time: 'at 7am', date: 'tomorrow' })
  })
})

function pick(r: ReturnType<typeof parse>) {
  return [r.title, r.dueDate, r.dueTime]
}
