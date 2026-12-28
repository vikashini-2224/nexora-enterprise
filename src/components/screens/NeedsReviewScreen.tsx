import { useState, useEffect } from 'react';
import { NeedsReviewItem, Priority, ReviewStatus, TaskItem } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Link2,
  Mail,
  MessageSquarePlus,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';

interface NeedsReviewScreenProps {
  items: NeedsReviewItem[];
  tasks: TaskItem[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onApproveCreateTask: (
    reviewId: string,
    payload: {
      client: string;
      category: string;
      priority: Priority;
      subject: string;
      owner: string;
      dueDate: string;
    }
  ) => void;
  onLinkExistingTask: (reviewId: string, taskId: string) => void;
  onDismiss: (reviewId: string, reason: string) => void;
  onNotify: (msg: string) => void;
}

const CATEGORIES = [
  'New Client Request',
  'Tax Return Request',
  'Document Request',
  'Follow-up',
  'General Question',
];

const REASON_TABS = [
  'All',
  'Unknown Client',
  'Multiple Client Matches',
  'Low AI Confidence',
  'Unclear Request',
  'Ambiguous Document',
];

const TODAY_ISO = '2026-12-27';

export function NeedsReviewScreen({
  items,
  tasks,
  isLoading = false,
  error = null,
  onRetry,
  onApproveCreateTask,
  onLinkExistingTask,
  onDismiss,
  onNotify,
}: NeedsReviewScreenProps) {
  const [selectedId, setSelectedId] = useState<string>(items[0]?.id ?? '');
  const [liveItems, setLiveItems] = useState<(NeedsReviewItem & { threadId?: string })[]>([]);
  const [liveClients, setLiveClients] = useState<{ id: string; name: string; assignedEmployee: string }[]>(() =>
    !isSupabaseConfigured ? [{ id: 'test-c1', name: 'Ramesh Kumar', assignedEmployee: 'Priya Srinivasan' }] : []
  );
  const [liveEmployees, setLiveEmployees] = useState<{ id: string; fullName: string }[]>([]);
  const [showCreateClientModal, setShowCreateClientModal] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientType, setNewClientType] = useState<'Individual' | 'Business'>('Individual');
  const [newCompanyName, setNewCompanyName] = useState('');
  const [newClientOwnerId, setNewClientOwnerId] = useState('');
  const [clientSaveBusy, setClientSaveBusy] = useState(false);
  const [clientSaveError, setClientSaveError] = useState<string | null>(null);

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    let active = true;
    const loadReviewData = async () => {
      const { data: sessionData } = await client.auth.getSession();
      if (!active || !sessionData?.session) return;
      const [{ data: msgRows }, { data: threadRows }, { data: clientRows }, { data: empRows }] = await Promise.all([
        client
          .from('email_messages')
          .select('id, sender_email, subject, body, received_at, review_status, review_reason, thread_id')
          .in('review_status', ['Pending Review', 'In Review', 'Waiting for Information'])
          .order('received_at', { ascending: false }),
        client.from('email_threads').select('id, client_id'),
        client.from('clients').select('id, name, assigned_employee_id').order('name'),
        client.from('employees').select('id, full_name'),
      ]);
      if (!active) return;
      if (empRows) {
        setLiveEmployees(empRows.map((e: any) => ({ id: e.id, fullName: e.full_name })));
      }
      const empNameById: Record<string, string> = {};
      (empRows ?? []).forEach((e: any) => { empNameById[e.id] = e.full_name; });
      const clientNameById: Record<string, string> = {};
      if (clientRows) {
        setLiveClients(
          clientRows.map((c: any) => {
            clientNameById[c.id] = c.name;
            return {
              id: c.id,
              name: c.name,
              assignedEmployee: (c.assigned_employee_id && empNameById[c.assigned_employee_id]) || 'Priya Srinivasan',
            };
          })
        );
      }
      const clientByThreadId: Record<string, string> = {};
      (threadRows ?? []).forEach((t: any) => {
        if (t.client_id && clientNameById[t.client_id]) {
          clientByThreadId[t.id] = clientNameById[t.client_id];
        }
      });
      if (msgRows) {
        const mapped: NeedsReviewItem[] = msgRows.map((r: any) => {
          const detected = r.thread_id ? clientByThreadId[r.thread_id] : undefined;
          return {
            id: r.id,
            threadId: r.thread_id ?? undefined,
            sender: r.sender_email ?? 'Unknown Sender',
            senderEmail: r.sender_email ?? '',
            subject: r.subject?.trim() || '(No subject)',
            emailSubject: r.subject?.trim() || '(No subject)',
            receivedAt: r.received_at
              ? new Date(r.received_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
              : 'Just now',
            reason: (r.review_reason as any) || 'Unknown Client',
            uncertaintyReason: r.review_reason || 'Unknown Client',
            confidence: 0,
            aiSuggestion: r.review_reason || 'Pending manual review',
            aiSummary: r.review_reason || 'Pending manual review',
            emailBody: r.body ?? '',
            status: (r.review_status as ReviewStatus) || 'Pending Review',
            detectedClient: detected,
            clientGuess: detected ?? '',
          };
        });
        setLiveItems(mapped);
        if (mapped.length > 0) {
          setSelectedId((prev) => (mapped.some((m) => m.id === prev) ? prev : mapped[0].id));
        }
      }
    };
    void loadReviewData();
    const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return () => {
      active = false;
    };
  }, []);

  const effectiveItems = liveItems.length > 0 ? liveItems : items;
  const [search, setSearch] = useState('');
  const [reasonFilter, setReasonFilter] = useState('All');
  const [statusMap, setStatusMap] = useState<Record<string, ReviewStatus>>({});
  const [previewDoc, setPreviewDoc] = useState<string | null>(null);

  // Form state per item (unknown client starts empty, never guessed)
  const [clientMap, setClientMap] = useState<Record<string, string>>({});
  const [categoryMap, setCategoryMap] = useState<Record<string, string>>({});
  const [priorityMap, setPriorityMap] = useState<Record<string, Priority | ''>>({});
  const [ownerMap, setOwnerMap] = useState<Record<string, string>>({});
  const [dueDateMap, setDueDateMap] = useState<Record<string, string>>({});
  const [selectedDocMap, setSelectedDocMap] = useState<Record<string, string>>({});
  const [historyMap, setHistoryMap] = useState<
    Record<string, { actor: string; action: string; time: string }[]>
  >({});

  // Action modals
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [infoRecipient, setInfoRecipient] = useState('');
  const [infoSubject, setInfoSubject] = useState('');
  const [infoNote, setInfoNote] = useState('');
  const [infoFollowUp, setInfoFollowUp] = useState('2026-12-30');
  const [infoApproved, setInfoApproved] = useState(false);
  const [showDismissModal, setShowDismissModal] = useState(false);
  const [dismissReason, setDismissReason] = useState('');

  if (isLoading) {
    const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 space-y-4 animate-pulse">
        <div className="h-6 bg-slate-100 rounded w-1/3" />
        <div className="h-64 bg-slate-100 rounded" />
      </div>
    );
  }

  if (error) {
    const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return (
      <div className="bg-white rounded-2xl border border-red-200 p-8 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-red-600 mx-auto" />
        <div className="text-sm font-semibold text-slate-900">{error}</div>
        {onRetry && (
          <button
            onClick={onRetry}
            className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  if (effectiveItems.length === 0) {
    const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
        <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
        <h3 className="text-sm font-semibold text-slate-900">No emails require manual review.</h3>
        <p className="text-xs text-slate-500">All incoming client emails have been processed.</p>
      </div>
    );
  }

  const getItemReasons = (item: NeedsReviewItem): string[] => {
    const reasons = [item.uncertaintyReason];
    if (item.confidence < 60 && !reasons.includes('Low AI Confidence')) {
      reasons.push('Low AI Confidence');
    }
    return reasons;
  };

  const filtered = effectiveItems.filter((item) => {
    const matchesSearch =
      item.emailSubject.toLowerCase().includes(search.toLowerCase()) ||
      item.sender.toLowerCase().includes(search.toLowerCase()) ||
      item.clientGuess.toLowerCase().includes(search.toLowerCase());
    const itemReasons = getItemReasons(item);
    const matchesReason =
      reasonFilter === 'All' || itemReasons.includes(reasonFilter);
    return matchesSearch && matchesReason;
  });

  const selected = filtered.find((i) => i.id === selectedId) ?? filtered[0] ?? null;

  const isUnknown = selected ? selected.clientGuess === 'Unidentified' : false;
  const selectedClient = selected
    ? clientMap[selected.id] ?? (isUnknown ? '' : selected.clientGuess)
    : '';
  const selectedCategory = selected ? categoryMap[selected.id] ?? '' : '';
  const selectedPriority = selected ? priorityMap[selected.id] ?? '' : '';
  const selectedOwner = selected ? ownerMap[selected.id] ?? '' : '';
  const selectedDue = selected ? dueDateMap[selected.id] ?? '' : '';
  const isPastDue = Boolean(selectedDue && selectedDue < TODAY_ISO);

  const isAmbiguousDoc = selected
    ? getItemReasons(selected).includes('Ambiguous Document')
    : false;
  const selectedDoc = selected ? selectedDocMap[selected.id] ?? '' : '';

  const missingFields: string[] = [];
  if (!selectedClient) missingFields.push('Client');
  if (!selectedCategory) missingFields.push('Category');
  if (!selectedPriority) missingFields.push('Priority');
  if (!selectedOwner) missingFields.push('Task Assignee');
  if (!selectedDue) missingFields.push('Due Date');
  if (isPastDue) missingFields.push('Valid future Due Date');
  if (isAmbiguousDoc && !selectedDoc) missingFields.push('Matching Document');

  const canApprove = missingFields.length === 0;

  const addHistory = (id: string, action: string) => {
    setHistoryMap((prev) => ({
      ...prev,
      [id]: [
        { actor: 'Vikashini', action, time: 'Just now' },
        ...(prev[id] ?? [{ actor: 'Nexora AI', action: 'Routed to Needs Review', time: 'Dec 27, 2026' }]),
      ],
    }));
  };

  const selectNextItem = (removedId: string) => {
    const remaining = effectiveItems.filter((i) => i.id !== removedId);
    setSelectedId(remaining[0]?.id ?? '');
  };

  const handleClientChange = (id: string, clientName: string) => {
    setClientMap((prev) => ({ ...prev, [id]: clientName }));
    const matched = liveClients.find((c) => c.name === clientName);
    if (matched) {
      setOwnerMap((prev) => ({ ...prev, [id]: matched.assignedEmployee }));
    }
    addHistory(id, `Client verified as ${clientName || 'Unselected'}`);
  };

  const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return (
    <div className="space-y-4">
      {/* Reason Tabs with Counts */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {REASON_TABS.map((tab) => {
            const count =
              tab === 'All'
                ? effectiveItems.length
                : effectiveItems.filter((i) => getItemReasons(i).includes(tab)).length;
            const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return (
              <button
                key={tab}
                onClick={() => setReasonFilter(tab)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                  reasonFilter === tab
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>{tab}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                    reasonFilter === tab
                      ? 'bg-blue-500 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sender, subject, client..."
            className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Three-Panel Review Experience */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[540px]">
        {/* LEFT: Review Queue */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 overflow-y-auto divide-y divide-slate-100">
          {filtered.map((item) => {
            const isSel = selected?.id === item.id;
            const handleLinkExistingClient = async () => {
    if (!selected || !selectedClient || !supabase || !isSupabaseConfigured) return;
    const matched = liveClients.find((c) => c.name === selectedClient);
    if (!matched) return;
    setClientSaveBusy(true);
    setClientSaveError(null);
    const { data: existingEmail } = await supabase
      .from('client_emails')
      .select('id')
      .eq('email', (selected as any).senderEmail.toLowerCase())
      .maybeSingle();
    if (!existingEmail) {
      const { error: emailErr } = await supabase.from('client_emails').insert({
        client_id: matched.id,
        email: (selected as any).senderEmail.toLowerCase(),
      });
      if (emailErr) {
        setClientSaveError(emailErr.message);
        setClientSaveBusy(false);
        return;
      }
    }
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: matched.id }).eq('id', threadId);
    }
    await supabase.from('email_messages').update({ review_status: 'In Review' }).eq('id', selected.id);
    setOwnerMap((prev) => ({ ...prev, [selected.id]: matched.assignedEmployee }));
    setClientSaveBusy(false);
    onNotify(`Linked ${(selected as any).senderEmail} to ${matched.name} (${matched.assignedEmployee}).`);
  };

  const handleCreateNewClient = async () => {
    if (!selected || !supabase || !isSupabaseConfigured) return;
    if (!newClientName.trim()) {
      setClientSaveError('Client name is required.');
      return;
    }
    if (newClientType === 'Business' && !newCompanyName.trim()) {
      setClientSaveError('Company name is required for Business clients.');
      return;
    }
    setClientSaveBusy(true);
    setClientSaveError(null);
    const clientCode = `CL-${Date.now().toString().slice(-4)}`;
    const { data: createdClient, error: createErr } = await supabase
      .from('clients')
      .insert({
        client_code: clientCode,
        name: newClientName.trim(),
        client_type: newClientType,
        company_name: newClientType === 'Business' ? newCompanyName.trim() : null,
        assigned_employee_id: newClientOwnerId || liveEmployees[0]?.id || null,
        status: 'Active',
      })
      .select('id, name, assigned_employee_id')
      .single();
    if (createErr || !createdClient) {
      setClientSaveError(createErr?.message || 'Failed to create client.');
      setClientSaveBusy(false);
      return;
    }
    await supabase.from('client_emails').insert({
      client_id: createdClient.id,
      email: (selected as any).senderEmail.toLowerCase(),
    });
    const threadId = (selected as any).threadId;
    if (threadId) {
      await supabase.from('email_threads').update({ client_id: createdClient.id }).eq('id', threadId);
    }
    const ownerName = liveEmployees.find((e) => e.id === createdClient.assigned_employee_id)?.fullName || 'Priya Srinivasan';
    setLiveClients((prev) => [...prev, { id: createdClient.id, name: createdClient.name, assignedEmployee: ownerName }]);
    setClientMap((prev) => ({ ...prev, [selected.id]: createdClient.name }));
    setOwnerMap((prev) => ({ ...prev, [selected.id]: ownerName }));
    setShowCreateClientModal(false);
    setClientSaveBusy(false);
    onNotify(`Created client ${createdClient.name} and mapped ${(selected as any).senderEmail}.`);
  };

  return (
              <button
                key={item.id}
                onClick={() => {
                  setSelectedId(item.id);
                  if ((statusMap[item.id] ?? 'Pending Review') === 'Pending Review') {
                    setStatusMap((prev) => ({ ...prev, [item.id]: 'In Review' }));
                    addHistory(item.id, 'Opened review (In Review)');
                  }
                }}
                className={`w-full text-left p-3.5 space-y-1 transition-colors ${
                  isSel ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 truncate">
                  {item.emailSubject}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{item.sender}</div>
                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  <div className="flex flex-wrap gap-1">
                    {getItemReasons(item).map((reason) => (
                      <span
                        key={reason}
                        className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-amber-50 text-amber-700"
                      >
                        {reason}
                      </span>
                    ))}
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                      {statusMap[item.id] ?? 'Pending Review'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 font-semibold">
                    {item.confidence}% AI
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* CENTER: Original Email Preview (Immutable) */}
        {selected && (
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div className="border-b border-slate-100 pb-3">
                <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-blue-600" /> Original Email
                </div>
                <h3 className="text-sm font-bold text-slate-900 mt-1">
                  {selected.emailSubject}
                </h3>
              </div>

              <div className="text-xs text-slate-600 space-y-1">
                <div>
                  <span className="text-slate-400">From:</span>{' '}
                  <span className="font-medium text-slate-800">{selected.sender}</span>
                </div>
                <div>
                  <span className="text-slate-400">To:</span>{' '}
                  <span className="text-slate-700">vikhashinijuju@gmail.com</span>
                  <span className="text-slate-400 ml-3">CC:</span>{' '}
                  <span className="text-slate-700">—</span>
                </div>
                <div>
                  <span className="text-slate-400">Received:</span> {selected.receivedAt}
                </div>
                <div>
                  <span className="text-slate-400">Reason:</span>{' '}
                  <span className="font-medium text-amber-700">
                    {getItemReasons(selected).join(', ')}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {(selected as any).emailBody || 'No email body available.'}
              </div>

              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-100 text-xs space-y-1">
                <div className="font-semibold text-blue-900">AI Summary</div>
                <div className="text-slate-700">{selected.aiSummary}</div>
              </div>

              {/* Attachment Verification */}
              <div className="space-y-2">
                <div className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                  <button
                    onClick={() =>
                      setPreviewDoc(
                        selected.uncertaintyReason === 'Ambiguous Document'
                          ? 'Tax_Return_2025_v1.pdf'
                          : 'Attachment'
                      )
                    }
                    className="flex items-center gap-2 text-blue-700 hover:underline font-medium"
                  >
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    {selected.uncertaintyReason === 'Ambiguous Document'
                      ? 'Tax_Return_2025_v1.pdf'
                      : 'Attachment'}
                  </button>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded font-medium ${
                      selectedClient
                        ? 'text-emerald-700 bg-emerald-50'
                        : 'text-amber-700 bg-amber-50'
                    }`}
                  >
                    {selectedClient ? 'Client Confirmed' : 'Unverified'}
                  </span>
                </div>

                {selected.uncertaintyReason === 'Ambiguous Document' && (
                  <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/50 space-y-2 text-xs">
                    <div className="font-semibold text-amber-900">
                      Two matching documents found — choose one:
                    </div>
                    {['Tax_Return_2025_v1.pdf', 'Tax_Return_2025_Amended.pdf'].map((doc) => (
                      <label key={doc} className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="radio"
                          name={`doc-${selected.id}`}
                          checked={(selectedDocMap[selected.id] ?? '') === doc}
                          onChange={() =>
                            setSelectedDocMap((prev) => ({ ...prev, [selected.id]: doc }))
                          }
                          className="accent-blue-600"
                        />
                        <span>{doc}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Activity History */}
            <div className="border-t border-slate-100 pt-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 uppercase">
                Activity History
              </div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto">
                {(historyMap[selected.id] ?? [
                  { actor: 'Nexora AI', action: 'Routed to Needs Review', time: selected.receivedAt },
                ]).map((h, i) => (
                  <div key={i} className="text-[11px] text-slate-600 flex justify-between">
                    <span>
                      <strong>{h.actor}:</strong> {h.action}
                    </span>
                    <span className="text-slate-400">{h.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* RIGHT: AI Verification & Actions */}
        {selected && (
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-blue-600" />
                AI Verification &amp; Approval
              </div>
              <span className="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md">
                Confidence: {selected.confidence}%
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Client *</label>
                <select
                  aria-label="Client"
                  value={selectedClient}
                  onChange={(e) => handleClientChange(selected.id, e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 bg-white"
                >
                  <option value="">Select client...</option>
                  {liveClients.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2 mt-1.5">
                  <button
                    type="button"
                    disabled={!selectedClient || clientSaveBusy}
                    onClick={() => void handleLinkExistingClient()}
                    className="px-2.5 py-1 rounded-md border border-blue-200 bg-blue-50 text-blue-700 text-[11px] font-medium hover:bg-blue-100 disabled:opacity-50"
                  >
                    Link Existing Client
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewClientName('');
                      setNewClientType('Individual');
                      setNewCompanyName('');
                      setNewClientOwnerId(liveEmployees[0]?.id ?? '');
                      setClientSaveError(null);
                      setShowCreateClientModal(true);
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-700 text-[11px] font-medium hover:bg-slate-50"
                  >
                    + Create New Client
                  </button>
                </div>
                {clientSaveError && <p className="text-[11px] text-red-600 mt-1">{clientSaveError}</p>}
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Category *</label>
                <select
                  aria-label="Category"
                  value={selectedCategory}
                  onChange={(e) =>
                    setCategoryMap((prev) => ({ ...prev, [selected.id]: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 bg-white"
                >
                  <option value="">Select category...</option>
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Priority *</label>
                <select
                  aria-label="Priority"
                  value={selectedPriority}
                  onChange={(e) =>
                    setPriorityMap((prev) => ({
                      ...prev,
                      [selected.id]: e.target.value as Priority | '',
                    }))
                  }
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 bg-white"
                >
                  <option value="">Select priority...</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div>
                <div className="text-slate-500 mb-1">Reviewing as</div>
                <div className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 bg-slate-50 font-medium">
                  Vikashini
                </div>
              </div>

              <div>
                <label className="block text-slate-500 mb-1">Task Assignee *</label>
                <select
                  aria-label="Assign Employee"
                  value={selectedOwner}
                  onChange={(e) =>
                    setOwnerMap((prev) => ({ ...prev, [selected.id]: e.target.value }))
                  }
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 bg-white"
                >
                  <option value="">Select employee...</option>
                  <option value="Priya Srinivasan">Priya Srinivasan</option>
                  <option value="Arun Kumar">Arun Kumar</option>
                  <option value="Divya Nair">Divya Nair</option>
                  <option value="Naveen Reddy">Naveen Reddy</option>
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-slate-500 mb-1">Due Date *</label>
              <input
                aria-label="Due Date"
                type="date"
                min={TODAY_ISO}
                value={selectedDue}
                onChange={(e) =>
                  setDueDateMap((prev) => ({ ...prev, [selected.id]: e.target.value }))
                }
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800"
              />
            </div>

            {missingFields.length > 0 && (
              <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Required: <strong>{missingFields.join(', ')}</strong>.
              </div>
            )}

            {/* 4 Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <button
                disabled={!canApprove}
                onClick={() => {
                  onApproveCreateTask(selected.id, {
                    client: selectedClient,
                    category: selectedCategory,
                    priority: selectedPriority as Priority,
                    subject: selected.emailSubject,
                    owner: selectedOwner,
                    dueDate: selectedDue,
                  });
                  selectNextItem(selected.id);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" /> Approve &amp; Create Request
              </button>

              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => setShowLinkModal(true)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                >
                  <Link2 className="w-3.5 h-3.5" /> Link Existing
                </button>
                <button
                  onClick={() => {
                    setInfoRecipient(selected.sender);
                    setInfoSubject(`Re: ${selected.emailSubject}`);
                    setShowInfoModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" /> Request Info
                </button>
                <button
                  onClick={() => setShowDismissModal(true)}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 bg-red-50/50 hover:bg-red-50 text-xs font-medium text-red-700"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Link Existing Modal */}
      {showLinkModal && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Link to Open Task</h3>
              <button onClick={() => setShowLinkModal(false)}>
                <XCircle className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <input
              type="text"
              value={linkSearch}
              onChange={(e) => setLinkSearch(e.target.value)}
              placeholder="Search open task..."
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
            />
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
              {tasks
                .filter(
                  (t) =>
                    t.status !== 'Closed' &&
                    (!selectedClient || t.client === selectedClient) &&
                    (t.subject.toLowerCase().includes(linkSearch.toLowerCase()) ||
                      t.client.toLowerCase().includes(linkSearch.toLowerCase()))
                )
                .map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      onLinkExistingTask(selected.id, t.id);
                      selectNextItem(selected.id);
                      setShowLinkModal(false);
                    }}
                    className="w-full text-left py-2.5 px-2 hover:bg-slate-50 rounded-lg text-xs"
                  >
                    <div className="font-semibold text-slate-900">
                      {t.jiraKey} · {t.subject}
                    </div>
                    <div className="text-slate-500">{t.client}</div>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Request Info Modal */}
      {showInfoModal && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Request Information (Draft)</h3>
            <input
              type="text"
              value={infoRecipient}
              onChange={(e) => setInfoRecipient(e.target.value)}
              placeholder="Recipient"
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-1.5"
            />
            <input
              type="text"
              value={infoSubject}
              onChange={(e) => setInfoSubject(e.target.value)}
              placeholder="Subject"
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-1.5"
            />
            <textarea
              rows={4}
              value={infoNote}
              onChange={(e) => setInfoNote(e.target.value)}
              placeholder="Write clarification email draft..."
              className="w-full text-xs border border-slate-200 rounded-lg p-3"
            />
            <div className="text-xs">
              <label className="block text-slate-500 mb-1">Follow-up Date</label>
              <input
                type="date"
                value={infoFollowUp}
                onChange={(e) => setInfoFollowUp(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-1.5"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={infoApproved}
                onChange={(e) => setInfoApproved(e.target.checked)}
                className="accent-blue-600"
              />
              I approve sending this clarification email
            </label>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowInfoModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setStatusMap((prev) => ({
                    ...prev,
                    [selected.id]: 'Waiting for Information',
                  }));
                  addHistory(selected.id, `Saved clarification draft (Follow-up: ${infoFollowUp})`);
                  onNotify('Draft saved. Status set to Waiting for Information.');
                  setShowInfoModal(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Save Draft
              </button>
              <button
                disabled={!infoApproved || !infoNote.trim()}
                onClick={() => {
                  setStatusMap((prev) => ({
                    ...prev,
                    [selected.id]: 'Waiting for Information',
                  }));
                  addHistory(selected.id, 'Requested more information');
                  onNotify('Clarification draft approved & sent.');
                  setInfoNote('');
                  setInfoApproved(false);
                  setShowInfoModal(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white text-xs font-semibold"
              >
                Approve &amp; Send
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dismiss Modal */}
      {showDismissModal && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Dismiss Email</h3>
            <select
              aria-label="Dismiss Reason"
              value={dismissReason}
              onChange={(e) => setDismissReason(e.target.value)}
              className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2"
            >
              <option value="">Select reason...</option>
              <option value="Spam">Spam</option>
              <option value="Irrelevant email">Irrelevant email</option>
              <option value="Duplicate notification">Duplicate notification</option>
              <option value="Non-actionable email">Non-actionable email</option>
            </select>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setShowDismissModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                Cancel
              </button>
              <button
                disabled={!dismissReason}
                onClick={() => {
                  addHistory(selected.id, `Dismissed (${dismissReason})`);
                  onDismiss(selected.id, dismissReason);
                  selectNextItem(selected.id);
                  setDismissReason('');
                  setShowDismissModal(false);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 disabled:bg-slate-200 text-white text-xs font-semibold"
              >
                Confirm Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Attachment Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Attachment Preview: {previewDoc}</h3>
              <button onClick={() => setPreviewDoc(null)}>
                <XCircle className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="h-48 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-center text-xs text-slate-500">
              PDF / Image Preview ({previewDoc})
            </div>
          </div>
        </div>
      )}
      {showCreateClientModal && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-md p-5 space-y-4 shadow-xl">
            <h3 className="text-sm font-bold text-slate-900">Create New Client</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-500 mb-1">Client Name *</label>
                <input
                  type="text"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Enter client name"
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Sender Email</label>
                <input
                  type="email"
                  readOnly
                  value={(selected as any).senderEmail ?? ''}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-slate-50 text-slate-600"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Client Type</label>
                <select
                  value={newClientType}
                  onChange={(e) => setNewClientType(e.target.value as 'Individual' | 'Business')}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                >
                  <option value="Individual">Individual</option>
                  <option value="Business">Business</option>
                </select>
              </div>
              {newClientType === 'Business' && (
                <div>
                  <label className="block text-slate-500 mb-1">Company Name *</label>
                  <input
                    type="text"
                    value={newCompanyName}
                    onChange={(e) => setNewCompanyName(e.target.value)}
                    placeholder="Enter company name"
                    className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                  />
                </div>
              )}
              <div>
                <label className="block text-slate-500 mb-1">Assigned Employee</label>
                <select
                  value={newClientOwnerId}
                  onChange={(e) => setNewClientOwnerId(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
                >
                  {liveEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName}
                    </option>
                  ))}
                </select>
              </div>
              {clientSaveError && <p className="text-red-600">{clientSaveError}</p>}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateClientModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={clientSaveBusy}
                onClick={() => void handleCreateNewClient()}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {clientSaveBusy ? 'Saving...' : 'Create Client'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
