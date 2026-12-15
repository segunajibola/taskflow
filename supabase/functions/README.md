# Edge Functions

| Function | Called by | Auth |
|---|---|---|
| `send-reminders` | Supabase Cron every minute (`public.invoke_send_reminders()`) | `x-cron-secret` header = `CRON_SECRET` |
| `send-test-notification` | Settings → Notifications → "Send test" | signed-in user's JWT |
| `share` | People screen: send a task to a connection, or nudge about one you sent | signed-in user's JWT; rules checked in `send_task()` / `claim_nudge()` run as the caller |
| `calendar-feed` | Calendar apps (Google, Apple, Outlook) fetching the subscribe link, `GET /calendar-feed/<token>.ics` | random token in the URL (`calendar_feeds`); read-only |
| `notification-action` | Service worker, when "Done" / "Snooze" is tapped on a reminder | signed token from the notification (HMAC, key derived from `CRON_SECRET`, valid 7 days, one user + one task) |

`send-reminders` flow:
1. `claim_due_reminders()` atomically marks due reminders as sent
   (`FOR UPDATE SKIP LOCKED`), so overlapping runs can't double-send.
2. Skips (and logs) reminders for users who turned notifications off or have
   no devices.
3. Sends to every device the user registered (multi-device), with "Done" and
   "Snooze" buttons and a signed action token.
4. 404/410 from the push service → subscription deleted (expired). Other
   failures → `failure_count` +1; devices failing 10 times are dropped.
5. If no device accepted it, the reminder is re-queued (up to 3 attempts).
6. One row per reminder in `notification_logs` (`kind = 'reminder'`).
7. Morning summaries: `claim_daily_summaries()` picks users whose chosen time
   has arrived in their own time zone (within 3 hours) and stamps them as
   sent for today in the same statement. Users with nothing due or overdue
   get nothing. Logged with `kind = 'daily_summary'`.

`notification-action` verifies the token, then calls
`apply_notification_action()` (service role only): "done" completes the task
(repeating tasks get their next occurrence as usual), "snooze" adds a
reminder 10 minutes from now. Tasks that are no longer pending are left alone.

Secrets (set once): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
`CRON_SECRET`. See AUTONOMOUS_BUILD_REPORT.md → "Manual tasks".
