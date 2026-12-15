// Manage who can open the owner Stats page (/admin).
// Uses the service-role key from .env.local, so it only runs on your machine.
//
//   npm run admin -- add you@example.com
//   npm run admin -- remove you@example.com
//   npm run admin -- list
//
// Emails are shown masked (a***@g***.com) so they don't end up in logs.
import { createClient } from '@supabase/supabase-js'

const url = process.env.VITE_SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) {
  console.error('Set VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.')
  process.exit(1)
}
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

function mask(email: string | undefined) {
  if (!email) return '(no email)'
  const [name = '', domain = ''] = email.split('@')
  const [host = '', ...tld] = domain.split('.')
  return `${name.slice(0, 1)}***@${host.slice(0, 1)}***${tld.length ? '.' + tld.join('.') : ''}`
}

async function allUsers() {
  const users: { id: string; email?: string }[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) throw error
    users.push(...data.users)
    if (data.users.length < 1000) return users
  }
}

async function findUser(email: string) {
  const wanted = email.trim().toLowerCase()
  const user = (await allUsers()).find((u) => u.email?.toLowerCase() === wanted)
  if (!user) {
    console.error(`No account with that email (${mask(wanted)}). Sign up in the app first.`)
    process.exit(1)
  }
  return user
}

const [command, email] = process.argv.slice(2)

if (command === 'add' && email) {
  const user = await findUser(email)
  const { error } = await admin.from('app_admins').upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true })
  if (error) throw error
  console.log(`${mask(user.email)} can now open /admin.`)
} else if (command === 'remove' && email) {
  const user = await findUser(email)
  const { error } = await admin.from('app_admins').delete().eq('user_id', user.id)
  if (error) throw error
  console.log(`${mask(user.email)} can no longer open /admin.`)
} else if (command === 'list') {
  const { data, error } = await admin.from('app_admins').select('user_id, created_at').order('created_at')
  if (error) throw error
  if (!data.length) console.log('No admins yet. Add one with: npm run admin -- add <email>')
  const users = new Map((await allUsers()).map((u) => [u.id, u.email]))
  for (const row of data) console.log(`${mask(users.get(row.user_id))}  (since ${row.created_at.slice(0, 10)})`)
} else {
  console.error('Usage: npm run admin -- <add|remove> <email>   |   npm run admin -- list')
  process.exit(1)
}
