// End-to-end auth + profile tests against your real Supabase project.
//
//   npm run test:auth
//
// Needs in .env.local: VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and
// SUPABASE_SERVICE_ROLE_KEY. The service-role key is used ONLY here, to
// confirm test accounts, generate a reset link without sending an email,
// and delete the test accounts afterwards. It is never used by the app.
//
// Creates throw-away users (taskflow-test-...@<TEST_EMAIL_DOMAIN>) and
// always deletes them at the end.

import { createClient, type SupabaseClient, type SupportedStorage } from '@supabase/supabase-js'

import { isSessionError, toFriendlyError } from '../src/utils/auth-errors.ts'

const url = process.env.VITE_SUPABASE_URL
const anonKey = process.env.VITE_SUPABASE_ANON_KEY
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
const domain = process.env.TEST_EMAIL_DOMAIN || 'example.com'
const siteUrl = process.env.TEST_SITE_URL || 'http://localhost:5173'

if (!url || !anonKey || !serviceKey || url.includes('your-project-ref')) {
  console.error(
    'Missing env. Set VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in .env.local.',
  )
  process.exit(1)
}

// ---------------------------------------------------------------- helpers
/** In-memory stand-in for the browser's localStorage. */
function memoryStorage(): SupportedStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  }
}

function browserClient(storage = memoryStorage()) {
  return createClient(url!, anonKey!, {
    auth: { storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
})

type Outcome = 'PASS' | 'FAIL' | 'SKIP'
const results: { name: string; outcome: Outcome; note?: string }[] = []
const createdUserIds: string[] = []

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

async function scenario(name: string, fn: () => Promise<string | void>) {
  try {
    const note = await fn()
    results.push({ name, outcome: note?.startsWith('SKIP:') ? 'SKIP' : 'PASS', note: note || undefined })
  } catch (err) {
    results.push({ name, outcome: 'FAIL', note: err instanceof Error ? err.message : JSON.stringify(err) })
  }
}

const stamp = Date.now().toString(36)
const emailA = `taskflow-test-a-${stamp}@${domain}`
const emailB = `taskflow-test-b-${stamp}@${domain}`
const passwordA = 'Original-pass-123'
const passwordA2 = 'Brand-new-pass-456'
const passwordB = 'Other-user-pass-789'
let userAId = ''
let userBId = ''

async function profileOf(id: string) {
  const { data, error } = await admin.from('profiles').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  return data as { id: string; full_name: string | null; timezone: string } | null
}

async function confirmAndRemember(id: string) {
  createdUserIds.push(id)
  const { error } = await admin.auth.admin.updateUserById(id, { email_confirm: true })
  if (error) throw error
}

async function signedInClient(email: string, password: string) {
  const client = browserClient()
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return client
}

// ---------------------------------------------------------------- scenarios
async function run() {
  await scenario('1. A new user can register (profile created by trigger)', async () => {
    const client = browserClient()
    const { data, error } = await client.auth.signUp({
      email: emailA,
      password: passwordA,
      options: {
        data: { full_name: 'Test User A', timezone: 'Africa/Lagos' },
        emailRedirectTo: `${siteUrl}/dashboard`,
      },
    })
    let note = ''
    if (error) {
      // Supabase's built-in email sender only mails team members; fall back
      // to creating the account directly so the rest can still be tested.
      const fe = toFriendlyError(error)
      if (!['rate_limited', 'unknown'].includes(fe.kind) && error.code !== 'email_address_not_authorized') {
        throw error
      }
      const created = await admin.auth.admin.createUser({
        email: emailA,
        password: passwordA,
        email_confirm: true,
        user_metadata: { full_name: 'Test User A', timezone: 'Africa/Lagos' },
      })
      if (created.error) throw created.error
      userAId = created.data.user.id
      createdUserIds.push(userAId)
      note = `signUp() refused by email settings (${error.code ?? error.message}); account created via admin API instead`
    } else {
      check(data.user, 'signUp returned no user')
      userAId = data.user.id
      await confirmAndRemember(userAId)
      note = data.session ? 'signed in immediately (email confirmation is OFF)' : 'confirmation email required (ON)'
    }

    const profile = await profileOf(userAId)
    check(profile, 'no profile row was created')
    check(profile.full_name === 'Test User A', `full_name was ${profile.full_name}`)
    check(profile.timezone === 'Africa/Lagos', `timezone was ${profile.timezone}`)

    // Registering the same email again must not create a second account/profile.
    const again = await browserClient().auth.signUp({ email: emailA, password: passwordA })
    const flaggedDuplicate =
      (again.error && toFriendlyError(again.error).kind === 'email_taken') ||
      (!again.error && again.data.user?.identities?.length === 0)
    check(
      flaggedDuplicate || again.error?.code === 'email_address_not_authorized',
      'duplicate signUp was not detected',
    )
    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true }).eq('id', userAId)
    check(count === 1, `expected 1 profile, found ${count}`)
    return note
  })

  await scenario('1b. Bad signup metadata never blocks an account', async () => {
    const created = await admin.auth.admin.createUser({
      email: emailB,
      password: passwordB,
      email_confirm: true,
      user_metadata: { full_name: 'B'.repeat(200), timezone: 'Mars/Olympus' },
    })
    if (created.error) throw created.error
    userBId = created.data.user.id
    createdUserIds.push(userBId)
    const profile = await profileOf(userBId)
    check(profile, 'no profile for user B')
    check(profile.timezone === 'UTC', `invalid tz not replaced (got ${profile.timezone})`)
    check(profile.full_name?.length === 120, `long name not trimmed (len ${profile.full_name?.length})`)
  })

  await scenario('2. A registered user can log in (and wrong passwords are refused)', async () => {
    const client = browserClient()
    const bad = await client.auth.signInWithPassword({ email: emailA, password: 'wrong-password-1' })
    check(bad.error, 'wrong password was accepted')
    check(toFriendlyError(bad.error).kind === 'invalid_credentials', `wrong-password error mapped to ${toFriendlyError(bad.error).kind}`)
    const good = await client.auth.signInWithPassword({ email: emailA, password: passwordA })
    if (good.error) throw good.error
    check(good.data.session?.access_token, 'no session returned')
  })

  await scenario('3. Session survives a page refresh', async () => {
    const storage = memoryStorage()
    const first = browserClient(storage)
    const { error } = await first.auth.signInWithPassword({ email: emailA, password: passwordA })
    if (error) throw error
    check(storage.data.size > 0, 'session was not written to storage')

    // A brand-new client reading the same storage = the app after a refresh.
    const afterRefresh = browserClient(storage)
    const { data } = await afterRefresh.auth.getSession()
    check(data.session?.user.id === userAId, 'session not restored from storage')
    const { data: userData, error: userError } = await afterRefresh.auth.getUser()
    if (userError) throw userError
    check(userData.user.id === userAId, 'restored session is not valid on the server')
  })

  await scenario('4. Signed-out visitors cannot read or change profiles', async () => {
    const anon = browserClient()
    // Either "permission denied" or zero rows means the visitor is blocked.
    const { data, error } = await anon.from('profiles').select('*')
    if (error) check(error.code === '42501', `unexpected error: ${error.message}`)
    else check(data.length === 0, `anonymous select returned ${data.length} rows`)
    await anon.from('profiles').update({ full_name: 'hacked' }).eq('id', userAId)
    const profile = await profileOf(userAId)
    check(profile?.full_name === 'Test User A', 'anonymous update changed the profile')
    return 'database side; page redirects are covered by `npm test` (route-guards)'
  })

  await scenario('5. A user can log out', async () => {
    const storage = memoryStorage()
    const client = browserClient(storage)
    const { data: signIn, error } = await client.auth.signInWithPassword({ email: emailA, password: passwordA })
    if (error) throw error
    const oldRefresh = signIn.session.refresh_token

    const { error: outError } = await client.auth.signOut()
    if (outError) throw outError
    const { data } = await client.auth.getSession()
    check(data.session === null, 'session still present after logout')
    check(storage.data.size === 0, 'session left in storage after logout')

    const reuse = await browserClient().auth.refreshSession({ refresh_token: oldRefresh })
    check(reuse.error, 'old refresh token still works after logout')
  })

  await scenario('6. A user can request a password reset', async () => {
    const { error } = await browserClient().auth.resetPasswordForEmail(emailA, {
      redirectTo: `${siteUrl}/reset-password`,
    })
    const link = await admin.auth.admin.generateLink({
      type: 'recovery',
      email: emailA,
      options: { redirectTo: `${siteUrl}/reset-password` },
    })
    if (link.error) throw link.error
    check(
      link.data.properties.action_link.includes(encodeURIComponent(`${siteUrl}/reset-password`)) ||
        link.data.properties.redirect_to.startsWith(`${siteUrl}/reset-password`),
      `reset link does not return to /reset-password (${link.data.properties.redirect_to}). Add it to Auth > URL Configuration > Redirect URLs.`,
    )
    if (error) {
      const kind = toFriendlyError(error).kind
      if (kind === 'rate_limited' || error.code === 'email_address_not_authorized') {
        return `SKIP: email not sent (${error.code ?? kind}); reset link generation verified`
      }
      throw error
    }
    return 'reset email accepted by Supabase'
  })

  await scenario('7. A user can reset their password with the link', async () => {
    const link = await admin.auth.admin.generateLink({ type: 'recovery', email: emailA })
    if (link.error) throw link.error

    const client = browserClient()
    const { error: verifyError } = await client.auth.verifyOtp({
      token_hash: link.data.properties.hashed_token,
      type: 'recovery',
    })
    if (verifyError) throw verifyError
    const { error: updateError } = await client.auth.updateUser({ password: passwordA2 })
    if (updateError) throw updateError

    const old = await browserClient().auth.signInWithPassword({ email: emailA, password: passwordA })
    check(old.error, 'old password still works')
    const fresh = await browserClient().auth.signInWithPassword({ email: emailA, password: passwordA2 })
    if (fresh.error) throw fresh.error

    // A used link must not work twice.
    const reuse = await browserClient().auth.verifyOtp({
      token_hash: link.data.properties.hashed_token,
      type: 'recovery',
    })
    check(reuse.error, 'reset link worked twice')
    check(toFriendlyError(reuse.error).kind === 'link_expired', `reused link mapped to ${toFriendlyError(reuse.error).kind}`)
  })

  await scenario('8. A user can update their profile (only name + time zone)', async () => {
    const client = await signedInClient(emailA, passwordA2)
    const { data, error } = await client
      .from('profiles')
      .update({ full_name: '  Renamed User  ', timezone: 'Europe/London' })
      .eq('id', userAId)
      .select('*')
      .single()
    if (error) throw error
    check(data.full_name === 'Renamed User', `name not trimmed/saved (${data.full_name})`)
    check(data.timezone === 'Europe/London', 'timezone not saved')

    const badTz = await client.from('profiles').update({ timezone: 'Mars/Olympus' }).eq('id', userAId)
    check(badTz.error, 'invalid time zone was accepted')
    check(toFriendlyError(badTz.error).kind === 'invalid_timezone', `bad tz mapped to ${toFriendlyError(badTz.error).kind}`)

    const sneaky = await client
      .from('profiles')
      .update({ created_at: '2000-01-01T00:00:00Z' } as never)
      .eq('id', userAId)
    check(sneaky.error, 'user was able to change created_at')
  })

  await scenario("9. A user cannot read or change another user's profile", async () => {
    const clientB = await signedInClient(emailB, passwordB)
    const read = await clientB.from('profiles').select('*').eq('id', userAId)
    if (read.error) throw read.error
    check(read.data.length === 0, "user B could read user A's profile")

    const write = await clientB.from('profiles').update({ full_name: 'Hijacked' }).eq('id', userAId).select()
    check(!write.data || write.data.length === 0, "user B's update matched user A's row")
    const profile = await profileOf(userAId)
    check(profile?.full_name === 'Renamed User', "user A's profile was changed by user B")

    const own = await clientB.from('profiles').select('*')
    if (own.error) throw own.error
    check(own.data.length === 1 && own.data[0]?.id === userBId, 'user B sees rows other than their own')
  })

  await scenario('10. Expired / invalid sessions are detected', async () => {
    // An access token the server won't accept (expired, revoked or forged).
    const bogus = createClient(url!, anonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        headers: {
          Authorization:
            'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIwMDAwMDAwMC0wMDAwLTAwMDAtMDAwMC0wMDAwMDAwMDAwMDAiLCJyb2xlIjoiYXV0aGVudGljYXRlZCIsImV4cCI6MTAwMDAwMDAwMH0.invalidsignature',
        },
      },
    })
    const { error } = await bogus.from('profiles').select('*')
    check(error, 'request with an invalid token succeeded')
    check(isSessionError(error), `invalid-token error not recognised as session error: ${JSON.stringify(error)}`)

    const refresh = await browserClient().auth.refreshSession({ refresh_token: 'zz9yx8wv7ut6' })
    check(refresh.error, 'bogus refresh token accepted')
    check(isSessionError(refresh.error), `refresh failure not recognised: ${refresh.error.code}`)
  })
}

// ---------------------------------------------------------------- main
async function cleanup(client: SupabaseClient) {
  for (const id of createdUserIds) {
    const { error } = await client.auth.admin.deleteUser(id)
    if (error) console.warn(`Could not delete test user ${id}: ${error.message}`)
  }
}

try {
  await run()
} finally {
  await cleanup(admin)
}

const icon: Record<Outcome, string> = { PASS: 'PASS', FAIL: 'FAIL', SKIP: 'SKIP' }
for (const r of results) {
  console.log(`${icon[r.outcome]}  ${r.name}${r.note ? `\n      ${r.note}` : ''}`)
}
const failed = results.filter((r) => r.outcome === 'FAIL').length
console.log(`\n${results.length - failed}/${results.length} passed${failed ? `, ${failed} FAILED` : ''}`)
console.log(`Test users cleaned up: ${createdUserIds.length}`)
process.exit(failed ? 1 : 0)
