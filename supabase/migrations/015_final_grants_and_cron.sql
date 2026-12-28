-- 015_final_grants_and_cron.sql
-- Server-controlled activity_logs (no client audit forgery), backend worker grants,
-- and executable idempotent pg_cron schedules reading secrets from Supabase Vault.
-- Does not touch any Accordee CRM (md_*) or unrelated tables.

BEGIN;

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE ON public.activity_logs FROM authenticated;
GRANT SELECT ON public.activity_logs TO authenticated;
GRANT SELECT, INSERT ON public.activity_logs TO service_role;

DROP POLICY IF EXISTS "Active staff insert activity_logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Active staff read activity_logs" ON public.activity_logs;
CREATE POLICY "Active staff read activity_logs"
  ON public.activity_logs FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

GRANT SELECT, INSERT, UPDATE ON public.reminders TO service_role;
GRANT SELECT, INSERT ON public.reminder_deliveries TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.daily_digests TO service_role;

COMMIT;

-- Prerequisite: create Vault secret named 'cron_sync_secret' in Supabase Dashboard -> Vault.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('nexora-auto-sync-gmail')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nexora-auto-sync-gmail');

SELECT cron.schedule(
  'nexora-auto-sync-gmail',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://cmjnlessyyghmkcjdnoe.supabase.co/functions/v1/sync-gmail',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_sync_secret' LIMIT 1)
    ),
    body := '{}'::jsonb
  );
  $$
);

SELECT cron.unschedule('nexora-run-reminders')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nexora-run-reminders');

SELECT cron.schedule(
  'nexora-run-reminders',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://cmjnlessyyghmkcjdnoe.supabase.co/functions/v1/run-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_sync_secret' LIMIT 1)
    ),
    body := '{}'::jsonb
  );
  $$
);

SELECT cron.unschedule('nexora-daily-digest-8am-ist')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'nexora-daily-digest-8am-ist');

-- 02:30 UTC Mon-Fri = 08:00 AM IST (Asia/Kolkata)
SELECT cron.schedule(
  'nexora-daily-digest-8am-ist',
  '30 2 * * 1-5',
  $$
  SELECT net.http_post(
    url := 'https://cmjnlessyyghmkcjdnoe.supabase.co/functions/v1/daily-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_sync_secret' LIMIT 1)
    ),
    body := '{"scheduled":true}'::jsonb
  );
  $$
);
