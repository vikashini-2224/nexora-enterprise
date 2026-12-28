import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleJiraSync } from './handler.ts';

Deno.serve(async (req: Request) => {
  return handleJiraSync(req, {
    getEnv: (k: string) => Deno.env.get(k),
    fetchFn: fetch,
    createSupabaseClient: (url: string, key: string) => createClient(url, key),
  });
});
