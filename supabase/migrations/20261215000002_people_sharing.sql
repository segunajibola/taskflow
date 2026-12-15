-- =====================================================================
-- People: invite links, connections, sending a task, nudges.
--
-- Rules (agreed with the product owner):
-- - You connect by opening someone's invite link (one use, 7 days).
-- - A connection can send you a task. It is YOUR task: it goes straight
--   onto your list, and only you can edit, complete or delete it.
-- - The sender only sees, for tasks they sent you, whether each is done.
--   They never see the rest of your list.
-- - The sender can nudge (re-remind) you about a task they sent, at most
--   once an hour per task, only while it's not done, and not if you've
--   muted them.
--
-- Everything that crosses between two accounts goes through the
-- security-definer functions below, which check those rules. Table access
-- for users stays "own rows only".
-- Additive only: no existing data is changed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Invite links
-- ---------------------------------------------------------------------
create table public.invites (
  token       text primary key check (token ~ '^[0-9a-f]{32}$'),
  inviter_id  uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '7 days',
  used_by     uuid references auth.users (id) on delete set null,
  used_at     timestamptz
);
create index invites_inviter_idx on public.invites (inviter_id);

alter table public.invites enable row level security;
create policy "invites: read own" on public.invites for select to authenticated
  using (inviter_id = (select auth.uid()));
grant select on public.invites to authenticated;
grant all on public.invites to service_role;

-- ---------------------------------------------------------------------
-- Connections: one row per direction, so each person has their own
-- settings (muted) for the other.
-- ---------------------------------------------------------------------
create table public.connections (
  user_id     uuid not null references auth.users (id) on delete cascade,
  friend_id   uuid not null references auth.users (id) on delete cascade,
  muted       boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);
create index connections_friend_idx on public.connections (friend_id);

comment on column public.connections.muted is
  'true = user_id does not want nudges from friend_id. Sent tasks still arrive.';

alter table public.connections enable row level security;
create policy "connections: read own" on public.connections for select to authenticated
  using (user_id = (select auth.uid()));
create policy "connections: update own" on public.connections for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.connections to authenticated;
-- Users may only change "muted"; connections are made and removed by the functions below.
grant update (muted) on public.connections to authenticated;
grant all on public.connections to service_role;

-- ---------------------------------------------------------------------
-- Tasks sent by someone else
-- ---------------------------------------------------------------------
alter table public.tasks
  add column sent_by uuid references auth.users (id) on delete set null;
create index tasks_sent_by_idx on public.tasks (sent_by) where sent_by is not null;

comment on column public.tasks.sent_by is
  'Who sent this task (null = created by the owner). Set only by send_task(); users cannot set or change it.';

-- Users can't fake or change "sent by" (that would also let the named
-- person see the task's status). Allowed: send_task() (runs as the owner
-- role), the backend, and the repeat trigger copying it to the next
-- occurrence (nested trigger).
create or replace function public.tasks_guard_sent_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and pg_trigger_depth() = 1 then
    if tg_op = 'INSERT' and new.sent_by is not null then
      raise exception 'sent_by can only be set by Taskflow' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.sent_by is distinct from old.sent_by then
      raise exception 'sent_by can only be set by Taskflow' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger tasks_guard_sent_by
  before insert or update on public.tasks
  for each row execute function public.tasks_guard_sent_by();

-- Repeating tasks keep who sent them (latest version of this function,
-- from 20261211000001_reminder_sound.sql, plus sent_by).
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

  insert into public.tasks (user_id, category_id, title, description, priority, status, due_at, repeat_rule, reminder_sound, sent_by)
  values (new.user_id, new.category_id, new.title, new.description, new.priority, 'pending', v_next, new.repeat_rule, new.reminder_sound, new.sent_by)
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
-- Nudges (log + hourly limit). Backend / functions only.
-- ---------------------------------------------------------------------
create table public.nudges (
  id            uuid primary key default gen_random_uuid(),
  task_id       uuid not null references public.tasks (id) on delete cascade,
  sender_id     uuid not null references auth.users (id) on delete cascade,
  recipient_id  uuid not null references auth.users (id) on delete cascade,
  sent_at       timestamptz not null default now()
);
create index nudges_task_idx on public.nudges (task_id, sent_at desc);
alter table public.nudges enable row level security;
grant all on public.nudges to service_role;

-- New kinds of notification in the log.
alter table public.notification_logs drop constraint if exists notification_logs_kind_check;
alter table public.notification_logs
  add constraint notification_logs_kind_check
  check (kind in ('reminder', 'daily_summary', 'shared_task', 'nudge'));

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.display_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(btrim(p.full_name), ''), 'A Taskflow user')
    from public.profiles p where p.id = p_user
$$;
revoke all on function public.display_name(uuid) from public, anon, authenticated;

create or replace function public.are_connected(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.connections where user_id = p_a and friend_id = p_b)
     and exists (select 1 from public.connections where user_id = p_b and friend_id = p_a)
$$;
revoke all on function public.are_connected(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Invites
-- ---------------------------------------------------------------------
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
  -- Tidy up, and cap how many open links one person can have.
  delete from public.invites where inviter_id = v_user and (expires_at < now() or used_at is not null);
  if (select count(*) from public.invites where inviter_id = v_user) >= 20 then
    raise exception 'You have 20 unused invite links. Use one of those first.' using errcode = 'P0001';
  end if;
  insert into public.invites (token, inviter_id) values (v_token, v_user);
  return v_token;
end;
$$;

-- What an invite link shows before accepting. Callable signed out (the
-- token itself is the secret); reveals only the inviter's display name.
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
      when v_inv.expires_at < now() then 'expired'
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
    if v_inv.expires_at < now() then
      raise exception 'This invite link has expired. Ask for a new one.' using errcode = 'P0001';
    end if;
    insert into public.connections (user_id, friend_id) values (v_user, v_inv.inviter_id), (v_inv.inviter_id, v_user)
      on conflict do nothing;
    update public.invites set used_by = v_user, used_at = now() where token = p_token;
  end if;
  return query select v_inv.inviter_id, public.display_name(v_inv.inviter_id);
end;
$$;

-- ---------------------------------------------------------------------
-- Connections
-- ---------------------------------------------------------------------
create or replace function public.my_connections()
returns table (friend_id uuid, name text, muted boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select c.friend_id, public.display_name(c.friend_id), c.muted, c.created_at
    from public.connections c
   where c.user_id = auth.uid()
     and exists (select 1 from public.connections b where b.user_id = c.friend_id and b.friend_id = c.user_id)
   order by public.display_name(c.friend_id)
$$;

-- Removing works both ways: neither can send to or nudge the other.
create or replace function public.remove_connection(p_friend uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  delete from public.connections
   where (user_id = v_user and friend_id = p_friend)
      or (user_id = p_friend and friend_id = v_user);
end;
$$;

-- ---------------------------------------------------------------------
-- Sending a task
-- ---------------------------------------------------------------------
create or replace function public.send_task(
  p_to          uuid,
  p_title       text,
  p_description text default null,
  p_due_at      timestamptz default null,
  p_priority    public.task_priority default 'medium',
  p_repeat_rule text default null,
  p_remind_at   timestamptz[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id   uuid;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_to is null or p_to = v_user or not public.are_connected(v_user, p_to) then
    raise exception 'You can only send tasks to people you''re connected with.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.tasks t
       where t.sent_by = v_user and t.user_id = p_to and t.created_at > now() - interval '1 day') >= 50 then
    raise exception 'You''ve sent this person 50 tasks today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  if coalesce(array_length(p_remind_at, 1), 0) > 5 then
    raise exception 'A task can have at most 5 reminders.' using errcode = 'P0001';
  end if;
  if p_repeat_rule is not null and p_due_at is null then
    raise exception 'A repeating task needs a due date.' using errcode = 'P0001';
  end if;

  insert into public.tasks (user_id, title, description, due_at, priority, repeat_rule, sent_by)
  values (p_to, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), p_due_at,
          coalesce(p_priority, 'medium'), p_repeat_rule, v_user)
  returning id into v_id;

  -- Reminders in the past are skipped.
  insert into public.reminders (task_id, user_id, remind_at)
  select distinct v_id, p_to, r
    from unnest(coalesce(p_remind_at, '{}')) as r
   where r > now();

  return v_id;
end;
$$;

-- What a sender sees: only the tasks they sent, and only done / not done.
create or replace function public.my_sent_tasks()
returns table (
  id              uuid,
  recipient_id    uuid,
  recipient_name  text,
  title           text,
  due_at          timestamptz,
  done            boolean,
  created_at      timestamptz,
  last_nudged_at  timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.user_id, public.display_name(t.user_id), t.title, t.due_at,
         t.status = 'completed', t.created_at,
         (select max(n.sent_at) from public.nudges n where n.task_id = t.id and n.sender_id = t.sent_by)
    from public.tasks t
   where t.sent_by = auth.uid()
     and t.status in ('pending', 'completed')
     and public.are_connected(t.sent_by, t.user_id)
     and (t.status = 'pending' or t.created_at > now() - interval '30 days')
   order by (t.status = 'completed'), t.due_at nulls last, t.created_at desc
   limit 200
$$;

-- ---------------------------------------------------------------------
-- Nudges: checks the rules and records the nudge; the "share" Edge
-- Function then sends the push.
-- ---------------------------------------------------------------------
create or replace function public.claim_nudge(p_task uuid)
returns table (
  recipient_id           uuid,
  task_title             text,
  due_at                 timestamptz,
  sender_name            text,
  timezone               text,
  notifications_enabled  boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_task public.tasks;
begin
  if v_user is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select * into v_task from public.tasks where id = p_task and sent_by = v_user for update;
  if not found or not public.are_connected(v_user, v_task.user_id) then
    raise exception 'You can only remind people about tasks you sent them.' using errcode = 'P0001';
  end if;
  if v_task.status <> 'pending' then
    raise exception 'This task is already done.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.connections c
              where c.user_id = v_task.user_id and c.friend_id = v_user and c.muted) then
    raise exception 'They''ve paused reminders from you.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.nudges n
              where n.task_id = p_task and n.sender_id = v_user and n.sent_at > now() - interval '1 hour') then
    raise exception 'You can remind them about this task once an hour.' using errcode = 'P0001';
  end if;

  insert into public.nudges (task_id, sender_id, recipient_id) values (p_task, v_user, v_task.user_id);

  return query
    select v_task.user_id, v_task.title, v_task.due_at, public.display_name(v_user),
           coalesce(p.timezone, 'UTC'), coalesce(p.notifications_enabled, true)
      from public.profiles p where p.id = v_task.user_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------
revoke all on function public.create_invite()                from public, anon;
revoke all on function public.invite_info(text)               from public;
revoke all on function public.accept_invite(text)             from public, anon;
revoke all on function public.my_connections()                from public, anon;
revoke all on function public.remove_connection(uuid)         from public, anon;
revoke all on function public.send_task(uuid, text, text, timestamptz, public.task_priority, text, timestamptz[]) from public, anon;
revoke all on function public.my_sent_tasks()                 from public, anon;
revoke all on function public.claim_nudge(uuid)               from public, anon;

grant execute on function public.create_invite()              to authenticated;
grant execute on function public.invite_info(text)            to anon, authenticated;
grant execute on function public.accept_invite(text)          to authenticated;
grant execute on function public.my_connections()             to authenticated;
grant execute on function public.remove_connection(uuid)      to authenticated;
grant execute on function public.send_task(uuid, text, text, timestamptz, public.task_priority, text, timestamptz[]) to authenticated;
grant execute on function public.my_sent_tasks()              to authenticated;
grant execute on function public.claim_nudge(uuid)            to authenticated, service_role;
grant execute on function public.display_name(uuid)           to service_role;
grant execute on function public.are_connected(uuid, uuid)    to service_role;
