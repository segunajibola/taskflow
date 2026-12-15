import { getSupabase } from '@/lib/supabase'

/** Totals only: admin_stats() never returns anything about a single person. */
export interface AdminStats {
  generated_at: string
  timezone: string
  users: {
    total: number
    new_7d: number
    new_30d: number
    active_1d: number
    active_7d: number
    active_30d: number
    with_tasks: number
  }
  tasks: {
    total: number
    completed: number
    created_7d: number
    completed_7d: number
    repeating: number
    with_reminders: number
  }
  features: {
    push_devices: number
    push_users: number
    calendar_links: number
    calendar_used_7d: number
    notifications_7d: number
    failed_7d: number
  }
  people: {
    invites_created: number
    invites_accepted: number
    invites_open: number
    connections: number
    tasks_sent: number
    nudges_7d: number
  }
  rewards: {
    points_total: number
    points_7d: number
    earners: number
    badges: number
    invite_bonuses: number
  }
  daily: { day: string; signups: number; active: number; completed: number }[]
}

export const adminService = {
  async isAdmin(): Promise<boolean> {
    const { data, error } = await getSupabase().rpc('is_app_admin')
    if (error) throw error
    return data === true
  },
  async stats(): Promise<AdminStats> {
    const { data, error } = await getSupabase().rpc('admin_stats')
    if (error) throw error
    return data as unknown as AdminStats
  },
}
