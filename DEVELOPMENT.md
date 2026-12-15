# Taskflow — development log

Personal task manager PWA. React + TypeScript + Vite, Tailwind + shadcn/ui,
Supabase (Postgres, Auth, Edge Functions, Cron), deployed on Vercel.

## Phases

| # | Phase | Status |
|---|-------|--------|
| 1 | Foundation: schema + migrations, Vite/React/TS, Tailwind + shadcn/ui, Supabase client, app shell + navigation, PWA (manifest, icons, service worker, offline shell) | Done (2026-12-09) |
| 2 | Authentication & profiles: register, login, logout, forgot/reset password, route protection, session expiry, profile settings | Done; live-verified 2026-12-10 (`test:auth` 11/11) |
| 3 | Dashboard & layout: summary cards, overdue / today / upcoming / no-date sections, install prompt, working Add Task | Done 2026-12-10 |
| 4 | Task management: add / edit / delete (undo) / complete / reopen / archive / reschedule, details, categories, priorities, search / filter / sort, reminders, repeating tasks | Done 2026-12-10 (`test:tasks` 12/12) |
| 5 | Calendar (month / week / day) and Progress (day / week / month stats, chart, streak, history) | Done 2026-12-10 |
| 6 | PWA & offline: app shortcuts, offline copy of data, offline banner, update prompt | Done 2026-12-10 |
| 7 | Push notifications: devices, preference, cron, send-reminders + send-test-notification functions | Code done, DB side tested. Functions not deployed; VAPID private key needed (see AUTONOMOUS_BUILD_REPORT.md) |
| 8 | Testing & optimisation: live DB tests, browser tests, security review, bundle splitting | Done 2026-12-10 (`test:ui` 14/14) |
| 9 | Enhancements: notification Done/Snooze buttons, quick add with natural language, offline changes queue (`src/lib/outbox.ts`), checklists (subtasks), morning summary | Done 2026-12-10 (`test:tasks` 16/16, `test:ui` 17/17). Functions deployed and secrets set 2026-12-11 |
| 10 | In-app reminder sounds: built-in tones (`src/lib/sounds/tones.ts`, Web Audio), your own songs (IndexedDB, device only), sound per task (`tasks.reminder_sound`), reminder screen with Done/Snooze/Open (`src/components/reminders/ReminderAlarm.tsx`) | Done 2026-12-11 (`npm test` 107, `test:tasks` 17/17, `test:ui` 18/18) |
| 11 | Calendar sync: private subscribe link (`calendar_feeds`, `calendar-feed` function) + "Add to calendar" per task; shared builder `supabase/functions/_shared/ics.ts` | Done 2026-12-15 (`npm test` 115, `test:tasks` 18/18, `test:ui` 19/19) |
| 12 | Landing page for first-time visitors at "/" and `/welcome`; returning devices and the installed app skip it (`decideStart`, `taskflow-has-account` flag) | Done 2026-12-15 (`npm test` 120, `test:ui` 21/21) |
| 13 | People: invite links, connections (mute/remove), send a task (`tasks.sent_by`, `send_task`), sender sees done/not done (`my_sent_tasks`), nudges (`claim_nudge` + `share` function) | Done 2026-12-15 (`test:tasks` 21/21, `test:ui` 22/22) |
| 14 | Points & badges (`points_ledger`, `user_badges`, trigger `tasks_award_points`), invite links without expiry + cancel, logout offline-copy race fixed | Done 2026-12-15 (`npm test` 124, `test:tasks` 23/23, `test:ui` 22/22 ×3) |
| 15 | Owner stats page `/admin` (`app_admins`, `is_app_admin()`, `admin_stats()` totals only); manage admins with `npm run admin` | Done 2026-12-15 (`test:tasks` 24/24, `test:ui` 23/23) |

**Reminder sounds:** these only play while the app is open on screen; a closed
web app can't choose its notification sound (the phone's own sound plays).
`ReminderAlarm` checks the task list and sets a timer for the next reminder; a
push that arrives while the app is visible is handed to it by the service
worker (`REMINDER_DUE` message) and shown silently. Rung reminders are
remembered in localStorage (`taskflow-alarm-played`) for 6 hours so a reload
doesn't ring twice. Browsers block sound until the first tap; the reminder
screen then shows "Play sound". Device settings: `taskflow-sound-settings`.
Songs: IndexedDB `taskflow-sounds` (max 20 × 15 MB). Songs and sound settings
stay on the device at logout (like the theme).

**Calendar sync:** the feed URL is `<SUPABASE_URL>/functions/v1/calendar-feed/<token>.ics`; the token is 64 hex chars made on the server, readable only by its owner. The function (no JWT) looks it up with the service role and returns pending + completed dated tasks from 90 days back. Date-only tasks (23:59 local) become all-day events. No VALARMs.

**People:** every cross-account action goes through security-definer functions in `20261215000002_people_sharing.sql`; table access stays own-rows-only. `tasks_guard_sent_by` stops API users setting or changing `sent_by` (allowed: definer functions, backend, nested repeat trigger). Pending invite opened signed out: localStorage `taskflow-pending-invite`, picked up by AppShell after login.

**Rewards:** awarded only by the `tasks_award_points` trigger (security definer) when status becomes completed. Badge ids live in both `src/lib/rewards/catalog.ts` and the `user_badges` CHECK (unit test compares them). Seen badges per device: localStorage `taskflow-badges-seen:<user>`.

**Offline changes:** every task/checklist/category change is a plain operation
(`src/lib/task-ops.ts`). It's applied to the screen at once and sent through
the outbox, which sends it straight away when online, or queues it in
localStorage (per account) and replays it in order on reconnect. Unsynced
operations are re-applied on top of every server fetch, so a refresh never
hides them. New rows use client-made UUIDs, so a replay of a create that
already landed is recognised (primary-key conflict) and treated as done.

Full status, test results and remaining manual steps: [AUTONOMOUS_BUILD_REPORT.md](AUTONOMOUS_BUILD_REPORT.md).

## Authentication design (Phase 2)

- **Routes.** Guest-only: `/login`, `/register`, `/forgot-password`. Protected:
  `/dashboard`, `/calendar`, `/progress`, `/settings`. `/reset-password` is
  open only while completing a reset. The rules live in
  `src/utils/route-guards.ts` (pure, unit-tested) and `RouteGuard` applies
  them. Return paths are checked so they can never point to another site.
- **Sessions.** The standard supabase-js browser client keeps the session in
  localStorage (survives restarts) and refreshes tokens automatically. The app
  restores it with one `onAuthStateChange` listener (reads storage, no extra
  network request); nothing calls `getUser()` per page.
- **Expired sessions.** If a data request fails with an expired or invalid
  token, `session.service` tries one silent refresh, then signs out locally;
  the login page then says "Your session has expired". Deliberate logouts
  don't show that message.
- **Email links** use the "implicit" flow so they work when opened on a
  different device. Link info is read from the URL before the client starts.
  Expired or invalid links show a clear message and a "request a new link"
  button.
- **Profiles** are created only by the database trigger (idempotent). The
  browser can update only `full_name` and `timezone` (column grants + RLS).
  Time zones are validated in the browser and again in the database.
- **Errors** go through `src/utils/auth-errors.ts`, which maps Supabase codes
  and network failures to plain English and never shows raw technical text.

## Tests

- `npm test`: offline unit tests using Node's built-in runner (no extra
  packages): validation rules, error messages, route rules, link parsing,
  time zones.
- `npm run test:auth`: the 10 auth/profile scenarios against the real
  Supabase project. Needs `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`; creates
  and deletes throw-away users.

## Architecture decisions

- **Single-page app, no server of our own.** The browser talks to Supabase
  directly using the public anon key. Security lives in the database (Row
  Level Security), so even a modified frontend can only touch its own rows.
  The only privileged code is the Edge Function, which runs on Supabase.
- **"Overdue" is computed, never stored** (`src/utils/task-status.ts`):
  `status = 'pending'` and `due_at < now`. A stored flag would go stale the
  moment the clock passes the deadline.
- **`completed_at` is enforced by the database.** A trigger fills it when a
  task becomes `completed` and clears it on reopen; a check constraint makes
  a completed task without a timestamp impossible.
- **Reminders are separate rows from deadlines.** A task can have zero or
  many reminders at any time, independent of `due_at`.
- **No duplicate notifications.** `claim_due_reminders()` selects due
  reminders with `FOR UPDATE SKIP LOCKED` and stamps `sent_at` in the same
  statement, so overlapping cron runs can't both send the same reminder.
  Users can't set `sent_at` themselves; moving `remind_at` re-arms it.
- **Ownership across tables is enforced with composite foreign keys**
  (`(category_id, user_id)` → categories, `(task_id, user_id)` → tasks), so a
  task can't point at another user's category.
- **Custom service worker (`injectManifest`)** instead of the plugin's
  auto-generated one, because only a hand-written worker can receive `push`
  events.
- **One push subscription per device**, de-duplicated by the `endpoint`
  column (generated from the subscription JSON).

## Extra packages (beyond the requested stack) and why

| Package | Why |
|---|---|
| `@hookform/resolvers` | The official bridge that lets React Hook Form validate with Zod schemas. |
| `radix-ui`, `class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css`, `lucide-react` | What shadcn/ui components are built on (accessible primitives, variant styling, class merging, animations, icons). shadcn/ui requires them. |
| `workbox-core`, `workbox-precaching`, `workbox-routing` | Used inside our custom service worker for offline caching. They're installed by `vite-plugin-pwa` anyway; listed explicitly because we import them. |
| Supabase CLI (via `npx`, not installed) | Used by `npm run db:push` / `db:types`. Fetched on first use instead of installed, because it is a large download. Never shipped to users. |

## Known follow-ups
- `src/types/database.ts` is generated from the live database (`npm run db:types`);
  app-level type names live in `src/types/task.ts`.
- Dates: "all-day" tasks are stored at 23:59 in the user's time zone; every
  view uses the profile time zone (`useTimeZone`).
