import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  DEFAULT_SOUND,
  isSoundRef,
  resolveSound,
  songNameFromFile,
  soundName,
} from '../../src/lib/sounds/catalog.ts'
import { applyOp, normaliseTask, type QueuedOp } from '../../src/lib/task-ops.ts'
import type { TaskWithReminders } from '../../src/types/task.ts'
import {
  ALARM_GRACE_MS,
  dueReminders,
  msUntilNextReminder,
  reminderKey,
  snoozedReminderTimes,
} from '../../src/utils/due-reminders.ts'

const SONG = '0f8fad5b-d9cb-469f-a165-70867728950e'
const OTHER_SONG = '7c9e6679-7425-40de-944b-e07fc1f90ae7'

describe('sound references', () => {
  it('accepts exactly what the database accepts', () => {
    for (const ok of ['none', 'tone:chime', 'tone:birdsong', `song:${SONG}`]) assert.ok(isSoundRef(ok), ok)
    for (const bad of ['', 'tone:', 'tone:Chime', 'song:abc', `song:${SONG}x`, 'http://x', null, 3]) {
      assert.ok(!isSoundRef(bad), String(bad))
    }
  })

  it('uses the task sound, then the device default, then the chime', () => {
    const songs = new Set([SONG])
    assert.equal(resolveSound('tone:bells', 'tone:calm', songs), 'tone:bells')
    assert.equal(resolveSound(`song:${SONG}`, 'tone:calm', songs), `song:${SONG}`)
    assert.equal(resolveSound('none', 'tone:calm', songs), 'none')
    // null = default
    assert.equal(resolveSound(null, 'tone:calm', songs), 'tone:calm')
    // a song from another device falls back to the default
    assert.equal(resolveSound(`song:${OTHER_SONG}`, 'tone:calm', songs), 'tone:calm')
    // an unknown tone (e.g. from a newer app version) falls back too
    assert.equal(resolveSound('tone:future-tone', `song:${OTHER_SONG}`, songs), DEFAULT_SOUND)
  })

  it('names sounds for the picker', () => {
    const songs = [{ id: SONG, name: 'Morning song' }]
    assert.equal(soundName('none', songs), 'Silent')
    assert.equal(soundName('tone:birdsong', songs), 'Birdsong')
    assert.equal(soundName(`song:${SONG}`, songs), 'Morning song')
    assert.equal(soundName(`song:${OTHER_SONG}`, songs), 'A song from another device')
    assert.equal(soundName(null, songs), 'Default')
  })

  it('turns a file name into a song name', () => {
    assert.equal(songNameFromFile('my_fav_song.mp3'), 'my fav song')
    assert.equal(songNameFromFile('Track (1).m4a'), 'Track (1)')
    assert.equal(songNameFromFile('.mp3'), 'Untitled song')
    assert.equal(songNameFromFile(`${'a'.repeat(80)}.ogg`).length, 60)
  })
})

// ------------------------------------------------------------ due reminders
const NOW = Date.parse('2026-12-11T09:00:00.000Z')
const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString()

function task(id: string, reminders: { at: string; sent?: boolean; active?: boolean }[], status: TaskWithReminders['status'] = 'pending'): TaskWithReminders {
  return {
    id,
    user_id: 'u',
    title: id,
    description: null,
    priority: 'medium',
    status,
    category_id: null,
    due_at: null,
    completed_at: null,
    repeat_rule: null,
    reminder_sound: null,
    sent_by: null,
    next_task_id: null,
    created_at: iso(-86_400_000),
    updated_at: iso(-86_400_000),
    reminders: reminders.map((r, i) => ({
      id: `${id}-r${i}`,
      task_id: id,
      user_id: 'u',
      remind_at: r.at,
      is_active: r.active ?? true,
      sent_at: r.sent ? r.at : null,
      attempts: 0,
      created_at: iso(-86_400_000),
    })),
    subtasks: [],
  }
}

describe('dueReminders', () => {
  it('rings reminders that just came due, oldest first, including ones the server already pushed', () => {
    const tasks = [
      task('a', [{ at: iso(-30_000) }]),
      task('b', [{ at: iso(-90_000), sent: true }]),
      task('c', [{ at: iso(60_000) }]),
    ]
    assert.deepEqual(
      dueReminders(tasks, NOW, new Set()).map((r) => r.taskId),
      ['b', 'a'],
    )
  })

  it('skips old, future, inactive, already-rung reminders and finished tasks', () => {
    const tasks = [
      task('old', [{ at: iso(-ALARM_GRACE_MS - 1) }]),
      task('future', [{ at: iso(1) }]),
      task('off', [{ at: iso(-1000), active: false }]),
      task('done', [{ at: iso(-1000) }], 'completed'),
      task('rung', [{ at: iso(-1000) }]),
    ]
    const played = new Set([reminderKey('rung', iso(-1000))])
    assert.deepEqual(dueReminders(tasks, NOW, played), [])
  })

  it('treats the same instant written differently as one reminder', () => {
    const t = task('a', [{ at: '2026-12-11T08:59:30+00:00' }])
    const played = new Set([reminderKey('a', '2026-12-11T08:59:30.000Z')])
    assert.deepEqual(dueReminders([t], NOW, played), [])
  })

  it('knows how long until the next reminder', () => {
    const tasks = [task('a', [{ at: iso(5000) }, { at: iso(-5000) }]), task('b', [{ at: iso(2000) }]), task('x', [{ at: iso(1000) }], 'archived')]
    assert.equal(msUntilNextReminder(tasks, NOW), 2000)
    assert.equal(msUntilNextReminder([task('a', [{ at: iso(-1) }])], NOW), null)
  })
})

describe('snoozedReminderTimes', () => {
  it('keeps other upcoming reminders and adds one in 10 minutes', () => {
    const t = task('a', [{ at: iso(-1000) }, { at: iso(3_600_000) }, { at: iso(-86_400_000), sent: true }])
    assert.deepEqual(snoozedReminderTimes(t, NOW, 10), [iso(600_000), iso(3_600_000)])
  })

  it('does not duplicate a reminder already at the snooze time', () => {
    const t = task('a', [{ at: iso(600_000) }])
    assert.deepEqual(snoozedReminderTimes(t, NOW, 10), [iso(600_000)])
  })
})

describe('task sound in offline changes', () => {
  const q = (op: Record<string, unknown>): QueuedOp => ({ ...op, opId: 'o', userId: 'u', at: iso(0) }) as QueuedOp

  it('keeps the chosen sound on create and edit, and defaults old ops to null', () => {
    const fields = { title: 'T', description: null, priority: 'medium', category_id: null, due_at: null, repeat_rule: null }
    const withSound = applyOp([], q({ kind: 'task.create', task: { id: 't', ...fields, reminder_sound: 'tone:bells' }, reminderTimes: [], subtasks: [] }))
    assert.equal(withSound[0]!.reminder_sound, 'tone:bells')
    const oldOp = applyOp([], q({ kind: 'task.create', task: { id: 't', ...fields }, reminderTimes: [], subtasks: [] }))
    assert.equal(oldOp[0]!.reminder_sound, null)
    const edited = applyOp(withSound, q({ kind: 'task.update', id: 't', fields: { reminder_sound: 'none' } }))
    assert.equal(edited[0]!.reminder_sound, 'none')
    const untouched = applyOp(withSound, q({ kind: 'task.update', id: 't', fields: { title: 'New' } }))
    assert.equal(untouched[0]!.reminder_sound, 'tone:bells')
  })

  it('reads offline copies saved before sounds existed', () => {
    const { reminder_sound: _drop, ...old } = task('a', [])
    assert.equal(normaliseTask(old as TaskWithReminders).reminder_sound, null)
  })
})
