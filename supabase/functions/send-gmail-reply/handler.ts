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

export interface SendGmailReplyDeps {
  getEnv: (k: string) => string | undefined;
  fetchFn: typeof fetch;
  createSupabaseClient: (url: string, key: string, options?: any) => any;
}

function encodeBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeBytesBase64Folded(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  const b64 = btoa(binary);
  const lines: string[] = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join('\r\n');
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

async function evaluateAndApplyClosure(params: {
  supabase: any;
  docLookupClient: any;
  draft: any;
  actorId: string;
  sentAt: string;
  providerMessageId: string;
  sentAttachmentNames: string[];
  confirmComplete?: boolean;
}): Promise<{ nextRequestStatus: 'Replied' | 'Waiting on Client' | 'Closed'; closedAt: string | null; cancelledReminders: number; alreadyClosed?: boolean }> {
  const { supabase, docLookupClient, draft, actorId, sentAt, providerMessageId, sentAttachmentNames, confirmComplete } = params;

  // Check current request state first (idempotency for reconcile)
  const reqTable = supabase.from('requests');
  let existingReq: any = null;
  if (reqTable?.select) {
    const rq = reqTable.select('id, status, closed_at, replied_at');
    if (rq?.eq) {
      const { data } = await rq.eq('id', draft.request_id).maybeSingle?.() ?? { data: null };
      existingReq = data ?? null;
    }
  }
  if (existingReq?.status === 'Closed' && existingReq?.closed_at) {
    return {
      nextRequestStatus: 'Closed',
      closedAt: existingReq.closed_at,
      cancelledReminders: 0,
      alreadyClosed: true,
    };
  }

  let nextRequestStatus: 'Replied' | 'Waiting on Client' | 'Closed' = 'Replied';
  let closedAt: string | null = null;
  let cancelledReminders = 0;

  if (draft.draft_type === 'clarification' || draft.draft_type === 'missing_document') {
    nextRequestStatus = 'Waiting on Client';
  } else if (draft.draft_type === 'document_reply' || draft.draft_type === 'status_update') {
    let allDocsSatisfied = true;
    const reqDocTable = supabase.from('request_documents');
    if (reqDocTable?.select) {
      const rdQuery = reqDocTable.select('document_id, requirement_status');
      if (rdQuery?.eq) {
        const { data: reqDocs, error: rdErr } = await rdQuery.eq('request_id', draft.request_id);
        if (rdErr) {
          allDocsSatisfied = false;
        } else if (Array.isArray(reqDocs) && reqDocs.length > 0) {
          const requiredDocIds = reqDocs
            .filter((rd: any) => rd.requirement_status !== 'Waived' && rd.requirement_status !== 'Satisfied')
            .map((rd: any) => String(rd.document_id));
          if (requiredDocIds.length > 0) {
            const { data: reqDocRows, error: reqDocErr } = await docLookupClient
              .from('documents')
              .select('id, status')
              .in('id', requiredDocIds);
            if (reqDocErr || !Array.isArray(reqDocRows) || reqDocRows.length !== requiredDocIds.length) {
              allDocsSatisfied = false;
            } else {
              allDocsSatisfied = reqDocRows.every((d: any) => d.status === 'Approved');
            }
          }
        }
      }
    }

    // Ensure no other open unsent/failed drafts remain for this request
    let hasOtherPendingDrafts = false;
    const draftsTable = supabase.from('email_drafts');
    if (draftsTable?.select) {
      const dq = draftsTable.select('id, status');
      if (dq?.eq) {
        const dq2 = dq.eq('request_id', draft.request_id);
        if (typeof dq2?.neq === 'function') {
          const { data: otherDrafts } = await dq2.neq('id', draft.id);
          if (Array.isArray(otherDrafts)) {
            hasOtherPendingDrafts = otherDrafts.some(
              (d: any) => d.status === 'Draft' || d.status === 'Approved' || d.status === 'Failed'
            );
          }
        }
      }
    }

    // For document_reply, require at least one delivered attachment.
    // For status_update, require explicit confirmComplete=true so requests never close prematurely.
    const hasDeliveredAttachment = sentAttachmentNames.length > 0;
    const typeAllowsClose =
      draft.draft_type === 'document_reply' ? hasDeliveredAttachment : Boolean(confirmComplete);
    if (allDocsSatisfied && !hasOtherPendingDrafts && typeAllowsClose) {
      nextRequestStatus = 'Closed';
      closedAt = sentAt;
    }
  }

  const reqUpdate: Record<string, unknown> = {
    status: nextRequestStatus,
    replied_at: existingReq?.replied_at || sentAt,
    last_activity_at: sentAt,
  };
  if (closedAt) {
    reqUpdate.closed_at = closedAt;
  }

  await supabase.from('requests').update(reqUpdate).eq('id', draft.request_id);

  // Cancel future pending/paused reminders when request is closed while preserving 'Sent' history
  if (nextRequestStatus === 'Closed') {
    const remTable = supabase.from('reminders');
    if (remTable?.update) {
      const rUpd = remTable.update({ status: 'Cancelled' });
      if (rUpd?.eq) {
        const rq = rUpd.eq('request_id', draft.request_id);
        if (typeof rq?.in === 'function') {
          const { data: cancelledRows } = await rq.in('status', ['Scheduled', 'Paused']).select?.('id') ?? { data: null };
          cancelledReminders = Array.isArray(cancelledRows) ? cancelledRows.length : 0;
        }
      }
    }
  }

  const actTable = supabase.from('activity_logs');
  if (actTable?.insert) {
    await actTable.insert({
      entity_type: 'request',
      entity_id: draft.request_id,
      actor_id: actorId,
      action: nextRequestStatus === 'Closed' ? 'request_auto_closed' : 'reply_sent',
      previous_value: existingReq ? { status: existingReq.status } : null,
      new_value: {
        draft_id: draft.id,
        provider_message_id: providerMessageId,
        status: nextRequestStatus,
        attachments: sentAttachmentNames,
        cancelled_reminders: cancelledReminders,
      },
    });
  }

  return { nextRequestStatus, closedAt, cancelledReminders };
}

export async function handleSendGmailReply(req: Request, deps: SendGmailReplyDeps): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) return jsonRes({ error: 'Missing or invalid authorization token.' }, 401);

    const supabaseUrl = deps.getEnv('SUPABASE_URL');
    const serviceKey = deps.getEnv('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey = deps.getEnv('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !serviceKey) return jsonRes({ error: 'Missing Supabase server configuration.' }, 500);

    const supabase = deps.createSupabaseClient(supabaseUrl, serviceKey);
    const docLookupClient = anonKey
      ? deps.createSupabaseClient(supabaseUrl, anonKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
        })
      : supabase;
    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user) return jsonRes({ error: 'Invalid or expired session token.' }, 401);

    const { data: emp, error: empErr } = await supabase
      .from('employees')
      .select('id, role, status')
      .eq('auth_user_id', authData.user.id)
      .maybeSingle();
    if (empErr || !emp || emp.status !== 'Active' || (emp.role !== 'Manager' && emp.role !== 'Employee')) {
      return jsonRes({ error: 'Forbidden: active Manager or Employee role required.' }, 403);
    }

    const body = await req.json().catch(() => null);
    if (!body?.draftId || typeof body.draftId !== 'string') {
      return jsonRes({ error: 'draftId is required.' }, 400);
    }

    // Server-side approval & duplicate-send check on public.email_drafts
    const { data: draft, error: draftErr } = await supabase
      .from('email_drafts')
      .select('id, request_id, thread_id, draft_type, recipient_email, subject, body, status, approved_by, approved_at, sent_at, provider_message_id, error_message')
      .eq('id', body.draftId)
      .maybeSingle();

    if (draftErr) return jsonRes({ error: `Draft lookup error: ${draftErr.message}` }, 500);
    if (!draft) return jsonRes({ error: 'Draft not found.' }, 404);

    // Idempotent post-send reconciliation (NEVER calls Gmail or resends email; NEVER trusts client providerMessageId)
    if (body.action === 'reconcile') {
      if (draft.status !== 'Sent' || !draft.sent_at || !draft.provider_message_id) {
        return jsonRes(
          { error: 'Only sent drafts with persisted sent_at and provider_message_id can be reconciled.' },
          409
        );
      }
      if (!draft.request_id) {
        return jsonRes({ error: 'Draft has no linked request_id.' }, 400);
      }
      // Look up actual persisted draft attachments
      let attNames: string[] = [];
      const attTable = supabase.from('email_draft_attachments');
      if (attTable?.select) {
        const aq = attTable.select('document_id');
        if (aq?.eq) {
          const { data: attRows } = await aq.eq('draft_id', draft.id);
          const ids = Array.isArray(attRows) ? attRows.map((r: any) => String(r.document_id)).filter(Boolean) : [];
          if (ids.length > 0) {
            const { data: docRows } = await docLookupClient.from('documents').select('id, name').in('id', ids);
            if (Array.isArray(docRows)) {
              attNames = docRows.map((d: any) => String(d.name));
            }
          }
        }
      }
      const outcome = await evaluateAndApplyClosure({
        supabase,
        docLookupClient,
        draft,
        actorId: emp.id,
        sentAt: String(draft.sent_at),
        providerMessageId: String(draft.provider_message_id),
        sentAttachmentNames: attNames,
        confirmComplete: Boolean(body.confirmComplete),
      });
      return jsonRes({ ok: true, reconciled: true, draftId: draft.id, providerMessageId: draft.provider_message_id, ...outcome, attachmentsVerified: attNames }, 200);
    }

    if (draft.status === 'Sent' || draft.sent_at) {
      return jsonRes({ error: 'Draft has already been sent.' }, 409);
    }
    if (
      typeof draft.error_message === 'string' &&
      (draft.error_message.startsWith('SENDING_CLAIM:') || draft.error_message.startsWith('UNCERTAIN_DELIVERY:'))
    ) {
      return jsonRes(
        { error: 'Draft send is already in progress or requires delivery reconciliation. Do not resend blindly.' },
        409
      );
    }
    if (draft.status !== 'Approved' || !draft.approved_by || !draft.approved_at) {
      return jsonRes({ error: 'Forbidden: draft must be approved before sending.' }, 403);
    }

    // Resolve request client ownership and thread provider ID from database
    let requestClientId: string | null = null;
    if (draft.request_id) {
      const reqQuery = supabase
        .from('requests')
        .select?.('id, client_id, thread_id, status');
      if (reqQuery?.eq) {
        const { data: reqRow } = await reqQuery.eq('id', draft.request_id).maybeSingle?.() ?? { data: null };
        requestClientId = reqRow?.client_id ?? null;
      }
    }

    let resolvedProviderThreadId: string | undefined = undefined;
    if (draft.thread_id) {
      const threadQuery = supabase
        .from('email_threads')
        .select?.('provider, provider_thread_id, client_id');
      if (threadQuery?.eq) {
        const { data: threadRow } = await threadQuery.eq('id', draft.thread_id).maybeSingle?.() ?? { data: null };
        if (threadRow?.provider === 'gmail' && threadRow.provider_thread_id) {
          resolvedProviderThreadId = String(threadRow.provider_thread_id);
        }
        if (!requestClientId && threadRow?.client_id) {
          requestClientId = threadRow.client_id;
        }
      }
    }

    // Resolve draft-specific attachments strictly from email_draft_attachments (or validated attachmentDocumentId)
    const docsToAttach: { id: string; name: string; storage_path: string }[] = [];
    const attachmentTable = supabase.from('email_draft_attachments');
    let persistedAttachmentDocIds: string[] = [];
    if (attachmentTable?.select) {
      const q = attachmentTable.select('document_id');
      if (q?.eq) {
        const { data: attRows, error: attErr } = await q.eq('draft_id', draft.id);
        if (!attErr && Array.isArray(attRows)) {
          persistedAttachmentDocIds = attRows.map((r: any) => String(r.document_id)).filter(Boolean);
        }
      }
    }

    const requestedDocIds: string[] =
      persistedAttachmentDocIds.length > 0
        ? persistedAttachmentDocIds
        : body.attachmentDocumentId
          ? [String(body.attachmentDocumentId)]
          : [];

    if (requestedDocIds.length > 0) {
      const { data: docRows, error: docErr } = await docLookupClient
        .from('documents')
        .select('id, client_id, name, financial_year, doc_type, storage_provider, storage_path, status')
        .in('id', requestedDocIds);

      if (docErr) {
        return jsonRes({ error: `Document validation error: ${docErr.message}` }, 500);
      }

      const foundDocs = Array.isArray(docRows) ? docRows : [];
      if (foundDocs.length !== requestedDocIds.length) {
        return jsonRes({ error: 'One or more attached documents could not be found.' }, 404);
      }

      for (const doc of foundDocs) {
        if (requestClientId && doc.client_id !== requestClientId) {
          return jsonRes({ error: 'Forbidden: attachment does not belong to the request client.' }, 403);
        }
        if (doc.storage_provider !== 'gdrive') {
          return jsonRes({ error: 'Only Google Drive PDF attachments are supported.' }, 400);
        }
        if (!doc.storage_path || String(doc.storage_path).startsWith('demo-placeholder')) {
          return jsonRes({ error: 'Demo-placeholder or missing files cannot be attached.' }, 400);
        }
        if (doc.status !== 'Approved') {
          return jsonRes({ error: `Forbidden: document "${doc.name}" must be Approved before sending.` }, 403);
        }
        docsToAttach.push({
          id: String(doc.id),
          name: String(doc.name),
          storage_path: String(doc.storage_path),
        });
      }
    }

    // Reject unvalidated raw attachmentFileId without a verified document record
    if (body.attachmentFileId && docsToAttach.length === 0) {
      return jsonRes(
        { error: 'attachmentDocumentId referencing an approved public.documents record is required for attachments.' },
        400
      );
    }

    const clientId = deps.getEnv('GMAIL_CLIENT_ID');
    const clientSecret = deps.getEnv('GMAIL_CLIENT_SECRET');
    const refreshToken = deps.getEnv('GMAIL_REFRESH_TOKEN');
    if (!clientId || !clientSecret || !refreshToken) {
      return jsonRes({ error: 'Missing Gmail OAuth credentials.' }, 503);
    }

    // Fetch approved PDF binaries from Google Drive before claiming/sending
    const fetchedAttachments: { name: string; bytes: Uint8Array }[] = [];
    if (docsToAttach.length > 0) {
      const gdRefresh = deps.getEnv('GOOGLE_DRIVE_REFRESH_TOKEN');
      if (!gdRefresh) {
        return jsonRes({ error: 'Missing Google Drive OAuth credentials for attachment retrieval.' }, 503);
      }
      const gdTokenRes = await deps.fetchFn('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: deps.getEnv('GOOGLE_DRIVE_CLIENT_ID') || '',
          client_secret: deps.getEnv('GOOGLE_DRIVE_CLIENT_SECRET') || '',
          refresh_token: gdRefresh,
          grant_type: 'refresh_token',
        }),
      });
      const gdToken = (await gdTokenRes.json().catch(() => null))?.access_token;
      if (!gdToken) {
        return jsonRes({ error: 'Failed to obtain Google Drive access token.' }, 502);
      }

      for (const doc of docsToAttach) {
        const fileRes = await deps.fetchFn(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.storage_path)}?alt=media`,
          { headers: { Authorization: `Bearer ${gdToken}` } }
        );
        if (!fileRes || !fileRes.ok) {
          return jsonRes({ error: `Failed to fetch approved PDF attachment "${doc.name}" from Google Drive.` }, 502);
        }
        const pdfBytes = new Uint8Array(await fileRes.arrayBuffer());
        if (pdfBytes.length === 0) {
          return jsonRes({ error: `Attached PDF "${doc.name}" is empty.` }, 502);
        }
        fetchedAttachments.push({ name: doc.name, bytes: pdfBytes });
      }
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
    if (!tokenRes.ok) return jsonRes({ error: 'Failed to refresh Gmail token.' }, 502);
    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) return jsonRes({ error: 'Missing Gmail access token.' }, 502);

    // Build MIME message
    const safeTo = sanitizeHeaderValue(String(draft.recipient_email));
    const safeSubject = sanitizeHeaderValue(String(draft.subject));
    let rawMime: string;
    if (fetchedAttachments.length > 0) {
      const boundary = `nexora_mime_${draft.id.replace(/[^a-zA-Z0-9]/g, '')}`;
      const parts: string[] = [
        `To: ${safeTo}`,
        `Subject: ${safeSubject}`,
        'MIME-Version: 1.0',
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        'Content-Type: text/plain; charset=utf-8',
        'Content-Transfer-Encoding: 8bit',
        '',
        String(draft.body),
      ];
      for (const att of fetchedAttachments) {
        const attName = att.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        parts.push(
          '',
          `--${boundary}`,
          `Content-Type: application/pdf; name="${attName}"`,
          'Content-Transfer-Encoding: base64',
          `Content-Disposition: attachment; filename="${attName}"`,
          '',
          encodeBytesBase64Folded(att.bytes)
        );
      }
      parts.push('', `--${boundary}--`, '');
      rawMime = parts.join('\r\n');
    } else {
      rawMime = [
        `To: ${safeTo}`,
        `Subject: ${safeSubject}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        '',
        String(draft.body),
      ].join('\r\n');
    }

    // Atomic sending claim using error_message sentinel so sent_at ONLY records confirmed successful delivery
    const claimMarker = `SENDING_CLAIM:${new Date().toISOString()}:${crypto.randomUUID()}`;
    const claimUpdate = supabase
      .from('email_drafts')
      .update({ error_message: claimMarker })
      .eq('id', draft.id);

    if (typeof claimUpdate?.eq === 'function') {
      const q2 = claimUpdate.eq('status', 'Approved');
      const q3 = typeof q2?.is === 'function' ? q2.is('sent_at', null) : null;
      const q4 = q3 && typeof q3.is === 'function' ? q3.is('error_message', null) : null;
      if (q4 && typeof q4.select === 'function') {
        const { data: claimed, error: claimErr } = await q4.select('id').maybeSingle();
        if (claimErr) {
          return jsonRes({ error: `Failed to claim draft for sending: ${claimErr.message}` }, 500);
        }
        if (!claimed) {
          return jsonRes({ error: 'Draft has already been claimed or sent.' }, 409);
        }
      }
    }

    let sendRes: Response;
    try {
      sendRes = await deps.fetchFn('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          raw: encodeBase64Url(rawMime),
          ...(resolvedProviderThreadId ? { threadId: resolvedProviderThreadId } : {}),
        }),
      });
    } catch (networkErr) {
      // Delivery outcome is uncertain — preserve blocking claim marker and leave sent_at NULL
      await supabase
        .from('email_drafts')
        .update({
          error_message: `UNCERTAIN_DELIVERY:${new Date().toISOString()}:${networkErr instanceof Error ? networkErr.message : 'network error'}`,
        })
        .eq('id', draft.id);
      return jsonRes(
        {
          error: 'Gmail send outcome is uncertain due to a network error. Check Gmail Sent folder before retrying.',
          uncertainDelivery: true,
        },
        502
      );
    }

    if (!sendRes.ok) {
      // Gmail explicitly rejected — record Failed status, leave sent_at NULL, do NOT update request to Replied/Closed
      await supabase
        .from('email_drafts')
        .update({
          status: 'Failed',
          sent_at: null,
          error_message: `Gmail send API returned HTTP ${sendRes.status}.`,
        })
        .eq('id', draft.id);
      return jsonRes({ error: 'Gmail send API failed.', gmailStatus: sendRes.status }, 502);
    }

    const sentMsg = await sendRes.json();
    const sentAt = new Date().toISOString();

    const { error: draftUpdateErr } = await supabase
      .from('email_drafts')
      .update({ status: 'Sent', sent_at: sentAt, provider_message_id: sentMsg.id, error_message: null })
      .eq('id', draft.id);

    if (draftUpdateErr) {
      // Gmail ALREADY succeeded — never advise blind resend!
      return jsonRes(
        {
          ok: true,
          messageId: sentMsg.id,
          sentAt,
          dbSyncPending: true,
          warning:
            'Email was sent via Gmail, but updating email_drafts failed. Do NOT resend automatically; reconcile the draft record.',
        },
        200
      );
    }

    if (draft.request_id) {
      const outcome = await evaluateAndApplyClosure({
        supabase,
        docLookupClient,
        draft,
        actorId: emp.id,
        sentAt,
        providerMessageId: String(sentMsg.id),
        sentAttachmentNames: fetchedAttachments.map((a) => a.name),
      });
      return jsonRes(
        {
          ok: true,
          messageId: sentMsg.id,
          sentAt,
          requestStatus: outcome.nextRequestStatus,
          closedAt: outcome.closedAt,
          cancelledReminders: outcome.cancelledReminders,
          attachmentsSent: fetchedAttachments.map((a) => a.name),
          threadId: resolvedProviderThreadId ?? null,
        },
        200
      );
    }

    return jsonRes(
      {
        ok: true,
        messageId: sentMsg.id,
        sentAt,
        attachmentsSent: fetchedAttachments.map((a) => a.name),
        threadId: resolvedProviderThreadId ?? null,
      },
      200
    );
  } catch (err) {
    return jsonRes({ error: err instanceof Error ? err.message : 'Unexpected error in send-gmail-reply' }, 500);
  }
}
