-- =====================================================================
-- Enhancements: checklists (subtasks), morning summary notification,
-- "Done" / "Snooze" buttons on reminder notifications.
-- Additive only: no existing data is removed or rewritten.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Subtasks (checklist items inside a task)
-- ---------------------------------------------------------------------
create table public.subtasks (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 200),
  is_done     boolean not null default false,
  position    integer not null default 0 check (position between 0 and 100000),
  created_at  timestamptz not null default now(),

  -- A subtask must belong to the same user as its task; deleting the task
  -- deletes its checklist.
  foreign key (task_id, user_id)
    references public.tasks (id, user_id)
    on delete cascade
);

create index subtasks_task_idx on public.subtasks (task_id, position);
create index subtasks_user_idx on public.subtasks (user_id);

alter table public.subtasks enable row level security;

create policy "subtasks: read own"   on public.subtasks for select to authenticated
  using (user_id = (select auth.uid()));
create policy "subtasks: insert own" on public.subtasks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "subtasks: update own" on public.subtasks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "subtasks: delete own" on public.subtasks for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.subtasks to authenticated;
grant all on public.subtasks to service_role;

-- Keep checklists a sensible size (protects the app and the database).
create or replace function public.subtasks_enforce_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select count(*) from public.subtasks s where s.task_id = new.task_id) >= 50 then
    raise exception 'A task can have at most 50 checklist items' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger subtasks_enforce_limit
  before insert on public.subtasks
  for each row execute function public.subtasks_enforce_limit();

-- Repeating tasks: the next occurrence gets the same checklist, unticked.
-- (Same function as 20261210000003, plus the subtask copy.)
create or replace function public.tasks_spawn_next_occurrence()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tz     text;
  v_next   timestamptz;
  v_new_id uuid;
begin
  if new.status <> 'completed'
     or old.status = 'completed'
     or new.repeat_rule is null
     or new.due_at is null
     or new.next_task_id is not null then
    return null;
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = new.user_id;
  v_next := public.next_occurrence(new.due_at, new.repeat_rule, coalesce(v_tz, 'UTC'));
  if v_next is null then
    return null;
  end if;

  insert into public.tasks (user_id, category_id, title, description, priority, status, due_at, repeat_rule)
  values (new.user_id, new.category_id, new.title, new.description, new.priority, 'pending', v_next, new.repeat_rule)
  returning id into v_new_id;

  -- Same reminders, same distance from the deadline (future ones only).
  insert into public.reminders (task_id, user_id, remind_at, is_active)
  select v_new_id, r.user_id, v_next + (r.remind_at - new.due_at), true
    from public.reminders r
   where r.task_id = new.id
     and r.is_active
     and v_next + (r.remind_at - new.due_at) > now()
  on conflict do nothing;

  -- Same checklist, all unticked.
  insert into public.subtasks (task_id, user_id, title, position)
  select v_new_id, s.user_id, s.title, s.position
    from public.subtasks s
   where s.task_id = new.id;

  -- Only next_task_id changes, so this does not re-fire this trigger.
  update public.tasks set next_task_id = v_new_id where id = new.id;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Morning summary preference
-- ---------------------------------------------------------------------
alter table public.profiles
  add column daily_summary_enabled   boolean not null default false,
  add column daily_summary_time      time    not null default '07:00'
    check (extract(second from daily_summary_time) = 0),
  add column daily_summary_last_sent date;

comment on column public.profiles.daily_summary_last_sent is
  'Local date (in the profile time zone) the morning summary was last sent. Backend only.';

-- Users may switch it on/off and pick the time; last_sent is backend-only.
grant update (daily_summary_enabled, daily_summary_time) on public.profiles to authenticated;

-- What kind of notification a log row is about.
alter table public.notification_logs
  add column kind text not null default 'reminder'
    check (kind in ('reminder', 'daily_summary'));

-- Picks users whose summary time has arrived today (in their own time zone)
-- and stamps them as sent in the same statement, so overlapping runs never
-- double-send. Only sends within 3 hours of the chosen time: turning it on
-- in the evening doesn't trigger a "morning" summary straight away.
-- p_only_user limits the claim to one user (used by the automated tests).
create or replace function public.claim_daily_summaries(
  batch_size  integer default 200,
  p_only_user uuid    default null
)
returns table (
  user_id      uuid,
  timezone     text,
  due_today    integer,
  overdue      integer,
  today_titles text[]
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with candidates as (
    select p.id, p.timezone as tz, (now() at time zone p.timezone) as local_now
      from public.profiles p
     where p.daily_summary_enabled
       and p.notifications_enabled
       and (p_only_user is null or p.id = p_only_user)
       and ((now() at time zone p.timezone)::time - p.daily_summary_time)
             between interval '0' and interval '3 hours'
       and (p.daily_summary_last_sent is null
            or p.daily_summary_last_sent < (now() at time zone p.timezone)::date)
     order by p.id
     limit greatest(1, least(batch_size, 1000))
     for update skip locked
  ),
  marked as (
    update public.profiles p
       set daily_summary_last_sent = c.local_now::date
      from candidates c
     where p.id = c.id
    returning p.id, c.tz, c.local_now
  )
  select m.id,
         m.tz,
         (select count(*)::integer
            from public.tasks t
           where t.user_id = m.id and t.status = 'pending' and t.due_at >= now()
             and (t.due_at at time zone m.tz)::date = m.local_now::date),
         (select count(*)::integer
            from public.tasks t
           where t.user_id = m.id and t.status = 'pending' and t.due_at < now()),
         array(select t.title
                 from public.tasks t
                where t.user_id = m.id and t.status = 'pending' and t.due_at >= now()
                  and (t.due_at at time zone m.tz)::date = m.local_now::date
                order by t.due_at, t.created_at
                limit 3)
    from marked m;
end;
$$;

revoke all on function public.claim_daily_summaries(integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_daily_summaries(integer, uuid) to service_role;

-- ---------------------------------------------------------------------
-- 3. Notification buttons: "Done" and "Snooze"
-- Called only by the notification-action Edge Function (service role),
-- after it has verified the signed token that came with the notification.
-- The user id comes from that token, never from the request body.
-- ---------------------------------------------------------------------
create or replace function public.apply_notification_action(
  p_user_id        uuid,
  p_task_id        uuid,
  p_action         text,
  p_snooze_minutes integer default 10
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.task_status;
  v_at     timestamptz;
begin
  select t.status into v_status
    from public.tasks t
   where t.id = p_task_id and t.user_id = p_user_id
   for update;

  if not found then
    return 'not_found';
  end if;
  if v_status <> 'pending' then
    return 'not_pending';
  end if;

  if p_action = 'done' then
    -- Fires the usual triggers: completed_at, next occurrence for repeats.
    update public.tasks set status = 'completed' where id = p_task_id;
    return 'done';
  elsif p_action = 'snooze' then
    v_at := date_trunc('minute', now()) + make_interval(mins => greatest(1, least(p_snooze_minutes, 24 * 60)));
    insert into public.reminders (task_id, user_id, remind_at, is_active)
    values (p_task_id, p_user_id, v_at, true)
    on conflict (task_id, remind_at) do update set is_active = true, sent_at = null;
    return 'snoozed';
  end if;

  raise exception 'Unknown action: %', p_action using errcode = '22023';
end;
$$;

revoke all on function public.apply_notification_action(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.apply_notification_action(uuid, uuid, text, integer) to service_role;
