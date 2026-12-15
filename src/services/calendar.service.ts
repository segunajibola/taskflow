import { env } from '@/lib/env'
import { getSupabase } from '@/lib/supabase'

export interface CalendarFeed {
  token: string
  created_at: string
  last_fetched_at: string | null
}

export const calendarService = {
  /** The signed-in user's calendar link, or null when it's off. */
  async getMine(): Promise<CalendarFeed | null> {
    const { data, error } = await getSupabase()
      .from('calendar_feeds')
      .select('token, created_at, last_fetched_at')
      .maybeSingle()
    if (error) throw error
    return data
  },

  /** Creates the link, or replaces it so the old one stops working. */
  async reset(): Promise<string> {
    const { data, error } = await getSupabase().rpc('reset_calendar_feed')
    if (error) throw error
    return data
  },

  async disable(): Promise<void> {
    const { error } = await getSupabase().rpc('disable_calendar_feed')
    if (error) throw error
  },
}

/** https://<project>.supabase.co/functions/v1/calendar-feed/<token>.ics */
export function feedUrl(token: string): string {
  const base = (env?.VITE_SUPABASE_URL ?? '').replace(/\/+$/, '')
  return `${base}/functions/v1/calendar-feed/${token}.ics`
}

/** Same link with the webcal:// scheme, which opens the device's calendar app. */
export function webcalUrl(token: string): string {
  return feedUrl(token).replace(/^https?:\/\//, 'webcal://')
}

/** Opens Google Calendar's "Add calendar from URL" page with the link filled in. */
export function googleSubscribeUrl(token: string): string {
  return `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(token))}`
}
