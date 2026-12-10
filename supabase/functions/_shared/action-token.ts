// Signed tokens for the "Done" / "Snooze" buttons on reminder notifications.
//
// The notification can't carry the user's login, so each reminder includes
// a short-lived token naming exactly one user and one task, signed with a
// key derived from CRON_SECRET (a server-only secret). The
// notification-action function only acts on tasks named in a valid token.
//
// Web Crypto only, so it runs in Deno (Edge Functions) and Node (tests).

export interface ActionClaims {
  /** user id */
  u: string
  /** task id */
  t: string
  /** expiry, unix seconds */
  exp: number
}

export const ACTION_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60

const enc = new TextEncoder()
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function b64url(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  } catch {
    return null
  }
}

const keys = new Map<string, Promise<CryptoKey>>()

/** A signing key derived from the secret, used for nothing else. */
function signingKey(secret: string): Promise<CryptoKey> {
  let key = keys.get(secret)
  if (!key) {
    key = (async () => {
      const base = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      const derived = await crypto.subtle.sign('HMAC', base, enc.encode('taskflow:notification-action:v1'))
      return crypto.subtle.importKey('raw', derived, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
    })()
    keys.set(secret, key)
  }
  return key
}

export async function signActionToken(secret: string, claims: ActionClaims): Promise<string> {
  if (!secret) throw new Error('Missing signing secret')
  const payload = b64url(enc.encode(JSON.stringify(claims)))
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await signingKey(secret), enc.encode(payload)))
  return `${payload}.${b64url(sig)}`
}

/** The token's claims if it's genuine and not expired; otherwise null. */
export async function verifyActionToken(
  secret: string,
  token: unknown,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<ActionClaims | null> {
  if (!secret || typeof token !== 'string' || token.length > 1000) return null
  const [payload, sig, extra] = token.split('.')
  if (!payload || !sig || extra !== undefined) return null
  const sigBytes = fromB64url(sig)
  if (!sigBytes) return null
  // crypto.subtle.verify compares in constant time.
  const ok = await crypto.subtle.verify('HMAC', await signingKey(secret), sigBytes, enc.encode(payload))
  if (!ok) return null
  const json = fromB64url(payload)
  if (!json) return null
  try {
    const c = JSON.parse(new TextDecoder().decode(json)) as Partial<ActionClaims>
    if (typeof c.u !== 'string' || !UUID_RE.test(c.u)) return null
    if (typeof c.t !== 'string' || !UUID_RE.test(c.t)) return null
    if (typeof c.exp !== 'number' || c.exp <= nowSeconds) return null
    return { u: c.u, t: c.t, exp: c.exp }
  } catch {
    return null
  }
}
