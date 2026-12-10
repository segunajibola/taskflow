import { z } from 'zod'

// Checks the VITE_ environment variables once at startup so a missing or
// mistyped value shows a clear message instead of a confusing crash later.
const envSchema = z.object({
  VITE_SUPABASE_URL: z.url({ message: 'VITE_SUPABASE_URL must be a URL' }),
  VITE_SUPABASE_ANON_KEY: z.string().min(20, 'VITE_SUPABASE_ANON_KEY is missing'),
  // Only needed once push notifications are built.
  VITE_VAPID_PUBLIC_KEY: z.string().optional(),
})

export type Env = z.infer<typeof envSchema>

const parsed = envSchema.safeParse(import.meta.env)

export const envError: string | null = parsed.success
  ? null
  : parsed.error.issues.map((i) => `${String(i.path[0])}: ${i.message}`).join('\n')

export const env: Env | null = parsed.success ? parsed.data : null
