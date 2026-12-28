export interface SyncGmailDeps {
  getEnv: (key: string) => string | undefined;
  fetchFn: typeof fetch;
  createSupabaseClient: (url: string, key: string) => SupabaseLike;
}

export interface SupabaseLike {
  auth: {
    getUser: (token: string) => Promise<{ data: { user: { id: string; email?: string } | null }; error: { message: string } | null }>;
  };
  from: (table: string) => any;
}

export function normalizeEmailAddress(raw: string): string {
  if (!raw) return '';
  const angleMatch = raw.match(/<([^>]+)>/);
  const candidate = angleMatch ? angleMatch[1] : raw;
  return candidate.trim().toLowerCase();
}

function decodeBase64Url(data: string): string {
  try {
    const normalized = data.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

export function extractPlainTextBody(payload: any): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const found = extractPlainTextBody(part);
      if (found) return found;
    }
  }
  if (payload.body?.data && (!payload.mimeType || payload.mimeType === 'text/plain')) {
    return decodeBase64Url(payload.body.data);
  }
  if (payload.mimeType === 'text/html' && payload.body?.data) {
    const html = decodeBase64Url(payload.body.data);
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return '';
}

export function detectAutomatedEmail(input: {
  headers: { name: string; value: string }[];
  senderEmail: string;
  subject: string;
  body: string;
}): { isAutomated: boolean; reason: string | null } {
  const getH = (n: string) =>
    input.headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value?.toLowerCase() ?? '';
  const hasUnsubscribe = Boolean(getH('List-Unsubscribe'));
  const autoSubmitted = getH('Auto-Submitted');
  const precedence = getH('Precedence');
  const text = `${input.subject}\n${input.body}`.toLowerCase();
  const promoMatch =
    /(welcome to|subscription confirmation|unsubscribe|manage preferences|promotional|newsletter|job alert)/i.test(
      text
    );

  if (hasUnsubscribe || (autoSubmitted && autoSubmitted !== 'no') || precedence === 'bulk' || precedence === 'list') {
    return { isAutomated: true, reason: 'Automated newsletter/notification header' };
  }
  if (promoMatch && input.senderEmail.includes('noreply')) {
    return { isAutomated: true, reason: 'Automated subscription/promotional notification' };
  }
  return { isAutomated: false, reason: null };
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

let syncInFlight = false;

export async function handleSyncGmail(req: Request, deps: SyncGmailDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (syncInFlight) {
    return jsonResponse({ error: 'Synchronization already in progress.' }, 429);
  }
  syncInFlight = true;
  try {
  const cronSecret = deps.getEnv('CRON_SYNC_SECRET');
  const reqCronSecret = req.headers.get('x-cron-secret') ?? '';
  const isCronAuthorized = Boolean(cronSecret && reqCronSecret && reqCronSecret === cronSecret);

  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!isCronAuthorized && !token) {
    return jsonResponse({ error: 'Missing or invalid authorization token.' }, 401);
  }

  const supabaseUrl = deps.getEnv('SUPABASE_URL');
  const serviceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return jsonResponse({ error: 'Missing Supabase server configuration.' }, 500);
  }

  const supabase = deps.createSupabaseClient(supabaseUrl, serviceKey);

  if (!isCronAuthorized) {
    // 1. Validate authenticated user server-side
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user) {
      return jsonResponse({ error: 'Invalid or expired session token.' }, 401);
    }

    // 2. Verify active Nexora employee & authorized role using authoritative auth_user_id
    const { data: employee, error: empError } = await supabase
      .from('employees')
      .select('id, role, status')
      .eq('auth_user_id', authData.user.id)
      .maybeSingle();

    if (empError) {
      console.error(JSON.stringify({ operation: 'auth_employee_lookup', code: empError.code ?? null, message: empError.message }));
      return jsonResponse({ error: `Failed to verify employee authorization: ${empError.message}` }, 500);
    }
    if (!employee || employee.status !== 'Active' || (employee.role !== 'Manager' && employee.role !== 'Employee')) {
      console.error(JSON.stringify({
        operation: 'auth_employee_forbidden',
        found: Boolean(employee),
        status: employee?.status ?? null,
        role: employee?.role ?? null,
      }));
      return jsonResponse({ error: 'Forbidden: active Manager or Employee role required.' }, 403);
    }
  }

  // 3. Read Gmail OAuth secrets only after authorization
  const clientId = deps.getEnv('GMAIL_CLIENT_ID');
  const clientSecret = deps.getEnv('GMAIL_CLIENT_SECRET');
  const refreshToken = deps.getEnv('GMAIL_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) {
    return jsonResponse({ error: 'Missing Gmail server configuration.' }, 500);
  }

  // 4. Exchange refresh token for access token
  const tokenRes = await deps.fetchFn('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!tokenRes.ok) {
    return jsonResponse({ error: 'Failed to refresh Gmail access token.' }, 502);
  }
  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) {
    return jsonResponse({ error: 'Failed to obtain Gmail access token.' }, 502);
  }

  // 5. Fetch recent messages: business mode (configured Gmail label, any sender) or restricted test mode (allowlist)
  const syncMode = (deps.getEnv('GMAIL_SYNC_MODE') || '').trim().toLowerCase();
  const gmailLabel = (deps.getEnv('GMAIL_LABEL') || '').trim();
  const rawAllowlist = deps.getEnv('GMAIL_TEST_SENDERS') || deps.getEnv('GMAIL_TEST_SENDER') || '';
  const allowedSenders = new Set(
    rawAllowlist
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  let gmailQueryStr = '';
  if (syncMode === 'business') {
    gmailQueryStr = gmailLabel ? `label:${gmailLabel}` : 'in:inbox';
  } else {
    if (allowedSenders.size === 0) {
      return jsonResponse({ error: 'GMAIL_TEST_SENDER is required in controlled test mode.' }, 500);
    }
    const fromClause = Array.from(allowedSenders)
      .map((s) => `from:${s}`)
      .join(' OR ');
    gmailQueryStr = `in:inbox (${fromClause})`;
  }

  const gmailQuery = encodeURIComponent(gmailQueryStr);
  const listRes = await deps.fetchFn(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=${gmailQuery}`,
    { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
  );
  if (!listRes.ok) {
    return jsonResponse({ error: 'Failed to fetch Gmail inbox messages.' }, 502);
  }
  const listData = await listRes.json();
  const messages: { id: string }[] = listData.messages ?? [];

  let imported = 0;
  let matched = 0;
  let needsReview = 0;

  for (const msg of messages) {
    const detailRes = await deps.fetchFn(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msg.id}?format=full`,
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
    );
    if (!detailRes.ok) {
      return jsonResponse({ error: 'Failed to fetch Gmail message details.' }, 502);
    }
    const detail = await detailRes.json();
    const headers: { name: string; value: string }[] = detail.payload?.headers ?? [];
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';

    const subject = getHeader('Subject') || '(No Subject)';
    const senderRaw = getHeader('From');
    const senderEmail = normalizeEmailAddress(senderRaw);
    const recipient = normalizeEmailAddress(getHeader('To')) || getHeader('To');
    const threadId = detail.threadId;

    // Verify sender is in the authorized test-sender allowlist
    if (syncMode !== 'business' && !allowedSenders.has(senderEmail)) {
      continue;
    }

    // 6. Match sender against client_emails (exact normalized match, no wildcards)
    const { data: emailMatches, error: matchErr } = await supabase
      .from('client_emails')
      .select('client_id, clients(id, assigned_employee_id, status)')
      .eq('email', senderEmail);

    if (matchErr) {
      return jsonResponse({ error: 'Database error while matching client email.' }, 500);
    }

    let resolvedClientId: string | null = null;
    const reviewStatus = 'Pending Review';
    let reviewReason: string | null = 'Unknown sender';

    if (emailMatches && emailMatches.length === 1) {
      const client = emailMatches[0].clients;
      if (client?.assigned_employee_id) {
        const { data: assignedEmp, error: empCheckErr } = await supabase
          .from('employees')
          .select('id, status')
          .eq('id', client.assigned_employee_id)
          .maybeSingle();

        if (empCheckErr) {
          return jsonResponse({ error: 'Database error while verifying assigned employee.' }, 500);
        }
        if (assignedEmp && assignedEmp.status === 'Active') {
          resolvedClientId = client.id;
          reviewReason = null;
          matched++;
        } else {
          resolvedClientId = client.id;
          reviewReason = 'Assigned employee inactive or missing';
          needsReview++;
        }
      } else {
        resolvedClientId = client?.id ?? null;
        reviewReason = 'No assigned employee';
        needsReview++;
      }
    } else if (emailMatches && emailMatches.length > 1) {
      reviewReason = 'Multiple client matches';
      needsReview++;
    } else {
      needsReview++;
    }

    // 7. Upsert thread (preserving existing thread & client_id if already set)
    const threadPayload: Record<string, unknown> = {
      provider: 'gmail',
      mailbox_id: 'shared-inbox',
      provider_thread_id: threadId,
      subject,
    };
    if (resolvedClientId) {
      threadPayload.client_id = resolvedClientId;
    }

    const { data: thread, error: threadErr } = await supabase
      .from('email_threads')
      .upsert(threadPayload, { onConflict: 'provider,mailbox_id,provider_thread_id' })
      .select('id')
      .single();

    if (threadErr || !thread) {
      const correlationId = crypto.randomUUID();
      const safeConstraint = threadErr?.message?.match(/constraint "([^"]+)"/)?.[1] ?? null;
      console.error(JSON.stringify({
        correlationId,
        operation: 'upsert_email_thread',
        table: 'email_threads',
        code: threadErr?.code ?? null,
        message: (threadErr?.message ?? 'Missing thread row').replace(/\([^)]*\)/g, '(...)'),
        constraint: safeConstraint,
      }));
      return jsonResponse(
        { error: 'Database error while saving email thread.', correlationId, code: threadErr?.code ?? null },
        500
      );
    }

    // 8. Upsert message (deduplicated by thread_id + provider_message_id)
    const fullBody = extractPlainTextBody(detail.payload) || detail.snippet || '';
    const autoCheck = detectAutomatedEmail({ headers, senderEmail, subject, body: fullBody });
    const finalReviewStatus = !resolvedClientId && autoCheck.isAutomated ? 'Dismissed' : reviewStatus;
    const finalReviewReason = !resolvedClientId && autoCheck.isAutomated ? autoCheck.reason : reviewReason;

    const receivedAt = detail.internalDate
      ? new Date(Number(detail.internalDate)).toISOString()
      : new Date().toISOString();

    const { error: msgErr } = await supabase.from('email_messages').upsert(
      {
        thread_id: thread.id,
        provider_message_id: msg.id,
        direction: 'inbound',
        sender_email: senderEmail || senderRaw,
        recipient_email: recipient,
        subject,
        body: fullBody,
        received_at: receivedAt,
        review_status: finalReviewStatus,
        review_reason: finalReviewReason,
        ignored_reason: !resolvedClientId && autoCheck.isAutomated ? autoCheck.reason : null,
      },
      { onConflict: 'thread_id,provider_message_id' }
    );

    if (msgErr) {
      const correlationId = crypto.randomUUID();
      const safeConstraint = msgErr.message?.match(/constraint "([^"]+)"/)?.[1] ?? null;
      console.error(JSON.stringify({
        correlationId,
        operation: 'upsert_email_message',
        table: 'email_messages',
        code: msgErr.code ?? null,
        message: (msgErr.message ?? 'Unknown database error').replace(/\([^)]*\)/g, '(...)'),
        constraint: safeConstraint,
      }));
      return jsonResponse(
        { error: 'Database error while saving email message.', correlationId, code: msgErr.code ?? null },
        500
      );
    }
    // 9. UC08: Retrieve inbound PDF attachments, upload to Google Drive, persist documents & link open request
    if (resolvedClientId && deps.getEnv('GOOGLE_DRIVE_REFRESH_TOKEN')) {
      const pdfRefs = extractPdfAttachments(detail.payload);
      if (pdfRefs.length > 0) {
        const gdTokenRes = await deps.fetchFn('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: deps.getEnv('GOOGLE_DRIVE_CLIENT_ID') || '',
            client_secret: deps.getEnv('GOOGLE_DRIVE_CLIENT_SECRET') || '',
            refresh_token: deps.getEnv('GOOGLE_DRIVE_REFRESH_TOKEN') || '',
            grant_type: 'refresh_token',
          }),
        });
        const gdToken = (await gdTokenRes.json().catch(() => null))?.access_token;
        if (gdToken) {
          const { data: openReq } = await supabase
            .from('requests')
            .select('id')
            .eq('thread_id', thread.id)
            .neq('status', 'Closed')
            .maybeSingle();

          for (const ref of pdfRefs) {
            const safeName = ref.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
            const { data: existingDoc } = await supabase
              .from('documents')
              .select('id')
              .eq('client_id', resolvedClientId)
              .eq('name', safeName)
              .maybeSingle();
            if (existingDoc?.id) continue;

            const attRes = await deps.fetchFn(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(msg.id)}/attachments/${encodeURIComponent(ref.attachmentId)}`,
              { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
            );
            if (!attRes.ok) continue;
            const attJson = await attRes.json().catch(() => null);
            const rawB64 = String(attJson?.data || '').replace(/-/g, '+').replace(/_/g, '/');
            if (!rawB64) continue;
            const binStr = atob(rawB64);
            const pdfBytes = new Uint8Array(binStr.length);
            for (let i = 0; i < binStr.length; i += 1) pdfBytes[i] = binStr.charCodeAt(i);
            if (pdfBytes.length < 5 || String.fromCharCode(pdfBytes[0], pdfBytes[1], pdfBytes[2], pdfBytes[3], pdfBytes[4]) !== '%PDF-') {
              continue;
            }

            const boundary = `nexora_uc08_${Date.now()}`;
            const enc = new TextEncoder();
            const part1 = enc.encode(
              `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: safeName })}\r\n` +
              `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
            );
            const part3 = enc.encode(`\r\n--${boundary}--`);
            const multipart = new Uint8Array(part1.length + pdfBytes.length + part3.length);
            multipart.set(part1, 0);
            multipart.set(pdfBytes, part1.length);
            multipart.set(part3, part1.length + pdfBytes.length);

            const upRes = await deps.fetchFn(
              'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
              {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${gdToken}`,
                  'Content-Type': `multipart/related; boundary=${boundary}`,
                },
                body: multipart,
              }
            );
            if (!upRes.ok) continue;
            const uploaded = await upRes.json();

            const { data: insertedDoc } = await supabase
              .from('documents')
              .insert({
                client_id: resolvedClientId,
                financial_year: '2025-26',
                name: safeName,
                doc_type: 'Client Upload',
                storage_provider: 'gdrive',
                storage_path: uploaded.id,
                status: 'Received',
              })
              .select('id')
              .single();

            if (insertedDoc?.id && openReq?.id) {
              await supabase
                .from('request_documents')
                .upsert(
                  { request_id: openReq.id, document_id: insertedDoc.id, requirement_status: 'Received' },
                  { onConflict: 'request_id,document_id' }
                );
            }
          }
        }
      }
    }

    imported++;
  }

  return jsonResponse({ ok: true, imported, matched, needsReview }, 200);
  } finally {
    syncInFlight = false;
  }
}

export interface GmailPdfAttachmentRef {
  filename: string;
  attachmentId: string;
  mimeType: string;
  size: number;
}

export function extractPdfAttachments(payload: any): GmailPdfAttachmentRef[] {
  const results: GmailPdfAttachmentRef[] = [];
  const walk = (part: any) => {
    if (!part) return;
    const filename = String(part.filename || '').trim();
    const mimeType = String(part.mimeType || '').toLowerCase();
    const attachmentId = part.body?.attachmentId;
    if (attachmentId && (mimeType === 'application/pdf' || filename.toLowerCase().endsWith('.pdf'))) {
      results.push({
        filename: filename || `attachment_${String(attachmentId).slice(0, 8)}.pdf`,
        attachmentId: String(attachmentId),
        mimeType: mimeType || 'application/pdf',
        size: Number(part.body?.size ?? 0),
      });
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);
  return results;
}
