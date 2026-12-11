-- Reminder sounds (in-app).
--
-- Each task can choose the sound the app plays when one of its reminders
-- fires while Taskflow is open on screen:
--   null              -> the device's default sound (set in Settings)
--   'none'            -> silent
--   'tone:<name>'     -> one of the app's built-in tones
--   'song:<uuid>'     -> a song the user added on one of their devices
-- Songs themselves never leave the device; only this reference is stored.
-- Additive only: existing tasks keep null (= default sound).

alter table public.tasks
  add column reminder_sound text
  constraint tasks_reminder_sound_format check (
    reminder_sound ~ '^(none|tone:[a-z0-9-]{1,32}|song:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
  );

comment on column public.tasks.reminder_sound is
  'Sound played in the app when a reminder fires: null = default, none, tone:<name> or song:<uuid> (song stored on the device).';

-- Repeating tasks: the next occurrence keeps the same sound.
-- Same as 20261210000006 plus reminder_sound in the copied columns.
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

  insert into public.tasks (user_id, category_id, title, description, priority, status, due_at, repeat_rule, reminder_sound)
  values (new.user_id, new.category_id, new.title, new.description, new.priority, 'pending', v_next, new.repeat_rule, new.reminder_sound)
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
