import { createContext } from 'react'
import type { Session, User } from '@supabase/supabase-js'

export interface AuthContextValue {
  session: Session | null
  user: User | null
  /** true until the saved session (if any) has been restored */
  loading: boolean
  /** true while the user is completing a password reset from an email link */
  isRecovery: boolean
  /** true when the user was signed out because their session ran out */
  sessionExpired: boolean
  /** An email link (confirmation / reset) that came back invalid or expired */
  linkError: string | null

  /** Deliberate logout on this device. */
  signOut: () => Promise<void>
  /** Call once the new password is saved. */
  finishRecovery: () => void
  dismissNotices: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
