import { useState, useEffect, useCallback, useRef } from 'react';
import { EmailThread } from '../../types';
import { mockClients } from '../../data/mockData';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  Paperclip,
  Sparkles,
  CheckCircle2,
  PlusCircle,
  Send,
  RefreshCw,
  Reply,
  FolderPlus,
  AlertTriangle,
  Clock,
  MailPlus,
  Search,
} from 'lucide-react';

interface MailInboxScreenProps {
  emails: EmailThread[];
  role?: 'Employee' | 'Manager';
  currentUserName?: string;
  onCreateTaskFromEmail: (email: EmailThread) => void;
  onReviewSender?: (email: EmailThread) => void;
  onApproveReply: (emailId: string, replyText: string) => void;
}

const LIVE_EMAILS_CACHE_KEY = 'nexora_live_emails_cache';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');
}

type InboxEmailItem = EmailThread & {
  threadId?: string;
  clientId?: string;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
};

export function MailInboxScreen({
  emails: initialEmails,
  role = 'Manager',
  currentUserName = 'Priya Srinivasan',
  onCreateTaskFromEmail,
  onReviewSender,
  onApproveReply,
}: MailInboxScreenProps) {
  const [emails, setEmails] = useState<InboxEmailItem[]>(() => {
    try {
      const cached = sessionStorage.getItem(LIVE_EMAILS_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as EmailThread[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore cache read error
    }
    return initialEmails;
  });
  const [selectedId, setSelectedId] = useState<string>(() => emails[0]?.id ?? '');
  const [hasLoadedInitial, setHasLoadedInitial] = useState<boolean>(() => emails.length > 0);
  const [showSimModal, setShowSimModal] = useState(false);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskRequestType, setTaskRequestType] = useState('Tax Return');
  const [taskPriority, setTaskPriority] = useState('Medium');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [isCreatingTask, setIsCreatingTask] = useState(false);
  const [createTaskError, setCreateTaskError] = useState<string | null>(null);
  const [simSender, setSimSender] = useState('sophie@acmeglobal.test');
  const [simSubject, setSimSubject] = useState('');
  const [simBody, setSimBody] = useState('');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [isLiveSession, setIsLiveSession] = useState(false);
  const [currentEmployeeId, setCurrentEmployeeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const hasAutoFetchedRef = useRef(false);
  const classifiedIdsRef = useRef<Record<string, boolean>>({});

  const loadLiveEmails = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      setIsLiveSession(false);
      return;
    }
    setIsLiveSession(true);
    const { data: empRow } = await supabase
      .from('employees')
      .select('id')
      .eq('auth_user_id', sessionData.session.user.id)
      .maybeSingle();
    if (empRow?.id) setCurrentEmployeeId(empRow.id);

    const { data, error } = await supabase
      .from('email_messages')
      .select(
        'id, sender_email, subject, body, received_at, review_status, review_reason, email_threads(id, client_id, clients(id, name, company_name, client_type, assigned_employee_id, employees:assigned_employee_id(id, full_name)))'
      )
      .order('received_at', { ascending: false });

    if (error) {
      setSyncError(`Failed to load emails: ${error.message}`);
      setHasLoadedInitial(true);
      return;
    }

    const readStorageKey = empRow?.id ? `nexora_read_emails_${empRow.id}` : 'nexora_read_emails';
    let storedReadSet = new Set<string>();
    try {
      const rawRead = localStorage.getItem(readStorageKey);
      if (rawRead) storedReadSet = new Set(JSON.parse(rawRead));
    } catch {
      // ignore storage error
    }

    const realRows = (data ?? []).filter(
      (row: any) => !String(row.subject ?? '').trim().startsWith('[DEMO]')
    );
    const dismissedFromDb: Record<string, boolean> = {};
    realRows.forEach((row: any) => {
      if (row.review_status === 'Dismissed') {
        dismissedFromDb[row.id] = true;
      }
    });
    setIgnoredIds((prev) => ({ ...prev, ...dismissedFromDb }));

    const mapped: InboxEmailItem[] = realRows.map((row: any) => {
      const clientObj = row.email_threads?.clients;
      const empObj = clientObj?.employees;
      const clientDisplay = clientObj
        ? clientObj.client_type === 'Business' && clientObj.company_name
          ? `${clientObj.name} — ${clientObj.company_name}`
          : clientObj.name
        : 'Unidentified';
      return {
        id: row.id,
        threadId: row.email_threads?.id ?? undefined,
        clientId: clientObj?.id ?? undefined,
        client: clientDisplay,
        assignedEmployeeId: clientObj?.assigned_employee_id ?? undefined,
        assignedEmployeeName: empObj?.full_name ?? undefined,
        senderName: row.sender_email ?? 'Unknown Sender',
        senderEmail: row.sender_email ?? '',
        subject: decodeHtmlEntities(row.subject?.trim() || '(No subject)'),
        preview: decodeHtmlEntities(row.body ?? ''),
        body: decodeHtmlEntities(row.body ?? ''),
        receivedAt: row.received_at
          ? new Date(row.received_at).toLocaleString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })
          : 'Just now',
        attachments: [],
        unread: !storedReadSet.has(row.id),
        aiSummary: row.review_reason ? [`Needs Review: ${row.review_reason}`] : [],
      };
    });
    if (mapped.length > 0) {
      setEmails(mapped);
      try {
        sessionStorage.setItem(LIVE_EMAILS_CACHE_KEY, JSON.stringify(mapped));
      } catch {
        // ignore cache write error
      }
      setSelectedId((prev) => (mapped.some((m) => m.id === prev) ? prev : mapped[0].id));
    }
    setHasLoadedInitial(true);
  }, []);

  useEffect(() => {
    let active = true;
    const initInbox = async () => {
      await loadLiveEmails();
      if (!isSupabaseConfigured || !supabase || hasAutoFetchedRef.current) return;
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) return;
      hasAutoFetchedRef.current = true;
      const { error } = await supabase.functions.invoke('sync-gmail');
      if (!active) return;
      if (error) {
        let detail = error.message;
        try {
          const ctx = (error as { context?: Response }).context;
          if (ctx) {
            const body = await ctx.json();
            if (body?.error) detail = body.error;
          }
        } catch {
          // fallback to error.message
        }
        setSyncError(`Could not fetch new emails: ${detail}`);
      } else {
        setSyncError(null);
        await loadLiveEmails();
      }
    };
    void initInbox();

    const syncInterval = setInterval(async () => {
      if (!active || !isSupabaseConfigured || !supabase) return;
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData?.session) return;
      const { error } = await supabase.functions.invoke('sync-gmail');
      if (active && !error) {
        await loadLiveEmails();
      }
    }, 60000);

    const channel = supabase
      ? supabase
          .channel('mail-inbox-realtime')
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'email_messages' }, () => {
            if (active) void loadLiveEmails();
          })
          .subscribe()
      : null;

    return () => {
      active = false;
      clearInterval(syncInterval);
      if (channel && supabase) {
        void supabase.removeChannel(channel);
      }
    };
  }, [loadLiveEmails]);
  const [activeTab, setActiveTab] = useState<
    'All Emails' | 'Assigned to Me' | 'Unassigned' | 'Needs Review' | 'Ignored'
  >(role === 'Employee' ? 'Assigned to Me' : 'All Emails');
  const [ignoredIds, setIgnoredIds] = useState<Record<string, boolean>>({});
  const [reviewSentIds, setReviewSentIds] = useState<Record<string, boolean>>({});
  const [savedFiles, setSavedFiles] = useState<Record<string, boolean>>({});
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [draftReply, setDraftReply] = useState<string>('');
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});

  const filteredEmails = emails
    .filter((e) => {
      if (activeTab === 'Ignored') return Boolean(ignoredIds[e.id]);
      if (ignoredIds[e.id]) return false;
      if (activeTab === 'Needs Review') return Boolean(reviewSentIds[e.id]) || e.client === 'Unidentified';
      if (activeTab === 'Unassigned') return !e.linkedTaskKey && !e.assignedEmployeeId;
      if (activeTab === 'Assigned to Me') {
        return isLiveSession && currentEmployeeId
          ? e.assignedEmployeeId === currentEmployeeId
          : e.client === 'Ramesh Kumar';
      }
      return true;
    })
    .filter((e) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        e.client.toLowerCase().includes(q) ||
        e.senderEmail.toLowerCase().includes(q) ||
        e.subject.toLowerCase().includes(q) ||
        e.preview.toLowerCase().includes(q)
      );
    });

  const displayedEmails = sortOrder === 'oldest' ? [...filteredEmails].reverse() : filteredEmails;

  const selected =
    displayedEmails.find((e) => e.id === selectedId) ?? displayedEmails[0] ?? emails[0] ?? null;

  useEffect(() => {
    if (!selected) {
      setDraftReply('');
      return;
    }
    const clientLabel = selected.client && selected.client !== 'Unidentified' ? selected.client : 'Client';
    const ownerLabel = selected.assignedEmployeeName || 'Nexora Team';
    setDraftReply(
      `[Draft Reply – Template Generated]\n\nHi ${clientLabel},\n\nThank you for your email regarding "${selected.subject}". We are reviewing your request and will share an update shortly.\n\nBest regards,\n${ownerLabel}\nNexora Enterprise`
    );
  }, [selected?.id, selected?.client, selected?.subject, selected?.assignedEmployeeName]);

  useEffect(() => {
    const client = supabase;
    if (!isLiveSession || !isSupabaseConfigured || !client || !selected) return;
    if (selected.aiSummary.length > 0 || classifiedIdsRef.current[selected.id] || selected.subject.startsWith('[DEMO]')) return;
    classifiedIdsRef.current[selected.id] = true;
    let active = true;
    const runClassify = async () => {
      const { data, error } = await client.functions.invoke('classify-email', {
        body: { subject: selected.subject, body: selected.body },
      });
      if (!active || error || !data?.ok || !data?.result) return;
      const summaryLines = Array.isArray(data.result.summary) ? data.result.summary : [];
      const metaLine = `Classification: ${data.result.requestType ?? data.result.classification} (${Math.round((data.result.confidence ?? 0) * 100)}% confidence)`;
      const nextSummary = [...summaryLines, metaLine];
      setEmails((prev) =>
        prev.map((item) => (item.id === selected.id ? { ...item, aiSummary: nextSummary } : item))
      );
    };
    void runClassify();
    return () => {
      active = false;
    };
  }, [isLiveSession, selected]);

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-[calc(100vh-7.5rem)]">
      {/* Left Pane: Thread List */}
      <div className="w-full lg:w-[38%] bg-white rounded-[12px] border border-[#E2E8F0] flex flex-col overflow-hidden">
        {/* Tabs: All Emails, Assigned to Me, Unassigned, Needs Review, Ignored */}
        <div className="px-4 pt-3 pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              ['All Emails', 'Assigned to Me', 'Unassigned', 'Needs Review', 'Ignored'] as const
            ).map((tab) => {
              const count =
                tab === 'All Emails'
                  ? emails.filter((e) => !ignoredIds[e.id]).length
                  : tab === 'Assigned to Me'
                  ? emails.filter((e) => !ignoredIds[e.id] && e.client === 'Ramesh Kumar').length
                  : tab === 'Unassigned'
                  ? emails.filter((e) => !ignoredIds[e.id] && !e.linkedTaskKey && !e.assignedEmployeeId).length
                  : tab === 'Needs Review'
                  ? emails.filter((e) => !ignoredIds[e.id] && (reviewSentIds[e.id] || e.client === 'Unidentified')).length
                  : Object.values(ignoredIds).filter(Boolean).length;
              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    activeTab === tab
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tab}
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                      activeTab === tab ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            {!isLiveSession && (
              <button
                onClick={() => setShowSimModal(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700"
                title="Simulate incoming test email"
              >
                <MailPlus className="w-3 h-3" /> Simulate
              </button>
            )}
          </div>
        </div>
        {syncError && (
          <div className="px-4 py-1.5 border-b border-slate-100 bg-rose-50/70 text-[11px] font-medium text-rose-600">
            {syncError}
          </div>
        )}

        {/* Compact Search & Sort */}
        <div className="px-3 py-2 border-b border-[#E2E8F0] bg-[#F5F7FB]/50 flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search emails..."
              className="w-full pl-8 pr-2.5 py-1 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:border-[#2563EB]"
            />
          </div>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'newest' | 'oldest')}
            className="px-2 py-1 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
            aria-label="Sort emails"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </select>
        </div>

        {/* Email Rows */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {!hasLoadedInitial && filteredEmails.length === 0 ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="animate-pulse space-y-2 py-2">
                  <div className="h-3 w-1/3 bg-slate-200 rounded" />
                  <div className="h-3 w-2/3 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : filteredEmails.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {activeTab === 'Assigned to Me' ? 'No emails assigned to you.' : 'No emails found.'}
            </div>
          ) : (
            filteredEmails.map((email) => {
            const isSelected = selected?.id === email.id;
            const initials = email.client.slice(0, 2).toUpperCase();
            return (
              <button
                key={email.id}
                onClick={() => {
                  setSelectedId(email.id);
                  if (email.unread) {
                    setEmails((prev) =>
                      prev.map((item) => (item.id === email.id ? { ...item, unread: false } : item))
                    );
                    try {
                      const key = currentEmployeeId ? `nexora_read_emails_${currentEmployeeId}` : 'nexora_read_emails';
                      const raw = localStorage.getItem(key);
                      const set = new Set<string>(raw ? JSON.parse(raw) : []);
                      set.add(email.id);
                      localStorage.setItem(key, JSON.stringify(Array.from(set)));
                    } catch {
                      // ignore storage error
                    }
                  }
                  setShowReplyBox(false);
                }}
                className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors border-l-2 ${
                  isSelected
                    ? 'bg-[#EFF6FF] border-l-[#2563EB]'
                    : 'border-l-transparent hover:bg-slate-50/80'
                }`}
              >
                <div className="flex items-center gap-2 pt-1 shrink-0">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      email.unread ? 'bg-blue-600' : 'bg-transparent'
                    }`}
                  />
                  <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                    {initials}
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs text-slate-900 truncate">
                      {email.client}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">{email.receivedAt}</span>
                  </div>
                  <div className="text-xs font-medium text-slate-800 truncate mt-0.5">
                    {email.subject}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {email.preview}
                  </div>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {email.linkedTaskKey && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                        {email.linkedTaskKey}
                      </span>
                    )}
                    {ignoredIds[email.id] && (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        Ignored (Newsletter/Automated)
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            Showing {filteredEmails.length} of {emails.length} emails
          </span>
        </div>
      </div>

      {/* Right Pane: Email Detail + AI Summary */}
      <div className="w-full lg:w-[62%] bg-white rounded-[12px] border border-[#E2E8F0] flex flex-col overflow-hidden">
        {!selected ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
            Select an email to view its details.
          </div>
        ) : (
        <>
        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900">{selected.subject}</h2>
            {selected.linkedTaskKey && (
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700">
                Linked: {selected.linkedTaskKey}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center">
                {selected.client.slice(0, 2).toUpperCase()}
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900">{selected.senderName}</div>
                <div className="text-[11px] text-slate-500">&lt;{selected.senderEmail}&gt;</div>
                <div className="text-[11px] text-slate-600 mt-0.5">
                  Client: <span className="font-medium text-slate-800">{selected.client}</span>
                  {selected.assignedEmployeeName && (
                    <>
                      {' · '}Client Owner:{' '}
                      <span className="font-medium text-slate-800">{selected.assignedEmployeeName}</span>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="text-[11px] text-slate-400">{selected.receivedAt}</div>
          </div>

          <div className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
            {selected.body}
          </div>

          {/* UC8: Attachments + Save to Client Folder */}
          {selected.attachments.length > 0 && (
            <div className="space-y-2">
              {selected.attachments.map((att) => {
                const isSaved = savedFiles[att.name];
                return (
                  <div
                    key={att.name}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50/70 text-xs"
                  >
                    <div className="flex items-center gap-2 text-slate-700">
                      <Paperclip className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-medium">{att.name}</span>
                      <span className="text-slate-400">{att.size}</span>
                    </div>
                    <button
                      onClick={() => setSavedFiles((prev) => ({ ...prev, [att.name]: true }))}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium transition-colors ${
                        isSaved
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      {isSaved ? 'Saved to Client Folder ✓' : 'Save to Client Folder'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* AI Summary */}
          <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                <Sparkles className="w-4 h-4 text-blue-600" />
                AI Summary
              </div>
              {selected.aiSummary.length > 0 && (
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-white text-blue-700 border border-blue-100">
                  Powered by Nexora AI
                </span>
              )}
            </div>
            {selected.aiSummary.length > 0 ? (
              <ul className="list-disc list-inside text-xs text-slate-700 space-y-1">
                {selected.aiSummary.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-500">AI analysis not available.</p>
            )}
            <div className="pt-2 border-t border-blue-100 flex items-center justify-end text-[11px] text-slate-500">
              <span className="text-blue-700 font-medium cursor-pointer hover:underline">
                View original thread →
              </span>
            </div>
          </div>

          {/* Inline AI Draft Reply (UC2: Human Approval) */}
          {showReplyBox && (
            <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
                  AI Draft Reply (Requires Human Approval)
                </span>
                {sentIds[selected.id] && (
                  <span className="inline-flex items-center gap-1 text-xs text-emerald-700 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approved &amp; Sent
                  </span>
                )}
              </div>
              <textarea
                value={draftReply}
                onChange={(e) => setDraftReply(e.target.value)}
                rows={4}
                className="w-full text-xs text-slate-800 bg-white border border-slate-200 rounded-lg p-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex justify-end">
                <button
                  onClick={() => {
                    onApproveReply(selected.id, draftReply);
                    setSentIds((prev) => ({ ...prev, [selected.id]: true }));
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Send className="w-3.5 h-3.5" /> Approve &amp; Send Reply
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Action Bar (Strictly Use Cases: UC1, UC2, UC4, UC5) */}
        <div className="px-5 py-3 border-t border-slate-100 bg-white flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (!selected.linkedTaskKey && !selected.clientId) {
                  setReviewSentIds((prev) => ({ ...prev, [selected.id]: true }));
                  onReviewSender?.(selected);
                  return;
                }
                if (selected.linkedTaskKey) {
                  onCreateTaskFromEmail(selected);
                  return;
                }
                setTaskTitle(selected.subject);
                setTaskRequestType('Tax Return');
                setTaskPriority('Medium');
                setTaskDueDate('');
                setCreateTaskError(null);
                setShowCreateTaskModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <PlusCircle className="w-3.5 h-3.5" />{' '}
              {selected.linkedTaskKey
                ? `View Task (${selected.linkedTaskKey})`
                : !selected.clientId
                ? 'Review Sender'
                : 'Create Task'}
            </button>
            <button
              onClick={() => setShowReplyBox((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Reply className="w-3.5 h-3.5" /> Draft Reply
            </button>
            <button
              onClick={() => setReviewSentIds((prev) => ({ ...prev, [selected.id]: true }))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                reviewSentIds[selected.id]
                  ? 'border-amber-200 bg-amber-50 text-amber-700'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {reviewSentIds[selected.id] ? 'Sent to Needs Review ✓' : 'Send to Needs Review'}
            </button>
          </div>

          <button
            onClick={async () => {
              setIgnoredIds((prev) => ({ ...prev, [selected.id]: true }));
              if (isSupabaseConfigured && supabase) {
                await supabase
                  .from('email_messages')
                  .update({
                    review_status: 'Dismissed',
                    ignored_reason: 'Personal email - not a business request',
                  })
                  .eq('id', selected.id);
              }
            }}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Ignore (Automated)
          </button>
        </div>
        </>
        )}
      </div>

      {/* Create Jira Task Modal */}
      {showCreateTaskModal && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Create Jira Task</h3>
              <button
                onClick={() => !isCreatingTask && setShowCreateTaskModal(false)}
                className="text-xs text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Task Title</label>
                <input
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Client</label>
                  <input
                    value={selected.client}
                    disabled
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Assigned Employee</label>
                  <input
                    value={selected.assignedEmployeeName ?? 'Unassigned'}
                    disabled
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Request Type</label>
                  <select
                    value={taskRequestType}
                    onChange={(e) => setTaskRequestType(e.target.value)}
                    className="w-full px-2 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Tax Return">Tax Return</option>
                    <option value="GST Filing">GST Filing</option>
                    <option value="TDS">TDS</option>
                    <option value="Accounting">Accounting</option>
                    <option value="Audit">Audit</option>
                    <option value="General Inquiry">General Inquiry</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Priority</label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value)}
                    className="w-full px-2 py-2 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Due Date</label>
                  <input
                    type="date"
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full px-2 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              {createTaskError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {createTaskError}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                disabled={isCreatingTask}
                onClick={() => setShowCreateTaskModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                disabled={isCreatingTask || !taskTitle.trim()}
                onClick={async () => {
                  if (!isSupabaseConfigured || !supabase) {
                    setShowCreateTaskModal(false);
                    onCreateTaskFromEmail(selected);
                    return;
                  }
                  setIsCreatingTask(true);
                  setCreateTaskError(null);
                  const { data, error } = await supabase.functions.invoke('jira-sync', {
                    body: {
                      summary: taskTitle.trim(),
                      threadId: selected.threadId,
                      clientId: selected.clientId,
                      ownerId: selected.assignedEmployeeId,
                      requestType: taskRequestType,
                      priority: taskPriority,
                      dueDate: taskDueDate || undefined,
                    },
                  });
                  setIsCreatingTask(false);
                  if (error || !data?.ok || !data?.key) {
                    setCreateTaskError(error?.message || data?.error || 'Failed to create Jira task.');
                    return;
                  }
                  const updated = { ...selected, linkedTaskKey: data.key };
                  setEmails((prev) => prev.map((m) => (m.id === selected.id ? updated : m)));
                  setShowCreateTaskModal(false);
                  onCreateTaskFromEmail(updated);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {isCreatingTask ? 'Creating Jira Task...' : 'Confirm & Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Simulate Incoming Email Modal */}
      {showSimModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Simulate Incoming Email</h3>
            <input
              type="email"
              placeholder="Sender email (e.g. sophie@acmeglobal.test)"
              value={simSender}
              onChange={(e) => setSimSender(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2"
            />
            <input
              type="text"
              placeholder="Subject"
              value={simSubject}
              onChange={(e) => setSimSubject(e.target.value)}
              className="w-full border border-slate-200 rounded-lg px-3 py-2"
            />
            <textarea
              rows={4}
              placeholder="Email body..."
              value={simBody}
              onChange={(e) => setSimBody(e.target.value)}
              className="w-full border border-slate-200 rounded-lg p-3"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowSimModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200"
              >
                Cancel
              </button>
              <button
                disabled={!simSender.trim() || !simSubject.trim()}
                onClick={() => {
                  const matchedClient = mockClients.find(
                    (c) => c.email.toLowerCase() === simSender.trim().toLowerCase()
                  );
                  const newEmail: EmailThread = {
                    id: `sim-${Date.now()}`,
                    senderName: matchedClient ? matchedClient.contact : 'Unknown Sender',
                    senderEmail: simSender.trim(),
                    client: matchedClient ? matchedClient.name : 'Unidentified',
                    subject: simSubject.trim(),
                    preview: simBody.trim().slice(0, 80) || simSubject.trim(),
                    body: simBody.trim() || simSubject.trim(),
                    receivedAt: 'Just now',
                    unread: true,
                    attachments: [],
                    aiSummary: matchedClient
                      ? [`Matched client: ${matchedClient.name}`, `Assigned staff: ${matchedClient.assignedEmployee}`]
                      : ['Unknown sender — routed to Needs Review'],
                  };
                  setEmails((prev) => [newEmail, ...prev]);
                  setSelectedId(newEmail.id);
                  setActiveTab('All Emails');
                  setSimSubject('');
                  setSimBody('');
                  setShowSimModal(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white font-semibold"
              >
                Receive Email
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
