import { handleClassifyEmail } from './handler.ts';

Deno.serve(async (req: Request) => {
  return handleClassifyEmail(req, {
    getEnv: (k: string) => Deno.env.get(k),
    fetchFn: fetch,
  });
});
