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

export interface JiraSyncDeps {
  getEnv: (k: string) => string | undefined;
  fetchFn: typeof fetch;
  createSupabaseClient?: (url: string, key: string) => any;
}

const NEXORA_TO_JIRA_STATUS_TARGETS: Record<string, string[]> = {
  New: ['to do', 'open', 'backlog', 'new'],
  Assigned: ['to do', 'open', 'assigned', 'selected for development'],
  'In Progress': ['in progress', 'doing', 'working'],
  'Needs Review': ['in review', 'review', 'needs review', 'blocked'],
  'Waiting on Client': ['waiting on client', 'waiting for customer', 'waiting', 'on hold', 'in review'],
  Replied: ['in review', 'replied', 'done', 'resolved'],
  Closed: ['done', 'closed', 'resolved', 'completed'],
};

function mapJiraStatusToNexora(jiraStatusName: string): string | null {
  const s = jiraStatusName.trim().toLowerCase();
  if (!s) return null;
  if (['done', 'closed', 'resolved', 'completed'].includes(s)) return 'Closed';
  if (['in progress', 'doing', 'working'].includes(s)) return 'In Progress';
  if (['in review', 'review', 'needs review'].includes(s)) return 'Needs Review';
  if (['waiting on client', 'waiting for customer', 'waiting', 'on hold'].includes(s)) return 'Waiting on Client';
  if (['to do', 'open', 'backlog', 'new'].includes(s)) return 'Assigned';
  return null;
}

function findMatchingTransition(
  transitions: { id: string; name?: string; to?: { name?: string } }[],
  nexoraStatus: string
): { id: string; name: string; toStatusName: string } | null {
  const targets = NEXORA_TO_JIRA_STATUS_TARGETS[nexoraStatus] ?? [nexoraStatus.toLowerCase()];
  for (const target of targets) {
    const match = transitions.find(
      (t) =>
        (t.to?.name ?? '').trim().toLowerCase() === target ||
        (t.name ?? '').trim().toLowerCase() === target
    );
    if (match?.id) {
      return {
        id: String(match.id),
        name: String(match.name ?? ''),
        toStatusName: String(match.to?.name ?? match.name ?? ''),
      };
    }
  }
  return null;
}

export async function handleJiraSync(req: Request, deps: JiraSyncDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  try {
    const supabaseUrl = deps.getEnv('SUPABASE_URL');
    const serviceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');
    let supabase: any = null;
    let emp: { id: string; role: string; status: string } | null = null;

    if (deps.createSupabaseClient && supabaseUrl && serviceKey) {
      const authHeader = req.headers.get('Authorization') ?? '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return jsonRes({ error: 'Missing or invalid authorization token.' }, 401);
      }
      supabase = deps.createSupabaseClient(supabaseUrl, serviceKey);
      const { data: authData, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authData?.user) {
        return jsonRes({ error: 'Invalid or expired session token.' }, 401);
      }
      const { data: empRow, error: empErr } = await supabase
        .from('employees')
        .select('id, role, status')
        .eq('auth_user_id', authData.user.id)
        .maybeSingle();
      if (empErr || !empRow || empRow.status !== 'Active' || (empRow.role !== 'Manager' && empRow.role !== 'Employee')) {
        return jsonRes({ error: 'Forbidden: active Manager or Employee role required.' }, 403);
      }
      emp = empRow;
    }

    const baseUrl = deps.getEnv('JIRA_BASE_URL');
    const email = deps.getEnv('JIRA_EMAIL');
    const jiraToken = deps.getEnv('JIRA_API_TOKEN');
    const projectKey = deps.getEnv('JIRA_PROJECT_KEY');

    if (!baseUrl || !email || !jiraToken || !projectKey) {
      return jsonRes({ error: 'Jira integration credentials are not configured.' }, 503);
    }

    const body = await req.json().catch(() => null);
    const auth = btoa(`${email}:${jiraToken}`);
    const cleanBase = baseUrl.replace(/\/$/, '');

    // 1. Connectivity & project verification
    if (body?.action === 'verify') {
      const myselfRes = await deps.fetchFn(`${cleanBase}/rest/api/3/myself`, {
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
      });
      const projRes = await deps.fetchFn(`${cleanBase}/rest/api/3/project/${encodeURIComponent(projectKey)}`, {
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
      });
      return jsonRes({
        ok: myselfRes.ok && projRes.ok,
        baseUrl: cleanBase,
        projectKey,
        myself: { status: myselfRes.status, contentType: myselfRes.headers.get('content-type'), redirected: myselfRes.redirected },
        project: { status: projRes.status, contentType: projRes.headers.get('content-type'), redirected: projRes.redirected },
      }, 200);
    }

    // 2. Push Nexora status -> Jira using live available transitions (no hardcoded transition IDs)
    if (body?.action === 'sync-status') {
      const issueKey = String(body.issueKey || '').trim();
      const targetStatus = String(body.status || '').trim();
      if (!issueKey || !targetStatus) {
        return jsonRes({ error: 'issueKey and status are required.' }, 400);
      }

      const transRes = await deps.fetchFn(
        `${cleanBase}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`,
        { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } }
      );
      if (!transRes.ok) {
        if (supabase && body.requestId) {
          await supabase.from('requests').update({ jira_sync_status: 'Failed' }).eq('id', body.requestId);
        }
        return jsonRes({ error: 'Failed to fetch Jira transitions.', jiraStatus: transRes.status }, 502);
      }

      const transData = await transRes.json();
      const transitions = Array.isArray(transData?.transitions) ? transData.transitions : [];
      const matched = findMatchingTransition(transitions, targetStatus);

      if (!matched) {
        if (supabase && body.requestId) {
          await supabase.from('requests').update({ jira_sync_status: 'Failed' }).eq('id', body.requestId);
        }
        return jsonRes(
          {
            error: `No matching Jira transition found for status "${targetStatus}".`,
            availableTransitions: transitions.map((t: any) => ({ id: t.id, name: t.name, to: t.to?.name ?? null })),
          },
          422
        );
      }

      const execRes = await deps.fetchFn(
        `${cleanBase}/rest/api/3/issue/${encodeURIComponent(issueKey)}/transitions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ transition: { id: matched.id } }),
        }
      );

      if (!execRes.ok) {
        if (supabase && body.requestId) {
          await supabase.from('requests').update({ jira_sync_status: 'Failed' }).eq('id', body.requestId);
        }
        return jsonRes({ error: 'Jira transition API failed.', jiraStatus: execRes.status }, 502);
      }

      if (supabase && body.requestId) {
        await supabase
          .from('requests')
          .update({ jira_sync_status: 'Synced', last_activity_at: new Date().toISOString() })
          .eq('id', body.requestId);
        const actTable = supabase.from('activity_logs');
        if (actTable?.insert && emp) {
          await actTable.insert({
            entity_type: 'request',
            entity_id: body.requestId,
            actor_id: emp.id,
            action: 'jira_status_synced',
            previous_value: null,
            new_value: { issue_key: issueKey, nexora_status: targetStatus, jira_transition_id: matched.id, jira_to: matched.toStatusName },
          });
        }
      }

      return jsonRes({
        ok: true,
        issueKey,
        nexoraStatus: targetStatus,
        jiraTransitionId: matched.id,
        jiraToStatus: matched.toStatusName,
      }, 200);
    }

    // 3. Pull Jira status & assignee -> Nexora (with loop prevention)
    if (body?.action === 'pull-issue') {
      const issueKey = String(body.issueKey || '').trim();
      if (!issueKey) {
        return jsonRes({ error: 'issueKey is required.' }, 400);
      }

      const issueRes = await deps.fetchFn(
        `${cleanBase}/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=status,assignee,updated`,
        { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } }
      );
      if (!issueRes.ok) {
        if (supabase && body.requestId) {
          await supabase.from('requests').update({ jira_sync_status: 'Failed' }).eq('id', body.requestId);
        }
        return jsonRes({ error: 'Failed to fetch Jira issue.', jiraStatus: issueRes.status }, 502);
      }

      const issueData = await issueRes.json();
      const jiraStatusName = String(issueData?.fields?.status?.name ?? '');
      const jiraAssignee = issueData?.fields?.assignee ?? null;
      const mappedStatus = mapJiraStatusToNexora(jiraStatusName);

      let updated = false;
      let skippedReason: string | null = null;
      const STATUS_RANK: Record<string, number> = {
        New: 0,
        Assigned: 1,
        'Needs Review': 2,
        'Waiting on Client': 3,
        'In Progress': 3,
        Replied: 4,
        Closed: 5,
      };
      if (supabase) {
        const { data: reqRow } = await supabase
          .from('requests')
          .select('id, status, owner_id, jira_issue_key, replied_at, closed_at, last_activity_at')
          .eq('jira_issue_key', issueKey)
          .maybeSingle();

        if (reqRow) {
          const patch: Record<string, unknown> = { jira_sync_status: 'Synced' };
          const currentRank = STATUS_RANK[String(reqRow.status)] ?? 0;
          const incomingRank = mappedStatus ? (STATUS_RANK[mappedStatus] ?? 0) : -1;
          const wouldReopenClosed = reqRow.status === 'Closed' && mappedStatus && mappedStatus !== 'Closed';
          const wouldRegressReplied =
            (reqRow.status === 'Replied' || Boolean(reqRow.replied_at)) &&
            mappedStatus &&
            incomingRank < currentRank;

          if (wouldReopenClosed && !body.allowReopen) {
            // Never let a stale Jira status accidentally reopen a closed Nexora request
            skippedReason = 'closed_request_protected';
          } else if (wouldRegressReplied) {
            // Never let a stale Jira "To Do" regress a Replied Nexora request back to Assigned
            skippedReason = 'stale_jira_status_ignored';
          } else if (mappedStatus && mappedStatus !== reqRow.status) {
            patch.status = mappedStatus;
            if (mappedStatus === 'Closed') patch.closed_at = new Date().toISOString();
            updated = true;
          }
          if (jiraAssignee?.emailAddress) {
            const { data: matchedEmp } = await supabase
              .from('employees')
              .select('id, status')
              .eq('email', String(jiraAssignee.emailAddress).toLowerCase())
              .maybeSingle();
            if (matchedEmp?.id && matchedEmp.status === 'Active' && matchedEmp.id !== reqRow.owner_id) {
              patch.owner_id = matchedEmp.id;
              updated = true;
            }
          }
          if (updated) {
            patch.last_activity_at = new Date().toISOString();
          }
          await supabase.from('requests').update(patch).eq('id', reqRow.id);

          if (updated && supabase.from('activity_logs')?.insert) {
            await supabase.from('activity_logs').insert({
              entity_type: 'request',
              entity_id: reqRow.id,
              actor_id: emp?.id ?? null,
              action: 'jira_issue_pulled',
              previous_value: { status: reqRow.status, owner_id: reqRow.owner_id },
              new_value: { jira_status: jiraStatusName, mapped_status: patch.status ?? reqRow.status, owner_id: patch.owner_id ?? reqRow.owner_id },
            });
          }
        }
      }

      return jsonRes({
        ok: true,
        issueKey,
        jiraStatus: jiraStatusName,
        mappedNexoraStatus: mappedStatus,
        jiraAssigneeAccountId: jiraAssignee?.accountId ?? null,
        jiraAssigneeDisplayName: jiraAssignee?.displayName ?? null,
        updated,
        ...(skippedReason ? { skippedReason } : {}),
      }, 200);
    }

    // 4. Resolve assignable Jira accountId by email (used by assign & create)
    let resolvedAccountId: string | undefined = body?.assigneeAccountId ? String(body.assigneeAccountId) : undefined;
    if (!resolvedAccountId && body?.assigneeEmail) {
      const searchRes = await deps.fetchFn(
        `${cleanBase}/rest/api/3/user/assignable/search?project=${encodeURIComponent(projectKey)}&query=${encodeURIComponent(String(body.assigneeEmail))}`,
        { headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' } }
      );
      if (searchRes.ok) {
        const users = await searchRes.json();
        if (Array.isArray(users) && users[0]?.accountId) {
          resolvedAccountId = String(users[0].accountId);
        }
      }
    }

    if (body?.action === 'assign' && body?.issueKey) {
      if (!resolvedAccountId) {
        return jsonRes({ error: 'No assignable Jira accountId found for the given email.' }, 404);
      }
      const assignRes = await deps.fetchFn(
        `${cleanBase}/rest/api/3/issue/${encodeURIComponent(String(body.issueKey))}/assignee`,
        {
          method: 'PUT',
          headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ accountId: resolvedAccountId }),
        }
      );
      if (!assignRes.ok) {
        if (supabase && body.requestId) {
          await supabase.from('requests').update({ jira_sync_status: 'Failed' }).eq('id', body.requestId);
        }
        return jsonRes({ error: 'Failed to assign Jira issue.', jiraStatus: assignRes.status }, 502);
      }
      if (supabase && body.requestId) {
        await supabase.from('requests').update({ jira_sync_status: 'Synced' }).eq('id', body.requestId);
      }
      return jsonRes({ ok: true, issueKey: body.issueKey, accountId: resolvedAccountId }, 200);
    }

    // 5. Create issue (with duplicate open-request prevention per thread)
    if (!body?.summary) {
      return jsonRes({ error: 'Issue summary is required.' }, 400);
    }

    if (supabase && body.threadId) {
      const { data: existingReq } = await supabase
        .from('requests')
        .select('id, jira_issue_key')
        .eq('thread_id', body.threadId)
        .neq('status', 'Closed')
        .maybeSingle();
      if (existingReq?.jira_issue_key) {
        return jsonRes({ ok: true, id: existingReq.id, key: existingReq.jira_issue_key, existing: true }, 200);
      }
    }

    const res = await deps.fetchFn(`${cleanBase}/rest/api/3/issue`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        fields: {
          project: { key: projectKey },
          summary: String(body.summary).slice(0, 255),
          issuetype: { name: body.issueType || 'Task' },
          ...(resolvedAccountId ? { assignee: { accountId: resolvedAccountId } } : {}),
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      console.error(JSON.stringify({ provider: 'jira', status: res.status, errors: errBody?.errors ?? null }));
      return jsonRes({ error: 'Jira API request failed.', jiraStatus: res.status }, 502);
    }

    const issue = await res.json();

    if (supabase && body.threadId) {
      await supabase.from('requests').insert({
        request_code: issue.key,
        client_id: body.clientId ?? null,
        thread_id: body.threadId,
        owner_id: body.ownerId ?? null,
        request_type: body.requestType || 'Tax Return',
        subject: String(body.summary).slice(0, 255),
        status: 'New',
        jira_issue_key: issue.key,
        jira_sync_status: 'Synced',
      });
    }

    return jsonRes({ ok: true, id: issue.id, key: issue.key, assigneeAccountId: resolvedAccountId ?? null }, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected error in jira-sync';
    return jsonRes({ error: message }, 500);
  }
}
