-- Nexora Enterprise – Migration 007: Automatic 60-Second Gmail Sync Schedule
-- Requires pg_cron and pg_net extensions enabled in Supabase.
-- Replace <CRON_SYNC_SECRET> with your configured CRON_SYNC_SECRET Edge Function secret.

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule('nexora-auto-sync-gmail')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'nexora-auto-sync-gmail'
);

SELECT cron.schedule(
  'nexora-auto-sync-gmail',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://cmjnlessyyghmkcjdnoe.supabase.co/functions/v1/sync-gmail',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', '<CRON_SYNC_SECRET>'
    ),
    body := '{}'::jsonb
  );
  $$
);
