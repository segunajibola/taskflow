// The outbox: changes made while offline (or while the connection drops)
// are saved on this device and sent to the server, in order, once the
// connection is back.
//
// - Every change goes through `outbox.run(op)`. Online with nothing waiting,
//   it's sent straight away; otherwise it joins the queue.
// - Everything runs one at a time, so changes reach the server in the order
//   they were made.
// - A change the server rejects (not a connection problem) is dropped and
//   reported, so one bad change can't block the rest forever.
// - Each account has its own queue in localStorage; only the signed-in
//   user's queue is ever sent.
import type { QueuedOp, TaskOp } from './task-ops'

const PREFIX = 'taskflow-outbox:'
const RETRY_MS = 30_000

interface OutboxConfig {
  execute: (op: QueuedOp) => Promise<void>
  /** true when the failure is temporary (offline, server unreachable, login being refreshed) */
  isRetryable: (error: unknown) => boolean
  /** some queued changes reached the server */
  onSynced?: (count: number) => void
  /** a queued change was rejected by the server and dropped */
  onDropped?: (op: QueuedOp, error: unknown) => void
}

let config: OutboxConfig | null = null
let userId: string | null = null
let queue: QueuedOp[] = []
let chain: Promise<unknown> = Promise.resolve()
let started = false
const listeners = new Set<() => void>()

function storageKey(uid: string) {
  return PREFIX + uid
}

function load(uid: string): QueuedOp[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(uid)) ?? '[]')
    return Array.isArray(parsed)
      ? (parsed as QueuedOp[]).filter((op) => op && typeof op.kind === 'string' && op.userId === uid)
      : []
  } catch {
    return []
  }
}

function save() {
  if (!userId) return
  try {
    if (queue.length) localStorage.setItem(storageKey(userId), JSON.stringify(queue))
    else localStorage.removeItem(storageKey(userId))
  } catch {
    // Storage full or blocked: the change still applies while the app is open.
  }
}

function emit() {
  for (const l of listeners) l()
}

/** Run tasks one at a time, in order. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn)
  chain = next.catch(() => undefined)
  return next
}

function online() {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

function enqueue(op: QueuedOp) {
  queue = [...queue, op]
  save()
  emit()
}

async function flushNow(): Promise<void> {
  if (!config || !userId || !online()) return
  let synced = 0
  while (queue.length > 0) {
    const op = queue[0]!
    if (op.userId !== userId) {
      queue = queue.slice(1)
      continue
    }
    try {
      await config.execute(op)
      synced++
    } catch (error) {
      if (config.isRetryable(error)) break
      config.onDropped?.(op, error)
    }
    queue = queue.slice(1)
    save()
    emit()
  }
  if (synced > 0) config.onSynced?.(synced)
}

export const outbox = {
  configure(c: OutboxConfig) {
    config = c
  },

  /** Retry automatically when the connection returns, the app is reopened, and every 30 s. */
  start() {
    if (started || typeof window === 'undefined') return
    started = true
    const kick = () => {
      if (queue.length) void outbox.flush()
    }
    window.addEventListener('online', kick)
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && kick())
    window.setInterval(kick, RETRY_MS)
  },

  /** Switch to this account's queue (or none when signed out). */
  setUser(uid: string | null) {
    if (uid === userId) return
    userId = uid
    queue = uid ? load(uid) : []
    emit()
    // Deferred: this is called from Supabase's auth callback, where making
    // Supabase requests directly can deadlock.
    if (queue.length) setTimeout(() => void outbox.flush(), 0)
  },

  /** Wrap a change with the bookkeeping the queue needs. */
  make(op: TaskOp): QueuedOp {
    if (!userId) throw new Error('You are signed out. Log in again to make changes.')
    return { ...op, opId: crypto.randomUUID(), userId, at: new Date().toISOString() }
  },

  /** Unsynced changes for the signed-in user, oldest first. */
  pending(): readonly QueuedOp[] {
    return queue
  },

  size(): number {
    return queue.length
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },

  /**
   * Send a change now, or queue it. Resolves 'synced' or 'queued'; rejects
   * only when the server refuses the change (so the caller can undo it on screen).
   */
  run(op: QueuedOp): Promise<'synced' | 'queued'> {
    return serial(async () => {
      if (!config) throw new Error('Sync is not ready yet')
      if (op.userId !== userId) throw new Error('You are signed out. Log in again to make changes.')
      if (!online() || queue.length > 0) {
        enqueue(op)
        void outbox.flush()
        return 'queued' as const
      }
      try {
        await config.execute(op)
        return 'synced' as const
      } catch (error) {
        if (!config.isRetryable(error)) throw error
        enqueue(op)
        return 'queued' as const
      }
    })
  },

  flush(): Promise<void> {
    return serial(flushNow)
  },

  /** Forget a user's unsynced changes (explicit logout). */
  clear(uid: string) {
    try {
      localStorage.removeItem(storageKey(uid))
    } catch {
      // ignore
    }
    if (uid === userId) {
      queue = []
      emit()
    }
  },
}
