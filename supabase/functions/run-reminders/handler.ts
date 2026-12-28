export async function handleRunReminders(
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

  const supabase = deps.createSupabaseClient(supabaseUrl, serviceKey);
  const { data: openRequestsRaw, error } = await supabase
    .from('requests')
    .select('id, request_code, owner_id, status, last_activity_at, created_at')
    .neq('status', 'Closed');

  const openRequests = (openRequestsRaw ?? []).filter(
    (r: any) => !String(r.request_code ?? '').startsWith('DEMO-')
  );

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { data: managerRow } = await supabase
    .from('employees')
    .select('id, email, full_name')
    .eq('role', 'Manager')
    .eq('status', 'Active')
    .limit(1)
    .maybeSingle();

  const { data: empRows } = await supabase
    .from('employees')
    .select('id, email, full_name, status');
  const empById: Record<string, { email: string; full_name: string }> = {};
  (empRows ?? []).forEach((e: any) => {
    empById[e.id] = { email: e.email, full_name: e.full_name };
  });

  const { data: existingReminders } = await supabase
    .from('reminders')
    .select('id, request_id, stage, paused, status');
  const remKeyMap: Record<string, any> = {};
  (existingReminders ?? []).forEach((rem: any) => {
    remKeyMap[`${rem.request_id}:${rem.stage}`] = rem;
  });

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let day2Sent = 0;
  let day4Escalated = 0;
  let skipped = 0;

  for (const r of openRequests ?? []) {
    const lastAct = new Date(r.last_activity_at ?? r.created_at).getTime();
    const ageDays = Math.floor((now - lastAct) / (1000 * 60 * 60 * 24));
    const stage: 'Day 2' | 'Day 4' | null = ageDays >= 4 ? 'Day 4' : ageDays >= 2 ? 'Day 2' : null;
    if (!stage) continue;

    const existing = remKeyMap[`${r.id}:${stage}`];
    if (existing && (existing.paused || existing.status === 'Sent' || existing.status === 'Cancelled')) {
      skipped++;
      continue;
    }

    const owner = r.owner_id ? empById[r.owner_id] : null;
    const recipient =
      stage === 'Day 4'
        ? managerRow?.email ?? owner?.email ?? 'manager@nexora.internal'
        : owner?.email ?? managerRow?.email ?? 'owner@nexora.internal';

    const { data: upserted } = await supabase
      .from('reminders')
      .upsert(
        {
          request_id: r.id,
          stage,
          paused: false,
          scheduled_for: nowIso,
          status: 'Sent',
        },
        { onConflict: 'request_id,stage' }
      )
      .select('id')
      .single();

    if (upserted?.id) {
      await supabase.from('reminder_deliveries').insert({
        reminder_id: upserted.id,
        recipient,
        attempt_no: 1,
        status: 'Sent',
        sent_at: nowIso,
      });
      await supabase.from('activity_logs').insert({
        entity_type: 'request',
        entity_id: r.id,
        actor_id: managerRow?.id ?? r.owner_id ?? null,
        action: stage === 'Day 4' ? 'day4_manager_escalation' : 'day2_owner_reminder',
        previous_value: null,
        new_value: { stage, recipient, request_code: r.request_code },
      });
    }

    if (stage === 'Day 4') day4Escalated++;
    else day2Sent++;
  }

  return new Response(
    JSON.stringify({
      ok: true,
      evaluated: (openRequests ?? []).length,
      day2Sent,
      day4Escalated,
      skipped,
      generatedAt: nowIso,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}
