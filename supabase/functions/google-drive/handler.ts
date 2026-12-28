const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

export interface GoogleDriveDeps {
  getEnv: (k: string) => string | undefined;
  fetchFn: typeof fetch;
  createSupabaseClient?: (url: string, key: string, options?: any) => any;
}

async function ensureFolder(
  fetchFn: typeof fetch,
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const qParts = [
    `name = '${name.replace(/'/g, "\\'")}'`,
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);

  const searchRes = await fetchFn(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!searchRes.ok) throw new Error('Failed to search Google Drive folders.');
  const searchData = await searchRes.json();
  if (searchData?.files?.[0]?.id) return searchData.files[0].id;

  const createRes = await fetchFn('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) throw new Error('Failed to create Google Drive folder.');
  const created = await createRes.json();
  return created.id;
}

export async function handleGoogleDrive(req: Request, deps: GoogleDriveDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = deps.getEnv('SUPABASE_URL');
    const serviceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey = deps.getEnv('SUPABASE_ANON_KEY');
    let supabase: any = null;
    let docLookupClient: any = null;
    let emp: { id: string; role: string; status: string } | null = null;

    if (deps.createSupabaseClient) {
      if (!supabaseUrl || !serviceKey || !anonKey) {
        return jsonRes({ error: 'Missing Supabase server configuration.' }, 500);
      }
      const authHeader = req.headers.get('Authorization') ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) return jsonRes({ error: 'Missing or invalid authorization token.' }, 401);

      supabase = deps.createSupabaseClient(supabaseUrl, serviceKey);
      docLookupClient = deps.createSupabaseClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authData?.user) return jsonRes({ error: 'Invalid or expired session token.' }, 401);

      const { data: empRow, error: empErr } = await supabase
        .from('employees')
        .select('id, role, status')
        .eq('auth_user_id', authData.user.id)
        .maybeSingle();
      if (
        empErr ||
        !empRow ||
        empRow.status !== 'Active' ||
        (empRow.role !== 'Manager' && empRow.role !== 'Employee')
      ) {
        return jsonRes({ error: 'Forbidden: active Manager or Employee role required.' }, 403);
      }
      emp = empRow;
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonRes({ error: 'Invalid JSON request body.' }, 400);
    }

    const rawAction = typeof body.action === 'string' ? body.action.trim().toLowerCase() : '';
    const action = rawAction || (body.clientName || body.year || body.fileName ? 'upload' : '');
    if (!['verify', 'download', 'preview', 'upload'].includes(action)) {
      return jsonRes(
        { error: `Unsupported action: ${String(body.action ?? 'none')}. Expected verify, download, preview, or upload.` },
        400
      );
    }

    let downloadDoc: { id: string; client_id: string; name: string; storage_provider: string; storage_path: string; status: string } | null = null;
    if (action === 'download' || action === 'preview') {
      if (!docLookupClient || !emp) {
        return jsonRes({ error: 'Authentication required for document access.' }, 401);
      }
      if (!body.documentId || typeof body.documentId !== 'string') {
        return jsonRes({ error: 'documentId is required.' }, 400);
      }
      const { data: docRow, error: docErr } = await docLookupClient
        .from('documents')
        .select('id, client_id, name, financial_year, doc_type, storage_provider, storage_path, status')
        .eq('id', body.documentId)
        .maybeSingle();
      if (docErr) {
        console.error(
          JSON.stringify({
            operation: 'document_lookup_error',
            documentId: body.documentId,
            code: docErr.code ?? null,
            message: docErr.message ?? null,
            details: docErr.details ?? null,
            hint: docErr.hint ?? null,
          })
        );
        return jsonRes(
          { error: 'Failed to look up document record.', code: docErr.code ?? null, details: docErr.message ?? null },
          500
        );
      }
      if (!docRow) {
        return jsonRes({ error: 'Document not found.' }, 404);
      }
      if (emp.role !== 'Manager') {
        const { data: clientRow, error: clientErr } = await docLookupClient
          .from('clients')
          .select('id, assigned_employee_id')
          .eq('id', docRow.client_id)
          .maybeSingle();
        const isAssignedOwner = !clientErr && clientRow?.assigned_employee_id === emp.id;
        let isRequestOwner = false;
        if (!isAssignedOwner) {
          const { data: ownedReq } = await docLookupClient
            .from('requests')
            .select('id')
            .eq('client_id', docRow.client_id)
            .eq('owner_id', emp.id)
            .limit(1)
            .maybeSingle();
          isRequestOwner = Boolean(ownedReq?.id);
        }
        if (!isAssignedOwner && !isRequestOwner) {
          return jsonRes({ error: 'Forbidden: you do not have permission to access this client document.' }, 403);
        }
      }
      if (
        docRow.status === 'Missing' ||
        docRow.storage_provider !== 'gdrive' ||
        !docRow.storage_path ||
        String(docRow.storage_path).startsWith('demo-placeholder')
      ) {
        return jsonRes({ error: 'Document file is not available for download.' }, 400);
      }
      downloadDoc = docRow;
    }

    if (action === 'upload' && (!body.clientName || !body.year || !body.fileName)) {
      return jsonRes({ error: 'clientName, year, and fileName are required.' }, 400);
    }

    const clientId = deps.getEnv('GOOGLE_DRIVE_CLIENT_ID');
    const clientSecret = deps.getEnv('GOOGLE_DRIVE_CLIENT_SECRET');
    const refreshToken = deps.getEnv('GOOGLE_DRIVE_REFRESH_TOKEN');
    if (!clientId || !clientSecret || !refreshToken) {
      return jsonRes({ error: 'Google Drive OAuth credentials are not configured.' }, 503);
    }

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
    if (!tokenRes.ok) return jsonRes({ error: 'Failed to refresh Google Drive token.' }, 502);
    const tokenData = await tokenRes.json();
    const accessToken = tokenData?.access_token;
    if (!accessToken) return jsonRes({ error: 'Missing Google Drive access token.' }, 502);

    if (action === 'verify') {
      const rootId = await ensureFolder(deps.fetchFn, accessToken, 'Nexora Enterprise');
      return jsonRes({ ok: true, rootFolderId: rootId }, 200);
    }

    if (action === 'download' || action === 'preview') {
      const docRow = downloadDoc!;
      const driveRes = await deps.fetchFn(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(docRow.storage_path))}?alt=media`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (driveRes.status === 404) {
        return jsonRes({ error: 'PDF file not found in Google Drive.' }, 404);
      }
      if (driveRes.status === 401 || driveRes.status === 403) {
        return jsonRes({ error: `Google Drive authorization failed (${driveRes.status}).` }, 502);
      }
      if (!driveRes.ok) {
        return jsonRes({ error: `Failed to retrieve PDF from Google Drive (${driveRes.status}).` }, 502);
      }
      const pdfBuffer = await driveRes.arrayBuffer();
      const disposition = action === 'download' ? 'attachment' : 'inline';
      return new Response(pdfBuffer, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/pdf',
          'Content-Disposition': `${disposition}; filename="${String(docRow.name).replace(/"/g, '')}"`,
        },
      });
    }

    const rootId = await ensureFolder(deps.fetchFn, accessToken, 'Nexora Enterprise');
    const clientFolderId = await ensureFolder(deps.fetchFn, accessToken, String(body.clientName), rootId);
    const yearFolderId = await ensureFolder(deps.fetchFn, accessToken, String(body.year), clientFolderId);

    const safeName = String(body.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
    const boundary = 'nexora_drive_boundary';
    const metadata = JSON.stringify({
      name: safeName,
      mimeType: 'application/pdf',
      parents: [yearFolderId],
    });
    const rawStr = body.contentBase64 ? atob(body.contentBase64) : `%PDF-1.4\n% Nexora Sample Document: ${safeName}`;
    const pdfBytes = new Uint8Array(rawStr.length);
    for (let i = 0; i < rawStr.length; i += 1) {
      pdfBytes[i] = rawStr.charCodeAt(i);
    }
    const encoder = new TextEncoder();
    const part1 = encoder.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
    );
    const part3 = encoder.encode(`\r\n--${boundary}--`);
    const multipartBody = new Uint8Array(part1.length + pdfBytes.length + part3.length);
    multipartBody.set(part1, 0);
    multipartBody.set(pdfBytes, part1.length);
    multipartBody.set(part3, part1.length + pdfBytes.length);

    const uploadRes = await deps.fetchFn(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );
    if (!uploadRes.ok) return jsonRes({ error: 'Failed to upload PDF to Google Drive.' }, 502);
    const uploaded = await uploadRes.json();

    let documentId: string | undefined;
    if (supabase && body.clientId) {
      const { data: existingDoc } = await supabase
        .from('documents')
        .select('id')
        .eq('storage_path', uploaded.id)
        .maybeSingle();

      if (existingDoc?.id) {
        documentId = existingDoc.id;
      } else {
        const { data: docRow, error: docInsertErr } = await supabase
          .from('documents')
          .insert({
            client_id: body.clientId,
            financial_year: String(body.year),
            name: safeName,
            doc_type: body.docType || 'Tax Return',
            storage_provider: 'gdrive',
            storage_path: uploaded.id,
            status: 'Received',
          })
          .select('id')
          .single();

        if (docInsertErr || !docRow?.id) {
          return jsonRes(
            {
              error: `Uploaded to Google Drive, but database registration failed: ${docInsertErr?.message || 'unknown error'}`,
              fileId: uploaded.id,
            },
            500
          );
        }
        documentId = docRow.id;
      }

      if (documentId && body.requestId) {
        const { error: linkErr } = await supabase.from('request_documents').upsert(
          { request_id: body.requestId, document_id: documentId, requirement_status: 'Received' },
          { onConflict: 'request_id,document_id' }
        );
        if (linkErr) {
          return jsonRes(
            {
              error: `Document registered, but failed to link to request: ${linkErr.message}`,
              fileId: uploaded.id,
              documentId,
            },
            500
          );
        }
      }
    }

    return jsonRes(
      { ok: true, fileId: uploaded.id, name: uploaded.name, yearFolderId, ...(documentId ? { documentId } : {}) },
      200
    );
  } catch (err) {
    return jsonRes({ error: err instanceof Error ? err.message : 'Google Drive error' }, 500);
  }
}
