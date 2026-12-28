import { useState, useEffect } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  TaskItem,
  VALID_WORKFLOW_TRANSITIONS,
  WorkflowStatus,
  isDueDateOverdue,
} from '../types';
import { PriorityBadge } from './StatusBadge';
import {
  X,
  Mail,
  FileText,
  Clock,
  UserCheck,
  MessageSquare,
  Bell,
  CheckCircle2,
  AlertTriangle,
  Send,
} from 'lucide-react';

interface TaskDetailDrawerProps {
  task: TaskItem | null;
  onClose: () => void;
  onReassign: (taskId: string, newOwner: string) => void;
  onTransitionStatus: (taskId: string, nextStatus: WorkflowStatus) => void;
  onNotify: (message: string) => void;
}

const employees = ['Priya Srinivasan', 'Arun Kumar', 'Divya Nair', 'Naveen Reddy', 'Unassigned'];

function mapToWorkflowStatus(status: TaskItem['status']): WorkflowStatus {
  if (status === 'New' || status === 'Assigned') return 'To Do';
  if (status === 'Waiting on Client') return 'Waiting for Client';
  if (status === 'Needs Review' || status === 'Replied') return 'Internal Review';
  if (status === 'Closed') return 'Completed';
  return 'In Progress';
}

interface LiveDocOption {
  id: string;
  clientId: string;
  fileName: string;
  year: string;
  docType: string;
  storageProvider: string;
  storagePath: string;
  status: string;
  isDemo: boolean;
  isEligibleAttachment: boolean;
  linkedToRequest: boolean;
}

function buildReplyTemplate(params: {
  clientName: string;
  subject: string;
  ownerName: string;
  draftType: 'document_reply' | 'clarification' | 'missing_document' | 'status_update';
  selectedDoc: LiveDocOption | null;
}): string {
  const { clientName, subject, ownerName, draftType, selectedDoc } = params;
  if (selectedDoc && selectedDoc.isEligibleAttachment) {
    const yearLabel = selectedDoc.year ? ` for FY ${selectedDoc.year}` : '';
    return `Hi ${clientName},\n\nPlease find attached your approved ${selectedDoc.docType} document (${selectedDoc.fileName})${yearLabel} regarding "${subject}".\n\nPlease let us know if you need any further assistance.\n\nBest regards,\n${ownerName}\nNexora Enterprise`;
  }
  if (draftType === 'missing_document') {
    return `Hi ${clientName},\n\nRegarding "${subject}", the requested document is currently missing from our records. Could you please upload or share a copy so we can proceed?\n\nBest regards,\n${ownerName}\nNexora Enterprise`;
  }
  if (draftType === 'status_update') {
    return `Hi ${clientName},\n\nHere is a status update regarding your request "${subject}". We are actively working on it and will follow up shortly.\n\nBest regards,\n${ownerName}\nNexora Enterprise`;
  }
  return `Hi ${clientName},\n\nThank you for your email regarding "${subject}". Please confirm the exact document type and financial year required so we can share the correct verified file.\n\nBest regards,\n${ownerName}\nNexora Enterprise`;
}

export function TaskDetailDrawer({
  task,
  onClose,
  onReassign,
  onTransitionStatus,
  onNotify,
}: TaskDetailDrawerProps) {
  const [commentInput, setCommentInput] = useState('');
  const [comments, setComments] = useState<{ author: string; text: string; time: string }[]>([]);
  const [timeline, setTimeline] = useState<{ event: string; time: string }[]>([]);
  const [originalEmail, setOriginalEmail] = useState<{ sender: string; subject: string; body: string; receivedAt: string } | null>(null);
  const [fallbackRecipient, setFallbackRecipient] = useState('');
  const [linkedDocs, setLinkedDocs] = useState<LiveDocOption[]>([]);
  const [draftReplyOpen, setDraftReplyOpen] = useState(false);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftType, setDraftType] = useState<'document_reply' | 'clarification' | 'missing_document' | 'status_update'>('clarification');
  const [draftRecipient, setDraftRecipient] = useState('');
  const [draftSubject, setDraftSubject] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftStatus, setDraftStatus] = useState<'Draft' | 'Approved' | 'Sent' | 'Failed'>('Draft');
  const [approvedBy, setApprovedBy] = useState<string | null>(null);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [draftDirty, setDraftDirty] = useState(false);
  const [bodyManuallyEdited, setBodyManuallyEdited] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [approvingDraft, setApprovingDraft] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);
  const [resolvedRequestId, setResolvedRequestId] = useState<string | null>(null);
  const [resolvedThreadId, setResolvedThreadId] = useState<string | null>(null);
  const [resolvedClientId, setResolvedClientId] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!task || !isSupabaseConfigured || !client) return;
    let active = true;
    const loadDetails = async () => {
      // Reset draft state when switching tasks
      setDraftId(null);
      setDraftStatus('Draft');
      setApprovedBy(null);
      setApprovedAt(null);
      setDraftDirty(false);
      setBodyManuallyEdited(false);
      setDraftError(null);
      setDraftNotice(null);
      setSelectedDocId('');

      const { data: reqByCode } = await client
        .from('requests')
        .select('id, thread_id, client_id, status')
        .eq('request_code', task.jiraKey)
        .maybeSingle();
      const reqRow = reqByCode ?? (
        await client
          .from('requests')
          .select('id, thread_id, client_id, status')
          .eq('id', task.id)
          .maybeSingle()
      ).data;
      if (!active) return;

      const requestUuid = reqRow?.id ?? null;
      const threadUuid = reqRow?.thread_id ?? null;
      const clientUuid = reqRow?.client_id ?? null;
      setResolvedRequestId(requestUuid);
      setResolvedThreadId(threadUuid);
      setResolvedClientId(clientUuid);

      // Fetch real original inbound message strictly from email_messages
      let inboundEmail: { sender: string; subject: string; body: string; receivedAt: string } | null = null;
      if (threadUuid) {
        const { data: msgRows } = await client
          .from('email_messages')
          .select('sender_email, subject, body, received_at')
          .eq('thread_id', threadUuid)
          .order('received_at', { ascending: true })
          .limit(1);
        if (msgRows && msgRows[0]) {
          inboundEmail = {
            sender: msgRows[0].sender_email ?? '',
            subject: msgRows[0].subject ?? '(No Subject)',
            body: msgRows[0].body ?? '',
            receivedAt: msgRows[0].received_at ? new Date(msgRows[0].received_at).toLocaleString() : '',
          };
        }
      }
      if (!active) return;
      setOriginalEmail(inboundEmail);

      // Fetch client_emails strictly as a recipient fallback, never as original email content
      if (!inboundEmail?.sender && clientUuid) {
        const { data: ceRows } = await client
          .from('client_emails')
          .select('email')
          .eq('client_id', clientUuid)
          .limit(1);
        if (active) setFallbackRecipient(ceRows?.[0]?.email ?? '');
      } else {
        setFallbackRecipient('');
      }

      // Fetch request-linked documents and client documents using confirmed public.documents columns
      const linkedIds = new Set<string>();
      if (requestUuid) {
        const { data: reqDocs } = await client
          .from('request_documents')
          .select('document_id')
          .eq('request_id', requestUuid);
        (reqDocs ?? []).forEach((rd: any) => {
          if (rd.document_id) linkedIds.add(String(rd.document_id));
        });
      }

      let docRows: any[] = [];
      if (clientUuid) {
        const { data: cDocs } = await client
          .from('documents')
          .select('id, client_id, name, financial_year, doc_type, storage_provider, storage_path, status')
          .eq('client_id', clientUuid)
          .order('created_at', { ascending: false });
        docRows = cDocs ?? [];
      } else if (linkedIds.size > 0) {
        const { data: rDocs } = await client
          .from('documents')
          .select('id, client_id, name, financial_year, doc_type, storage_provider, storage_path, status')
          .in('id', Array.from(linkedIds));
        docRows = rDocs ?? [];
      }

      if (active) {
        setLinkedDocs(
          docRows.map((d: any) => {
            const storagePath = String(d.storage_path ?? '');
            const isDemo = !storagePath || storagePath.startsWith('demo-placeholder');
            const isSameClient = !clientUuid || d.client_id === clientUuid;
            return {
              id: String(d.id),
              clientId: String(d.client_id ?? ''),
              fileName: String(d.name ?? 'Unnamed Document'),
              year: String(d.financial_year ?? ''),
              docType: String(d.doc_type ?? 'General'),
              storageProvider: String(d.storage_provider ?? ''),
              storagePath,
              status: String(d.status ?? 'Found'),
              isDemo,
              linkedToRequest: linkedIds.has(String(d.id)),
              isEligibleAttachment:
                !isDemo &&
                isSameClient &&
                d.storage_provider === 'gdrive' &&
                d.status === 'Approved',
            };
          })
        );
      }

      // Restore latest saved draft for this request from public.email_drafts
      if (requestUuid) {
        const { data: savedDraft } = await client
          .from('email_drafts')
          .select('id, draft_type, recipient_email, subject, body, status, approved_by, approved_at')
          .eq('request_id', requestUuid)
          .neq('status', 'Sent')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (active && savedDraft) {
          setDraftId(savedDraft.id);
          setDraftType((savedDraft.draft_type as any) || 'clarification');
          setDraftRecipient(savedDraft.recipient_email ?? '');
          setDraftSubject(savedDraft.subject ?? '');
          setDraftBody(savedDraft.body ?? '');
          setDraftStatus((savedDraft.status as any) || 'Draft');
          setApprovedBy(savedDraft.approved_by ?? null);
          setApprovedAt(savedDraft.approved_at ?? null);
          setDraftDirty(false);
          setBodyManuallyEdited(true);

          // Load draft-specific attachment if email_draft_attachments exists
          const { data: attRows, error: attErr } = await client
            .from('email_draft_attachments')
            .select('document_id')
            .eq('draft_id', savedDraft.id)
            .limit(1);
          if (active && !attErr && attRows && attRows[0]?.document_id) {
            setSelectedDocId(String(attRows[0].document_id));
          }
        }
      }
    };
    void loadDetails();
    return () => {
      active = false;
    };
  }, [task?.id, task?.jiraKey]);

  const selectedDoc = linkedDocs.find((d) => d.id === selectedDocId) ?? null;

  const invalidateApprovalOnEdit = async () => {
    setDraftError(null);
    setDraftDirty(true);
    if (draftStatus === 'Approved' || approvedBy || approvedAt) {
      setDraftStatus('Draft');
      setApprovedBy(null);
      setApprovedAt(null);
      setDraftNotice('Content or attachment changed — previous approval was invalidated. Please save and re-approve.');
      if (draftId && supabase && isSupabaseConfigured) {
        await supabase
          .from('email_drafts')
          .update({ status: 'Draft', approved_by: null, approved_at: null })
          .eq('id', draftId)
          .neq('status', 'Sent');
      }
    }
  };

  const persistDraftRecord = async (): Promise<string | null> => {
    if (!supabase || !isSupabaseConfigured) {
      setDraftError('Supabase is not configured.');
      return null;
    }
    if (!resolvedRequestId || !resolvedThreadId) {
      setDraftError('Request UUID or thread ID could not be resolved from Supabase. Cannot save draft.');
      return null;
    }
    if (!draftRecipient.trim() || !draftSubject.trim() || !draftBody.trim()) {
      setDraftError('Recipient, subject, and message body are required.');
      return null;
    }
    if (selectedDocId) {
      const doc = linkedDocs.find((d) => d.id === selectedDocId);
      if (!doc || !doc.isEligibleAttachment || (resolvedClientId && doc.clientId !== resolvedClientId)) {
        setDraftError('Selected document must be an Approved Google Drive PDF belonging to this client.');
        return null;
      }
    }

    setSavingDraft(true);
    setDraftError(null);
    setDraftNotice(null);

    const editPayload = {
      draft_type: draftType,
      recipient_email: draftRecipient.trim(),
      subject: draftSubject.trim(),
      body: draftBody,
    };

    const result = draftId
      ? await supabase
          .from('email_drafts')
          .update(editPayload)
          .eq('id', draftId)
          .neq('status', 'Sent')
          .select('id, status, approved_by, approved_at')
          .single()
      : await supabase
          .from('email_drafts')
          .insert({
            request_id: resolvedRequestId,
            thread_id: resolvedThreadId,
            ...editPayload,
            status: 'Draft' as const,
            approved_by: null,
            approved_at: null,
          })
          .select('id, status, approved_by, approved_at')
          .single();

    if (result.error || !result.data?.id) {
      setSavingDraft(false);
      setDraftError(`Failed to save draft in email_drafts: ${result.error?.message || 'Unknown error'}`);
      return null;
    }

    const savedId = String(result.data.id);
    setDraftId(savedId);
    setDraftStatus('Draft');
    setApprovedBy(null);
    setApprovedAt(null);
    setDraftDirty(false);

    // Persist draft-specific attachment mapping in email_draft_attachments (created by migration 013)
    if (selectedDocId) {
      const { error: delErr } = await supabase
        .from('email_draft_attachments')
        .delete()
        .eq('draft_id', savedId);
      if (delErr?.code === 'PGRST205') {
        setDraftNotice(
          'Draft saved in email_drafts. Apply migration 013_email_draft_attachments.sql to persist draft-specific PDF attachments.'
        );
      } else {
        const { error: attErr } = await supabase
          .from('email_draft_attachments')
          .insert({ draft_id: savedId, document_id: selectedDocId });
        if (attErr) {
          setSavingDraft(false);
          setDraftError(`Draft saved, but attachment mapping failed: ${attErr.message}`);
          return null;
        }
        setDraftNotice('Draft and selected PDF attachment saved.');
      }
    } else {
      const { error: delErr } = await supabase
        .from('email_draft_attachments')
        .delete()
        .eq('draft_id', savedId);
      if (!delErr) {
        setDraftNotice('Draft saved in email_drafts.');
      } else if (delErr.code !== 'PGRST205') {
        setDraftNotice(`Draft saved (attachment cleanup warning: ${delErr.message}).`);
      } else {
        setDraftNotice('Draft saved in email_drafts.');
      }
    }

    setSavingDraft(false);
    return savedId;
  };

  const handleApproveDraft = async () => {
    if (!supabase || !isSupabaseConfigured) return;
    setApprovingDraft(true);
    setDraftError(null);
    setDraftNotice(null);

    const activeDraftId = !draftId || draftDirty ? await persistDraftRecord() : draftId;
    if (!activeDraftId) {
      setApprovingDraft(false);
      return;
    }

    // Prefer secure DB RPC (server timestamp + auth.uid() employee resolution)
    const rpcRes = await supabase.rpc('approve_email_draft', { p_draft_id: activeDraftId });
    if (!rpcRes.error && rpcRes.data) {
      setDraftStatus('Approved');
      setApprovedBy(rpcRes.data.approved_by ?? null);
      setApprovedAt(rpcRes.data.approved_at ?? null);
      setDraftDirty(false);
      setDraftNotice('Draft approved via secure backend RPC. Ready to send.');
      setApprovingDraft(false);
      return;
    }

    // Explicit fallback only if RPC function from migration 013 is not yet applied
    if (rpcRes.error?.code === 'PGRST202' || rpcRes.error?.message?.includes('approve_email_draft')) {
      const { data: sessionData } = await supabase.auth.getSession();
      const authUserId = sessionData?.session?.user?.id;
      const { data: empRow } = authUserId
        ? await supabase
            .from('employees')
            .select('id, status, role')
            .eq('auth_user_id', authUserId)
            .maybeSingle()
        : { data: null };
      if (!empRow?.id || empRow.status !== 'Active') {
        setApprovingDraft(false);
        setDraftError('Active authenticated employee record not found.');
        return;
      }
      const approvalTs = new Date().toISOString();
      const { data: updated, error: updErr } = await supabase
        .from('email_drafts')
        .update({ status: 'Approved', approved_by: empRow.id, approved_at: approvalTs })
        .eq('id', activeDraftId)
        .neq('status', 'Sent')
        .select('status, approved_by, approved_at')
        .single();
      if (updErr || !updated) {
        setApprovingDraft(false);
        setDraftError(`Approval failed: ${updErr?.message || 'Unknown error'}`);
        return;
      }
      setDraftStatus('Approved');
      setApprovedBy(updated.approved_by);
      setApprovedAt(updated.approved_at);
      setDraftDirty(false);
      setDraftNotice(
        'Draft approved. Apply migration 013_email_draft_attachments.sql to enable server-enforced approval RPC & triggers.'
      );
      setApprovingDraft(false);
      return;
    }

    setApprovingDraft(false);
    setDraftError(`Approval failed: ${rpcRes.error?.message || 'Unknown error'}`);
  };

  const handleSendDraftReply = async () => {
    if (!supabase || !isSupabaseConfigured || !task) return;
    if (!draftId || draftStatus !== 'Approved' || !approvedBy || !approvedAt || draftDirty) {
      setDraftError('Save and approve the current draft before sending.');
      return;
    }
    setSendingReply(true);
    setDraftError(null);
    const { data, error } = await supabase.functions.invoke('send-gmail-reply', {
      body: {
        draftId,
        ...(selectedDocId ? { attachmentDocumentId: selectedDocId } : {}),
      },
    });
    setSendingReply(false);
    if (error) {
      let detail = error.message;
      const ctx = (error as any)?.context;
      if (ctx && typeof ctx.json === 'function') {
        const body = await ctx.json().catch(() => null);
        if (body?.error) {
          detail = `${ctx.status ? `HTTP ${ctx.status}: ` : ''}${body.error}`;
        } else if (ctx.status) {
          detail = `HTTP ${ctx.status}: ${error.message}`;
        }
      }
      setDraftError(`Failed to send reply: ${detail}`);
      onNotify(`Failed to send reply: ${detail}`);
      return;
    }
    if (data?.dbSyncPending) {
      setDraftStatus('Sent');
      setDraftNotice(data.warning || 'Sent via Gmail; DB reconciliation pending. Do not resend.');
      onNotify(`Reply sent via Gmail (${data.messageId}); DB sync warning recorded.`);
      return;
    }
    setDraftStatus('Sent');
    setDraftReplyOpen(false);
    onNotify(`Reply sent for ${task.jiraKey}${data?.messageId ? ` (${data.messageId})` : ''}`);
  };

  if (!task) return null;

  const workflowStatus = mapToWorkflowStatus(task.status);
  const overdue = task.overdue || isDueDateOverdue(task.dueDate, workflowStatus);
  const allowedNext = VALID_WORKFLOW_TRANSITIONS[workflowStatus];

  const handleAddComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    setComments((prev) => [
      ...prev,
      { author: 'You', text: commentInput.trim(), time: 'Just now' },
    ]);
    setTimeline((prev) => [
      { event: `Internal comment added`, time: 'Just now' },
      ...prev,
    ]);
    setCommentInput('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-2xs flex justify-end">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
                {task.jiraKey}
              </span>
              <span className="text-xs font-medium text-slate-500">
                Linked Request: REQ-{task.id.padStart(4, '0')}
              </span>
              {overdue && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-red-50 text-red-700">
                  Overdue
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-slate-900 mt-1.5">{task.subject}</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Key Metadata */}
          <div className="grid grid-cols-2 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200/70 text-xs">
            <div>
              <div className="text-slate-500 mb-1">Client</div>
              <div className="font-semibold text-slate-900">{task.client}</div>
            </div>
            <div>
              <div className="text-slate-500 mb-1">Priority</div>
              <PriorityBadge priority={task.priority} />
            </div>
            <div>
              <div className="text-slate-500 mb-1">Due Date</div>
              <div className="font-medium text-slate-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                {task.dueDate}
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1">Assigned Employee</div>
              <select
                value={task.owner}
                onChange={(e) => {
                  onReassign(task.id, e.target.value);
                  setTimeline((prev) => [
                    { event: `Reassigned to ${e.target.value}`, time: 'Just now' },
                    ...prev,
                  ]);
                  onNotify(`Task ${task.jiraKey} assigned to ${e.target.value}`);
                }}
                className="w-full bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs font-medium text-slate-800"
              >
                {employees.map((emp) => (
                  <option key={emp} value={emp}>
                    {emp}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Workflow Transitions */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              Workflow Stage: <span className="text-blue-600">{workflowStatus}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {allowedNext.map((next) => (
                <button
                  key={next}
                  onClick={() => {
                    onTransitionStatus(task.id, next);
                    setTimeline((prev) => [
                      { event: `Status changed to ${next}`, time: 'Just now' },
                      ...prev,
                    ]);
                    onNotify(`${task.jiraKey} moved to ${next}`);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 hover:border-blue-300 hover:bg-blue-50 text-xs font-medium text-slate-700 transition-colors"
                >
                  Move to {next}
                </button>
              ))}
            </div>
          </div>

          {/* Original Linked Email & Description */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-blue-600" /> Original Linked Email
            </div>
            {originalEmail ? (
              <div className="p-3.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="truncate">
                    <strong className="text-slate-800">From:</strong> {originalEmail.sender}
                  </span>
                  <span className="shrink-0">{originalEmail.receivedAt}</span>
                </div>
                <div className="font-semibold text-slate-900">{originalEmail.subject}</div>
                <div className="whitespace-pre-line text-slate-600 leading-relaxed">
                  {originalEmail.body || '(Empty message body)'}
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500">
                No original inbound email found for this request thread.
              </div>
            )}
          </div>

          {/* Accounting Business Actions */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              onClick={() => {
                setTimeline((prev) => [
                  { event: 'Missing document reminder sent to client', time: 'Just now' },
                  ...prev,
                ]);
                onNotify(`Missing document request sent for ${task.client}`);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Request Docs
            </button>
            <button
              onClick={() => {
                setTimeline((prev) => [
                  { event: 'Deadline reminder triggered', time: 'Just now' },
                  ...prev,
                ]);
                onNotify(`Deadline reminder sent to ${task.owner}`);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <Bell className="w-3.5 h-3.5 text-blue-600" /> Send Reminder
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftError(null);
                setDraftNotice(null);
                if (!draftId) {
                  const defaultRecipient = originalEmail?.sender || fallbackRecipient;
                  const defaultSubject = originalEmail?.subject
                    ? `Re: ${originalEmail.subject}`
                    : `Re: ${task.subject}`;
                  const approvedDocs = linkedDocs.filter((d) => d.isEligibleAttachment);
                  const initialDoc = approvedDocs.find((d) => d.id === selectedDocId) ?? null;
                  const nextType = initialDoc ? 'document_reply' : 'clarification';
                  setDraftRecipient(defaultRecipient);
                  setDraftSubject(defaultSubject);
                  setDraftType(nextType);
                  setBodyManuallyEdited(false);
                  setDraftBody(
                    buildReplyTemplate({
                      clientName: task.client,
                      subject: originalEmail?.subject || task.subject,
                      ownerName: task.owner,
                      draftType: nextType,
                      selectedDoc: initialDoc,
                    })
                  );
                }
                setDraftReplyOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700"
            >
              <Mail className="w-3.5 h-3.5" /> Draft Reply
            </button>
            <button
              onClick={() => {
                onTransitionStatus(task.id, 'Completed');
                setTimeline((prev) => [
                  { event: 'Manager approved & completed task', time: 'Just now' },
                  ...prev,
                ]);
                onNotify(`Manager approved ${task.jiraKey}`);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Manager Approve
            </button>
          </div>

          {/* Related Documents */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-blue-600" /> Related Documents
            </div>
            {linkedDocs.filter((d) => !d.isDemo).length === 0 ? (
              <div className="p-3 rounded-xl border border-slate-200 text-xs text-slate-500">
                No verified Google Drive documents found for this client/request.
              </div>
            ) : (
              linkedDocs
                .filter((d) => !d.isDemo)
                .map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl border border-slate-200 text-xs text-slate-700 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800">{d.fileName}</div>
                      <div className="text-[11px] text-slate-400">
                        {d.docType} · FY {d.year || '—'}{d.linkedToRequest ? ' · Linked' : ''}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded font-medium ${
                        d.status === 'Approved'
                          ? 'text-emerald-700 bg-emerald-50'
                          : 'text-amber-700 bg-amber-50'
                      }`}
                    >
                      {d.status}
                    </span>
                  </div>
                ))
            )}
          </div>

          {/* Internal Comments */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-blue-600" /> Internal Comments
            </div>
            <div className="space-y-2">
              {comments.map((c, i) => (
                <div key={i} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div className="flex justify-between text-[11px] text-slate-500 mb-1">
                    <span className="font-semibold text-slate-800">{c.author}</span>
                    <span>{c.time}</span>
                  </div>
                  <div className="text-slate-700">{c.text}</div>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddComment} className="flex gap-2">
              <input
                type="text"
                value={commentInput}
                onChange={(e) => setCommentInput(e.target.value)}
                placeholder="Add internal note..."
                className="flex-1 text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 inline-flex items-center gap-1"
              >
                <Send className="w-3 h-3" /> Post
              </button>
            </form>
          </div>

          {/* Activity Timeline & Status History */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-blue-600" /> Activity Timeline &amp; Audit History
            </div>
            <div className="space-y-2 border-l-2 border-slate-200 pl-3 ml-1">
              {timeline.map((item, idx) => (
                <div key={idx} className="text-xs">
                  <div className="font-medium text-slate-800">{item.event}</div>
                  <div className="text-[11px] text-slate-400">{item.time}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {draftReplyOpen && (
        <div className="fixed inset-0 z-[60] bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Draft Reply — {task.jiraKey}</h3>
                <p className="text-[11px] text-slate-500">
                  Status: <strong className={draftStatus === 'Approved' ? 'text-emerald-700' : 'text-slate-700'}>{draftStatus}</strong>
                  {draftId ? ` · Draft ID: ${draftId.slice(0, 8)}...` : ' · Unsaved'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDraftReplyOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Draft Type</label>
                <select
                  value={draftType}
                  onChange={(e) => {
                    setDraftType(e.target.value as any);
                    void invalidateApprovalOnEdit();
                  }}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  <option value="clarification">Clarification Request</option>
                  <option value="document_reply">Document Reply</option>
                  <option value="missing_document">Missing Document Request</option>
                  <option value="status_update">Status Update</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Recipient</label>
                <input
                  type="email"
                  value={draftRecipient}
                  onChange={(e) => {
                    setDraftRecipient(e.target.value);
                    void invalidateApprovalOnEdit();
                  }}
                  placeholder="client@example.com"
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Subject</label>
                <input
                  type="text"
                  value={draftSubject}
                  onChange={(e) => {
                    setDraftSubject(e.target.value);
                    void invalidateApprovalOnEdit();
                  }}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Message Body</label>
                <textarea
                  rows={5}
                  value={draftBody}
                  onChange={(e) => {
                    setDraftBody(e.target.value);
                    setBodyManuallyEdited(true);
                    void invalidateApprovalOnEdit();
                  }}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">PDF Attachment (Approved Google Drive PDFs only)</label>
                {linkedDocs.filter((d) => !d.isDemo).length === 0 ? (
                  <div className="p-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-800">
                    Document Missing — no verified Google Drive PDF found for this client.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <select
                      value={selectedDocId}
                      onChange={(e) => {
                        const nextDocId = e.target.value;
                        setSelectedDocId(nextDocId);
                        const nextDoc = linkedDocs.find((d) => d.id === nextDocId) ?? null;
                        const nextType: 'document_reply' | 'clarification' | 'missing_document' | 'status_update' =
                          nextDoc && nextDoc.isEligibleAttachment
                            ? 'document_reply'
                            : draftType === 'document_reply'
                              ? 'missing_document'
                              : draftType;
                        setDraftType(nextType);
                        const shouldReplaceBody =
                          !bodyManuallyEdited ||
                          !draftBody.trim() ||
                          window.confirm(
                            'Attachment selection changed. Replace your edited message body with the matching template?'
                          );
                        if (shouldReplaceBody) {
                          setDraftBody(
                            buildReplyTemplate({
                              clientName: task.client,
                              subject: originalEmail?.subject || task.subject,
                              ownerName: task.owner,
                              draftType: nextType,
                              selectedDoc: nextDoc,
                            })
                          );
                          setBodyManuallyEdited(false);
                        }
                        void invalidateApprovalOnEdit();
                      }}
                      className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                    >
                      <option value="">No attachment</option>
                      {linkedDocs
                        .filter((d) => !d.isDemo)
                        .map((d) => (
                          <option key={d.id} value={d.id} disabled={!d.isEligibleAttachment}>
                            {d.fileName} ({d.docType} · FY {d.year || '—'} · {d.status}
                            {!d.isEligibleAttachment ? ' — requires Approved status' : ''})
                          </option>
                        ))}
                    </select>
                    {selectedDoc && !selectedDoc.isEligibleAttachment && (
                      <div className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700">
                        Only Approved Google Drive PDFs belonging to this client can be attached.
                      </div>
                    )}
                    {!selectedDoc && linkedDocs.some((d) => !d.isDemo && !d.isEligibleAttachment) && (
                      <div className="text-[11px] text-amber-700">
                        Unapproved documents are disabled until approved in the Documents screen.
                      </div>
                    )}
                  </div>
                )}
              </div>
              {approvedAt && draftStatus === 'Approved' && !draftDirty && (
                <div className="p-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px]">
                  Approved at {new Date(approvedAt).toLocaleString()} (by employee {approvedBy?.slice(0, 8)}...).
                </div>
              )}
              {draftError && (
                <div className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-700 text-[11px]">
                  {draftError}
                </div>
              )}
              {draftNotice && (
                <div className="p-2 rounded-lg border border-blue-200 bg-blue-50 text-blue-800 text-[11px]">
                  {draftNotice}
                </div>
              )}
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDraftReplyOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingDraft || approvingDraft || sendingReply || !resolvedRequestId || !resolvedThreadId}
                onClick={() => void persistDraftRecord()}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40"
              >
                {savingDraft ? 'Saving...' : 'Save Draft'}
              </button>
              <button
                type="button"
                disabled={savingDraft || approvingDraft || sendingReply || draftStatus === 'Sent' || !draftRecipient.trim() || !draftBody.trim()}
                onClick={() => void handleApproveDraft()}
                className="px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 disabled:opacity-40"
              >
                {approvingDraft ? 'Approving...' : 'Approve Draft'}
              </button>
              <button
                type="button"
                disabled={
                  !draftId ||
                  draftStatus !== 'Approved' ||
                  !approvedBy ||
                  !approvedAt ||
                  draftDirty ||
                  sendingReply ||
                  savingDraft ||
                  approvingDraft
                }
                onClick={() => void handleSendDraftReply()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" /> {sendingReply ? 'Sending...' : 'Send Reply'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
