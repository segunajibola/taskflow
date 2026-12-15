-- =====================================================================
-- 1. Invite links no longer expire (still one use each; can be cancelled).
-- 2. Points and badges.
--
-- Points (awarded by the database when a task becomes completed, however
-- that happens: app, notification button, another device):
--   +10  you complete a task
--   +5   extra if someone sent you that task
--   +50  to the inviter, when a NEW user who joined through their link
--        completes their first task
-- Anti-cheat: each task earns once (reopening and re-completing doesn't
-- pay again); tasks completed within 1 minute of being created earn
-- nothing; at most 20 rewarded tasks per day (user's time zone).
--
-- Badges are checked at the same moment. Users can read their own points
-- and badges but never write them.
-- Additive: no existing rows are removed. Past completions are not
-- back-dated; points start from now.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Invites: no expiry
-- ---------------------------------------------------------------------
alter table public.invites alter column expires_at drop not null;
alter table public.invites alter column expires_at drop default;
update public.invites set expires_at = null where used_at is null;

comment on column public.invites.expires_at is
  'null = never expires (default since 2026-12-15). Each link still works once and can be cancelled.';

create or replace function public.invite_info(p_token text)
returns table (inviter_name text, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_inv  public.invites;
  v_user uuid := auth.uid();
begin
  if p_token is null or p_token !~ '^[0-9a-f]{32}$' then
    return query select null::text, 'not_found'::text;
    return;
  end if;
  select * into v_inv from public.invites where token = p_token;
  if not found then
    return query select null::text, 'not_found'::text;
    return;
  end if;
  return query select public.display_name(v_inv.inviter_id),
    case
      when v_user = v_inv.inviter_id then 'own'
      when v_user is not null and public.are_connected(v_user, v_inv.inviter_id) then 'connected'
      when v_inv.used_at is not null then 'used'
      when v_inv.expires_at is not null and v_inv.expires_at < now() then 'expired'
      else 'ok'
    end;
end;
$$;

create or replace function public.accept_invite(p_token text)
returns table (friend_id uuid, friend_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_inv  public.invites;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into v_inv from public.invites where token = p_token for update;
  if not found then
    raise exception 'This invite link isn''t valid.' using errcode = 'P0001';
  end if;
  if v_inv.inviter_id = v_user then
    raise exception 'This is your own invite link. Send it to someone else.' using errcode = 'P0001';
  end if;
  if not public.are_connected(v_user, v_inv.inviter_id) then
    if v_inv.used_at is not null then
      raise exception 'This invite link has already been used. Ask for a new one.' using errcode = 'P0001';
    end if;
    if v_inv.expires_at is not null and v_inv.expires_at < now() then
      raise exception 'This invite link has expired. Ask for a new one.' using errcode = 'P0001';
    end if;
    insert into public.connections (user_id, friend_id) values (v_user, v_inv.inviter_id), (v_inv.inviter_id, v_user)
      on conflict do nothing;
    update public.invites set used_by = v_user, used_at = now() where token = p_token;
  end if;
  return query select v_inv.inviter_id, public.display_name(v_inv.inviter_id);
end;
$$;

-- create_invite: same as before, but tidy only used links (none expire now).
create or replace function public.create_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if (select count(*) from public.invites where inviter_id = v_user and used_at is null) >= 20 then
    raise exception 'You have 20 unused invite links. Cancel one you don''t need first.' using errcode = 'P0001';
  end if;
  insert into public.invites (token, inviter_id) values (v_token, v_user);
  return v_token;
end;
$$;

-- Cancel an unused link (used ones are kept: they record who invited whom).
create or replace function public.cancel_invite(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from public.invites where token = p_token and inviter_id = auth.uid() and used_at is null;
end;
$$;

revoke all on function public.cancel_invite(text) from public, anon;
grant execute on function public.cancel_invite(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Points and badges
-- ---------------------------------------------------------------------
create table public.points_ledger (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  points        integer not null check (points > 0 and points <= 1000),
  reason        text not null check (reason in ('task_completed', 'sent_task_completed', 'invite_bonus')),
  -- No foreign keys: the record stays if the task or the other user is deleted.
  task_id       uuid,
  related_user  uuid,
  on_time       boolean not null default false,
  created_at    timestamptz not null default now()
);
create index points_ledger_user_idx on public.points_ledger (user_id, created_at desc);
-- Each task pays each reason once; each invitee pays the invite bonus once.
create unique index points_ledger_task_once on public.points_ledger (user_id, reason, task_id) where task_id is not null;
create unique index points_ledger_invitee_once on public.points_ledger (reason, related_user) where reason = 'invite_bonus';

alter table public.points_ledger enable row level security;
create policy "points: read own" on public.points_ledger for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.points_ledger to authenticated;
grant all on public.points_ledger to service_role;

create table public.user_badges (
  user_id    uuid not null references auth.users (id) on delete cascade,
  badge      text not null check (badge in (
               'first_task', 'five_in_a_day', 'tasks_10', 'tasks_50', 'tasks_100',
               'streak_3', 'streak_7', 'on_time_10', 'team_player', 'first_invite')),
  earned_at  timestamptz not null default now(),
  primary key (user_id, badge)
);

alter table public.user_badges enable row level security;
create policy "badges: read own" on public.user_badges for select to authenticated
  using (user_id = (select auth.uid()));
grant select on public.user_badges to authenticated;
grant all on public.user_badges to service_role;

-- Consecutive days (in the user's zone) with a rewarded completion, ending today.
create or replace function public.reward_streak(p_user uuid, p_tz text)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day    date := (now() at time zone p_tz)::date;
  v_streak integer := 0;
begin
  while v_streak < 400 and exists (
    select 1 from public.points_ledger
     where user_id = p_user and reason = 'task_completed'
       and (created_at at time zone p_tz)::date = v_day
  ) loop
    v_streak := v_streak + 1;
    v_day := v_day - 1;
  end loop;
  return v_streak;
end;
$$;
revoke all on function public.reward_streak(uuid, text) from public, anon, authenticated;

create or replace function public.award_badge(p_user uuid, p_badge text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.user_badges (user_id, badge) values (p_user, p_badge) on conflict do nothing
$$;
revoke all on function public.award_badge(uuid, text) from public, anon, authenticated;

create or replace function public.tasks_award_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz       text;
  v_today    date;
  v_today_n  integer;
  v_total    integer;
  v_rows     integer;
  v_inv      public.invites;
  v_on_time  boolean;
begin
  -- Only the moment a task becomes completed.
  if new.status <> 'completed' or old.status = 'completed' then
    return null;
  end if;
  -- Created and ticked off within a minute: no reward (stops point farming).
  if new.created_at > now() - interval '1 minute' then
    return null;
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = new.user_id;
  if v_tz is null or not public.is_valid_timezone(v_tz) then
    v_tz := 'UTC';
  end if;
  v_today := (now() at time zone v_tz)::date;

  select count(*) into v_today_n
    from public.points_ledger
   where user_id = new.user_id and reason = 'task_completed'
     and (created_at at time zone v_tz)::date = v_today;
  if v_today_n >= 20 then
    return null; -- daily cap reached
  end if;

  v_on_time := new.due_at is not null and coalesce(new.completed_at, now()) <= new.due_at;
  insert into public.points_ledger (user_id, points, reason, task_id, on_time)
  values (new.user_id, 10, 'task_completed', new.id, v_on_time)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return null; -- this task already paid out before (reopened and completed again)
  end if;
  v_today_n := v_today_n + 1;

  if new.sent_by is not null then
    insert into public.points_ledger (user_id, points, reason, task_id, related_user)
    values (new.user_id, 5, 'sent_task_completed', new.id, new.sent_by)
    on conflict do nothing;
  end if;

  select count(*) into v_total from public.points_ledger where user_id = new.user_id and reason = 'task_completed';

  -- Invite bonus: their first rewarded task, if they joined through someone's link.
  if v_total = 1 then
    select i.* into v_inv
      from public.invites i
      join auth.users u on u.id = new.user_id
     where i.used_by = new.user_id
       and u.created_at >= i.created_at       -- a new account, not an existing user
     order by i.used_at
     limit 1;
    if found then
      insert into public.points_ledger (user_id, points, reason, related_user)
      values (v_inv.inviter_id, 50, 'invite_bonus', new.user_id)
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      if v_rows > 0 then
        perform public.award_badge(v_inv.inviter_id, 'first_invite');
      end if;
    end if;
  end if;

  -- Badges
  perform public.award_badge(new.user_id, 'first_task');
  if v_today_n >= 5 then perform public.award_badge(new.user_id, 'five_in_a_day'); end if;
  if v_total >= 10 then perform public.award_badge(new.user_id, 'tasks_10'); end if;
  if v_total >= 50 then perform public.award_badge(new.user_id, 'tasks_50'); end if;
  if v_total >= 100 then perform public.award_badge(new.user_id, 'tasks_100'); end if;
  if (select count(*) from public.points_ledger
       where user_id = new.user_id and reason = 'task_completed' and on_time) >= 10 then
    perform public.award_badge(new.user_id, 'on_time_10');
  end if;
  if (select count(*) from public.points_ledger
       where user_id = new.user_id and reason = 'sent_task_completed') >= 5 then
    perform public.award_badge(new.user_id, 'team_player');
  end if;
  if public.reward_streak(new.user_id, v_tz) >= 3 then perform public.award_badge(new.user_id, 'streak_3'); end if;
  if public.reward_streak(new.user_id, v_tz) >= 7 then perform public.award_badge(new.user_id, 'streak_7'); end if;

  return null;
end;
$$;

create trigger tasks_award_points
  after update of status on public.tasks
  for each row execute function public.tasks_award_points();

-- Totals for the Progress screen.
create or replace function public.my_points()
returns table (total integer, today integer, this_week integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_tz   text;
begin
  select p.timezone into v_tz from public.profiles p where p.id = v_user;
  if v_tz is null or not public.is_valid_timezone(v_tz) then
    v_tz := 'UTC';
  end if;
  return query
    select coalesce(sum(l.points), 0)::integer,
           coalesce(sum(l.points) filter (where (l.created_at at time zone v_tz)::date = (now() at time zone v_tz)::date), 0)::integer,
           coalesce(sum(l.points) filter (where l.created_at > now() - interval '7 days'), 0)::integer
      from public.points_ledger l
     where l.user_id = v_user;
end;
$$;

-- Recent points with a readable label (task titles are your own tasks;
-- for an invite bonus, the name of the person you invited).
create or replace function public.my_points_history(p_limit integer default 20)
returns table (id uuid, points integer, reason text, label text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.points, l.reason,
         case
           when l.reason = 'invite_bonus' then public.display_name(l.related_user)
           else coalesce((select t.title from public.tasks t where t.id = l.task_id and t.user_id = l.user_id), 'A deleted task')
         end,
         l.created_at
    from public.points_ledger l
   where l.user_id = auth.uid()
   order by l.created_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 100)
$$;

revoke all on function public.my_points() from public, anon;
revoke all on function public.my_points_history(integer) from public, anon;
grant execute on function public.my_points() to authenticated;
grant execute on function public.my_points_history(integer) to authenticated;
