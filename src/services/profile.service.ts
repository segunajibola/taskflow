import { getSupabase } from '@/lib/supabase'
import type { Profile } from '@/types/task'

export interface ProfileUpdate {
  full_name?: string
  timezone?: string
  notifications_enabled?: boolean
  daily_summary_enabled?: boolean
  /** 'HH:mm' in the profile's time zone */
  daily_summary_time?: string
}

export const profileService = {
  async getMine(userId: string): Promise<Profile | null> {
    const { data, error } = await getSupabase()
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    if (error) throw error
    return data
  },

  /**
   * `userId` comes from the current session, never from user input, and the
   * database only lets anyone update their own row (Row Level Security) and
   * only these columns (column grants), so a tampered id matches nothing.
   */
  async updateMine(userId: string, changes: ProfileUpdate): Promise<Profile> {
    const { data, error } = await getSupabase()
      .from('profiles')
      .update(changes)
      .eq('id', userId)
      .select('*')
      .single()
    if (error) throw error
    return data
  },
}
