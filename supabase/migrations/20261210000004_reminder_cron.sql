-- =====================================================================
-- Phase 7: run the reminder sender every minute with Supabase Cron.
--
-- The job reads the Edge Functions URL and a shared secret from Supabase
-- Vault. Until those are set (see `npm run setup:reminders`), or while
-- nothing is due, the job does nothing — it never calls the function
-- needlessly. Browser timers are NOT used for scheduling.
-- =====================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Stores (or replaces) the two Vault secrets the job needs.
-- Called once by `npm run setup:reminders` with the service-role key.
create or replace function public.configure_reminder_cron(p_functions_url text, p_cron_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_functions_url !~ '^https://[^ ]+/functions/v1$' then
    raise exception 'functions URL must look like https://<ref>.supabase.co/functions/v1'
      using errcode = '22023';
  end if;
  if char_length(p_cron_secret) < 32 then
    raise exception 'cron secret must be at least 32 characters' using errcode = '22023';
  end if;

  select id into v_id from vault.secrets where name = 'taskflow_functions_url';
  if v_id is null then
    perform vault.create_secret(p_functions_url, 'taskflow_functions_url', 'Taskflow: Edge Functions base URL');
  else
    perform vault.update_secret(v_id, p_functions_url);
  end if;

  select id into v_id from vault.secrets where name = 'taskflow_cron_secret';
  if v_id is null then
    perform vault.create_secret(p_cron_secret, 'taskflow_cron_secret', 'Taskflow: shared secret for send-reminders');
  else
    perform vault.update_secret(v_id, p_cron_secret);
  end if;
end;
$$;

revoke all on function public.configure_reminder_cron(text, text) from public, anon, authenticated;
grant execute on function public.configure_reminder_cron(text, text) to service_role;

-- Called by the cron job every minute.
create or replace function public.invoke_send_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  -- Nothing due? Don't wake the Edge Function.
  if not exists (
    select 1 from public.reminders
     where is_active and sent_at is null and remind_at <= now()
  ) then
    return;
  end if;

  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'taskflow_functions_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'taskflow_cron_secret';
  if v_url is null or v_secret is null then
    return;  -- not configured yet
  end if;

  perform net.http_post(
    url                  := v_url || '/send-reminders',
    headers              := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body                 := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end;
$$;

revoke all on function public.invoke_send_reminders() from public, anon, authenticated;

-- Every minute. cron.schedule with an existing name updates that job.
select cron.schedule('taskflow-send-reminders', '* * * * *', 'select public.invoke_send_reminders()');
