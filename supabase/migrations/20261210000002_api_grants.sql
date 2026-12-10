-- =====================================================================
-- Explicit table privileges for the API roles.
--
-- Newer Supabase projects no longer grant table access to the `anon`,
-- `authenticated` and `service_role` roles automatically. Found by
-- `npm run test:auth` ("permission denied for table profiles").
--
-- Privileges decide WHAT KIND of access a role may attempt; the Row
-- Level Security policies (unchanged) still decide WHICH ROWS.
-- `anon` (signed-out visitors) gets no table access at all.
-- =====================================================================

grant usage on schema public to anon, authenticated, service_role;

-- profiles: read own; update only name + time zone (column grant already
-- set in 20261210000001); rows are created by the signup trigger.
grant select on public.profiles to authenticated;

-- categories / tasks / reminders: full CRUD on own rows (RLS).
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.tasks      to authenticated;
grant select, insert, update, delete on public.reminders  to authenticated;

-- push_subscriptions: register, list and remove own devices.
grant select, insert, delete on public.push_subscriptions to authenticated;

-- notification_logs: read-only for users; written by the Edge Function.
grant select on public.notification_logs to authenticated;

-- The backend (Edge Functions, admin scripts) uses service_role, which
-- bypasses RLS but still needs table privileges.
grant all on all tables in schema public to service_role;

-- Helper used by the profile trigger, which runs as the calling user.
grant execute on function public.is_valid_timezone(text) to authenticated, service_role;

-- Keep future tables consistent for the backend role.
alter default privileges in schema public grant all on tables to service_role;
