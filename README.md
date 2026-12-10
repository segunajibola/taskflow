# Taskflow

A calm, mobile-first personal task manager. Installable as an app on
Android, iPhone and desktop (PWA).

See [DEVELOPMENT.md](DEVELOPMENT.md) for the phase plan and architecture
decisions, and [AUTONOMOUS_BUILD_REPORT.md](AUTONOMOUS_BUILD_REPORT.md) for
current status and the remaining manual setup (push notifications).

## Run it locally

Requires Node.js 20+.

```bash
npm install
cp .env.example .env.local   # then fill in your Supabase values
npm run dev                  # http://localhost:5173
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server (service worker enabled for testing) |
| `npm run build` | Type-check everything and build to `dist/` |
| `npm run preview` | Serve the production build locally (best way to test install/offline) |
| `npm run typecheck` | Type-check only |
| `npm run lint` | Lint with oxlint |
| `npm test` | Unit tests that need no network (validation, errors, route rules, quick add, offline sync, notification tokens) |
| `npm run test:auth` | Auth + profile tests against your Supabase project (see `.env.example`) |
| `npm run db:push` | Dry-run of `supabase/migrations` against your project (needs `SUPABASE_DB_URL` in `.env.local`) |
| `npm run db:push -- --apply` | Actually apply the migrations |
| `npm run db:types` | Regenerate `src/types/database.ts` from the live database |
| `npm run test:tasks` | Live database tests: data isolation, repeating tasks, reminders, devices |
| `npm run test:ui` | Browser smoke test in headless Chrome/Edge (run `npm run build` first) |
| `npm run setup:reminders` | One-time: cron secret + Vault settings for scheduled reminders |
| `npm run icons` | Regenerate the PNG app icons in `public/` (Windows) |

## Environment variables

See [.env.example](.env.example). Only `VITE_`-prefixed values reach the
browser, and those are all public by design. Never put the Supabase
service-role key in any `VITE_` variable.

## Project layout

```
src/
  components/ui/        shadcn/ui primitives + empty/error states
  components/layout/    app shell, sidebar, bottom nav, route guard
  components/tasks/     task cards, forms (phase 2)
  components/dashboard/ progress widgets (phase 4)
  pages/                one file per screen
  hooks/                data + browser hooks (useAuth, useTasks, ...)
  services/             all Supabase calls live here
  lib/                  Supabase client, env validation, query client
  contexts/             auth + theme providers
  types/                database + domain types
  utils/                pure helpers (overdue logic, platform detection)
  sw.ts                 service worker (offline shell + push)
supabase/
  migrations/           version-controlled SQL
  functions/            Edge Functions (phase 5)
```
