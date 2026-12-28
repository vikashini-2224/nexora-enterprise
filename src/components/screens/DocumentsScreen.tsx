import { useState, useEffect, useCallback } from 'react';
import { DocumentItem } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  FileText,
  Folder,
  Send,
  Plus,
  Search,
  RefreshCw,
  Eye,
  Download,
  MoreHorizontal,
  X,
} from 'lucide-react';

interface LiveDoc {
  id: string;
  name: string;
  client: string;
  clientId: string;
  year: string;
  docType: string;
  status: string;
  storageProvider: string;
  storagePath: string;
  uploadedAt: string;
  isDemo: boolean;
}

interface LiveClient {
  id: string;
  name: string;
  companyName?: string;
  email: string;
}

export function DocumentsScreen({ documents: initialDocs }: { documents: DocumentItem[] }) {
  const [docs, setDocs] = useState<LiveDoc[]>(() =>
    initialDocs.map((d) => ({
      id: d.id,
      name: d.name,
      client: d.client,
      clientId: '',
      year: d.year,
      docType: d.type || 'General',
      status: d.status,
      storageProvider: 'gdrive',
      storagePath: '',
      uploadedAt: d.updatedAt || '—',
      isDemo: true,
    }))
  );
  const [liveClients, setLiveClients] = useState<LiveClient[]>([]);
  const [selectedClient, setSelectedClient] = useState('');
  const [clientSearch, setClientSearch] = useState('');
  const [selectedYear, setSelectedYear] = useState('2025-26');
  const [docSearch, setDocSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedForSend, setSelectedForSend] = useState<Record<string, boolean>>({});
  const [previewDoc, setPreviewDoc] = useState<LiveDoc | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [draftOpen, setDraftOpen] = useState(false);
  const [draftBody, setDraftBody] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const loadDocsData = useCallback(async () => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) return;
    const [{ data: clientRows }, { data: emailRows }, { data: docRows }] = await Promise.all([
      client.from('clients').select('id, name, company_name').order('name'),
      client.from('client_emails').select('client_id, email'),
      client
        .from('documents')
        .select('id, client_id, name, financial_year, doc_type, storage_provider, storage_path, status, created_at')
        .order('created_at', { ascending: false }),
    ]);

    const emailByClient: Record<string, string> = {};
    (emailRows ?? []).forEach((e: any) => {
      if (!emailByClient[e.client_id]) emailByClient[e.client_id] = e.email;
    });
    const clientNameById: Record<string, string> = {};
    if (clientRows && clientRows.length > 0) {
      const mappedClients = clientRows.map((c: any) => {
        clientNameById[c.id] = c.name;
        return {
          id: c.id,
          name: c.name,
          companyName: c.company_name ?? undefined,
          email: emailByClient[c.id] ?? '',
        };
      });
      setLiveClients(mappedClients);
      setSelectedClient((prev) =>
        prev && mappedClients.some((c) => c.name === prev) ? prev : mappedClients[0].name
      );
    }
    if (docRows) {
      const realDocs = docRows.filter(
        (d: any) => d.storage_path && !String(d.storage_path).startsWith('demo-placeholder')
      );
      setDocs(
        realDocs.map((d: any) => ({
          id: d.id,
          name: d.name,
          client: clientNameById[d.client_id] ?? 'Unknown Client',
          clientId: d.client_id,
          year: d.financial_year ?? '2025-26',
          docType: d.doc_type ?? 'General',
          status: d.status ?? 'Pending',
          storageProvider: d.storage_provider ?? 'gdrive',
          storagePath: d.storage_path ?? '',
          uploadedAt: d.created_at
            ? new Date(d.created_at).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : '—',
          isDemo: !d.storage_path || String(d.storage_path).startsWith('demo-placeholder'),
        }))
      );
    }
  }, []);

  useEffect(() => {
    void loadDocsData();
  }, [loadDocsData]);

  const totalCount = docs.length;
  const approvedCount = docs.filter((d) => d.status === 'Approved').length;
  const pendingCount = docs.filter((d) => d.status === 'Pending' || d.status === 'Received' || d.status === 'Found').length;
  const missingCount = docs.filter((d) => d.status === 'Missing').length;

  const filteredClients = liveClients.filter(
    (c) =>
      c.name.toLowerCase().includes(clientSearch.toLowerCase()) ||
      (c.companyName ?? '').toLowerCase().includes(clientSearch.toLowerCase())
  );

  const clientRecord = liveClients.find((c) => c.name === selectedClient);
  const clientDocs = docs.filter((d) => {
    const matchClient = !selectedClient || d.client === selectedClient;
    const matchYear = selectedYear === 'All' || d.year === selectedYear;
    const matchSearch =
      !docSearch.trim() ||
      d.name.toLowerCase().includes(docSearch.toLowerCase()) ||
      d.docType.toLowerCase().includes(docSearch.toLowerCase());
    const matchStatus = statusFilter === 'All' || d.status === statusFilter;
    return matchClient && matchYear && matchSearch && matchStatus;
  });

  const selectedDocsList = clientDocs.filter((d) => selectedForSend[d.id] && !d.isDemo && d.status === 'Approved');

  const statusBadge = (status: string) => {
    if (status === 'Approved') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (status === 'Missing') return 'bg-red-50 text-red-700 border-red-200';
    if (status === 'Found') return 'bg-blue-50 text-blue-700 border-blue-200';
    return 'bg-amber-50 text-amber-700 border-amber-200';
  };

  return (
    <div className="space-y-4">
      {toast && (
        <div className="fixed bottom-4 right-4 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toast}
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Documents</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Client document folders, Google Drive previews, and verified attachments
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadDocsData()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold self-start"
        >
          <Plus className="w-3.5 h-3.5" /> Add Document
        </button>
      </div>

      {/* Compact Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Total Documents</div>
          <div className="text-xl font-bold text-slate-900 mt-0.5">{totalCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Approved</div>
          <div className="text-xl font-bold text-emerald-700 mt-0.5">{approvedCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Pending Review</div>
          <div className="text-xl font-bold text-amber-700 mt-0.5">{pendingCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
          <div className="text-[11px] font-medium text-slate-500">Missing</div>
          <div className="text-xl font-bold text-red-700 mt-0.5">{missingCount}</div>
        </div>
      </div>

      {/* Responsive Two-Column Workspace */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        {/* Left Panel: Client Folders */}
        <div className="w-full lg:w-60 shrink-0 bg-white rounded-xl border border-slate-200/80 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
            <span>Client Folders</span>
            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px]">
              {liveClients.length}
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Search clients..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div className="space-y-1 max-h-[420px] overflow-y-auto">
            {filteredClients.map((c) => {
              const count = docs.filter((d) => d.client === c.name).length;
              const active = selectedClient === c.name;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedClient(c.name)}
                  className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-left text-xs transition ${
                    active
                      ? 'bg-blue-50 text-blue-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Folder className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <span className="text-[11px] text-slate-400 ml-1">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Panel: Filters & Full-Width Document Table */}
        <div className="flex-1 min-w-0 w-full bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {clientRecord ? clientRecord.name : 'All Clients'}
                {clientRecord?.companyName ? ` — ${clientRecord.companyName}` : ''}
              </h3>
              <p className="text-[11px] text-slate-500">
                {clientRecord?.email || 'No verified email'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Search documents..."
                  className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg w-44"
                />
              </div>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="2025-26">FY 2025-26</option>
                <option value="2024-25">FY 2024-25</option>
                <option value="All">All Years</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="All">All Statuses</option>
                <option value="Approved">Approved</option>
                <option value="Pending">Pending</option>
                <option value="Missing">Missing</option>
              </select>
              <button
                type="button"
                onClick={() => void loadDocsData()}
                title="Refresh"
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Contextual Selection Toolbar */}
          {selectedDocsList.length > 0 && (
            <div className="px-4 py-2.5 bg-blue-50 border-b border-blue-100 flex items-center justify-between text-xs">
              <span className="font-medium text-blue-900">
                {selectedDocsList.length} selected · Recipient: {clientRecord?.email || '—'}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedForSend({})}
                  className="px-2.5 py-1 rounded border border-blue-200 bg-white text-blue-700"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftBody(
                      `Hi ${clientRecord?.name || ''},\n\nPlease find attached:\n${selectedDocsList
                        .map((d) => `- ${d.name}`)
                        .join('\n')}\n\nRegards,\nNexora Enterprise`
                    );
                    setDraftOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-blue-600 text-white font-semibold"
                >
                  <Send className="w-3 h-3" /> Draft Reply
                </button>
              </div>
            </div>
          )}

          {/* Document Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase border-b border-slate-100">
                <tr>
                  <th className="px-3 py-2.5 w-8"></th>
                  <th className="px-3 py-2.5">Document</th>
                  <th className="px-3 py-2.5 hidden md:table-cell">Document Type</th>
                  <th className="px-3 py-2.5 hidden sm:table-cell">Financial Year</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clientDocs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No documents found for {selectedClient || 'this selection'} ({selectedYear}).
                    </td>
                  </tr>
                ) : (
                  clientDocs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          disabled={d.isDemo || d.status !== 'Approved'}
                          checked={Boolean(selectedForSend[d.id])}
                          onChange={(e) =>
                            setSelectedForSend((prev) => ({ ...prev, [d.id]: e.target.checked }))
                          }
                          className="rounded border-slate-300 disabled:opacity-40"
                        />
                      </td>
                      <td className="px-3 py-2.5 max-w-[260px]">
                        <div className="flex items-center gap-2">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate" title={d.name}>
                              {d.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {d.isDemo ? 'Demo' : d.storageProvider} · {d.uploadedAt}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 hidden md:table-cell">{d.docType}</td>
                      <td className="px-3 py-2.5 text-slate-600 hidden sm:table-cell">FY {d.year}</td>
                      <td className="px-3 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full border text-[11px] font-medium ${statusBadge(d.status)}`}>
                          {d.isDemo ? 'Demo' : d.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="inline-flex items-center gap-1 relative">
                          <button
                            type="button"
                            disabled={d.isDemo}
                            title={d.isDemo ? 'Preview disabled for demo records' : 'Preview'}
                            onClick={() => setPreviewDoc(d)}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600 disabled:opacity-30"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={d.isDemo}
                            title={d.isDemo ? 'Download disabled for demo records' : 'Download'}
                            onClick={() =>
                              window.open(`https://drive.google.com/uc?export=download&id=${d.storagePath}`, '_blank')
                            }
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600 disabled:opacity-30"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="More actions"
                            onClick={() => setOpenMenuId((prev) => (prev === d.id ? null : d.id))}
                            className="p-1.5 rounded hover:bg-slate-100 text-slate-600"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>
                          {openMenuId === d.id && (
                            <div className="absolute right-0 top-7 z-20 w-40 bg-white border border-slate-200 rounded-lg shadow-lg py-1 text-left">
                              <button
                                type="button"
                                disabled={d.isDemo}
                                onClick={async () => {
                                  setOpenMenuId(null);
                                  if (!supabase || d.isDemo) return;
                                  const { error } = await supabase
                                    .from('documents')
                                    .update({ status: 'Approved' })
                                    .eq('id', d.id);
                                  if (error) showToast(`Approval failed: ${error.message}`);
                                  else {
                                    showToast(`Approved ${d.name}`);
                                    void loadDocsData();
                                  }
                                }}
                                className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                              >
                                Review & Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setPreviewDoc(d);
                                }}
                                className="w-full px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                              >
                                View Details
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-3xl p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{previewDoc.name}</h3>
                <p className="text-xs text-slate-500">
                  {previewDoc.client} · FY {previewDoc.year} · {previewDoc.status}
                </p>
              </div>
              <button type="button" onClick={() => setPreviewDoc(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              title={previewDoc.name}
              src={`https://drive.google.com/file/d/${previewDoc.storagePath}/preview`}
              className="w-full h-96 rounded-xl border border-slate-200"
            />
          </div>
        </div>
      )}

      {/* Draft Reply Modal */}
      {draftOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-lg p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Draft Reply</h3>
              <button type="button" onClick={() => setDraftOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={5}
              value={draftBody}
              onChange={(e) => setDraftBody(e.target.value)}
              className="w-full border border-slate-200 rounded-lg p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDraftOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
