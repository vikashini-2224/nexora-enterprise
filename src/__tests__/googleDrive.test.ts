import { describe, expect, it, vi } from 'vitest';
import { handleGoogleDrive } from '../../supabase/functions/google-drive/handler';

describe('google-drive Edge Function handler', () => {
  it('returns 503 when Google Drive credentials are missing', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ action: 'verify' }),
    });
    const res = await handleGoogleDrive(req, { getEnv: () => undefined, fetchFn: vi.fn() as any });
    expect(res.status).toBe(503);
  });

  it('creates/reuses client & year folders and uploads PDF to Google Drive', async () => {
    const env: Record<string, string> = {
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'gd-access' }), { status: 200 });
      }
      if (s.includes('drive/v3/files?q=')) {
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (s.endsWith('drive/v3/files') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'folder-123', name: 'Folder' }), { status: 200 });
      }
      if (s.includes('upload/drive/v3/files')) {
        return new Response(JSON.stringify({ id: 'file-999', name: 'Ramesh_Tax_2026.pdf' }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ clientName: 'Ramesh Kumar', year: 'FY 2025-26', fileName: 'Ramesh_Tax_2026.pdf' }),
    });
    const res = await handleGoogleDrive(req, { getEnv: (k) => env[k], fetchFn });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ ok: true, fileId: 'file-999', name: 'Ramesh_Tax_2026.pdf', yearFolderId: 'folder-123' });
  });

  it('rejects download requests without authentication (401)', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ action: 'download', documentId: 'doc-1' }),
    });
    const res = await handleGoogleDrive(req, {
      getEnv: (k) => env[k],
      fetchFn: vi.fn() as any,
      createSupabaseClient: vi.fn() as any,
    });
    expect(res.status).toBe(401);
  });

  it('rejects unauthorized employee accessing another employee client document (403)', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'gd-access' }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({ action: 'download', documentId: 'doc-1' }),
    });
    const res = await handleGoogleDrive(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-arun' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-arun', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (t === 'documents') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'doc-1',
                      client_id: 'client-ramesh',
                      name: 'Ramesh_Doc.pdf',
                      storage_provider: 'gdrive',
                      storage_path: 'gdrive-file-id',
                      status: 'Received',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (t === 'clients') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'client-ramesh', assigned_employee_id: 'emp-priya' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  limit: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
                }),
              }),
            }),
          };
        },
      }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects demo-placeholder documents on download (400)', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'gd-access' }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({ action: 'download', documentId: 'doc-demo' }),
    });
    const res = await handleGoogleDrive(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-priya' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-priya', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (t === 'documents') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'doc-demo',
                      client_id: 'client-ramesh',
                      name: 'Demo_Doc.pdf',
                      storage_provider: 'gdrive',
                      storage_path: 'demo-placeholder/doc.pdf',
                      status: 'Found',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: 'client-ramesh', assigned_employee_id: 'emp-priya' },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    });
    expect(res.status).toBe(400);
  });

  it('downloads authorized PDF and preserves binary bytes above 0x7F intact', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const expectedBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x80, 0x9f, 0xff, 0x0a]);
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'gd-access' }), { status: 200 });
      }
      if (s.includes('drive/v3/files/1TtJaKOAneM8hZAbBfcqb8Q64dxvLIt4U?alt=media')) {
        return new Response(expectedBytes, { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({ action: 'download', documentId: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f' }),
    });
    const res = await handleGoogleDrive(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-priya' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-priya', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (t === 'documents') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f',
                      client_id: '9613fd76-3823-4532-b7cb-7ea72117db84',
                      name: 'Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf',
                      storage_provider: 'gdrive',
                      storage_path: '1TtJaKOAneM8hZAbBfcqb8Q64dxvLIt4U',
                      status: 'Received',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: '9613fd76-3823-4532-b7cb-7ea72117db84', assigned_employee_id: 'emp-priya' },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('Content-Disposition')).toContain('Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf');
    const actualBytes = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(actualBytes)).toEqual(Array.from(expectedBytes));
  });

  it('preserves >0x7F bytes on upload and fails explicitly when DB registration fails', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const rawPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x80, 0xa5, 0xff]);
    const b64 = btoa(String.fromCharCode(...rawPdf));
    let uploadedBody: Uint8Array | undefined;

    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'gd-access' }), { status: 200 });
      }
      if (s.includes('drive/v3/files?q=')) {
        return new Response(JSON.stringify({ files: [{ id: 'folder-1', name: 'F' }] }), { status: 200 });
      }
      if (s.includes('upload/drive/v3/files')) {
        uploadedBody = init?.body as Uint8Array;
        return new Response(JSON.stringify({ id: 'file-bin-1', name: 'Bin.pdf' }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({
        clientId: 'c1',
        clientName: 'Ramesh Kumar',
        year: '2025-26',
        fileName: 'Bin.pdf',
        contentBase64: b64,
      }),
    });
    const res = await handleGoogleDrive(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'e1', role: 'Manager', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
            }),
            insert: () => ({
              select: () => ({
                single: vi.fn().mockResolvedValue({ data: null, error: { message: 'violates check constraint' } }),
              }),
            }),
          };
        },
      }),
    });

    expect(res.status).toBe(500);
    // Verify raw 0x80, 0xA5, 0xFF bytes were preserved verbatim inside multipartBody
    expect(uploadedBody).toBeInstanceOf(Uint8Array);
    const bytes = Array.from(uploadedBody!);
    const idx = bytes.indexOf(0x25);
    expect(bytes.slice(idx, idx + rawPdf.length)).toEqual(Array.from(rawPdf));
  });

  it('previews authorized PDF with documentId only (inline Content-Disposition, no upload fields required)', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const expectedBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'gd-access' }), { status: 200 });
      }
      if (s.includes('drive/v3/files/1TtJaKOAneM8hZAbBfcqb8Q64dxvLIt4U?alt=media')) {
        return new Response(expectedBytes, { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-jwt' },
      body: JSON.stringify({ action: 'preview', documentId: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f' }),
    });
    const res = await handleGoogleDrive(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-priya' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-priya', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (t === 'documents') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f',
                      client_id: '9613fd76-3823-4532-b7cb-7ea72117db84',
                      name: 'Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf',
                      storage_provider: 'gdrive',
                      storage_path: '1TtJaKOAneM8hZAbBfcqb8Q64dxvLIt4U',
                      status: 'Received',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: '9613fd76-3823-4532-b7cb-7ea72117db84', assigned_employee_id: 'emp-priya' },
                  error: null,
                }),
              }),
            }),
          };
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('Content-Disposition')).toContain('inline; filename="Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf"');
  });

  it('validates upload required fields only for upload and returns 400 for unsupported actions', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    const supabaseClient = () => ({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'e1', role: 'Manager', status: 'Active' }, error: null }),
          }),
        }),
      }),
    });

    const uploadMissingRes = await handleGoogleDrive(
      new Request('https://example.com', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: JSON.stringify({ action: 'upload', clientName: 'Ramesh Kumar' }),
      }),
      { getEnv: (k) => env[k], fetchFn: vi.fn() as any, createSupabaseClient: supabaseClient }
    );
    expect(uploadMissingRes.status).toBe(400);
    expect((await uploadMissingRes.json()).error).toContain('clientName, year, and fileName are required');

    const unsupportedRes = await handleGoogleDrive(
      new Request('https://example.com', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: JSON.stringify({ action: 'deleteAll' }),
      }),
      { getEnv: (k) => env[k], fetchFn: vi.fn() as any, createSupabaseClient: supabaseClient }
    );
    expect(unsupportedRes.status).toBe(400);
    expect((await unsupportedRes.json()).error).toContain('Unsupported action');
  });

  it('distinguishes missing document (404) from database lookup failure (500) and selects full schema columns', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      SUPABASE_ANON_KEY: 'anon-key',
      GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
      GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
      GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
    };
    let selectedCols = '';

    const missingRes = await handleGoogleDrive(
      new Request('https://example.com', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: JSON.stringify({ action: 'download', documentId: '00000000-0000-0000-0000-000000000000' }),
      }),
      {
        getEnv: (k) => env[k],
        fetchFn: vi.fn() as any,
        createSupabaseClient: () => ({
          auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
          from: (t: string) => {
            if (t === 'employees') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'e1', role: 'Manager', status: 'Active' }, error: null }),
                  }),
                }),
              };
            }
            return {
              select: (cols: string) => {
                selectedCols = cols;
                return {
                  eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
                };
              },
            };
          },
        }),
      }
    );
    expect(missingRes.status).toBe(404);
    expect(selectedCols).toBe('id, client_id, name, financial_year, doc_type, storage_provider, storage_path, status');

    const dbErrRes = await handleGoogleDrive(
      new Request('https://example.com', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: JSON.stringify({ action: 'download', documentId: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f' }),
      }),
      {
        getEnv: (k) => env[k],
        fetchFn: vi.fn() as any,
        createSupabaseClient: () => ({
          auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
          from: (t: string) => {
            if (t === 'employees') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'e1', role: 'Manager', status: 'Active' }, error: null }),
                  }),
                }),
              };
            }
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: null,
                    error: { code: '42501', message: 'permission denied for table documents' },
                  }),
                }),
              }),
            };
          },
        }),
      }
    );
    expect(dbErrRes.status).toBe(500);
    const dbErrJson = await dbErrRes.json();
    expect(dbErrJson.code).toBe('42501');
  });

  it('fails closed (500) when SUPABASE_ANON_KEY is missing and uses user JWT for doc lookup', async () => {
    const missingAnonRes = await handleGoogleDrive(
      new Request('https://example.com', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: JSON.stringify({ action: 'download', documentId: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f' }),
      }),
      {
        getEnv: (k) =>
          ({
            SUPABASE_URL: 'https://example.supabase.co',
            SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
            GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
            GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
            GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
          })[k],
        fetchFn: vi.fn() as any,
        createSupabaseClient: vi.fn() as any,
      }
    );
    expect(missingAnonRes.status).toBe(500);

    const createSpy = vi.fn((_url: string, _key: string, _opts?: any) => ({
      auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
      from: (t: string) => {
        if (t === 'employees') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'e1', role: 'Manager', status: 'Active' }, error: null }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
          }),
        };
      },
    }));

    const res = await handleGoogleDrive(
      new Request('https://example.com', {
        method: 'POST',
        headers: { Authorization: 'Bearer user-jwt-123' },
        body: JSON.stringify({ action: 'download', documentId: 'd253acdc-5950-4a01-8a48-9df0c0f6cd5f' }),
      }),
      {
        getEnv: (k) =>
          ({
            SUPABASE_URL: 'https://example.supabase.co',
            SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
            SUPABASE_ANON_KEY: 'anon-key',
            GOOGLE_DRIVE_CLIENT_ID: 'gd-id',
            GOOGLE_DRIVE_CLIENT_SECRET: 'gd-secret',
            GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-refresh',
          })[k],
        fetchFn: vi.fn() as any,
        createSupabaseClient: createSpy,
      }
    );
    expect(res.status).toBe(404);
    expect(createSpy).toHaveBeenCalledWith('https://example.supabase.co', 'anon-key', {
      global: { headers: { Authorization: 'Bearer user-jwt-123' } },
    });
  });
});
