import { getSupabase } from '@/lib/supabase'
import type { TaskPriority } from '@/types/task'

export interface Connection {
  friend_id: string
  name: string
  muted: boolean
  created_at: string
}

export interface SentTask {
  id: string
  recipient_id: string
  recipient_name: string
  title: string
  due_at: string | null
  done: boolean
  created_at: string
  last_nudged_at: string | null
}

export type InviteStatus = 'ok' | 'own' | 'connected' | 'used' | 'expired' | 'not_found'

export interface SendTaskInput {
  to: string
  title: string
  description?: string | null
  dueAt?: string | null
  priority?: TaskPriority
  repeatRule?: string | null
  remindAt?: string[]
}

/** The error text from the "share" function, or the generic one. */
async function functionError(error: unknown): Promise<Error> {
  const ctx = (error as { context?: Response } | null)?.context
  if (ctx && typeof ctx.json === 'function') {
    const body = (await ctx.json().catch(() => null)) as { error?: string } | null
    if (body?.error) return new Error(body.error)
  }
  return error instanceof Error ? error : new Error('Something went wrong')
}

export interface OpenInvite {
  token: string
  created_at: string
}

export const peopleService = {
  /** Links you made that nobody has used yet. */
  async openInvites(): Promise<OpenInvite[]> {
    const { data, error } = await getSupabase()
      .from('invites')
      .select('token, created_at')
      .is('used_at', null)
      .order('created_at', { ascending: false })
    if (error) throw error
    return data ?? []
  },

  async cancelInvite(token: string): Promise<void> {
    const { error } = await getSupabase().rpc('cancel_invite', { p_token: token })
    if (error) throw error
  },

  async createInvite(): Promise<string> {
    const { data, error } = await getSupabase().rpc('create_invite')
    if (error) throw error
    return data
  },

  async inviteInfo(token: string): Promise<{ inviterName: string | null; status: InviteStatus }> {
    const { data, error } = await getSupabase().rpc('invite_info', { p_token: token })
    if (error) throw error
    const row = data?.[0]
    return { inviterName: row?.inviter_name ?? null, status: (row?.status as InviteStatus) ?? 'not_found' }
  },

  async acceptInvite(token: string): Promise<{ friendId: string; name: string }> {
    const { data, error } = await getSupabase().rpc('accept_invite', { p_token: token })
    if (error) throw error
    const row = data?.[0]
    if (!row) throw new Error('This invite link isn’t valid.')
    return { friendId: row.friend_id, name: row.friend_name }
  },

  async connections(): Promise<Connection[]> {
    const { data, error } = await getSupabase().rpc('my_connections')
    if (error) throw error
    return data ?? []
  },

  async setMuted(friendId: string, muted: boolean): Promise<void> {
    const { error } = await getSupabase().from('connections').update({ muted }).eq('friend_id', friendId)
    if (error) throw error
  },

  async remove(friendId: string): Promise<void> {
    const { error } = await getSupabase().rpc('remove_connection', { p_friend: friendId })
    if (error) throw error
  },

  async sentTasks(): Promise<SentTask[]> {
    const { data, error } = await getSupabase().rpc('my_sent_tasks')
    if (error) throw error
    return data ?? []
  },

  /** Creates the task on their list and notifies their devices. */
  async sendTask(input: SendTaskInput): Promise<{ taskId: string; delivered: number }> {
    const { data, error } = await getSupabase().functions.invoke('share', {
      method: 'POST',
      body: { action: 'send_task', ...input },
    })
    if (error) throw await functionError(error)
    return data as { taskId: string; delivered: number }
  },

  async nudge(taskId: string): Promise<{ delivered: number }> {
    const { data, error } = await getSupabase().functions.invoke('share', {
      method: 'POST',
      body: { action: 'nudge', taskId },
    })
    if (error) throw await functionError(error)
    return data as { delivered: number }
  },
}

/** Full invite link for this app. */
export function inviteUrl(token: string): string {
  return `${window.location.origin}/invite/${token}`
}

// An invite opened while signed out is remembered until they've logged in.
const PENDING_KEY = 'taskflow-pending-invite'
export const pendingInvite = {
  get(): string | null {
    try {
      const t = localStorage.getItem(PENDING_KEY)
      return t && /^[0-9a-f]{32}$/.test(t) ? t : null
    } catch {
      return null
    }
  },
  set(token: string) {
    try {
      localStorage.setItem(PENDING_KEY, token)
    } catch {
      // storage blocked: they can open the link again after logging in
    }
  },
  clear() {
    try {
      localStorage.removeItem(PENDING_KEY)
    } catch {
      // ignore
    }
  },
}
