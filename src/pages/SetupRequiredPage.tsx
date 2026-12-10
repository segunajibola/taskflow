import { envError } from '@/lib/env'

/** Shown instead of the app when the Supabase env vars are missing. */
export default function SetupRequiredPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6">
      <h1 className="text-xl font-semibold tracking-tight">Almost there: connect Supabase</h1>
      <p className="text-muted-foreground text-sm">
        Copy <code className="bg-muted rounded px-1">.env.example</code> to{' '}
        <code className="bg-muted rounded px-1">.env.local</code>, fill in your Supabase URL and
        anon key, then restart <code className="bg-muted rounded px-1">npm run dev</code>.
      </p>
      <pre className="bg-muted overflow-x-auto rounded-lg p-3 text-xs whitespace-pre-wrap">
        {envError}
      </pre>
    </div>
  )
}
