/** iPhone / iPad (including iPadOS, which reports itself as a Mac). */
export function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && navigator.maxTouchPoints > 1)
}

/** true when running as an installed app rather than in a browser tab. */
export function isStandalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // Safari's older, non-standard flag
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}
