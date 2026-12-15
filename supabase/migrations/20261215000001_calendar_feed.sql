-- =====================================================================
-- Calendar subscription link.
--
-- Each user may have one private calendar link. Calendar apps (Google,
-- Apple, Outlook) fetch it without logging in, so the link carries a long
-- random token instead. The calendar-feed Edge Function looks the token up
-- with the service role and returns that user's dated tasks as .ics.
--
-- Users can see their own token (to copy the link again), but can only
-- create, replace or remove it through the functions below, which always
-- generate a fresh random token on the server.
-- Additive only: no existing data is touched.
-- =====================================================================

create table public.calendar_feeds (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  token            text not null unique check (token ~ '^[0-9a-f]{64}$'),
  created_at       timestamptz not null default now(),
  last_fetched_at  timestamptz
);

comment on table public.calendar_feeds is
  'Private calendar subscription link per user. token = 64 hex chars from two random UUIDs (244 random bits). Reset by creating a new one; delete to turn the link off.';

alter table public.calendar_feeds enable row level security;

create policy "Users can view their own calendar link"
  on public.calendar_feeds for select
  to authenticated
  using (user_id = (select auth.uid()));

grant select on public.calendar_feeds to authenticated;
grant all on public.calendar_feeds to service_role;

-- Create the link, or replace it (the old link stops working at once).
create or replace function public.reset_calendar_feed()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  -- Two random UUIDs give 244 random bits; no extension needed.
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  insert into public.calendar_feeds (user_id, token)
  values (v_user, v_token)
  on conflict (user_id) do update
    set token = excluded.token, created_at = now(), last_fetched_at = null;

  return v_token;
end;
$$;

-- Turn the link off.
create or replace function public.disable_calendar_feed()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from public.calendar_feeds where user_id = auth.uid();
end;
$$;

revoke all on function public.reset_calendar_feed()   from public, anon;
revoke all on function public.disable_calendar_feed() from public, anon;
grant execute on function public.reset_calendar_feed()   to authenticated;
grant execute on function public.disable_calendar_feed() to authenticated;
