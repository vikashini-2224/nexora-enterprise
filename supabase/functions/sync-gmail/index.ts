// Supabase Edge Function: sync-gmail
// Polls a shared Gmail test mailbox and inserts incoming emails into email_threads & email_messages.
// Required Supabase Secrets: GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleSyncGmail } from './handler.ts';

Deno.serve(async (req: Request) => {
  return handleSyncGmail(req, {
    getEnv: (key: string) => Deno.env.get(key),
    fetchFn: fetch,
    createSupabaseClient: (url: string, key: string) => createClient(url, key),
  });
});
