import { describe, expect, it, vi } from 'vitest';
import { handleClassifyEmail } from '../../supabase/functions/classify-email/handler';
import { handleJiraSync } from '../../supabase/functions/jira-sync/handler';

describe('classify-email Edge Function handler (Gemini default + Claude optional)', () => {
  it('returns 503 when GEMINI_API_KEY is missing', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ subject: 'Tax', body: 'Help' }),
    });
    const res = await handleClassifyEmail(req, { getEnv: () => undefined, fetchFn: vi.fn() as any });
    expect(res.status).toBe(503);
  });

  it('returns 200 with validated Gemini classification on free-tier response', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ subject: '2026 Tax Return', body: 'Please prepare my 2026 tax return.' }),
    });
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      classification: 'Tax Return',
                      requestType: 'Tax Return',
                      summary: ['Client requested 2026 tax return preparation.'],
                      confidence: 0.94,
                      suggestedAction: 'create_task',
                      needsReview: false,
                      reason: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    const res = await handleClassifyEmail(req, {
      getEnv: (k) => (k === 'GEMINI_API_KEY' ? 'AIza-test' : undefined),
      fetchFn,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.provider).toBe('gemini');
    expect(data.result.requestType).toBe('Tax Return');
  });

  it('routes low-confidence Gemini classification to needsReview', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ subject: 'Question', body: 'Can we talk?' }),
    });
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      classification: 'General Inquiry',
                      requestType: 'General Inquiry',
                      summary: ['Unclear request.'],
                      confidence: 0.45,
                      suggestedAction: 'needs_review',
                      needsReview: false,
                      reason: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 }
      )
    ) as unknown as typeof fetch;

    const res = await handleClassifyEmail(req, {
      getEnv: (k) => (k === 'GEMINI_API_KEY' ? 'AIza-test' : undefined),
      fetchFn,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.result.needsReview).toBe(true);
    expect(data.result.reason).toBe('Low AI confidence');
  });

  it('returns 429 when Gemini rate limit is exceeded', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ subject: 'Test', body: 'Body' }),
    });
    const fetchFn = vi.fn().mockResolvedValue(new Response('Rate limit', { status: 429 })) as unknown as typeof fetch;
    const res = await handleClassifyEmail(req, {
      getEnv: (k) => (k === 'GEMINI_API_KEY' ? 'AIza-test' : undefined),
      fetchFn,
    });
    expect(res.status).toBe(429);
  });

  it('returns 502 on invalid JSON from Gemini', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ subject: 'Test', body: 'Body' }),
    });
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not-json' }] } }] }), { status: 200 })
    ) as unknown as typeof fetch;

    const res = await handleClassifyEmail(req, {
      getEnv: (k) => (k === 'GEMINI_API_KEY' ? 'AIza-test' : undefined),
      fetchFn,
    });
    expect(res.status).toBe(502);
  });

  it('returns 502 with geminiStatus 404 when model is unavailable', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ subject: 'Test', body: 'Body' }),
    });
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 })
    ) as unknown as typeof fetch;

    const res = await handleClassifyEmail(req, {
      getEnv: (k) => (k === 'GEMINI_API_KEY' ? 'AIza-test' : undefined),
      fetchFn,
    });
    expect(res.status).toBe(502);
    const data = await res.json();
    expect(data.geminiStatus).toBe(404);
  });
});

describe('jira-sync Edge Function handler', () => {
  it('returns 503 when Jira credentials are missing', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ summary: 'Tax Return' }),
    });
    const res = await handleJiraSync(req, { getEnv: () => undefined, fetchFn: vi.fn() as any });
    expect(res.status).toBe(503);
  });

  it('returns 200 with created Jira issue id and key', async () => {
    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ summary: 'Prepare 2026 Tax Return', assigneeAccountId: 'acc-123' }),
    });
    const env: Record<string, string> = {
      JIRA_BASE_URL: 'https://nexora.atlassian.net',
      JIRA_EMAIL: 'bot@nexora.test',
      JIRA_API_TOKEN: 'jira-token',
      JIRA_PROJECT_KEY: 'NEX',
    };
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: '10045', key: 'NEX-1045' }), { status: 201 })
    ) as unknown as typeof fetch;

    const res = await handleJiraSync(req, { getEnv: (k) => env[k], fetchFn });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ ok: true, id: '10045', key: 'NEX-1045', assigneeAccountId: 'acc-123' });
  });

  it('syncs Nexora status to Jira via dynamic transitions lookup (no hardcoded transition IDs)', async () => {
    const env: Record<string, string> = {
      JIRA_BASE_URL: 'https://nexora.atlassian.net',
      JIRA_EMAIL: 'bot@nexora.test',
      JIRA_API_TOKEN: 'jira-token',
      JIRA_PROJECT_KEY: 'KAN',
    };
    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      if (String(url).endsWith('/transitions') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({ transitions: [{ id: '41', name: 'Complete', to: { name: 'Done' } }] }),
          { status: 200 }
        );
      }
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ action: 'sync-status', issueKey: 'KAN-7', status: 'Closed' }),
    });
    const res = await handleJiraSync(req, { getEnv: (k) => env[k], fetchFn });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({ ok: true, issueKey: 'KAN-7', nexoraStatus: 'Closed', jiraTransitionId: '41', jiraToStatus: 'Done' });
  });

  it('returns 422 when no matching Jira transition exists instead of faking Synced', async () => {
    const env: Record<string, string> = {
      JIRA_BASE_URL: 'https://nexora.atlassian.net',
      JIRA_EMAIL: 'bot@nexora.test',
      JIRA_API_TOKEN: 'jira-token',
      JIRA_PROJECT_KEY: 'KAN',
    };
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ transitions: [{ id: '11', name: 'Start', to: { name: 'In Progress' } }] }), { status: 200 })
    ) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ action: 'sync-status', issueKey: 'KAN-7', status: 'Closed' }),
    });
    const res = await handleJiraSync(req, { getEnv: (k) => env[k], fetchFn });
    expect(res.status).toBe(422);
  });

  it('pulls Jira issue status and prevents update loops when status already matches', async () => {
    const env: Record<string, string> = {
      JIRA_BASE_URL: 'https://nexora.atlassian.net',
      JIRA_EMAIL: 'bot@nexora.test',
      JIRA_API_TOKEN: 'jira-token',
      JIRA_PROJECT_KEY: 'KAN',
    };
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ fields: { status: { name: 'Done' }, assignee: null } }), { status: 200 })
    ) as unknown as typeof fetch;

    const req = new Request('https://example.com', {
      method: 'POST',
      body: JSON.stringify({ action: 'pull-issue', issueKey: 'KAN-7' }),
    });
    const res = await handleJiraSync(req, { getEnv: (k) => env[k], fetchFn });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.mappedNexoraStatus).toBe('Closed');
  });

  it('prevents stale Jira status from reopening a Closed Nexora request', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      JIRA_BASE_URL: 'https://nexora.atlassian.net',
      JIRA_EMAIL: 'bot@nexora.test',
      JIRA_API_TOKEN: 'jira-token',
      JIRA_PROJECT_KEY: 'KAN',
    };
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ fields: { status: { name: 'In Progress' }, assignee: null } }), { status: 200 })
    ) as unknown as typeof fetch;
    const reqUpdates: any[] = [];
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ action: 'pull-issue', issueKey: 'KAN-7' }),
    });
    const res = await handleJiraSync(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return { select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'e1', role: 'Manager', status: 'Active' }, error: null }) }) }) };
          if (t === 'requests') {
            return {
              select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'r1', status: 'Closed', owner_id: 'e1', jira_issue_key: 'KAN-7' }, error: null }) }) }),
              update: (p: any) => { reqUpdates.push(p); return { eq: vi.fn().mockResolvedValue({ error: null }) }; },
            };
          }
          return { insert: vi.fn().mockResolvedValue({ error: null }) };
        },
      }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.updated).toBe(false);
    expect(data.skippedReason).toBe('closed_request_protected');
    expect(reqUpdates[0].status).toBeUndefined();
  });

  it('prevents stale Jira To Do from regressing a Replied Nexora request back to Assigned', async () => {
    const env: Record<string, string> = {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'srv-key',
      JIRA_BASE_URL: 'https://nexora.atlassian.net',
      JIRA_EMAIL: 'bot@nexora.test',
      JIRA_API_TOKEN: 'jira-token',
      JIRA_PROJECT_KEY: 'KAN',
    };
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ fields: { status: { name: 'To Do' }, assignee: null } }), { status: 200 })
    ) as unknown as typeof fetch;
    const reqUpdates: any[] = [];
    const req = new Request('https://example.com', {
      method: 'POST',
      headers: { Authorization: 'Bearer ok' },
      body: JSON.stringify({ action: 'pull-issue', issueKey: 'KAN-7' }),
    });
    const res = await handleJiraSync(req, {
      getEnv: (k) => env[k],
      fetchFn,
      createSupabaseClient: () => ({
        auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }) },
        from: (t: string) => {
          if (t === 'employees') return { select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { id: 'e1', role: 'Manager', status: 'Active' }, error: null }) }) }) };
          if (t === 'requests') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: 'r1', status: 'Replied', owner_id: 'e1', jira_issue_key: 'KAN-7', replied_at: '2026-12-28T20:51:48Z' },
                    error: null,
                  }),
                }),
              }),
              update: (p: any) => { reqUpdates.push(p); return { eq: vi.fn().mockResolvedValue({ error: null }) }; },
            };
          }
          return { insert: vi.fn().mockResolvedValue({ error: null }) };
        },
      }),
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.updated).toBe(false);
    expect(data.skippedReason).toBe('stale_jira_status_ignored');
    expect(reqUpdates[0].status).toBeUndefined();
  });
});
