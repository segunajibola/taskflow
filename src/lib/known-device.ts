// Remembers that this browser has been used with a Taskflow account, so the
// landing page is only shown to first-time visitors. Holds no token or
// personal data, just "1". Kept on logout on purpose: a returning user who
// logged out should land on "Log in", not the landing page.

const KEY = 'taskflow-has-account'

export function markKnownDevice(): void {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    // Storage blocked (private mode): they'll just see the landing page again.
  }
}

export function isKnownDevice(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}
