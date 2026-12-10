# Edge Functions

| Function | Called by | Auth |
|---|---|---|
| `send-reminders` | Supabase Cron every minute (`public.invoke_send_reminders()`) | `x-cron-secret` header = `CRON_SECRET` |
| `send-test-notification` | Settings → Notifications → "Send test" | signed-in user's JWT |

`send-reminders` flow:
1. `claim_due_reminders()` atomically marks due reminders as sent
   (`FOR UPDATE SKIP LOCKED`), so overlapping runs can't double-send.
2. Skips (and logs) reminders for users who turned notifications off or have
   no devices.
3. Sends to every device the user registered (multi-device).
4. 404/410 from the push service → subscription deleted (expired). Other
   failures → `failure_count` +1; devices failing 10 times are dropped.
5. If no device accepted it, the reminder is re-queued (up to 3 attempts).
6. One row per reminder in `notification_logs`.

Secrets (set once): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`,
`CRON_SECRET`. See AUTONOMOUS_BUILD_REPORT.md → "Manual tasks".
