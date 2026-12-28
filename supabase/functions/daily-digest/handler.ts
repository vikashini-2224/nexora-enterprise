export async function handleDailyDigest(
  req: Request,
  deps: { getEnv: (k: string) => string | undefined; createSupabaseClient: (url: string, key: string) => any }
): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      },
    });
  }

  const cronSecret = deps.getEnv('CRON_SYNC_SECRET') ?? '';
  const reqCronSecret = req.headers.get('x-cron-secret') ?? '';
  const isCronAuthorized = Boolean(cronSecret.length > 0 && reqCronSecret.length > 0 && reqCronSecret === cronSecret);

  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!isCronAuthorized && !token) {
    return new Response(JSON.stringify({ error: 'Missing or invalid authorization token.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = deps.getEnv('SUPABASE_URL');
  const serviceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase server configuration.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = await req.json().catch(() => ({}));
  const now = new Date();
  // Determine working day in Asia/Kolkata
  const kolkataParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => kolkataParts.find((p) => p.type === type)?.value ?? '';
  const weekday = part('weekday');
  const digestDate = `${part('year')}-${part('month')}-${part('day')}`;

  if (body?.scheduled && (weekday === 'Sat' || weekday === 'Sun')) {
    return new Response(
      JSON.stringify({ ok: true, skipped: true, reason: 'Weekend in Asia/Kolkata', digestDate }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const supabase = deps.createSupabaseClient(supabaseUrl, serviceKey);
  const { data: requests, error } = await supabase
    .from('requests')
    .select('id, request_code, status, owner_id, due_date, created_at');

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const rows = (requests ?? []).filter(
    (r: any) => !String(r.request_code ?? '').startsWith('DEMO-')
  );
  const summary = {
    total: rows.length,
    open: rows.filter((r: any) => r.status !== 'Closed').length,
    newCount: rows.filter((r: any) => r.status === 'New' || r.status === 'Assigned').length,
    unassigned: rows.filter((r: any) => r.status !== 'Closed' && !r.owner_id).length,
    waitingOnClient: rows.filter((r: any) => r.status === 'Waiting on Client').length,
    completed: rows.filter((r: any) => r.status === 'Closed').length,
    overdue: rows.filter((r: any) => r.status !== 'Closed' && r.due_date && new Date(r.due_date) < now).length,
    digestDate,
    timezone: 'Asia/Kolkata',
    generatedAt: now.toISOString(),
  };

  // Persist idempotently in public.daily_digests (unique by digest_date)
  const { data: managerRow } = await supabase
    .from('employees')
    .select('id')
    .eq('role', 'Manager')
    .eq('status', 'Active')
    .limit(1)
    .maybeSingle();

  if (managerRow?.id) {
    await supabase.from('daily_digests').upsert(
      {
        digest_date: digestDate,
        manager_id: managerRow.id,
        new_count: summary.newCount,
        overdue_count: summary.overdue,
        unassigned_count: summary.unassigned,
        waiting_count: summary.waitingOnClient,
        status: 'Sent',
        sent_at: now.toISOString(),
      },
      { onConflict: 'digest_date' }
    );
  }

  return new Response(JSON.stringify({ ok: true, summary }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
