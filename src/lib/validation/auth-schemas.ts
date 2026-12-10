// Form validation rules. Imports use relative paths with .ts extensions so
// these can be unit-tested with plain Node (see tests/unit).
import { z } from 'zod'

import { isValidTimeZone } from '../../utils/timezone.ts'

export const emailSchema = z
  .string()
  .trim()
  .min(1, 'Enter your email address')
  .max(254, 'That email address is too long')
  .pipe(z.email('Enter a valid email address'))

/**
 * Matches the Supabase setting we recommend (min 8, letters + digits).
 * 72 is the most bcrypt (Supabase's password hashing) will use.
 */
export const passwordSchema = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(72, 'Use 72 characters or fewer')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/[0-9]/, 'Include at least one number')

export const fullNameSchema = z
  .string()
  .trim()
  .min(1, 'Enter your name')
  .max(120, 'Keep your name under 120 characters')

export const timeZoneSchema = z
  .string()
  .min(1, 'Choose a time zone')
  .refine(isValidTimeZone, 'Choose a valid time zone')

export const loginSchema = z.object({
  email: emailSchema,
  // Don't apply strength rules at login: older passwords may predate them.
  password: z.string().min(1, 'Enter your password'),
})

export const registerSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: "Passwords don't match",
  })

export const forgotPasswordSchema = z.object({ email: emailSchema })

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Confirm your new password'),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: "Passwords don't match",
  })

export const profileSchema = z.object({
  fullName: fullNameSchema,
  timezone: timeZoneSchema,
})

export type LoginValues = z.infer<typeof loginSchema>
export type RegisterValues = z.infer<typeof registerSchema>
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>
export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>
export type ProfileValues = z.infer<typeof profileSchema>
