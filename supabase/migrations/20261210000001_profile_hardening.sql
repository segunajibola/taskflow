-- =====================================================================
-- Phase 2: profile hardening
--
-- Phase 1 already gives every new user a profile through a database
-- trigger (idempotent: ON CONFLICT DO NOTHING) and limits profiles to
-- "read / update your own" with Row Level Security. This migration:
--
--   1. Validates time zones on the server, not just in the browser.
--   2. Makes the signup trigger tolerant of bad metadata, so an odd
--      time zone or very long name can never block an account from
--      being created.
--   3. Lets signed-in users change ONLY full_name and timezone.
--   4. Back-fills a profile for any auth user that is missing one.
--
-- Existing RLS policies are kept as they are (reviewed, no conflicts).
-- =====================================================================

-- 1. Time-zone validation ----------------------------------------------
create or replace function public.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select tz is not null
     and exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

create or replace function public.profiles_validate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Tidy the name: trim spaces, store blank as NULL.
  new.full_name := nullif(btrim(new.full_name), '');

  if not public.is_valid_timezone(new.timezone) then
    -- errcode 22023 (invalid_parameter_value) is mapped to a friendly
    -- "That time zone isn't recognised" message in the app.
    raise exception 'Unknown time zone: %', new.timezone
      using errcode = '22023';
  end if;

  return new;
end;
$$;

create trigger profiles_validate
  before insert or update on public.profiles
  for each row execute function public.profiles_validate();

-- 2. Signup trigger that never fails on bad metadata -------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := left(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), 120);
  v_tz   text := nullif(btrim(new.raw_user_meta_data ->> 'timezone'), '');
begin
  if not public.is_valid_timezone(v_tz) then
    v_tz := 'UTC';
  end if;

  insert into public.profiles (id, full_name, timezone)
  values (new.id, v_name, v_tz)
  on conflict (id) do nothing;   -- idempotent: never a duplicate profile

  return new;
end;
$$;

-- 3. Column-level permissions ------------------------------------------
-- RLS decides WHICH rows a user may touch; these grants decide WHICH
-- columns. Users can't change their id or created_at, and can't insert
-- or delete profiles at all (the trigger and account deletion do that).
revoke insert, update, delete on public.profiles from anon, authenticated;
grant update (full_name, timezone) on public.profiles to authenticated;

-- 4. Back-fill any missing profiles ------------------------------------
insert into public.profiles (id, full_name, timezone)
select u.id,
       left(nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''), 120),
       case when public.is_valid_timezone(u.raw_user_meta_data ->> 'timezone')
            then u.raw_user_meta_data ->> 'timezone' else 'UTC' end
  from auth.users u
 where not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (id) do nothing;
