// Runs Supabase CLI database commands using SUPABASE_DB_URL from .env.local,
// without ever printing the database password.
//
//   npm run db:push              -> dry run: lists migrations that would be applied
//   npm run db:push -- --apply   -> actually applies them
//   npm run db:types             -> regenerates src/types/database.ts
//
// The Supabase CLI is fetched by npx on first use (it's a large download).
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const raw = process.env.SUPABASE_DB_URL
if (!raw || raw.includes('your-project-ref')) {
  console.error('Set SUPABASE_DB_URL in .env.local first (see .env.example).')
  process.exit(1)
}

// URL-encode the password so characters like @ # / don't break the URL.
const m = raw.match(/^(postgres(?:ql)?:\/\/[^:]+:)(.*)(@[^@]+)$/)
const dbUrl = m ? m[1] + encodeURIComponent(decodeURIComponent(m[2])) + m[3] : raw
const mask = (s) => (s ?? '').split(dbUrl).join('postgresql://***').split(raw).join('postgresql://***')

const [command, ...rest] = process.argv.slice(2)
let args
if (command === 'push') {
  const apply = rest.includes('--apply')
  console.log(apply ? 'Applying migrations...' : 'Dry run (use `npm run db:push -- --apply` to apply):')
  args = ['db', 'push', '--db-url', dbUrl, apply ? '--yes' : '--dry-run']
} else if (command === 'types') {
  args = ['gen', 'types', '--lang=typescript', '--schema', 'public', '--db-url', dbUrl]
} else {
  console.error('Usage: node scripts/supabase-db.mjs <push|types> [--apply]')
  process.exit(1)
}

// Optional: SUPABASE_CLI=<path to supabase(.exe)> in .env.local reuses an
// already-downloaded CLI instead of fetching it with npx.
const cli = process.env.SUPABASE_CLI
const res = cli
  ? spawnSync(cli, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
  : spawnSync('npx', ['--yes', 'supabase', ...args.map((a) => JSON.stringify(a))], {
      shell: true,
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
    })
if (res.error) {
  console.error(`Could not start the Supabase CLI: ${res.error.message}`)
  process.exit(1)
}

if (command === 'types' && res.status === 0) {
  writeFileSync('src/types/database.ts', res.stdout)
  console.log('Wrote src/types/database.ts')
} else {
  process.stdout.write(mask(res.stdout))
}
process.stderr.write(mask(res.stderr))
process.exit(res.status ?? 1)
