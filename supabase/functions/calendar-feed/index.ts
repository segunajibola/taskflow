// calendar-feed: the private "subscribe" link for Google / Apple / Outlook
// Calendar. Calendar apps fetch it without logging in, so the URL carries a
// random token (public.calendar_feeds). Read-only: it never changes data.
//
//   GET /functions/v1/calendar-feed/<token>.ics
//
// Returns the user's pending and completed tasks that have a due date, from
// 90 days ago onwards, as an iCalendar file. Unknown tokens get 404, with no
// hint about whether a user exists.
// Deploy with --no-verify-jwt (see config.toml).
import { createClient } from 'npm:@supabase/supabase-js@2'

import { buildCalendar, type IcsTask } from '../_shared/ics.ts'

const TOKEN_RE = /^[0-9a-f]{64}$/
const PAST_DAYS = 90
const MAX_TASKS = 2000
const REFRESH_MINUTES = 60

function text(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
}

/** Token from /calendar-feed/<token>.ics (or ?token=). */
function tokenFrom(url: URL): string | null {
  const last = url.pathname.split('/').filter(Boolean).pop() ?? ''
  const fromPath = last.replace(/\.ics$/i, '')
  const token = (TOKEN_RE.test(fromPath) ? fromPath : url.searchParams.get('token') ?? '').toLowerCase()
  return TOKEN_RE.test(token) ? token : null
}

Deno.serve(async (req) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return text('Method not allowed', 405)

  const token = tokenFrom(new URL(req.url))
  if (!token) return text('Calendar not found', 404)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: feed, error: feedError } = await admin
    .from('calendar_feeds')
    .select('user_id')
    .eq('token', token)
    .maybeSingle()
  if (feedError) return text('Could not load the calendar', 500)
  if (!feed) return text('Calendar not found', 404)

  const since = new Date(Date.now() - PAST_DAYS * 86_400_000).toISOString()
  const [profile, tasks, categories] = await Promise.all([
    admin.from('profiles').select('timezone').eq('id', feed.user_id).maybeSingle(),
    admin
      .from('tasks')
      .select('id, title, description, due_at, status, priority, category_id, repeat_rule, updated_at')
      .eq('user_id', feed.user_id)
      .in('status', ['pending', 'completed'])
      .not('due_at', 'is', null)
      .gte('due_at', since)
      .order('due_at', { ascending: true })
      .limit(MAX_TASKS),
    admin.from('categories').select('id, name').eq('user_id', feed.user_id),
  ])
  if (profile.error || tasks.error || categories.error) return text('Could not load the calendar', 500)

  const names = new Map((categories.data ?? []).map((c) => [c.id as string, c.name as string]))
  const events: IcsTask[] = (tasks.data ?? []).map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description,
    due_at: t.due_at!,
    status: t.status,
    priority: t.priority,
    category: t.category_id ? (names.get(t.category_id) ?? null) : null,
    repeat_rule: t.repeat_rule,
    updated_at: t.updated_at,
  }))

  const body = buildCalendar(events, {
    tz: profile.data?.timezone ?? 'UTC',
    name: 'Taskflow',
    refreshMinutes: REFRESH_MINUTES,
  })

  // Best effort: lets Settings show when a calendar app last checked in.
  await admin.from('calendar_feeds').update({ last_fetched_at: new Date().toISOString() }).eq('user_id', feed.user_id)

  return new Response(req.method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="taskflow.ics"',
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  })
})
