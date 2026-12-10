// One-time setup for scheduled reminders.
//
//   npm run setup:reminders
//
// 1. Creates a random CRON_SECRET (kept in .env.local, which git ignores) if
//    there isn't one yet.
// 2. Stores the Edge Functions URL + that secret in Supabase Vault, where the
//    every-minute cron job reads them.
// It never prints the secret. You still need to give the same CRON_SECRET to
// the Edge Function (see the build report: `supabase secrets set`).
import { randomBytes } from 'node:crypto'
import { appendFileSync, readFileSync } from 'node:fs'

import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('Set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.')
  process.exit(1)
}

let secret = process.env.CRON_SECRET
if (!secret) {
  secret = randomBytes(36).toString('base64url')
  const env = readFileSync('.env.local', 'utf8')
  appendFileSync(
    '.env.local',
    `${env.endsWith('\n') ? '' : '\n'}\n# Shared secret between Supabase Cron and the send-reminders function.\n# Also set it as a function secret: see AUTONOMOUS_BUILD_REPORT.md\nCRON_SECRET=${secret}\n`,
  )
  console.log('Created a new CRON_SECRET and saved it to .env.local')
} else {
  console.log('Using the existing CRON_SECRET from .env.local')
}

const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
const functionsUrl = `${url.replace(/\/$/, '')}/functions/v1`
const { error } = await admin.rpc('configure_reminder_cron', {
  p_functions_url: functionsUrl,
  p_cron_secret: secret,
})
if (error) {
  console.error('Could not store the cron settings:', error.message)
  process.exit(1)
}
console.log(`Stored the functions URL (${functionsUrl}) and secret in Supabase Vault.`)
console.log('The cron job "taskflow-send-reminders" will call send-reminders whenever a reminder is due.')
