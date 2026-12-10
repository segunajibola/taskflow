import { useState } from 'react'

import { detectTimeZone, isValidTimeZone } from '@/utils/timezone'
import { useProfile } from './useProfile'

/** The user's chosen time zone (from their profile), or the device's while loading. */
export function useTimeZone(): string {
  const profile = useProfile()
  const [detected] = useState(detectTimeZone)
  const tz = profile.data?.timezone
  return tz && isValidTimeZone(tz) ? tz : detected
}
