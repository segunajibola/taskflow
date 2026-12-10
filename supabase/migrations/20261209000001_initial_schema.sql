-- =====================================================================
-- Taskflow: initial schema
-- Tables: profiles, categories, tasks, reminders, push_subscriptions,
--         notification_logs
-- Every table has Row Level Security: a signed-in user only ever sees
-- and changes their own rows.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enum types
-- ---------------------------------------------------------------------
create type public.task_status   as enum ('pending', 'completed', 'archived');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.notification_status as enum ('sent', 'failed', 'expired', 'skipped');

-- ---------------------------------------------------------------------
-- Shared trigger: keep updated_at current
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- profiles  (one row per Supabase Auth user)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text check (full_name is null or char_length(full_name) between 1 and 120),
  timezone    text not null default 'UTC' check (char_length(timezone) between 1 and 64),
  created_at  timestamptz not null default now()
);

comment on column public.profiles.timezone is
  'IANA timezone name, e.g. Africa/Lagos. Used to show and schedule times in the user''s local time.';

-- Create a profile automatically whenever someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, timezone)
  values (
    new.id,
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'timezone', ''), 'UTC')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 50),
  created_at  timestamptz not null default now(),
  -- Lets tasks reference (category id + owner) so a task can never
  -- point at someone else's category.
  unique (id, user_id)
);

-- No two categories with the same name (ignoring case) for one user.
create unique index categories_user_name_key
  on public.categories (user_id, lower(trim(name)));

-- ---------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------
create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  category_id   uuid,
  title         text not null check (char_length(trim(title)) between 1 and 200),
  description   text check (description is null or char_length(description) <= 5000),
  priority      public.task_priority not null default 'medium',
  status        public.task_status   not null default 'pending',
  due_at        timestamptz,
  completed_at  timestamptz,
  repeat_rule   text check (
                  repeat_rule is null
                  or repeat_rule in ('daily', 'weekdays', 'weekly', 'monthly', 'yearly')
                ),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),

  unique (id, user_id),

  -- Category must belong to the same user. Deleting a category just
  -- clears it from its tasks (Postgres 15+ column-list syntax).
  foreign key (category_id, user_id)
    references public.categories (id, user_id)
    on delete set null (category_id),

  -- A completed task always has a completion time; a pending one never does.
  constraint tasks_completed_at_matches_status check (
    (status = 'completed' and completed_at is not null)
    or (status = 'pending' and completed_at is null)
    or (status = 'archived')
  )
);

comment on column public.tasks.status is
  'pending | completed | archived. "Overdue" is NOT stored: it is pending + due_at in the past, worked out when reading.';

-- Fill in / clear completed_at automatically so the app can't get it wrong.
create or replace function public.tasks_sync_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'completed' and new.completed_at is null then
    new.completed_at := now();
  elsif new.status = 'pending' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger tasks_sync_completed_at
  before insert or update of status, completed_at on public.tasks
  for each row execute function public.tasks_sync_completed_at();

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- Indexes for the screens we know we'll build.
create index tasks_user_status_due_idx on public.tasks (user_id, status, due_at);
create index tasks_user_completed_idx  on public.tasks (user_id, completed_at desc) where status = 'completed';
create index tasks_category_idx        on public.tasks (category_id) where category_id is not null;

-- ---------------------------------------------------------------------
-- reminders  (separate from the task deadline on purpose)
-- ---------------------------------------------------------------------
create table public.reminders (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid not null,
  user_id     uuid not null references auth.users (id) on delete cascade,
  remind_at   timestamptz not null,
  is_active   boolean not null default true,
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),

  -- Reminder must belong to the same user as its task.
  foreign key (task_id, user_id)
    references public.tasks (id, user_id)
    on delete cascade
);

-- The cron job asks "which active, unsent reminders are due?" — this
-- partial index makes that question cheap.
create index reminders_due_idx on public.reminders (remind_at)
  where is_active and sent_at is null;
create index reminders_task_idx on public.reminders (task_id);
create index reminders_user_idx on public.reminders (user_id);

-- ---------------------------------------------------------------------
-- push_subscriptions  (one row per device/browser)
-- ---------------------------------------------------------------------
create table public.push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  subscription  jsonb not null check (
                  subscription ? 'endpoint'
                  and subscription -> 'keys' ? 'p256dh'
                  and subscription -> 'keys' ? 'auth'
                ),
  -- Pulled out of the JSON so the same device can't be saved twice.
  endpoint      text generated always as (subscription ->> 'endpoint') stored,
  created_at    timestamptz not null default now(),
  unique (endpoint)
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------------------------------------------------------------------
-- notification_logs  (written only by the backend)
-- ---------------------------------------------------------------------
create table public.notification_logs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  reminder_id  uuid references public.reminders (id) on delete set null,
  status       public.notification_status not null,
  error        text,
  sent_at      timestamptz not null default now()
);

create index notification_logs_user_idx     on public.notification_logs (user_id, sent_at desc);
create index notification_logs_reminder_idx on public.notification_logs (reminder_id);

-- =====================================================================
-- Row Level Security
-- (select auth.uid()) is wrapped in a sub-select so Postgres evaluates
-- it once per query instead of once per row.
-- =====================================================================
alter table public.profiles           enable row level security;
alter table public.categories         enable row level security;
alter table public.tasks              enable row level security;
alter table public.reminders          enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.notification_logs  enable row level security;

-- profiles: read and update your own (created by the signup trigger)
create policy "profiles: read own"   on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "profiles: update own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- categories: full access to your own
create policy "categories: read own"   on public.categories for select to authenticated
  using (user_id = (select auth.uid()));
create policy "categories: insert own" on public.categories for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "categories: update own" on public.categories for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "categories: delete own" on public.categories for delete to authenticated
  using (user_id = (select auth.uid()));

-- tasks: full access to your own
create policy "tasks: read own"   on public.tasks for select to authenticated
  using (user_id = (select auth.uid()));
create policy "tasks: insert own" on public.tasks for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "tasks: update own" on public.tasks for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "tasks: delete own" on public.tasks for delete to authenticated
  using (user_id = (select auth.uid()));

-- reminders: full access to your own
create policy "reminders: read own"   on public.reminders for select to authenticated
  using (user_id = (select auth.uid()));
create policy "reminders: insert own" on public.reminders for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "reminders: update own" on public.reminders for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "reminders: delete own" on public.reminders for delete to authenticated
  using (user_id = (select auth.uid()));

-- push_subscriptions: register, list and remove your own devices
create policy "push_subscriptions: read own"   on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
create policy "push_subscriptions: insert own" on public.push_subscriptions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "push_subscriptions: delete own" on public.push_subscriptions for delete to authenticated
  using (user_id = (select auth.uid()));

-- notification_logs: read-only for users; the Edge Function writes them
-- with the service role, which bypasses RLS.
create policy "notification_logs: read own" on public.notification_logs for select to authenticated
  using (user_id = (select auth.uid()));

-- sent_at belongs to the backend. When a signed-in user edits a reminder
-- they can't set sent_at themselves, but moving remind_at "re-arms" it
-- (clears sent_at) so a rescheduled reminder fires again.
create or replace function public.reminders_protect_sent_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.sent_at := null;
    elsif new.remind_at is distinct from old.remind_at then
      new.sent_at := null;
    else
      new.sent_at := old.sent_at;
    end if;
  end if;
  return new;
end;
$$;

create trigger reminders_protect_sent_at
  before insert or update on public.reminders
  for each row execute function public.reminders_protect_sent_at();

-- =====================================================================
-- Reminder delivery helper (used by the send-reminders Edge Function)
--
-- Atomically "claims" due reminders by stamping sent_at in the same
-- statement that selects them. FOR UPDATE SKIP LOCKED means two cron
-- runs that overlap can never grab the same reminder, so nobody gets a
-- duplicate notification. Reminders whose task is no longer pending
-- are skipped (and deactivated) instead of sent.
-- =====================================================================
create or replace function public.claim_due_reminders(batch_size integer default 100)
returns table (
  reminder_id uuid,
  user_id     uuid,
  task_id     uuid,
  task_title  text,
  due_at      timestamptz,
  remind_at   timestamptz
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
    returning r.id, r.user_id, r.task_id, r.remind_at
  )
  select c.id, c.user_id, c.task_id, t.title, t.due_at, c.remind_at
    from claimed c
    join public.tasks t on t.id = c.task_id;
end;
$$;

-- Only the backend (service role) may call it.
revoke all on function public.claim_due_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_reminders(integer) to service_role;
