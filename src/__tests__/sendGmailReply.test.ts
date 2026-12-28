import { describe, expect, it, vi } from 'vitest';
import { handleSendGmailReply } from '../../supabase/functions/send-gmail-reply/handler';

function makeEnv(extra: Record<string, string> = {}) {
  const map: Record<string, string> = {
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
    GMAIL_CLIENT_ID: 'gid',
    GMAIL_CLIENT_SECRET: 'gsec',
    GMAIL_REFRESH_TOKEN: 'gref',
    ...extra,
  };
  return (k: string) => map[k];
}

function makeChain(result: { data?: any; error?: any }) {
  const chain: any = {
    select: () => chain,
    update: () => chain,
    eq: () => chain,
    in: () => chain,
    is: () => chain,
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve: any) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

describe('send-gmail-reply Edge Function handler', () => {
  it('rejects missing draftId with 400', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({}),
    });
    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn: vi.fn() as any,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: () => makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null }),
      }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects unapproved drafts with 403', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn: vi.fn() as any,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) =>
          t === 'employees'
            ? makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null })
            : makeChain({ data: { id: 'd1', status: 'Draft', approved_by: null, approved_at: null }, error: null }),
      }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects already-sent drafts with 409', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn: vi.fn() as any,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) =>
          t === 'employees'
            ? makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null })
            : makeChain({ data: { id: 'd1', status: 'Sent', sent_at: '2026-12-28T00:00:00Z' }, error: null }),
      }),
    });
    expect(res.status).toBe(409);
  });

  it('sends approved draft via Gmail API in original thread and returns 200', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'g-acc' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'msg-sent-1' }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') return makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'Assigned' }, error: null });
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-thread-123', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [], error: null });
          if (t === 'email_drafts') {
            return {
              select: () => makeChain({
                data: {
                  id: 'd1',
                  request_id: 'r1',
                  thread_id: 'th1',
                  draft_type: 'clarification',
                  recipient_email: 'vikhashinivenkat@gmail.com',
                  subject: 'Re: Tax',
                  body: 'Hello',
                  status: 'Approved',
                  approved_by: 'e1',
                  approved_at: '2026-12-28T00:00:00Z',
                  sent_at: null,
                },
                error: null,
              }),
              update: () => makeChain({ data: { id: 'd1' }, error: null }),
            };
          }
          return { update: () => makeChain({ data: null, error: null }) };
        },
      }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.messageId).toBe('msg-sent-1');
    expect(data.threadId).toBe('g-thread-123');
    const sendCall = (fetchFn as any).mock.calls.find((c: any[]) => String(c[0]).includes('messages/send'));
    expect(JSON.parse(sendCall[1].body).threadId).toBe('g-thread-123');
  });

  it('rejects cross-client or unapproved attachment with 403', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1', attachmentDocumentId: 'doc-other' }),
    });
    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv({ GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-ref' }),
      fetchFn: vi.fn() as any,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') return makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'Assigned' }, error: null });
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-1', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [], error: null });
          if (t === 'documents') {
            return makeChain({
              data: [
                {
                  id: 'doc-other',
                  client_id: 'c2',
                  name: 'Other.pdf',
                  storage_provider: 'gdrive',
                  storage_path: 'gd-file-1',
                  status: 'Approved',
                },
              ],
              error: null,
            });
          }
          return {
            select: () => makeChain({
              data: {
                id: 'd1',
                request_id: 'r1',
                thread_id: 'th1',
                draft_type: 'document_reply',
                recipient_email: 'vikhashinivenkat@gmail.com',
                subject: 'Re: Tax',
                body: 'Hello',
                status: 'Approved',
                approved_by: 'e1',
                approved_at: '2026-12-28T00:00:00Z',
                sent_at: null,
              },
              error: null,
            }),
            update: () => makeChain({ data: { id: 'd1' }, error: null }),
          };
        },
      }),
    });
    expect(res.status).toBe(403);
  });

  it('builds multipart/mixed MIME message with real PDF binary bytes from Google Drive', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const fakePdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x80, 0xff, 0x0a]);
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
      }
      if (s.includes('drive/v3/files/gd-123?alt=media')) {
        return new Response(fakePdfBytes, { status: 200, headers: { 'Content-Type': 'application/pdf' } });
      }
      return new Response(JSON.stringify({ id: 'msg-att-1' }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv({ GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-ref', GOOGLE_DRIVE_CLIENT_ID: 'cid', GOOGLE_DRIVE_CLIENT_SECRET: 'csec' }),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') return makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'Assigned' }, error: null });
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-9', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [{ document_id: 'doc-1' }], error: null });
          if (t === 'documents') {
            return makeChain({
              data: [
                {
                  id: 'doc-1',
                  client_id: 'c1',
                  name: 'Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf',
                  storage_provider: 'gdrive',
                  storage_path: 'gd-123',
                  status: 'Approved',
                },
              ],
              error: null,
            });
          }
          if (t === 'email_drafts') {
            return {
              select: () => makeChain({
                data: {
                  id: 'd1',
                  request_id: 'r1',
                  thread_id: 'th1',
                  draft_type: 'document_reply',
                  recipient_email: 'vikhashinivenkat@gmail.com',
                  subject: 'Re: ITR FY 2025-26',
                  body: 'Attached please find your ITR.',
                  status: 'Approved',
                  approved_by: 'e1',
                  approved_at: '2026-12-28T00:00:00Z',
                  sent_at: null,
                },
                error: null,
              }),
              update: () => makeChain({ data: { id: 'd1' }, error: null }),
            };
          }
          return { update: () => makeChain({ data: null, error: null }) };
        },
      }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.attachmentsSent).toEqual(['Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf']);
    const sendCall = (fetchFn as any).mock.calls.find((c: any[]) => String(c[0]).includes('messages/send'));
    const rawB64Url = JSON.parse(sendCall[1].body).raw;
    const rawMime = atob(rawB64Url.replace(/-/g, '+').replace(/_/g, '/'));
    expect(rawMime).toContain('multipart/mixed');
    expect(rawMime).toContain('application/pdf; name="Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf"');
    expect(rawMime).toContain('JVBERi2A/wo=');
  });

  it('warns without advising resend if Gmail succeeds but draft DB update fails', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    let updateCount = 0;
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'g-acc' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'msg-sent-99' }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') return makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'Assigned' }, error: null });
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-99', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [], error: null });
          if (t === 'email_drafts') {
            return {
              select: () => makeChain({
                data: {
                  id: 'd1',
                  request_id: 'r1',
                  thread_id: 'th1',
                  draft_type: 'clarification',
                  recipient_email: 'vikhashinivenkat@gmail.com',
                  subject: 'Re: Tax',
                  body: 'Hello',
                  status: 'Approved',
                  approved_by: 'e1',
                  approved_at: '2026-12-28T00:00:00Z',
                  sent_at: null,
                },
                error: null,
              }),
              update: () => {
                updateCount += 1;
                if (updateCount === 1) return makeChain({ data: { id: 'd1' }, error: null }); // atomic claim succeeds
                return makeChain({ data: null, error: { message: 'DB write failed' } });
              },
            };
          }
          return { update: () => makeChain({ data: null, error: null }) };
        },
      }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.dbSyncPending).toBe(true);
    expect(data.messageId).toBe('msg-sent-99');
  });

  it('rejects concurrent in-flight claim with 409', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn: vi.fn() as any,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) =>
          t === 'employees'
            ? makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null })
            : makeChain({
                data: {
                  id: 'd1',
                  status: 'Approved',
                  approved_by: 'e1',
                  approved_at: '2026-12-28T00:00:00Z',
                  sent_at: null,
                  error_message: 'SENDING_CLAIM:2026-12-28T00:00:00Z:abc',
                },
                error: null,
              }),
      }),
    });
    expect(res.status).toBe(409);
  });

  it('keeps sent_at null and does not mark request Replied when Gmail returns 500', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const draftUpdates: any[] = [];
    const reqUpdates: any[] = [];
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'g-acc' }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'boom' }), { status: 500 });
    }) as unknown as typeof fetch;

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') {
            return {
              select: () => makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'New' }, error: null }),
              update: (p: any) => {
                reqUpdates.push(p);
                return makeChain({ data: null, error: null });
              },
            };
          }
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-1', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [], error: null });
          return {
            select: () => makeChain({
              data: {
                id: 'd1',
                request_id: 'r1',
                thread_id: 'th1',
                draft_type: 'document_reply',
                recipient_email: 'vikhashinivenkat@gmail.com',
                subject: 'Re: Tax',
                body: 'Hello',
                status: 'Approved',
                approved_by: 'e1',
                approved_at: '2026-12-28T00:00:00Z',
                sent_at: null,
                error_message: null,
              },
              error: null,
            }),
            update: (p: any) => {
              draftUpdates.push(p);
              return makeChain({ data: { id: 'd1' }, error: null });
            },
          };
        },
      }),
    });

    expect(res.status).toBe(502);
    expect(draftUpdates[0].error_message).toMatch(/^SENDING_CLAIM:/);
    expect(draftUpdates[0].sent_at).toBeUndefined();
    expect(draftUpdates[1]).toMatchObject({ status: 'Failed', sent_at: null });
    expect(reqUpdates).toHaveLength(0);
  });

  it('uses user-JWT docLookupClient for documents lookup when SUPABASE_ANON_KEY is set', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer user-jwt' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const fakePdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
      }
      if (s.includes('drive/v3/files/gd-doc?alt=media')) {
        return new Response(fakePdfBytes, { status: 200, headers: { 'Content-Type': 'application/pdf' } });
      }
      return new Response(JSON.stringify({ id: 'msg-jwt-1' }), { status: 200 });
    }) as unknown as typeof fetch;

    const createSupabaseClient = vi.fn((_url: string, key: string) => {
      if (key === 'anon-key') {
        return {
          from: (t: string) => {
            if (t === 'documents') {
              return makeChain({
                data: [
                  {
                    id: 'doc-1',
                    client_id: 'c1',
                    name: 'Ramesh_Kumar_Income_Tax_Return_2025-26_v2.pdf',
                    storage_provider: 'gdrive',
                    storage_path: 'gd-doc',
                    status: 'Approved',
                  },
                ],
                error: null,
              });
            }
            throw new Error(`Unexpected anon lookup table: ${t}`);
          },
        };
      }
      return {
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') return makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'New' }, error: null });
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-1', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [{ document_id: 'doc-1' }], error: null });
          if (t === 'documents') {
            return makeChain({ data: null, error: { code: '42501', message: 'permission denied for table documents' } });
          }
          if (t === 'email_drafts') {
            return {
              select: () => makeChain({
                data: {
                  id: 'd1',
                  request_id: 'r1',
                  thread_id: 'th1',
                  draft_type: 'document_reply',
                  recipient_email: 'vikhashinivenkat@gmail.com',
                  subject: 'Re: Tax',
                  body: 'Attached',
                  status: 'Approved',
                  approved_by: 'e1',
                  approved_at: '2026-12-28T00:00:00Z',
                  sent_at: null,
                  error_message: null,
                },
                error: null,
              }),
              update: () => makeChain({ data: { id: 'd1' }, error: null }),
            };
          }
          return makeChain({ data: null, error: null });
        },
      };
    });

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv({
        SUPABASE_ANON_KEY: 'anon-key',
        GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-ref',
        GOOGLE_DRIVE_CLIENT_ID: 'cid',
        GOOGLE_DRIVE_CLIENT_SECRET: 'csec',
      }),
      fetchFn,
      createSupabaseClient,
    });

    expect(res.status).toBe(200);
    expect(createSupabaseClient).toHaveBeenCalledWith('https://example.supabase.co', 'anon-key', {
      global: { headers: { Authorization: 'Bearer user-jwt' } },
    });
  });

  it('auto-closes request and cancels scheduled reminders when document_reply delivers approved PDF and no docs remain pending', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const fakePdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);
    const reqUpdates: any[] = [];
    const reminderUpdates: any[] = [];
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
      if (s.includes('drive/v3/files/gd-123?alt=media')) return new Response(fakePdfBytes, { status: 200 });
      return new Response(JSON.stringify({ id: 'msg-close-1' }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv({ GOOGLE_DRIVE_REFRESH_TOKEN: 'gd-ref', GOOGLE_DRIVE_CLIENT_ID: 'cid', GOOGLE_DRIVE_CLIENT_SECRET: 'csec' }),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') {
            return {
              select: () => makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'New' }, error: null }),
              update: (p: any) => { reqUpdates.push(p); return makeChain({ data: null, error: null }); },
            };
          }
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-1', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [{ document_id: 'doc-1' }], error: null });
          if (t === 'request_documents') return makeChain({ data: [], error: null });
          if (t === 'documents') {
            return makeChain({
              data: [{ id: 'doc-1', client_id: 'c1', name: 'ITR.pdf', storage_provider: 'gdrive', storage_path: 'gd-123', status: 'Approved' }],
              error: null,
            });
          }
          if (t === 'reminders') {
            return {
              update: (p: any) => { reminderUpdates.push(p); return makeChain({ data: [{ id: 'rem-1' }], error: null }); },
            };
          }
          if (t === 'activity_logs') return { insert: vi.fn().mockResolvedValue({ error: null }) };
          return {
            select: () => makeChain({
              data: {
                id: 'd1', request_id: 'r1', thread_id: 'th1', draft_type: 'document_reply',
                recipient_email: 'vikhashinivenkat@gmail.com', subject: 'Re: ITR', body: 'Attached',
                status: 'Approved', approved_by: 'e1', approved_at: '2026-12-28T00:00:00Z', sent_at: null, error_message: null,
              },
              error: null,
            }),
            update: () => makeChain({ data: { id: 'd1' }, error: null }),
          };
        },
      }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.requestStatus).toBe('Closed');
    expect(data.closedAt).toBeTruthy();
    expect(reqUpdates[0].status).toBe('Closed');
    expect(reqUpdates[0].closed_at).toBeTruthy();
    expect(reminderUpdates[0]).toEqual({ status: 'Cancelled' });
  });

  it('sets Waiting on Client instead of Closed for clarification replies', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ draftId: 'd1' }),
    });
    const reqUpdates: any[] = [];
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      if (String(url).includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 });
      return new Response(JSON.stringify({ id: 'msg-clarify-1' }), { status: 200 });
    }) as unknown as typeof fetch;

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'requests') {
            return {
              select: () => makeChain({ data: { id: 'r1', client_id: 'c1', thread_id: 'th1', status: 'New' }, error: null }),
              update: (p: any) => { reqUpdates.push(p); return makeChain({ data: null, error: null }); },
            };
          }
          if (t === 'email_threads') return makeChain({ data: { provider: 'gmail', provider_thread_id: 'g-th-1', client_id: 'c1' }, error: null });
          if (t === 'email_draft_attachments') return makeChain({ data: [], error: null });
          if (t === 'activity_logs') return { insert: vi.fn().mockResolvedValue({ error: null }) };
          return {
            select: () => makeChain({
              data: {
                id: 'd1', request_id: 'r1', thread_id: 'th1', draft_type: 'clarification',
                recipient_email: 'vikhashinivenkat@gmail.com', subject: 'Re: Doc', body: 'Which year?',
                status: 'Approved', approved_by: 'e1', approved_at: '2026-12-28T00:00:00Z', sent_at: null, error_message: null,
              },
              error: null,
            }),
            update: () => makeChain({ data: { id: 'd1' }, error: null }),
          };
        },
      }),
    });

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.requestStatus).toBe('Waiting on Client');
    expect(data.closedAt).toBeNull();
    expect(reqUpdates[0].status).toBe('Waiting on Client');
    expect(reqUpdates[0].closed_at).toBeUndefined();
  });

  it('reconciles already-sent draft idempotently without calling Gmail API', async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const reqUpdates: any[] = [];
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ action: 'reconcile', draftId: 'd1', providerMessageId: '1a2be6c702df1b8f' }),
    });

    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null });
          if (t === 'email_drafts') {
            return {
              select: () => ({
                eq: (col: string) => {
                  if (col === 'id') {
                    return makeChain({
                      data: {
                        id: 'd1', request_id: 'r1', thread_id: 'th1', draft_type: 'document_reply',
                        status: 'Sent', sent_at: '2026-12-28T20:51:48.056Z', provider_message_id: '1a2be6c702df1b8f',
                      },
                      error: null,
                    });
                  }
                  return { neq: vi.fn().mockResolvedValue({ data: [], error: null }) };
                },
              }),
            };
          }
          if (t === 'email_draft_attachments') return makeChain({ data: [{ document_id: 'doc-1' }], error: null });
          if (t === 'documents') return makeChain({ data: [{ id: 'doc-1', name: 'ITR.pdf', status: 'Approved' }], error: null });
          if (t === 'request_documents') return makeChain({ data: [], error: null });
          if (t === 'requests') {
            return {
              select: () => makeChain({ data: { id: 'r1', status: 'Replied', closed_at: null, replied_at: '2026-12-28T20:51:48.056Z' }, error: null }),
              update: (p: any) => { reqUpdates.push(p); return makeChain({ data: null, error: null }); },
            };
          }
          if (t === 'reminders') return { update: () => makeChain({ data: [], error: null }) };
          if (t === 'activity_logs') return { insert: vi.fn().mockResolvedValue({ error: null }) };
          return makeChain({ data: null, error: null });
        },
      }),
    });

    expect(res.status).toBe(200);
    expect(fetchFn).not.toHaveBeenCalled();
    const data = await res.json();
    expect(data.reconciled).toBe(true);
    expect(data.providerMessageId).toBe('1a2be6c702df1b8f');
    expect(data.nextRequestStatus).toBe('Closed');
    expect(reqUpdates[0].status).toBe('Closed');
  });

  it('rejects reconciliation when persisted provider_message_id is missing even if client supplies one', async () => {
    const fetchFn = vi.fn() as unknown as typeof fetch;
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ action: 'reconcile', draftId: 'd1', providerMessageId: 'forged-client-id' }),
    });
    const res = await handleSendGmailReply(req, {
      getEnv: makeEnv(),
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) =>
          t === 'employees'
            ? makeChain({ data: { id: 'e1', role: 'Employee', status: 'Active' }, error: null })
            : makeChain({
                data: {
                  id: 'd1', request_id: 'r1', thread_id: 'th1', draft_type: 'document_reply',
                  status: 'Sent', sent_at: '2026-12-28T20:51:48.056Z', provider_message_id: null,
                },
                error: null,
              }),
      }),
    });
    expect(res.status).toBe(409);
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
