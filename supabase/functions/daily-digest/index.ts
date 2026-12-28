import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleDailyDigest } from './handler.ts';

Deno.serve(async (req: Request) => {
  return handleDailyDigest(req, {
    getEnv: (k: string) => Deno.env.get(k),
    createSupabaseClient: (url: string, key: string) => createClient(url, key),
  });
});
