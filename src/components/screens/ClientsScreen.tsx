import { useState, useEffect } from 'react';
import { ClientItem } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  ArrowLeft,
  Plus,
  Search,
  Archive,
  RotateCcw,
  Pencil,
  FileText,
  AlertTriangle,
  MoreHorizontal,
  CheckCircle2,
} from 'lucide-react';

type ClientStatus = 'Active' | 'Onboarding' | 'Inactive' | 'Archived';

interface SimpleClient {
  id: string;
  name: string;
  emails: string[];
  assignedStaff: string;
  openRequests: number;
  missingDocs: number;
  status: ClientStatus;
}

const STATUS_STYLE: Record<ClientStatus, { pill: string; dot: string }> = {
  Active: { pill: 'bg-emerald-50 text-emerald-700', dot: 'bg-emerald-500' },
  Onboarding: { pill: 'bg-blue-50 text-blue-700', dot: 'bg-blue-500' },
  Inactive: { pill: 'bg-amber-50 text-amber-700', dot: 'bg-amber-500' },
  Archived: { pill: 'bg-slate-100 text-slate-600', dot: 'bg-slate-400' },
};

export function ClientsScreen({
  clients: initialClients,
  onNavigateToRequests,
}: {
  clients: ClientItem[];
  onNavigateToRequests?: () => void;
}) {
  const [clients, setClients] = useState<SimpleClient[]>(() =>
    initialClients.map((c) => ({
      id: c.id,
      name: c.name,
      emails: [c.email],
      assignedStaff: c.assignedEmployee,
      openRequests: 0,
      missingDocs: 0,
      status: c.status === 'At Risk' ? 'Active' : c.status,
    }))
  );

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    let active = true;
    const loadClients = async () => {
      const { data: sessionData } = await client.auth.getSession();
      if (!active || !sessionData?.session) return;
      const [{ data: clientRows }, { data: empRows }, { data: emailRows }, { data: reqRows }, { data: docRows }] = await Promise.all([
        client.from('clients').select('id, client_code, name, company_name, status, assigned_employee_id').order('client_code'),
        client.from('employees').select('id, full_name'),
        client.from('client_emails').select('client_id, email'),
        client.from('requests').select('client_id, status'),
        client.from('documents').select('client_id, status'),
      ]);
      if (!active || !clientRows) return;
      const empNameById: Record<string, string> = {};
      (empRows ?? []).forEach((e: any) => { empNameById[e.id] = e.full_name; });
      const emailsByClient: Record<string, string[]> = {};
      (emailRows ?? []).forEach((e: any) => {
        if (!emailsByClient[e.client_id]) emailsByClient[e.client_id] = [];
        emailsByClient[e.client_id].push(e.email);
      });
      const openByClient: Record<string, number> = {};
      (reqRows ?? []).forEach((r: any) => {
        if (r.status !== 'Closed') openByClient[r.client_id] = (openByClient[r.client_id] || 0) + 1;
      });
      const missingByClient: Record<string, number> = {};
      (docRows ?? []).forEach((d: any) => {
        if (d.status === 'Missing') missingByClient[d.client_id] = (missingByClient[d.client_id] || 0) + 1;
      });
      setClients(
        clientRows.map((c: any) => ({
          id: c.client_code || c.id,
          name: c.company_name ? `${c.name} (${c.company_name})` : c.name,
          emails: emailsByClient[c.id] ?? [],
          assignedStaff: (c.assigned_employee_id && empNameById[c.assigned_employee_id]) || 'Unassigned',
          openRequests: openByClient[c.id] ?? 0,
          missingDocs: missingByClient[c.id] ?? 0,
          status: (c.status as ClientStatus) || 'Active',
        }))
      );
    };
    void loadClients();
    return () => {
      active = false;
    };
  }, []);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [selectedClient, setSelectedClient] = useState<SimpleClient | null>(null);
  const [detailTab, setDetailTab] = useState<
    'Overview' | 'Email History' | 'Tasks & Requests' | 'Documents' | 'Missing Documents' | 'Reminders'
  >('Overview');

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmArchiveTarget, setConfirmArchiveTarget] = useState<SimpleClient | null>(null);
  const [emailsModalClient, setEmailsModalClient] = useState<SimpleClient | null>(null);

  // Single-form New / Edit Client Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingClient, setEditingClient] = useState<SimpleClient | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmails, setFormEmails] = useState<string[]>(['']);
  const [formStaff, setFormStaff] = useState('Priya Srinivasan');
  const [formStatus, setFormStatus] = useState<ClientStatus>('Onboarding');
  const [reassignOpenTasks, setReassignOpenTasks] = useState(true);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = clients.filter((c) => {
    const matchesSearch =
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.id.toLowerCase().includes(search.toLowerCase()) ||
      c.emails.some((e) => e.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus =
      statusFilter === 'Archived'
        ? c.status === 'Archived'
        : statusFilter === 'All'
        ? c.status !== 'Archived'
        : c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const openNewModal = () => {
    setEditingClient(null);
    setFormName('');
    setFormEmails(['']);
    setFormStaff('Priya Srinivasan');
    setFormStatus('Onboarding');
    setFormError(null);
    setShowFormModal(true);
  };

  const openEditModal = (c: SimpleClient) => {
    setEditingClient(c);
    setFormName(c.name);
    setFormEmails([...c.emails]);
    setFormStaff(c.assignedStaff);
    setFormStatus(c.status);
    setFormError(null);
    setShowFormModal(true);
  };

  const handleSaveClient = () => {
    setFormError(null);
    const trimmedName = formName.trim();
    const cleanedEmails = formEmails.map((e) => e.trim()).filter(Boolean);

    if (!trimmedName) {
      setFormError('Client / Company Name is required.');
      return;
    }
    if (cleanedEmails.length === 0) {
      setFormError('At least one email address is required.');
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    for (const em of cleanedEmails) {
      if (!emailRegex.test(em)) {
        setFormError(`Invalid email format: ${em}`);
        return;
      }
    }

    // Duplicate within same form
    const lowerSet = new Set(cleanedEmails.map((e) => e.toLowerCase()));
    if (lowerSet.size !== cleanedEmails.length) {
      setFormError('Duplicate email addresses are not allowed in the same client.');
      return;
    }

    // Duplicate across other clients (case-insensitive)
    for (const em of cleanedEmails) {
      const conflict = clients.find(
        (c) =>
          c.id !== editingClient?.id &&
          c.emails.some((existing) => existing.toLowerCase() === em.toLowerCase())
      );
      if (conflict) {
        setFormError(
          `Email "${em}" is already assigned to ${conflict.name} (${conflict.id}).`
        );
        return;
      }
    }

    if (editingClient) {
      setClients((prev) =>
        prev.map((c) =>
          c.id === editingClient.id
            ? {
                ...c,
                name: trimmedName,
                emails: cleanedEmails,
                assignedStaff: formStaff,
                status: formStatus,
              }
            : c
        )
      );
      if (selectedClient?.id === editingClient.id) {
        setSelectedClient({
          ...editingClient,
          name: trimmedName,
          emails: cleanedEmails,
          assignedStaff: formStaff,
          status: formStatus,
        });
      }
      setSaveMessage(
        `Saved ${trimmedName}${
          editingClient.assignedStaff !== formStaff && reassignOpenTasks
            ? ` and reassigned open tasks to ${formStaff}`
            : ''
        }.`
      );
      setTimeout(() => setSaveMessage(null), 3000);
    } else {
      const newClient: SimpleClient = {
        id: `CL-${101 + clients.length}`,
        name: trimmedName,
        emails: cleanedEmails,
        assignedStaff: formStaff,
        openRequests: 0,
        missingDocs: 0,
        status: formStatus,
      };
      setClients((prev) => [newClient, ...prev]);
    }
    setShowFormModal(false);
  };

  return (
    <>
      {selectedClient ? (() => {
        const clientEmails: any[] = [];
        const clientTasks: any[] = [];
        const clientDocs: any[] = [];
        const clientReminders: any[] = [];
        const st = STATUS_STYLE[selectedClient.status];

        return (
          <div className="space-y-4">
        <button
          onClick={() => setSelectedClient(null)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Clients
        </button>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500">{selectedClient.id}</div>
            <h2 className="text-lg font-bold text-slate-900">{selectedClient.name}</h2>
            <div className="text-xs text-slate-600 mt-1">
              Primary: {selectedClient.emails[0]} · Assigned Staff:{' '}
              <strong>{selectedClient.assignedStaff}</strong>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium ${st.pill}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
              {selectedClient.status}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
          {(
            [
              { id: 'Overview', label: 'Overview' },
              { id: 'Email History', label: `Email History (${clientEmails.length})` },
              { id: 'Tasks & Requests', label: `Tasks & Requests (${clientTasks.length})` },
              { id: 'Documents', label: `Documents (${clientDocs.length})` },
              { id: 'Missing Documents', label: `Missing Documents (${selectedClient.missingDocs})` },
              { id: 'Reminders', label: `Reminders (${clientReminders.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setDetailTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                detailTab === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {detailTab === 'Overview' ? (
          <div className="space-y-4 text-xs">
            {/* 4 Compact Info Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
                <div className="text-slate-500">Open Requests</div>
                <div className="text-xl font-bold text-slate-900 mt-1">
                  {clientTasks.filter((t) => t.status !== 'Closed').length}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
                <div className="text-slate-500">Completed Requests</div>
                <div className="text-xl font-bold text-emerald-600 mt-1">
                  {clientTasks.filter((t) => t.status === 'Closed').length}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
                <div className="text-slate-500">Missing Documents</div>
                <div className="text-xl font-bold text-amber-600 mt-1">
                  {selectedClient.missingDocs}
                </div>
              </div>
              <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
                <div className="text-slate-500">Pending Reminders</div>
                <div className="text-xl font-bold text-blue-600 mt-1">
                  {clientReminders.length}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="font-semibold text-slate-900 text-sm">Open Requests</span>
                <span className="text-[11px] text-slate-500">
                  {clientTasks.filter((t) => t.status !== 'Closed').length} active
                </span>
              </div>
              {clientTasks.filter((t) => t.status !== 'Closed').length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {clientTasks
                    .filter((t) => t.status !== 'Closed')
                    .map((t) => (
                      <button
                        key={t.id}
                        onClick={() => onNavigateToRequests?.()}
                        className="w-full text-left py-2.5 hover:bg-slate-50/70 rounded-lg px-2 -mx-2 flex items-center justify-between transition-colors"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">
                            <span className="text-blue-600 mr-1.5">{t.jiraKey}</span>
                            {t.subject}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {t.owner} · {t.ageDays}d ago
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-700 font-medium">
                          {t.status}
                        </span>
                      </button>
                    ))}
                </div>
              ) : (
                <div className="text-slate-500 py-2">No open requests.</div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <span className="font-semibold text-slate-900 text-sm">Latest Email</span>
                {clientEmails[0] && (
                  <span className="text-[11px] text-slate-400">{clientEmails[0].receivedAt}</span>
                )}
              </div>
              {clientEmails[0] ? (
                <div className="space-y-1.5">
                  <div className="font-semibold text-slate-900 text-sm">{clientEmails[0].subject}</div>
                  <div className="text-slate-500">From: {clientEmails[0].senderEmail}</div>
                  <p className="text-slate-600 leading-relaxed pt-1">{clientEmails[0].preview}</p>
                </div>
              ) : (
                <div className="text-slate-500 py-2">No recent emails.</div>
              )}
            </div>
          </div>

            {/* Recent Activity */}
            <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-2">
              <div className="font-semibold text-slate-900 text-sm border-b border-slate-100 pb-2">
                Recent Activity
              </div>
              <div className="text-slate-600 space-y-1 pt-1">
                <div>• Client assigned to {selectedClient.assignedStaff}</div>
                {clientEmails[0] && (
                  <div>• Latest email received: {clientEmails[0].subject} ({clientEmails[0].receivedAt})</div>
                )}
              </div>
            </div>
          </div>
        ) : (
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 text-xs space-y-4">

          {detailTab === 'Email History' && (
            <div className="space-y-2">
              {clientEmails.length > 0 ? (
                clientEmails.map((e) => (
                  <div key={e.id} className="p-3 rounded-lg border border-slate-100 bg-slate-50">
                    <div className="font-semibold text-slate-900">{e.subject}</div>
                    <div className="text-slate-500">From: {e.senderEmail} · {e.receivedAt}</div>
                  </div>
                ))
              ) : (
                <div className="text-slate-500">No email history recorded yet.</div>
              )}
            </div>
          )}

          {detailTab === 'Tasks & Requests' && (
            <div className="space-y-2">
              {clientTasks.length > 0 ? (
                clientTasks.map((t) => (
                  <div key={t.id} className="p-3 rounded-lg border border-slate-100 bg-slate-50 flex justify-between">
                    <div>
                      <span className="font-semibold text-blue-600">{t.jiraKey}</span> · {t.subject}
                    </div>
                    <span className="font-medium text-slate-700">{t.status}</span>
                  </div>
                ))
              ) : (
                <div className="text-slate-500">No tasks or requests yet.</div>
              )}
            </div>
          )}

          {detailTab === 'Documents' && (
            <div className="space-y-3">
              <div className="font-semibold text-slate-900">Stored Documents (By Financial Year)</div>
              {clientDocs.length > 0 ? (
                clientDocs.map((d) => (
                  <div key={d.id} className="p-3 rounded-lg border border-slate-100 flex justify-between">
                    <span className="flex items-center gap-2 font-medium text-slate-900">
                      <FileText className="w-3.5 h-3.5 text-blue-600" /> {d.name} · FY {d.year}
                    </span>
                    <span className="text-slate-500">{d.type} · {d.status}</span>
                  </div>
                ))
              ) : (
                <div className="text-slate-500">No stored documents for this client.</div>
              )}
            </div>
          )}

          {detailTab === 'Missing Documents' && (
            <div className="space-y-2">
              {selectedClient.missingDocs > 0 ? (
                <div className="p-3 rounded-lg border border-amber-200 bg-amber-50/50 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-slate-900">Tax Return – FY 2025-26</div>
                    <div className="text-slate-500">
                      Missing Since: Dec 24, 2026 · Assigned: {selectedClient.assignedStaff} · Reminder: Day 2 Sent
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedClient({ ...selectedClient, missingDocs: 0 });
                      setClients((prev) =>
                        prev.map((c) =>
                          c.id === selectedClient.id ? { ...c, missingDocs: 0 } : c
                        )
                      );
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Mark as Received
                  </button>
                </div>
              ) : (
                <div className="text-slate-500">All required documents are available.</div>
              )}
            </div>
          )}

          {detailTab === 'Reminders' && (
            <div className="space-y-2">
              {clientReminders.length > 0 ? (
                clientReminders.map((r) => (
                  <div key={r.id} className="p-3 rounded-lg border border-slate-100 flex justify-between">
                    <div>
                      <div className="font-semibold text-slate-900">{r.missingDoc}</div>
                      <div className="text-slate-500">Due: {r.dueDate}</div>
                    </div>
                    <span className="font-medium text-amber-700">{r.status}</span>
                  </div>
                ))
              ) : (
                <div className="text-slate-500">No active reminders.</div>
              )}
            </div>
          )}
        </div>
        )}
      </div>
        );
      })() : (
    <div className="space-y-4">
      {/* Header Controls: Search, Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client or email..."
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
          >
            <option value="All">All Clients</option>
            <option value="Active">Active</option>
            <option value="Onboarding">Onboarding</option>
            <option value="Inactive">Inactive</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
      </div>

      {/* Exact 8-Column Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3">Client ID</th>
              <th className="px-4 py-3">Client / Company Name</th>
              <th className="px-4 py-3">Email Addresses</th>
              <th className="px-4 py-3">Assigned Staff</th>
              <th className="px-4 py-3">Open Requests</th>
              <th className="px-4 py-3">Missing Documents</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((c) => {
              const st = STATUS_STYLE[c.status];
              return (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-blue-600">{c.id}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => setSelectedClient(c)}
                      className="font-semibold text-slate-900 hover:text-blue-600 hover:underline text-left"
                    >
                      {c.name}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <span>{c.emails[0]}</span>
                    {c.emails.length > 1 && (
                      <button
                        onClick={() => setEmailsModalClient(c)}
                        className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 font-medium"
                      >
                        +{c.emails.length - 1} more
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{c.assignedStaff}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => onNavigateToRequests?.()}
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      {c.openRequests}
                    </button>
                  </td>
                  <td className="px-4 py-3">
                    {c.missingDocs > 0 ? (
                      <button
                        onClick={() => {
                          setSelectedClient(c);
                          setDetailTab('Documents');
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 font-medium"
                      >
                        <AlertTriangle className="w-3 h-3" /> {c.missingDocs} Missing
                      </button>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium ${st.pill}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right relative">
                    <button
                      onClick={() => setOpenMenuId(openMenuId === c.id ? null : c.id)}
                      className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                      aria-label="Client actions"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {openMenuId === c.id && (
                      <div className="absolute right-4 mt-1 w-40 bg-white rounded-xl border border-slate-200 shadow-lg p-1 z-30 text-left">
                        <button
                          onClick={() => {
                            setSelectedClient(c);
                            setOpenMenuId(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                        >
                          <FileText className="w-3.5 h-3.5 text-slate-400" /> View Details
                        </button>
                        <button
                          onClick={() => {
                            openEditModal(c);
                            setOpenMenuId(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                        >
                          <Pencil className="w-3.5 h-3.5 text-slate-400" /> Edit Client
                        </button>
                        <button
                          onClick={() => {
                            setConfirmArchiveTarget(c);
                            setOpenMenuId(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-amber-700 hover:bg-amber-50 flex items-center gap-2"
                        >
                          {c.status === 'Archived' ? (
                            <>
                              <RotateCcw className="w-3.5 h-3.5" /> Restore Client
                            </>
                          ) : (
                            <>
                              <Archive className="w-3.5 h-3.5" /> Archive Client
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Simple Single-Form New / Edit Client Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {editingClient ? `Edit Client` : 'New Client'}
            </h3>
            {formError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
              </div>
            )}
            <div className="space-y-3 text-xs">
              {editingClient && (
                <div>
                  <label className="block text-slate-500 mb-1">Client ID</label>
                  <input
                    type="text"
                    readOnly
                    value={editingClient.id}
                    className="w-full border border-slate-200 rounded-lg px-3 py-1.5 bg-slate-50 text-slate-500"
                  />
                </div>
              )}
              <div>
                <label className="block text-slate-500 mb-1">Client / Company Name *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-slate-500">Email Addresses *</label>
                {formEmails.map((em, idx) => (
                  <div key={idx} className="flex gap-2">
                    <input
                      type="email"
                      value={em}
                      placeholder={idx === 0 ? 'Primary email *' : 'Additional email'}
                      onChange={(e) =>
                        setFormEmails((prev) =>
                          prev.map((val, i) => (i === idx ? e.target.value : val))
                        )
                      }
                      className="flex-1 border border-slate-200 rounded-lg px-3 py-1.5"
                    />
                    {formEmails.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormEmails((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="px-2 text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setFormEmails((prev) => [...prev, ''])}
                  className="text-blue-600 font-semibold hover:underline"
                >
                  + Add Email
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-500 mb-1">Assigned Staff *</label>
                  <select
                    value={formStaff}
                    onChange={(e) => setFormStaff(e.target.value)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2"
                  >
                    <option value="Priya Srinivasan">Priya Srinivasan</option>
                    <option value="Arun Kumar">Arun Kumar</option>
                    <option value="Divya Nair">Divya Nair</option>
                    <option value="Naveen Reddy">Naveen Reddy</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Status *</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as ClientStatus)}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2"
                  >
                    <option value="Onboarding">Onboarding</option>
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              {editingClient && editingClient.assignedStaff !== formStaff && (
                <label className="flex items-center gap-2 text-xs text-slate-700 bg-blue-50/70 p-2.5 rounded-lg border border-blue-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reassignOpenTasks}
                    onChange={(e) => setReassignOpenTasks(e.target.checked)}
                    className="accent-blue-600"
                  />
                  Reassign {editingClient.name}&apos;s open tasks to {formStaff}?
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowFormModal(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveClient}
                className="px-4 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Archive / Restore Confirmation */}
      {confirmArchiveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">
              {confirmArchiveTarget.status === 'Archived' ? 'Restore Client?' : 'Archive Client?'}
            </h3>
            <p className="text-xs text-slate-600">
              {confirmArchiveTarget.status === 'Archived'
                ? `Restore ${confirmArchiveTarget.name} to Active?`
                : `Archive ${confirmArchiveTarget.name}? All requests, tasks, emails, and documents will be preserved.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setConfirmArchiveTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setClients((prev) =>
                    prev.map((item) =>
                      item.id === confirmArchiveTarget.id
                        ? {
                            ...item,
                            status: item.status === 'Archived' ? 'Active' : 'Archived',
                          }
                        : item
                    )
                  );
                  setConfirmArchiveTarget(null);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* All Registered Emails Modal */}
      {emailsModalClient && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {emailsModalClient.name} — Registered Emails
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {emailsModalClient.emails.map((em, i) => (
                <li key={em} className="p-2 rounded-lg bg-slate-50 border border-slate-100 flex justify-between">
                  <span>{em}</span>
                  {i === 0 && <span className="text-[10px] font-semibold text-blue-600">Primary</span>}
                </li>
              ))}
            </ul>
            <div className="flex justify-end">
              <button
                onClick={() => setEmailsModalClient(null)}
                className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {saveMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {saveMessage}
        </div>
      )}
    </div>
      )}
    </>
  );
}
