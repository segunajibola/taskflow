// Songs the user adds for reminders. Stored only on this device (IndexedDB);
// they are never uploaded. Tasks refer to a song by its id.
import { songNameFromFile, type SongInfo } from './catalog'

export const MAX_SONG_BYTES = 15 * 1024 * 1024
export const MAX_SONGS = 20

export interface StoredSong extends SongInfo {
  type: string
  size: number
  addedAt: string
}

interface SongRecord extends StoredSong {
  blob: Blob
}

const DB_NAME = 'taskflow-sounds'
const STORE = 'songs'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('This browser cannot store songs.'))
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('Could not open song storage.'))
  }).catch((err: unknown) => {
    dbPromise = null
    throw err
  })
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = fn(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error ?? req.error ?? new Error('Song storage failed.'))
        tx.onabort = () => reject(tx.error ?? new Error('Song storage failed (the device may be out of space).'))
      }),
  )
}

// ------------------------------------------------------------ change feed for React
let cache: StoredSong[] | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

async function reload() {
  try {
    const records = await run<SongRecord[]>('readonly', (s) => s.getAll() as IDBRequest<SongRecord[]>)
    cache = records
      .map(({ id, name, type, size, addedAt }) => ({ id, name, type, size, addedAt }))
      .sort((a, b) => a.addedAt.localeCompare(b.addedAt))
  } catch {
    cache = []
  }
  emit()
}

export const songStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    if (!cache && !loading) loading = reload().finally(() => (loading = null))
    return () => listeners.delete(listener)
  },
  /** null while the first load is running */
  snapshot(): StoredSong[] | null {
    return cache
  },

  async getBlob(id: string): Promise<Blob | null> {
    try {
      const rec = await run<SongRecord | undefined>('readonly', (s) => s.get(id) as IDBRequest<SongRecord | undefined>)
      return rec?.blob ?? null
    } catch {
      return null
    }
  },

  /** Checks limits, stores the file and returns it. Throws a readable Error. */
  async add(file: File): Promise<StoredSong> {
    if (!isAudioFile(file)) throw new Error('That file isn’t an audio file. Choose an MP3, M4A, OGG, WAV or similar.')
    if (file.size > MAX_SONG_BYTES) {
      throw new Error(`That song is ${(file.size / 1048576).toFixed(1)} MB. Songs can be up to 15 MB; a shorter clip works best.`)
    }
    if (file.size === 0) throw new Error('That file is empty.')
    if (!cache) await reload()
    if ((cache?.length ?? 0) >= MAX_SONGS) throw new Error(`You can keep up to ${MAX_SONGS} songs. Remove one first.`)

    const record: SongRecord = {
      id: crypto.randomUUID(),
      name: songNameFromFile(file.name),
      type: file.type || 'audio/mpeg',
      size: file.size,
      addedAt: new Date().toISOString(),
      blob: file,
    }
    await run('readwrite', (s) => s.put(record))
    // Ask the browser not to clear our storage when space runs low (best effort).
    void navigator.storage?.persist?.().catch(() => undefined)
    await reload()
    const { blob: _blob, ...info } = record
    return info
  },

  async remove(id: string): Promise<void> {
    await run('readwrite', (s) => s.delete(id))
    await reload()
  },
}

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm|weba|mp4)$/i

export function isAudioFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith('audio/') || AUDIO_EXT.test(file.name)
}

export function formatSize(bytes: number): string {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}
