import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleGoogleDrive } from './handler.ts';

Deno.serve(async (req: Request) => {
  return handleGoogleDrive(req, {
    getEnv: (k: string) => Deno.env.get(k),
    fetchFn: fetch,
    createSupabaseClient: (url: string, key: string, options?: any) => createClient(url, key, options),
  });
});
