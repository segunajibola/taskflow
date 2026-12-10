// Pure helpers (no imports) so they can be unit-tested with plain Node.

/** The browser's own time zone, e.g. "Africa/Lagos". Falls back to UTC. */
export function detectTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** true if the browser recognises this IANA time zone name */
export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Every time zone the browser knows, sorted, with UTC first. */
export function listTimeZones(): string[] {
  let zones: string[] = []
  try {
    zones = Intl.supportedValuesOf('timeZone')
  } catch {
    zones = []
  }
  const rest = zones.filter((z) => z !== 'UTC').sort()
  return ['UTC', ...rest]
}

/** "Africa/Lagos" -> "Africa/Lagos (GMT+1)" */
export function formatTimeZone(tz: string, at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'shortOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')
    const label = tz.replaceAll('_', ' ')
    return part ? `${label} (${part.value})` : label
  } catch {
    return tz
  }
}
