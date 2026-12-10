-- =====================================================================
-- Owner columns default to the signed-in user, so the app never needs to
-- send a user id. RLS "with check (user_id = auth.uid())" still rejects
-- any attempt to set someone else's id explicitly.
-- =====================================================================
alter table public.categories alter column user_id set default auth.uid();
alter table public.tasks      alter column user_id set default auth.uid();
alter table public.reminders  alter column user_id set default auth.uid();
