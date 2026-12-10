-- =====================================================================
-- Phases 4 + 7: repeating tasks, reminder delivery, push devices,
-- notification preference.
-- Additive only: no data is removed or rewritten.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Repeating tasks
-- Completing a repeating task creates its next occurrence (in the
-- user's own time zone) and copies its reminders, shifted by the same
-- amount. Done in the database so every device behaves the same.
-- ---------------------------------------------------------------------
alter table public.tasks
  add column next_task_id uuid references public.tasks (id) on delete set null;

comment on column public.tasks.next_task_id is
  'For repeating tasks: the occurrence created when this one was completed. Prevents duplicates if the task is reopened and completed again.';

create or replace function public.next_occurrence(p_due timestamptz, p_rule text, p_tz text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz    text := case when public.is_valid_timezone(p_tz) then p_tz else 'UTC' end;
  v_local timestamp;
  v_now   timestamp := now() at time zone v_tz;
  v_steps int := 0;
begin
  if p_due is null or p_rule is null then
    return null;
  end if;
  v_local := p_due at time zone v_tz;   -- wall-clock time in the user's zone

  loop
    v_steps := v_steps + 1;
    v_local := case p_rule
      when 'daily'    then v_local + interval '1 day'
      when 'weekdays' then v_local + interval '1 day'
      when 'weekly'   then v_local + interval '7 days'
      when 'monthly'  then v_local + interval '1 month'
      when 'yearly'   then v_local + interval '1 year'
    end;
    if v_local is null then
      return null;                      -- unknown rule
    end if;
    if p_rule = 'weekdays' then
      while extract(isodow from v_local) > 5 loop
        v_local := v_local + interval '1 day';
      end loop;
    end if;
    -- Completed late? Skip ahead so the next one isn't already overdue.
    exit when v_local > v_now or v_steps >= 1000;
  end loop;

  return v_local at time zone v_tz;
end;
$$;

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

  -- Only next_task_id changes, so this does not re-fire this trigger.
  update public.tasks set next_task_id = v_new_id where id = new.id;
  return null;
end;
$$;

create trigger tasks_spawn_next_occurrence
  after update of status on public.tasks
  for each row execute function public.tasks_spawn_next_occurrence();

grant execute on function public.next_occurrence(timestamptz, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Reminders: no duplicates per task/time; track delivery attempts
-- ---------------------------------------------------------------------
alter table public.reminders
  add column attempts smallint not null default 0 check (attempts between 0 and 10);

create unique index reminders_task_time_key on public.reminders (task_id, remind_at);

-- ---------------------------------------------------------------------
-- Notification preference (all devices)
-- ---------------------------------------------------------------------
alter table public.profiles
  add column notifications_enabled boolean not null default true;

grant update (notifications_enabled) on public.profiles to authenticated;

-- ---------------------------------------------------------------------
-- Push devices
-- ---------------------------------------------------------------------
alter table public.push_subscriptions
  add column user_agent    text check (user_agent is null or char_length(user_agent) <= 300),
  add column last_used_at  timestamptz,
  add column failure_count integer not null default 0;

-- Register (or refresh) this browser's push subscription for the signed-in
-- user. If the same device was previously registered to another account
-- (e.g. a shared phone), it now belongs to whoever enabled it last, so the
-- previous account stops receiving notifications on it.
create or replace function public.register_push_subscription(
  p_subscription jsonb,
  p_user_agent   text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if not (
       p_subscription ? 'endpoint'
       and p_subscription -> 'keys' ? 'p256dh'
       and p_subscription -> 'keys' ? 'auth'
       and (p_subscription ->> 'endpoint') like 'https://%'
       and char_length(p_subscription ->> 'endpoint') <= 1000
     ) then
    raise exception 'Invalid push subscription' using errcode = '22023';
  end if;

  insert into public.push_subscriptions (user_id, subscription, user_agent)
  values (
    v_uid,
    jsonb_build_object(
      'endpoint', p_subscription ->> 'endpoint',
      'keys', jsonb_build_object(
        'p256dh', p_subscription -> 'keys' ->> 'p256dh',
        'auth',   p_subscription -> 'keys' ->> 'auth'
      )
    ),
    left(p_user_agent, 300)
  )
  on conflict (endpoint) do update
    set user_id       = excluded.user_id,
        subscription  = excluded.subscription,
        user_agent    = excluded.user_agent,
        failure_count = 0
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.register_push_subscription(jsonb, text) from public, anon;
grant execute on function public.register_push_subscription(jsonb, text) to authenticated;

-- ---------------------------------------------------------------------
-- Reminder claiming (replaces the Phase 1 version: adds the user's time
-- zone, notification preference and attempt count for the sender).
-- ---------------------------------------------------------------------
drop function public.claim_due_reminders(integer);

create function public.claim_due_reminders(batch_size integer default 100)
returns table (
  reminder_id           uuid,
  user_id               uuid,
  task_id               uuid,
  task_title            text,
  due_at                timestamptz,
  remind_at             timestamptz,
  attempts              smallint,
  timezone              text,
  notifications_enabled boolean
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Quietly retire reminders for tasks that are done or archived.
  update public.reminders r
     set is_active = false
    from public.tasks t
   where t.id = r.task_id
     and r.is_active
     and r.sent_at is null
     and r.remind_at <= now()
     and t.status <> 'pending';

  return query
  with due as (
    select r.id
      from public.reminders r
     where r.is_active
       and r.sent_at is null
       and r.remind_at <= now()
     order by r.remind_at
     limit greatest(1, least(batch_size, 500))
     for update skip locked
  ),
  claimed as (
    update public.reminders r
       set sent_at = now()
      from due
     where r.id = due.id
    returning r.id, r.user_id, r.task_id, r.remind_at, r.attempts
  )
  select c.id, c.user_id, c.task_id, t.title, t.due_at, c.remind_at, c.attempts,
         coalesce(p.timezone, 'UTC'), coalesce(p.notifications_enabled, true)
    from claimed c
    join public.tasks t on t.id = c.task_id
    left join public.profiles p on p.id = c.user_id;
end;
$$;

revoke all on function public.claim_due_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer) to service_role;
