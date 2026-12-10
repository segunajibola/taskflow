// send-test-notification: sends a test push to all of the signed-in user's
// devices. Called from Settings; requires the user's own access token.
import { createClient } from 'npm:@supabase/supabase-js@2'

import { configureVapid, json, sendPush, type StoredSubscription } from '../_shared/push.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors)

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Identify the caller from their access token; never trust a user id in the body.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  if (userError || !userData.user) return json({ error: 'Unauthorized' }, 401, cors)
  const userId = userData.user.id

  try {
    configureVapid()
  } catch (err) {
    return json({ error: (err as Error).message }, 500, cors)
  }

  const { data: subs, error } = await admin
    .from('push_subscriptions')
    .select('id, subscription')
    .eq('user_id', userId)
  if (error) return json({ error: error.message }, 500, cors)

  let sent = 0
  let failed = 0
  let removed = 0
  for (const s of (subs ?? []) as { id: string; subscription: StoredSubscription }[]) {
    const res = await sendPush(s.subscription, {
      title: 'Taskflow test',
      body: 'Notifications are working on this device.',
      url: '/settings',
      tag: 'taskflow-test',
    })
    if (res.ok) {
      sent++
      await admin.from('push_subscriptions').update({ last_used_at: new Date().toISOString(), failure_count: 0 }).eq('id', s.id)
    } else if (res.gone) {
      removed++
      await admin.from('push_subscriptions').delete().eq('id', s.id)
    } else {
      failed++
    }
  }

  return json({ sent, failed, removed }, 200, cors)
})
