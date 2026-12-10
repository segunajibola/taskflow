// notification-action: handles the "Done" and "Snooze" buttons on reminder
// notifications. Called by the app's service worker, which has no login
// session; instead it sends the signed token that came with the
// notification (see _shared/action-token.ts). The token names the one user
// and task it may act on, so nothing in the request body is trusted.
// Deploy with --no-verify-jwt (see config.toml).
import { createClient } from 'npm:@supabase/supabase-js@2'

import { verifyActionToken } from '../_shared/action-token.ts'
import { json } from '../_shared/push.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const SNOOZE_MINUTES = 10

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors)

  const secret = Deno.env.get('CRON_SECRET')
  if (!secret) return json({ error: 'Not configured' }, 500, cors)

  const body = (await req.json().catch(() => null)) as { token?: unknown; action?: unknown } | null
  const action = body?.action
  if (action !== 'done' && action !== 'snooze') return json({ error: 'Unknown action' }, 400, cors)

  const claims = await verifyActionToken(secret, body?.token)
  if (!claims) return json({ error: 'This notification has expired. Open Taskflow instead.' }, 401, cors)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await admin.rpc('apply_notification_action', {
    p_user_id: claims.u,
    p_task_id: claims.t,
    p_action: action,
    p_snooze_minutes: SNOOZE_MINUTES,
  })
  if (error) return json({ error: 'Could not update the task' }, 500, cors)

  return json({ result: data, snoozeMinutes: action === 'snooze' ? SNOOZE_MINUTES : undefined }, 200, cors)
})
