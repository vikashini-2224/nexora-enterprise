import { describe, expect, it, vi } from 'vitest';
import { handleSyncGmail, type SyncGmailDeps } from '../../supabase/functions/sync-gmail/handler';

function makeEnv(overrides: Record<string, string | undefined> = {}) {
  const base: Record<string, string | undefined> = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-key',
    GMAIL_CLIENT_ID: 'client-id',
    GMAIL_CLIENT_SECRET: 'client-secret',
    GMAIL_REFRESH_TOKEN: 'refresh-token',
    GMAIL_TEST_SENDER: 'sophie@acmeglobal.test',
    ...overrides,
  };
  return (k: string) => base[k];
}

function makeRequest(token?: string) {
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return new Request('https://example.supabase.co/functions/v1/sync-gmail', {
    method: 'POST',
    headers,
  });
}

function makeGmailFetch(messages: Array<{ id: string; threadId: string; from: string; subject: string }>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'gmail-access-token' }), { status: 200 });
    }
    if (url.includes('/messages?maxResults=10')) {
      return new Response(JSON.stringify({ messages: messages.map((m) => ({ id: m.id })) }), { status: 200 });
    }
    const found = messages.find((m) => url.includes(`/messages/${m.id}?format=full`));
    if (found) {
      return new Response(
        JSON.stringify({
          id: found.id,
          threadId: found.threadId,
          snippet: 'Test body',
          payload: {
            headers: [
              { name: 'From', value: found.from },
              { name: 'To', value: 'inbox@nexora.test' },
              { name: 'Subject', value: found.subject },
            ],
          },
        }),
        { status: 200 }
      );
    }
    return new Response('Not found', { status: 404 });
  }) as unknown as typeof fetch;
}

describe('sync-gmail Edge Function handler', () => {
  it('returns 401 when Authorization header is missing or invalid', async () => {
    const deps: SyncGmailDeps = {
      getEnv: makeEnv(),
      fetchFn: vi.fn() as unknown as typeof fetch,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn() },
        from: vi.fn(),
      }),
    };

    const resMissing = await handleSyncGmail(makeRequest(), deps);
    expect(resMissing.status).toBe(401);

    const depsInvalid: SyncGmailDeps = {
      ...deps,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: { message: 'bad jwt' } }) },
        from: vi.fn(),
      }),
    };
    const resInvalid = await handleSyncGmail(makeRequest('bad-token'), depsInvalid);
    expect(resInvalid.status).toBe(401);
  });

  it('returns 403 for unauthorized or inactive employees', async () => {
    const makeEmpDeps = (emp: { id: string; role: string; status: string } | null): SyncGmailDeps => ({
      getEnv: makeEnv(),
      fetchFn: vi.fn() as unknown as typeof fetch,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: emp, error: null }),
            }),
          }),
        }),
      }),
    });

    expect((await handleSyncGmail(makeRequest('ok'), makeEmpDeps(null))).status).toBe(403);
    expect(
      (await handleSyncGmail(makeRequest('ok'), makeEmpDeps({ id: 'e1', role: 'Employee', status: 'Inactive' }))).status
    ).toBe(403);
    expect(
      (await handleSyncGmail(makeRequest('ok'), makeEmpDeps({ id: 'e1', role: 'Guest', status: 'Active' }))).status
    ).toBe(403);
  });

  it('matches known client email with active assigned employee', async () => {
    const msgUpsert = vi.fn().mockResolvedValue({ error: null });
    const deps: SyncGmailDeps = {
      getEnv: makeEnv(),
      fetchFn: makeGmailFetch([
        { id: 'm1', threadId: 't1', from: 'Sophie <sophie@acmeglobal.test>', subject: 'Tax Return' },
      ]),
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (table: string) => {
          if (table === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-1', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'client_emails') {
            return {
              select: () => ({
                eq: vi.fn().mockResolvedValue({
                  data: [{ client_id: 'c1', clients: { id: 'c1', assigned_employee_id: 'emp-1', status: 'Active' } }],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'email_threads') {
            return {
              upsert: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: 'th-1' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'email_messages') {
            return { upsert: msgUpsert };
          }
          return {};
        },
      }),
    };

    const res = await handleSyncGmail(makeRequest('ok'), deps);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, imported: 1, matched: 1, needsReview: 0 });
    expect(msgUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        sender_email: 'sophie@acmeglobal.test',
        review_status: 'Pending Review',
        review_reason: null,
      }),
      { onConflict: 'thread_id,provider_message_id' }
    );
  });

  it('routes unknown and ambiguous senders to Needs Review', async () => {
    const msgUpsert = vi.fn().mockResolvedValue({ error: null });
    let callCount = 0;
    const deps: SyncGmailDeps = {
      getEnv: makeEnv({ GMAIL_TEST_SENDER: 'unknown@stranger.test' }),
      fetchFn: makeGmailFetch([
        { id: 'm1', threadId: 't1', from: 'unknown@stranger.test', subject: 'Hi' },
      ]),
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (table: string) => {
          if (table === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-1', role: 'Manager', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'client_emails') {
            return {
              select: () => ({
                eq: vi.fn().mockImplementation(async () => {
                  callCount++;
                  if (callCount === 1) return { data: [], error: null };
                  return {
                    data: [
                      { client_id: 'c1', clients: { id: 'c1', assigned_employee_id: 'emp-1' } },
                      { client_id: 'c2', clients: { id: 'c2', assigned_employee_id: 'emp-2' } },
                    ],
                    error: null,
                  };
                }),
              }),
            };
          }
          if (table === 'email_threads') {
            return {
              upsert: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: 'th-1' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'email_messages') {
            return { upsert: msgUpsert };
          }
          return {};
        },
      }),
    };

    const res = await handleSyncGmail(makeRequest('ok'), deps);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, imported: 1, matched: 0, needsReview: 1 });
    expect(msgUpsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ review_status: 'Pending Review', review_reason: 'Unknown sender' }),
      expect.anything()
    );
  });

  it('routes client without active assigned employee to Needs Review', async () => {
    const msgUpsert = vi.fn().mockResolvedValue({ error: null });
    const deps: SyncGmailDeps = {
      getEnv: makeEnv({ GMAIL_TEST_SENDER: 'client@noowner.test' }),
      fetchFn: makeGmailFetch([{ id: 'm1', threadId: 't1', from: 'client@noowner.test', subject: 'Help' }]),
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (table: string) => {
          if (table === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-1', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'client_emails') {
            return {
              select: () => ({
                eq: vi.fn().mockResolvedValue({
                  data: [{ client_id: 'c1', clients: { id: 'c1', assigned_employee_id: null, status: 'Active' } }],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'email_threads') {
            return {
              upsert: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: 'th-1' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'email_messages') {
            return { upsert: msgUpsert };
          }
          return {};
        },
      }),
    };

    const res = await handleSyncGmail(makeRequest('ok'), deps);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, imported: 1, matched: 0, needsReview: 1 });
    expect(msgUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ review_status: 'Pending Review', review_reason: 'No assigned employee' }),
      expect.anything()
    );
  });

  it('prevents duplicate emails via onConflict upsert on repeated sync', async () => {
    const msgUpsert = vi.fn().mockResolvedValue({ error: null });
    const deps: SyncGmailDeps = {
      getEnv: makeEnv({ GMAIL_TEST_SENDER: 'unknown@test.com' }),
      fetchFn: makeGmailFetch([{ id: 'm1', threadId: 't1', from: 'unknown@test.com', subject: 'Dup' }]),
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (table: string) => {
          if (table === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-1', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'client_emails') {
            return { select: () => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }) };
          }
          if (table === 'email_threads') {
            return {
              upsert: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: 'th-1' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'email_messages') {
            return { upsert: msgUpsert };
          }
          return {};
        },
      }),
    };

    await handleSyncGmail(makeRequest('ok'), deps);
    await handleSyncGmail(makeRequest('ok'), deps);
    expect(msgUpsert).toHaveBeenCalledTimes(2);
    expect(msgUpsert).toHaveBeenCalledWith(expect.anything(), { onConflict: 'thread_id,provider_message_id' });
  });

  it('returns 502 on Gmail API failure', async () => {
    const deps: SyncGmailDeps = {
      getEnv: makeEnv(),
      fetchFn: vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })) as unknown as typeof fetch,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: 'emp-1', role: 'Employee', status: 'Active' },
                error: null,
              }),
            }),
          }),
        }),
      }),
    };

    const res = await handleSyncGmail(makeRequest('ok'), deps);
    expect(res.status).toBe(502);
  });

  it('returns 500 on database failure', async () => {
    const deps: SyncGmailDeps = {
      getEnv: makeEnv({ GMAIL_TEST_SENDER: 'a@b.com' }),
      fetchFn: makeGmailFetch([{ id: 'm1', threadId: 't1', from: 'a@b.com', subject: 'Err' }]),
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (table: string) => {
          if (table === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-1', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'client_emails') {
            return {
              select: () => ({
                eq: vi.fn().mockResolvedValue({ data: null, error: { message: 'db down' } }),
              }),
            };
          }
          return {};
        },
      }),
    };

    const res = await handleSyncGmail(makeRequest('ok'), deps);
    expect(res.status).toBe(500);
  });

  it('handles subjectless emails using (No Subject) fallback', async () => {
    const msgUpsert = vi.fn().mockResolvedValue({ error: null });
    const deps: SyncGmailDeps = {
      getEnv: makeEnv({ GMAIL_TEST_SENDER: 'unknown@test.com' }),
      fetchFn: makeGmailFetch([{ id: 'm-nosubj', threadId: 't-nosubj', from: 'unknown@test.com', subject: '' }]),
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (table: string) => {
          if (table === 'employees') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'emp-1', role: 'Employee', status: 'Active' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'client_emails') {
            return { select: () => ({ eq: vi.fn().mockResolvedValue({ data: [], error: null }) }) };
          }
          if (table === 'email_threads') {
            return {
              upsert: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: 'th-nosubj' }, error: null }),
                }),
              }),
            };
          }
          if (table === 'email_messages') {
            return { upsert: msgUpsert };
          }
          return {};
        },
      }),
    };

    const res = await handleSyncGmail(makeRequest('ok'), deps);
    expect(res.status).toBe(200);
    expect(msgUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ subject: '(No Subject)' }),
      { onConflict: 'thread_id,provider_message_id' }
    );
  });
});
