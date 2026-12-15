# Autonomous build report — Taskflow

Session: 10 Dec 2026. Starting point: Phases 1–2 built but never run against a
real database. End point: Phases 3–8 built, the database is live on your
Supabase project (`taskflow`, ref `eotmxkzenrkmampdcgfg`), and the app is
tested end to end in a real (headless) browser.

**Bottom line:** everything works except push notifications. The push code is
written and the database side of it is tested, but nothing can be delivered
until you set one private key and deploy three functions. The Supabase CLI
refuses to deploy for an AI agent without a person confirming, so that's your
job. It takes about 10 minutes; see section G.

---

## Update: owner stats page (15 Dec 2026)

| What | Where | Verified |
|---|---|---|
| **Stats page at `/admin`**: people signed up, active today / this week / 30 days, tasks added and done, a 30-day chart (active people, tasks done, sign-ups), and totals for notifications, calendar links, invites, connections, sent tasks, nudges, points and badges. | `src/pages/AdminPage.tsx`, `admin_stats()` | Live + browser test |
| **Owner only.** Accounts listed in `app_admins` can open it; that table has no app access at all, so nobody can add themselves. Everyone else sees “This page is for the app owner”, and the database refuses them too. Link appears under Settings → Owner only for admins. | migration `20261216000001_admin_stats.sql`, `is_app_admin()` | Live test (non-admin, self-add, signed-out all refused) |
| **Totals only**: no emails, names or task titles are returned. “Active” = added, changed or completed a task that day. Days are counted in the owner’s time zone. | same | Live test checks the response has no email or task title |
| **Manage admins** from your PC (service-role key, never in the app): `npm run admin -- add <email>`, `remove <email>`, `list`. Emails are printed masked. | `scripts/admin.mts` | Your account was added 15 Dec with your OK |

Results: `npm test` 124/124, `test:tasks` 24/24, `test:ui` 23/23, typecheck, lint, build OK.
Migration applied 15 Dec with your OK; no function changes. Needs a Vercel redeploy to show up.

---

## Update: points, badges, and invite links that don't expire (15 Dec 2026)

| What | Where | Verified |
|---|---|---|
| **Invite links never expire**; still one use each. "Unused links" list on People with Share and **Cancel** (owner only). Max 20 unused. | migration `20261215000003_rewards_open_invites.sql`, `cancel_invite()`, `PeoplePage.tsx` | Live test |
| **Points**: +10 per completed task, +5 more if someone sent it to you, +50 to the inviter when a **new** account that joined through their link completes its first task. Awarded by a database trigger at the moment a task becomes completed (app, notification button or any device). | `tasks_award_points()`, `points_ledger`, `my_points()`, `my_points_history()` | Live test |
| **Anti-cheat**: each task pays once (reopen + complete again = nothing); tasks completed within 1 minute of being created earn nothing; max 20 rewarded tasks a day; users can read but never write points or badges. | same | Live test tries each of these |
| **Badges** (10): First step, Five in a day, On a roll (3-day streak), Week streak (7), Right on time (10 before due), 10 / 50 / 100 done, Team player (5 tasks from others), Good company (first invite bonus). | `user_badges`, `src/lib/rewards/catalog.ts` | Unit test keeps app and database lists in sync |
| **Progress → Points card**: total, today, this week, level (Getting started → Legend) with progress bar, all badges (locked ones greyed out with how to earn them), recent points. "🏅 Badge earned" message when a new one arrives. | `RewardsCard.tsx`, `BadgeWatcher.tsx` | Browser test |

Points start from 15 Dec: earlier completions aren't counted. An existing user
who connects through your link doesn't earn you the invite bonus (only new sign-ups).

**Bug found and fixed (logout privacy):** if a task/category refresh was still
running at the moment of logout, it could finish afterwards and write that list
back into the offline copy, so data could be left on the device after logging out.
It showed up as an intermittent `test:ui` failure (first seen earlier today; then
1 in 2 runs). The offline copy now saves only while a login is stored on the
device, only for the signed-in account, and ignores results from cleared queries
(`src/lib/offline-cache.ts`). 3 full `test:ui` runs in a row passed afterwards.

Results: `npm test` 124/124, `test:tasks` 23/23, `test:ui` 22/22 (×3), typecheck,
lint, build OK. Migration applied 15 Dec with your OK; no function changes.

---

## Update: People — invite, send a task, nudge (15 Dec 2026)

| What | Where | Verified |
|---|---|---|
| **Invite link** (one use, 7 days, max 20 open): share or copy from People. Opening it signed out shows "Ada invited you to Taskflow", is remembered through sign-up / log in, then "Connect". | `src/pages/PeoplePage.tsx`, `src/pages/InvitePage.tsx`, `create_invite` / `invite_info` / `accept_invite` | Live tests (own link, reused, expired, unknown); browser test |
| **Connections**: list, "Allow reminders from …" (mute), remove (both ways). | `connections` table, `my_connections`, `remove_connection` | Live tests incl. users can't create or redirect connections |
| **Send a task**: title, date, time, reminder, priority, repeat, note. Goes straight onto their list as **their** task ("From Ada"); only they can edit, complete or delete it. Repeats keep "From Ada". Max 50 a day per person. | `SendTaskDialog.tsx`, `send_task()`, `tasks.sent_by` | Live tests: sender can't read, edit, delete the task or its reminders; nobody can fake/change `sent_by` |
| **Sender sees done / not done** for tasks they sent (nothing else), while connected. | `my_sent_tasks()` | Live test checks the exact fields returned |
| **Nudge**: "Ada reminded you" push with Done / Snooze, once an hour per task, not when done or muted. | function `share`, `claim_nudge()`, `nudges` table | Live tests through the deployed function (auth, limit, mute, done, wrong sender, removed) |
| **Push when a task arrives**: "Ada sent you a task", Done / Snooze; open app refreshes its list. | function `share`, `src/sw.ts` | Function returns OK and logs it; **real phone delivery not tested** |

Where: desktop sidebar → People; on phones Settings → People.

**Limits / notes:** the sender picks date and time in *their* time zone (shown in the form);
fine when both are in the same zone. Senders aren't told when a task is deleted (it just
disappears from their list). Removing someone keeps tasks already sent on each list.

**Database:** migration `20261215000002_people_sharing.sql` (additive; also re-creates
`tasks_spawn_next_occurrence` to copy `sent_by`, widens `notification_logs.kind`).
Applied and `share` deployed on 15 Dec with your OK.

Results: `npm test` 120/120, `test:tasks` 21/21, `test:ui` 22/22 twice (0 console
problems), typecheck, lint, build OK. One earlier `test:ui` run (while a People step was
failing because of a test mistake) also failed the logout storage check; it didn't repeat
in two full runs after the fix, and People data is never written to the offline copy.

---

## Update: landing page for first-time visitors (15 Dec 2026)

From user feedback: newcomers used to land straight on the login form.

| What | Where | Verified |
|---|---|---|
| **Landing page** at "/" for first-time visitors: what Taskflow does (only real features), how to install it, privacy, "Get started" / "Log in". Also at `/welcome` (linked as "What is Taskflow?" on the login page). Loads as its own small file (~3 KB gzipped) so the app isn't slower. | `src/pages/LandingPage.tsx` | Browser test, phone and desktop |
| **Who sees it:** signed in -> dashboard; signed out on a device that has had an account -> log in; installed app (home screen) -> never, goes to log in / dashboard; anyone else -> landing page. | `decideStart` in `src/utils/route-guards.ts`, `src/components/layout/StartRoute.tsx` | 5 unit tests; browser test covers first visit, signed in, and after logout |
| **"This device has an account" flag**: `localStorage['taskflow-has-account'] = '1'`, set on any sign-in and when sign-up succeeds or finds an existing account. No token or personal data. Kept on logout on purpose. | `src/lib/known-device.ts` | Browser test |

Not tested: the installed-app case on a real phone (covered by a unit test only).
Clearing browser data or a new device shows the landing page once more (it has
a Log in button). Results: `npm test` 120/120, `test:ui` 21/21 (0 console
problems), typecheck, lint, build OK. No database changes.

---

## Update: calendar sync (15 Dec 2026)

Two ways to get tasks into Google, Apple or Outlook Calendar:

| Feature | Where | Verified |
|---|---|---|
| **Subscribe link**: Settings → Calendar → "Create calendar link". Google Calendar / Apple Calendar buttons, or copy the link for Outlook and others. Shows when a calendar app last checked it. "New link" (old one stops working) and "Turn off". | `src/components/settings/CalendarSync.tsx`, function `calendar-feed`, table `calendar_feeds` | Live test: feed has the right tasks (timed, all-day, completed ✓; not archived, undated, older than 90 days or another user's); fake links 404; new link / turn off revoke the old one; users can't see each other's links. Browser test creates and turns off a link |
| **Add to calendar** on a task with a due date: Google Calendar, Outlook.com, or an `.ics` file (Apple and others). One-off copy. | `src/components/tasks/AddToCalendarMenu.tsx` | Unit tests for the event file and links; browser test checks the Google link |

Both use one builder, `supabase/functions/_shared/ics.ts`: a task with a time is
a 30-minute event, a date-only task is an all-day event, completed tasks get a
✓ prefix. No calendar alarms are added (Taskflow's own reminders would ring
twice otherwise).

**Limits:** one way only (calendar edits don't come back). Google Calendar
refreshes subscribed calendars on its own schedule (often several hours).
Repeating tasks show only their current occurrence; the next appears once it's
created (when you complete the current one). The `.ics` file download hasn't
been tried on a real iPhone or Android phone; Google Calendar's Android app
can't open `.ics` files, so use the Google Calendar option there. Not yet tried
with a real Google/Apple/Outlook account; please add the link once and check.

**Database:** migration `20261215000001_calendar_feed.sql` (additive: new
table with RLS, owner can only read; `reset_calendar_feed()` /
`disable_calendar_feed()` generate or remove the token on the server). Applied
and the `calendar-feed` function deployed on 15 Dec, with your OK.

**Test fix:** "Repeat rules" in `test:tasks` failed because this computer's
clock runs ~3 s ahead of the database; the check now allows 1 minute. No app
code changed.

Results: `npm test` 115/115, `test:tasks` 18/18, `test:ui` 19/19 (0 console
problems), typecheck, lint and build OK.

---

## Update: in-app reminder sounds (11 Dec 2026)

Edge Functions deployed and their 4 secrets set on 11 Dec (with your OK); each
function was checked live. Then:

| Feature | Where | Verified |
|---|---|---|
| **Reminder screen with sound** while the app is open: rings at the reminder time with Done, Snooze (10 min), Open, Stop sound. Sound fades in and stops after a minute. | `src/components/reminders/ReminderAlarm.tsx`, `src/sw.ts` | Browser test: reminder rang on time with the song playing; Snooze saved a reminder 10 min ahead |
| **5 built-in tones** (Soft chime, Wind bells, Marimba, Birdsong, Calm swell), generated in the app; no audio files | `src/lib/sounds/tones.ts` | Plays in the browser test; **not listened to by a person** |
| **Your own songs**: add MP3/M4A/OGG/WAV… up to 15 MB, 20 songs, stored only on that device | Settings → Reminder sounds; `src/lib/sounds/song-store.ts` | Browser test adds, previews, uses one |
| **Sound per task** (Default / Silent / tone / song) in the task form; default sound + volume per device in Settings | `SoundPicker.tsx`, `tasks.reminder_sound` | Unit + live DB tests (repeats keep the sound) |

**Limits (by design of web apps):** sounds play only when Taskflow is open on
screen. With it closed or the phone locked, the push notification plays the
phone's own sound; Settings explains how to change that on Android. Browsers
block sound until you've tapped the app once; if a reminder rings before that,
the screen shows "Play sound". Songs added on one device aren't on your others;
a task using such a song plays the default sound there.

**Bug found and fixed:** reopening the app within 30 seconds showed the saved
offline copy without fetching fresh data (changes from another device or a
notification button could be missed until later). It now always refreshes on open.

**Database:** migration `20261211000001_reminder_sound.sql` (additive: one
nullable column with a format check; repeating tasks copy it). Applied.

---

## Update: enhancements 1–5 (10 Dec 2026, later the same day)

| # | Feature | Where | Verified |
|---|---|---|---|
| 1 | **"Done" and "Snooze 10 min" buttons on reminder notifications.** Tapping one acts on the task without opening the app. | `src/sw.ts`, `supabase/functions/notification-action/`, `apply_notification_action()` | Database logic tested live; token signing unit-tested. **Delivery not tested** (needs deploy + phone). Android/Chrome/Edge show the buttons; iPhone shows notifications without buttons. |
| 2 | **Quick add**: type "Pay rent every month on the 1st at 9am #bills !high". Chips show what was understood; tap × on a chip to keep those words in the title. The sliders button opens the full form, pre-filled. | `src/utils/quick-add.ts`, `QuickAdd.tsx` (Home and All tasks) | 10 unit tests; browser test |
| 3 | **Working offline**: add, edit, complete, delete, checklists and new categories all work offline. Changes are saved on the device, survive closing the app, and sync in order when the connection returns. A banner shows how many are waiting. | `src/lib/outbox.ts`, `src/lib/task-ops.ts`, `src/services/sync.service.ts` | 9 unit tests; browser test goes offline, makes changes, reloads with no connection, reconnects and checks the database |
| 4 | **Checklists (subtasks)** inside tasks: add, tick, rename (tap the text), remove; up to 50 per task. Cards show "2/5". Repeating tasks copy the checklist, unticked. | `subtasks` table, `Checklist.tsx`, task form (new tasks) | Live database tests; browser test |
| 5 | **Morning summary**: one notification at a time you choose: "4 tasks today, 1 overdue" with the first few titles. Settings → Notifications. Skipped on days with nothing due or overdue. | `claim_daily_summaries()`, `send-reminders` | Database logic tested live. **Delivery not tested** (needs deploy). |

**Bug found and fixed while testing:** the offline copy of your tasks was never being saved (the code existed but was never switched on), so "view tasks offline" from the original build didn't actually work. It does now, and the browser test checks it.

**Database:** one new migration, `20261210000006_subtasks_summary_actions.sql` (additive: new `subtasks` table with RLS, three profile columns, a `kind` column on `notification_logs`, two backend-only functions). Applied to your project; no existing data changed.

**Rules:** new conflicts are handled as follows. A change the server rejects while syncing (for example, editing a task that was deleted on another device) is dropped and you're told with a message. If its category no longer exists, a task is kept without the category. Logging out first tries to send unsynced changes. If you're offline, Settings warns that they'll be lost.

---

## A. Completed features

Unless a line says otherwise, each one below was checked by automated tests
against your live Supabase project (see F).

**Phase 3 — Dashboard and layout**

- A sidebar on desktop (Home, All tasks, Calendar, Progress, Settings) and a bottom tab bar on mobile with a floating **+** button.
- The dashboard shows:
  - a greeting with your name, and the date in your time zone
  - 4 summary cards: due today, overdue, done today and this week's on-time %. Each card opens a filtered list.
  - sections for **Overdue** (red), **Today**, **Next 7 days**, **No date** and a folded **Completed today**, plus a "scheduled later" link
- Loading skeletons, error states with **Try again**, and empty states with an **Add a task** button.
- A dismissible install prompt: a real install button on Android and desktop, Share → Add to Home Screen steps on iPhone.

**Phase 4 — Task management**

- Add and edit tasks. A form opens as a bottom sheet on phones and a dialog on desktop, with:
  - title and notes
  - due date, with quick picks (Today, Tomorrow, Next week) and an optional time
  - priority: low, medium, high or urgent
  - category, including creating a new one from the form
  - repeat: daily, weekdays, weekly, monthly or yearly
  - reminders, either relative to the deadline ("1 hour before") or at any date and time
- Complete and reopen tasks, with an **Undo** toast. Archive and restore. Delete, with a confirmation and an **Undo** toast.
- Reschedule from any task card's **⋯** menu or from the task details: Today, Tomorrow, This weekend, Next week, No date, or Pick a date. The task keeps its time of day, and its upcoming reminders move with it.
- The task details screen shows status, due date, priority, category, repeat, completion time, and each reminder with whether it's been sent.
- An **All tasks** page (`/tasks`) with:
  - search across titles and notes
  - filters by status (To do, Today, Overdue, Upcoming, No date, Completed, Archived, Everything), category and priority
  - sorting by due date, priority, newest or title
  - filters saved in the web address, so the back button and dashboard links work
- Categories can be added, renamed and deleted in Settings; deleting a category keeps its tasks. Duplicate names are refused, ignoring capitals.
- **Repeating tasks:** completing one creates the next occurrence in your time zone and copies its reminders over. This happens in the database, so it works the same on every device, and reopening and re-completing a task never creates a duplicate.
- Every change shows instantly. If saving fails it rolls back and explains why in plain English, and the dashboard, calendar and progress views all update together.
- Keyboard shortcuts on desktop: **N** adds a task and **/** opens search.

**Phase 5 — Calendar and progress**

- Calendar (`/calendar`):
  - **Month** view: a grid with dots for each day's tasks, where red means overdue and green means all done; tapping a day lists its tasks
  - **Week** view: 7 days, each with its tasks
  - **Day** view: that day's tasks plus the ones completed that day
  - previous, next and **Today** buttons, and **+** to add a task on any date
- Progress (`/progress`) for a **day, week or month**, with previous, next and **Now**:
  - tiles for tasks completed, on-time rate (the % of tasks due in the period that got done), overdue, and your streak of days in a row with something completed
  - a chart of completions per day, week or month, with hover tooltips and a table view for screen readers
  - completion history grouped by day
- Every number is calculated from your real tasks, in your profile's time zone.

**Phase 6 — PWA and offline** (most of this was already in place from Phase 1; this phase added the rest)

- Manifest, icons, standalone display, the service worker, the offline app shell and the "update available" prompt all carried over from Phase 1.
- New in this phase:
  - App shortcuts: long-pressing the app icon offers **Add task** and **Calendar**.
  - An **offline copy of your data**: tasks, categories and profile are kept on the device, so the app opens and shows them with no connection. The copy is cleared when you log out.
  - The offline banner now explains that you're seeing your last synced tasks.

**Phase 7 — Push notifications** (written, and the database side is tested; delivery needs the steps in G)

- Settings → **Notifications**:
  - an on/off switch for all your devices
  - **Turn on / Turn off** for this device, with separate instructions for iPhone and iPad (Home Screen app required on iOS 16.4+), for blocked permissions, and for browsers without push support
  - a list of your devices, with **Remove** for each one
  - a **Send test** button
- Devices are registered through a secure database function. Each user can have several devices. If someone else logs in on the same device, the device moves to their account, so the previous person stops getting notifications there.
- When you log out, notifications are switched off on that device.
- **Supabase Cron** checks every minute but only wakes the sender function when a reminder is actually due. It reads its settings from Supabase Vault, which I've already configured.
- The **`send-reminders`** Edge Function:
  - only accepts requests that carry the cron secret, and checks it in constant time
  - picks up due reminders in a way that makes duplicates impossible: with two runs started at the same moment, exactly one of them gets each reminder (tested)
  - skips reminders whose task is done, and users who switched notifications off
  - sends to every device you've registered
  - deletes devices the push service reports as gone (404 or 410), retries temporary failures up to 3 times, and drops a device after 10 failures
  - logs every reminder in `notification_logs`
- The **`send-test-notification`** Edge Function only works for a logged-in user.
- The service worker shows the notification, and tapping it opens the app straight onto that task (`/dashboard?task=…`).

**Phase 8 — Testing and optimisation**

- Found and fixed **5 real bugs** by testing against the live database and browser:
  1. The new Supabase project doesn't grant table access by default. Every data request failed with "permission denied" until I added a migration with explicit permissions.
  2. A broken import made type definitions unreadable in the test configuration.
  3. A counting bug in the notification sender.
  4. Two lint issues.
  5. The database connection string used an address that's unreachable from your network. It now uses the pooler address (see G).
- Added a security review (section D) and three new automated test suites (section F).

**Phase 1–2 items that now have live verification:** all 10 auth scenarios pass against the real project.

## B. Incomplete or not verified

| Item                                            | Status                                                                                                                                                                                  |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Edge Functions deployed                         | **Not deployed.** The Supabase CLI requires a person to confirm deployments made by an AI agent. Run the 2 commands in G.                                                               |
| Real push delivery to a phone                   | **Untested.** It needs `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`, which only you can supply, plus the deployment.                                                                         |
| Edge Function code                              | Written for Deno, but **not type-checked or run**: Deno isn't installed here and the functions aren't deployed. The first real run might show small issues.                             |
| Confirmation and reset emails actually arriving | **Not verified.** Supabase's built-in email sender hit its hourly limit during testing. The reset flow is verified with a link generated directly. Add your own email provider (see G). |
| Real phones (iPhone and Android)                | Tested in desktop Chrome with a phone-sized screen, not on actual devices. Installation and notification permissions need a real-device check.                                          |
| Making changes while offline                    | Viewing works offline. Adding or changing tasks needs a connection and shows a clear error otherwise. A queue of offline changes isn't built.                                           |
| Monthly repeats from the 29th–31st              | They drift: 31 Jan → 28 Feb → 28 Mar. This is a documented limitation.                                                                                                                  |
| Changing your email address                     | Not built; the field is read-only, as the Phase 2 brief asked.                                                                                                                          |
| Git                                             | The folder isn't a git repository, so nothing has been committed.                                                                                                                       |

## C. Files created and modified (main ones)

**New screens:** `src/pages/TasksPage.tsx`. **Rewritten:** `HomePage.tsx` (the dashboard), `CalendarPage.tsx`, `ProgressPage.tsx`. **Extended:** `SettingsPage.tsx` (Notifications and Categories sections), `App.tsx` (the `/tasks` route and toasts).

**Components:**

- `components/tasks/`: TaskCard, TaskCheckbox, TaskList, TaskFormDialog, TaskDetailsDialog, RescheduleMenu, task-meta
- `components/dashboard/`: SummaryCards, InstallBanner, CompletionChart
- `components/settings/`: CategoryManager, NotificationSettings
- `components/ui/`: dialog (bottom sheet on mobile), dropdown-menu, switch, segmented-control, textarea, confirm-dialog
- `components/layout/`: AddTaskButton now works; AppShell, nav-items, Sidebar and OfflineBanner updated

**State and logic:**

- `contexts/`: TaskUIProvider (Add, Edit and Details dialogs, and links from notifications) and ToastProvider. AuthProvider now handles the offline copy and push sync.
- `hooks/`: useTasks (with instant updates), useCategories, usePush, useTaskActions, useTaskUI, useNow, useTimeZone, useToast, useKeyboardShortcuts
- `services/`: tasks, categories, push. Profile now also handles the notification preference.
- `utils/`, all pure functions that are unit-tested:
  - `dates.ts`: time zones, including clock-change days
  - `task-logic.ts`: grouping, search, filter, sort and statistics
  - `reminders.ts`, `reschedule.ts`, `push-support.ts`, `categories.ts`
- `lib/offline-cache.ts` and `lib/validation/task-schemas.ts`
- `types/database.ts`, now **generated from the live database**, and `types/task.ts` with the app's own type names

**Backend:**

- `supabase/functions/_shared/push.ts`, `send-reminders/index.ts`, `send-test-notification/index.ts`
- `supabase/config.toml`, which says how each function is authorised

**Scripts:**

- `scripts/test-tasks.mts`: live database tests
- `scripts/ui-smoke.mts`: browser tests
- `scripts/setup-reminders.mts`: cron secret and Vault setup
- `scripts/supabase-db.mjs`: can now reuse an existing CLI download

**Config:** `vite.config.ts` (app shortcuts), `.env.example` (new placeholders), `.gitignore` (screenshots folder), `package.json` (new scripts).

## D. Database changes

All of these are applied to your project. Every one only adds things; no data was deleted or rewritten. The database was empty before.

| Migration                                 | What it does                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `20261209000001_initial_schema.sql`       | (Phase 1) Tables, RLS, triggers, reminder claiming                                                                                                                                                                                                                                                                                   |
| `20261210000001_profile_hardening.sql`    | (Phase 2) Time-zone check, safe signup trigger, profile column permissions                                                                                                                                                                                                                                                           |
| `20261210000002_api_grants.sql`           | **New.** Explicit table permissions for the app's roles. Signed-out visitors get none.                                                                                                                                                                                                                                               |
| `20261210000003_tasks_reminders_push.sql` | **New.** Repeating tasks (`next_task_id`, `next_occurrence()`, the trigger that creates the next occurrence); no duplicate reminder times; reminder `attempts`; `profiles.notifications_enabled`; device info on `push_subscriptions`; `register_push_subscription()`; `claim_due_reminders()` now includes time zone and preference |
| `20261210000004_reminder_cron.sql`        | **New.** Enables `pg_cron` and `pg_net`; `configure_reminder_cron()`, which only the backend can call; `invoke_send_reminders()`; schedules the cron job `taskflow-send-reminders` every minute                                                                                                                                      |
| `20261210000005_owner_defaults.sql`       | **New.** `user_id` fills itself in from the session, so the app never sends a user ID                                                                                                                                                                                                                                                |

**Other database changes I made:** `npm run setup:reminders` stored the functions URL and the cron secret in Supabase Vault. **You don't need to run any SQL by hand.**

**Security review:**

- RLS is on for all 6 tables. A user can only read or change their own rows, and you can't create data owned by someone else, attach someone else's category, or add a reminder to someone else's task. All of this is tested live.
- Permissions are set per column: on profiles, users can only change name, time zone and the notification preference. Users can't mark reminders as sent or write notification logs.
- Every privileged database function pins its search path and is callable only by the roles that need it. Normal users can't claim reminders, trigger the sender or change the cron settings (tested).
- The service-role key appears only in local test and setup scripts and in Supabase's own function runtime, never in browser code. The frontend's `VITE_` variables are all public by design.
- The cron function checks its secret in constant time.
- Known trade-off: the offline copy of your data lives in the browser's local storage, the same place Supabase keeps the login. It's cleared when you log out.

## E. External configuration still required

| What                                        | Status                                                                                                    |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Supabase URL, anon key, service key, DB URL | ✅ in `.env.local`                                                                                        |
| `VITE_VAPID_PUBLIC_KEY`                     | ✅ in `.env.local`                                                                                        |
| **`VAPID_PRIVATE_KEY`** (function secret)   | ❌ Needed. It must be the pair of your public key.                                                        |
| **`VAPID_SUBJECT`** (function secret)       | ❌ Needed, e.g. `mailto:you@yourdomain.com`                                                               |
| `CRON_SECRET`                               | ✅ Generated, saved in `.env.local` and in Vault. ❌ Still needs setting as a function secret (G step 2). |
| `VAPID_PUBLIC_KEY` (function secret)        | ❌ The same value as `VITE_VAPID_PUBLIC_KEY` (G step 2)                                                   |
| Edge Function deployment                    | ❌ G step 3                                                                                               |
| Cron job                                    | ✅ Scheduled and configured; it does nothing until the functions exist                                    |
| Email sending (SMTP)                        | ❌ Recommended, because the built-in sender is heavily rate-limited (G step 5)                            |
| Auth URLs, password policy                  | ❌ Dashboard settings (G step 4)                                                                          |
| Vercel environment variables                | ❌ When you deploy (G step 6)                                                                             |

## F. Test results (final run, all on the final code)

| Check                                                                 | Result                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript (`npm run typecheck`, strict)                              | ✅ 0 errors                                                                                                                                                                                                                                                                                                                        |
| Lint (`npm run lint`, oxlint, the project's ESLint-compatible linter) | ✅ 0 warnings, 0 errors                                                                                                                                                                                                                                                                                                            |
| Unit tests (`npm test`)                                               | ✅ **95/95** pass: validation, errors, route rules, time zones and daylight saving, grouping, search, filter, sort, statistics, reschedule, reminders, quick add, offline sync, notification tokens                                                                                                                                |
| Production build (`npm run build`)                                    | ✅ Builds; the service worker caches 35 files                                                                                                                                                                                                                                                                                      |
| Live auth (`npm run test:auth`)                                       | ✅ **11/11**. One step was a partial skip: the reset email wasn't sent because of Supabase's email limit.                                                                                                                                                                                                                          |
| Live tasks and database security (`npm run test:tasks`)               | ✅ **16/16**: user isolation, ownership, completion rules, reminder protection, repeating tasks, repeat rules, cascades, devices, duplicate-free claiming, permissions, checklists, offline replays, morning summary, notification buttons                                                                                          |
| Browser test (`npm run test:ui`, headless Chrome, phone and desktop)  | ✅ **17/17**, 0 console errors. Covers login redirect, validation, dashboard, adding a task through the form, completing with Undo, quick add, checklist, offline changes + reload + sync, details, search and filters, calendar month/week/day, progress, settings, dark mode, desktop sidebar, PWA manifest and service worker, and logout clearing stored data. |
| Push delivery, Edge Function runtime, real phones, email arrival      | ⚠️ **Not tested.** See B.                                                                                                                                                                                                                                                                                                          |

The screenshots from the browser test are in `ui-screenshots/`.

## G. Manual tasks for you

1. **Find your VAPID private key.** It's the other half of the public key you put in `.env.local`, so it came from the same `npx web-push generate-vapid-keys` run. If you no longer have it, run that command again and put the **new public key** into `VITE_VAPID_PUBLIC_KEY` as well, so the two match.

2. **Set the function secrets.** In the `taskflow` folder, make a temporary file called `fn-secrets.env` (and don't commit it):

   ```
   CRON_SECRET=<copy the CRON_SECRET line's value from .env.local>
   VAPID_PUBLIC_KEY=<same as VITE_VAPID_PUBLIC_KEY>
   VAPID_PRIVATE_KEY=<your private key>
   VAPID_SUBJECT=mailto:<your email>
   ```

   Then run the command below from the `taskflow` folder and delete the file afterwards. The Supabase CLI is installed in this project, so `npx supabase` uses that copy.

   ```
   npx supabase secrets set --project-ref eotmxkzenrkmampdcgfg --env-file fn-secrets.env
   ```

3. **Deploy the functions** (also from the `taskflow` folder). This deploys all three: `send-reminders`, `send-test-notification` and `notification-action`:

   ```
   npx supabase functions deploy --project-ref eotmxkzenrkmampdcgfg --use-api
   ```

4. **Supabase dashboard → Authentication:**
   - **URL Configuration:** set the Site URL to your Vercel URL (or `http://localhost:5173` for now). Add `http://localhost:5173/**` and `https://<your-vercel-domain>/**` to Redirect URLs.
   - **Providers → Email:** set the minimum password length to 8, requiring letters and digits.

5. **Email (recommended):** Authentication → SMTP Settings → add a provider. Resend, Brevo, Postmark and others offer free tiers. Without one, confirmation and reset emails only reach your Supabase team members, a few per hour.

6. **Deploy to Vercel:** import the folder (or push it to GitHub first). Use framework **Vite**, build `npm run build`, output `dist`. Add these environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_VAPID_PUBLIC_KEY`. Nothing else, and never the service key. `vercel.json` already handles page routing and caching.

7. **Test notifications on your phone:**
   - Open the deployed app. On iPhone, add it to the Home Screen first and open it from there.
   - Go to Settings → Notifications → **Turn on**, then **Send test**.
   - Create a task due in 5 minutes with a reminder "At time of task", lock the phone and wait. The reminder should arrive within about a minute of its time.
   - When it arrives, try **Snooze 10 min** (it should come back 10 minutes later), then **Done** (the task should show as completed when you open the app).
   - Settings → Notifications → **Morning summary**: turn it on and set the time a couple of minutes ahead. It arrives within a minute of that time if you have tasks due today or overdue.
   - Delivery logs are in the `notification_logs` table (`kind` = `reminder` or `daily_summary`).

8. **Changes I made to your `.env.local`:**
   - `SUPABASE_DB_URL` now uses the session-pooler address. Your original line is kept as a comment; the direct `db.…` address is IPv6-only and failed from your network.
   - Added `CRON_SECRET`.
   - There's a backup of the original in my scratch folder, but none of your values were removed.

9. **Optional:** run `git init` and make a first commit. `.env.local` is already ignored.

## H. Recommended next steps

1. **Finish push** (steps G1–G3 and G7), and fix whatever the first real run of the functions shows. This is the only core feature not proven end to end.
2. **Test on real devices**, an iPhone and an Android phone: installing, notification permission, the layout around the notch and home bar, and the date and time pickers.
3. **Set up SMTP** and run `npm run test:auth` again, so the password-reset email itself is verified.
4. **Deploy to Vercel** and run `npm run test:ui` against a local build after every change. It catches regressions in about a minute.
5. Then, nice-to-haves: a home-screen badge for overdue count; reordering tasks (and checklist items) by dragging; a "smart" monthly repeat for dates near the end of the month; choosing the snooze length.

**How to run everything:** `npm run dev` starts the app. `npm test && npm run test:auth && npm run test:tasks && npm run build && npm run test:ui` runs the full check.
