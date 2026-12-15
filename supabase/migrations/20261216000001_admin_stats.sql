-- =====================================================================
-- Owner-only usage stats.
--
-- app_admins lists the accounts allowed to see the stats. Nobody can add
-- themselves from the app: the table has no policies and no grants for
-- signed-in users. Rows are added only with the service-role key
-- (scripts/admin.mts) or in the SQL editor.
--
-- admin_stats() returns totals and daily counts only: no emails, names,
-- task titles or anything else about a single person.
-- Additive only: no existing data is touched.
-- =====================================================================

create table public.app_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

comment on table public.app_admins is
  'Accounts that can open the owner stats page. Managed with the service-role key only.';

alter table public.app_admins enable row level security;
grant all on public.app_admins to service_role;

-- Lets the app decide whether to show the Stats link. Says nothing about
-- anyone except the caller.
create or replace function public.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_admins a where a.user_id = auth.uid())
$$;

create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user  uuid := auth.uid();
  v_tz    text;
  v_today date;
  v_out   jsonb;
begin
  if v_user is null or not exists (select 1 from public.app_admins a where a.user_id = v_user) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  -- Days are counted in the owner's time zone.
  select p.timezone into v_tz from public.profiles p where p.id = v_user;
  if v_tz is null or not public.is_valid_timezone(v_tz) then
    v_tz := 'UTC';
  end if;
  v_today := (now() at time zone v_tz)::date;

  with
  -- "Active" = created, changed or completed a task.
  activity as (
    select t.user_id, t.created_at as at from public.tasks t
    union all
    select t.user_id, t.updated_at from public.tasks t
    union all
    select t.user_id, t.completed_at from public.tasks t where t.completed_at is not null
  ),
  days as (
    select (v_today - g)::date as day from generate_series(0, 29) g
  ),
  daily as (
    select d.day,
           (select count(*) from auth.users u
             where (u.created_at at time zone v_tz)::date = d.day) as signups,
           (select count(distinct a.user_id) from activity a
             where (a.at at time zone v_tz)::date = d.day) as active,
           (select count(*) from public.tasks t
             where t.completed_at is not null and (t.completed_at at time zone v_tz)::date = d.day) as completed
      from days d
  )
  select jsonb_build_object(
    'generated_at', now(),
    'timezone', v_tz,
    'users', jsonb_build_object(
      'total',   (select count(*) from auth.users),
      'new_7d',  (select count(*) from auth.users u where u.created_at > now() - interval '7 days'),
      'new_30d', (select count(*) from auth.users u where u.created_at > now() - interval '30 days'),
      'active_1d',  (select count(distinct a.user_id) from activity a where a.at > now() - interval '1 day'),
      'active_7d',  (select count(distinct a.user_id) from activity a where a.at > now() - interval '7 days'),
      'active_30d', (select count(distinct a.user_id) from activity a where a.at > now() - interval '30 days'),
      'with_tasks', (select count(distinct t.user_id) from public.tasks t)
    ),
    'tasks', jsonb_build_object(
      'total',         (select count(*) from public.tasks),
      'completed',     (select count(*) from public.tasks t where t.status = 'completed'),
      'created_7d',    (select count(*) from public.tasks t where t.created_at > now() - interval '7 days'),
      'completed_7d',  (select count(*) from public.tasks t where t.completed_at > now() - interval '7 days'),
      'repeating',     (select count(*) from public.tasks t where t.repeat_rule is not null and t.status = 'pending'),
      'with_reminders',(select count(distinct r.task_id) from public.reminders r)
    ),
    'features', jsonb_build_object(
      'push_devices',     (select count(*) from public.push_subscriptions),
      'push_users',       (select count(distinct s.user_id) from public.push_subscriptions s),
      'calendar_links',   (select count(*) from public.calendar_feeds),
      'calendar_used_7d', (select count(*) from public.calendar_feeds f where f.last_fetched_at > now() - interval '7 days'),
      'notifications_7d', (select count(*) from public.notification_logs l where l.sent_at > now() - interval '7 days' and l.status = 'sent'),
      'failed_7d',        (select count(*) from public.notification_logs l where l.sent_at > now() - interval '7 days' and l.status = 'failed')
    ),
    'people', jsonb_build_object(
      'invites_created',  (select count(*) from public.invites),
      'invites_accepted', (select count(*) from public.invites i where i.used_at is not null),
      'invites_open',     (select count(*) from public.invites i where i.used_at is null),
      'connections',      (select count(*) / 2 from public.connections),
      'tasks_sent',       (select count(*) from public.tasks t where t.sent_by is not null),
      'nudges_7d',        (select count(*) from public.nudges n where n.sent_at > now() - interval '7 days')
    ),
    'rewards', jsonb_build_object(
      'points_total', (select coalesce(sum(l.points), 0) from public.points_ledger l),
      'points_7d',    (select coalesce(sum(l.points), 0) from public.points_ledger l where l.created_at > now() - interval '7 days'),
      'earners',      (select count(distinct l.user_id) from public.points_ledger l),
      'badges',       (select count(*) from public.user_badges),
      'invite_bonuses', (select count(*) from public.points_ledger l where l.reason = 'invite_bonus')
    ),
    'daily', (select jsonb_agg(jsonb_build_object(
                'day', to_char(dl.day, 'YYYY-MM-DD'),
                'signups', dl.signups,
                'active', dl.active,
                'completed', dl.completed) order by dl.day)
                from daily dl)
  ) into v_out;

  return v_out;
end;
$$;

revoke all on function public.is_app_admin() from public, anon;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.is_app_admin() to authenticated;
grant execute on function public.admin_stats() to authenticated;
