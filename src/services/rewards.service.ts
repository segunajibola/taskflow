import { getSupabase } from '@/lib/supabase'

export interface PointsTotals {
  total: number
  today: number
  this_week: number
}

export interface PointsEntry {
  id: string
  points: number
  reason: 'task_completed' | 'sent_task_completed' | 'invite_bonus'
  label: string
  created_at: string
}

export interface EarnedBadge {
  badge: string
  earned_at: string
}

export const rewardsService = {
  async totals(): Promise<PointsTotals> {
    const { data, error } = await getSupabase().rpc('my_points')
    if (error) throw error
    return data?.[0] ?? { total: 0, today: 0, this_week: 0 }
  },
  async history(limit = 10): Promise<PointsEntry[]> {
    const { data, error } = await getSupabase().rpc('my_points_history', { p_limit: limit })
    if (error) throw error
    return (data ?? []) as PointsEntry[]
  },
  async badges(): Promise<EarnedBadge[]> {
    const { data, error } = await getSupabase().from('user_badges').select('badge, earned_at').order('earned_at')
    if (error) throw error
    return data ?? []
  },
}
