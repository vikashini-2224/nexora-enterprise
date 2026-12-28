import { useState, useEffect, useCallback } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { isDueDateOverdue, TaskItem } from '../../types';
import {
  RefreshCw,
  Sparkles,
  Inbox,
  AlertCircle,
  UserX,
  Clock,
  FileWarning,
  Eye,
  ArrowUpRight,
} from 'lucide-react';

export function DailySummaryScreen() {
  const [mode, setMode] = useState<'changed' | 'full'>('full');
  const [lastViewed, setLastViewed] = useState('—');
  const [lastRefreshed, setLastRefreshed] = useState('Just now');
  const [hasNewChanges, setHasNewChanges] = useState(false);
  const [query, setQuery] = useState('');
  const [aiAnswer, setAiAnswer] = useState<string | null>(null);
  const [tableFilter, setTableFilter] = useState<'All' | 'New' | 'Overdue' | 'Unassigned' | 'Waiting on Client'>('All');
  const [liveTasks, setLiveTasks] = useState<TaskItem[]>([]);
  const [missingDocsCount, setMissingDocsCount] = useState(0);
  const [needsReviewCount, setNeedsReviewCount] = useState(0);

  const loadSummary = useCallback(async () => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    const { data: sessionData } = await client.auth.getSession();
    if (!sessionData?.session) return;
    const [{ data: reqRows }, { data: clientRows }, { data: empRows }, { data: docRows }, { data: revRows }] = await Promise.all([
      client
        .from('requests')
        .select('id, request_code, subject, request_type, status, priority, due_date, created_at, client_id, owner_id')
        .order('created_at', { ascending: false }),
      client.from('clients').select('id, name'),
      client.from('employees').select('id, full_name'),
      client.from('documents').select('id, status').eq('status', 'Missing'),
      client.from('email_messages').select('id').in('review_status', ['Pending Review', 'In Review', 'Waiting for Information']),
    ]);
    const clientNameById: Record<string, string> = {};
    (clientRows ?? []).forEach((c: any) => { clientNameById[c.id] = c.name; });
    const empNameById: Record<string, string> = {};
    (empRows ?? []).forEach((e: any) => { empNameById[e.id] = e.full_name; });
    if (reqRows) {
      const realReqRows = reqRows.filter(
        (r: any) => !String(r.request_code ?? '').startsWith('DEMO-') && !String(r.subject ?? '').startsWith('[DEMO]')
      );
      setLiveTasks(
        realReqRows.map((r: any) => ({
          id: r.id,
          jiraKey: r.request_code ?? r.id.slice(0, 8),
          client: (r.client_id && clientNameById[r.client_id]) || 'Unknown Client',
          taxType: r.request_type ?? 'General',
          subject: r.subject ?? '',
          owner: (r.owner_id && empNameById[r.owner_id]) || 'Unassigned',
          status: r.status ?? 'New',
          priority: r.priority ?? 'Medium',
          dueDate: r.due_date ?? '',
          ageDays: Math.max(0, Math.floor((Date.now() - new Date(r.created_at).getTime()) / 86400000)),
          overdue: isDueDateOverdue(r.due_date ?? '', r.status ?? 'New'),
          progress: r.status === 'Closed' ? 100 : 50,
        }))
      );
    }
    setMissingDocsCount(docRows?.length ?? 0);
    setNeedsReviewCount(revRows?.length ?? 0);
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const newCount = liveTasks.filter((t) => t.status === 'New' || t.status === 'Assigned').length;
  const overdueCount = liveTasks.filter((t) => t.overdue || isDueDateOverdue(t.dueDate, t.status)).length;
  const unassignedCount = liveTasks.filter((t) => !t.owner || t.owner === 'Unassigned').length;
  const waitingCount = liveTasks.filter((t) => t.status === 'Waiting on Client').length;

  const handleRefresh = () => {
    void loadSummary();
    if (mode === 'changed') {
      setHasNewChanges(false);
    }
    setLastViewed(lastRefreshed);
    setLastRefreshed(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    setMode('changed');
  };

  const handleAsk = (q: string) => {
    const text = q.trim();
    if (!text) return;
    setQuery(text);
    const lower = text.toLowerCase();
    let matches: TaskItem[] = [];
    if (lower.includes('overdue')) {
      matches = liveTasks.filter((t) => t.overdue || isDueDateOverdue(t.dueDate, t.status));
    } else if (lower.includes('unassigned')) {
      matches = liveTasks.filter((t) => !t.owner || t.owner === 'Unassigned');
    } else if (lower.includes('waiting')) {
      matches = liveTasks.filter((t) => t.status === 'Waiting on Client');
    } else if (lower.includes('new')) {
      matches = liveTasks.filter((t) => t.status === 'New' || t.status === 'Assigned');
    } else {
      matches = liveTasks.filter(
        (t) =>
          t.client.toLowerCase().includes(lower) ||
          t.jiraKey.toLowerCase().includes(lower) ||
          t.subject.toLowerCase().includes(lower) ||
          t.owner.toLowerCase().includes(lower)
      );
    }
    if (matches.length > 0) {
      const refs = matches.slice(0, 6).map((m) => `${m.jiraKey} (${m.client} — ${m.status})`).join(', ');
      setAiAnswer(`Found ${matches.length} matching request(s) from live database: ${refs}.`);
    } else {
      setAiAnswer(
        `No matching requests for "${text}". Live totals: ${newCount} new, ${overdueCount} overdue, ${unassignedCount} unassigned, ${waitingCount} waiting on client, ${missingDocsCount} missing documents.`
      );
    }
  };

  const filteredTasks = liveTasks.filter((t) => {
    if (tableFilter === 'New') return t.status === 'New' || t.status === 'Assigned';
    if (tableFilter === 'Overdue') return t.overdue || isDueDateOverdue(t.dueDate, t.status);
    if (tableFilter === 'Unassigned') return !t.owner || t.owner === 'Unassigned';
    if (tableFilter === 'Waiting on Client') return t.status === 'Waiting on Client';
    return true;
  });

  const recentChanges: { title: string; client: string; reqId: string; owner: string; time: string; icon: any; color: string }[] = [];

  const attentionItems = [
    { label: 'Needs Review', count: needsReviewCount, desc: 'Uncertain emails awaiting verification', icon: Eye, color: 'text-amber-600 bg-amber-50' },
    { label: 'Missing Documents', count: missingDocsCount, desc: 'Client documents pending upload', icon: FileWarning, color: 'text-purple-600 bg-purple-50' },
    { label: 'Unassigned', count: unassignedCount, desc: 'Tasks needing an owner', icon: UserX, color: 'text-blue-600 bg-blue-50' },
    { label: 'Overdue', count: overdueCount, desc: 'Crossed due date / Day 4 escalated', icon: AlertCircle, color: 'text-red-600 bg-red-50' },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Daily Digest</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor daily requests, updates and pending actions · Working-day digest at 8:00 AM IST (Asia/Kolkata)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
            <button
              onClick={() => setMode('changed')}
              className={`px-3 py-1.5 rounded-md font-semibold ${
                mode === 'changed' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-600'
              }`}
            >
              What Changed
            </button>
            <button
              onClick={() => setMode('full')}
              className={`px-3 py-1.5 rounded-md font-semibold ${
                mode === 'full' ? 'bg-white text-blue-600 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Full Summary
            </button>
          </div>

          <button
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      {/* Mode Banner */}
      {mode === 'changed' && (
        <div className="text-sm text-slate-700 bg-blue-50/70 border border-blue-100 rounded-xl px-4 py-3 flex items-center justify-between">
          <span>
            {hasNewChanges
              ? `Changes since ${lastViewed} (refreshed at ${lastRefreshed})`
              : "You're all caught up — no changes since your last look."}
          </span>
          <button
            onClick={() => setMode('full')}
            className="text-blue-600 font-semibold hover:underline"
          >
            View Full Summary →
          </button>
        </div>
      )}

      {/* Full Summary KPIs */}
      {mode === 'full' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'New Requests', filter: 'New' as const, sub: 'Since prev 8 AM digest', val: newCount, icon: Inbox, color: 'text-blue-600 bg-blue-50' },
            { label: 'Overdue', filter: 'Overdue' as const, sub: 'Past due & open', val: overdueCount, icon: AlertCircle, color: 'text-red-600 bg-red-50' },
            { label: 'Unassigned', filter: 'Unassigned' as const, sub: 'Needs owner', val: unassignedCount, icon: UserX, color: 'text-amber-600 bg-amber-50' },
            { label: 'Waiting on Client', filter: 'Waiting on Client' as const, sub: 'Requests waiting', val: waitingCount, icon: Clock, color: 'text-purple-600 bg-purple-50' },
          ].map((k) => {
            const Icon = k.icon;
            return (
              <button
                key={k.label}
                onClick={() => setTableFilter(k.filter)}
                className="text-left bg-white rounded-xl border border-slate-200/80 p-4 hover:border-blue-300 transition-colors"
              >
                <div className="flex items-center justify-between text-sm text-slate-500">
                  <span>{k.label}</span>
                  <div className={`p-1.5 rounded-lg ${k.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-3xl font-bold text-slate-900 mt-1">{k.val}</div>
                <div className="text-xs text-slate-400 mt-0.5">{k.sub}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Ask Nexora AI */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Sparkles className="w-4 h-4 text-blue-600" />
          Ask Nexora AI
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(query);
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="What is overdue for Lakshmi Narayanan?"
            className="flex-1 text-xs border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
          >
            Ask AI
          </button>
        </form>
        <div className="flex flex-wrap gap-2 text-[11px] text-slate-500">
          <span>Suggested:</span>
          {['What is overdue for Lakshmi Narayanan?', 'Show unassigned requests', 'Missing documents'].map((s) => (
            <button
              key={s}
              onClick={() => handleAsk(s)}
              className="text-blue-600 hover:underline font-medium"
            >
              {s}
            </button>
          ))}
        </div>
        {aiAnswer && (
          <div className="text-xs bg-blue-50 text-blue-900 p-3 rounded-lg border border-blue-100">
            {aiAnswer}
          </div>
        )}
      </div>

      {/* Recent Changes & Needs Attention */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
          <h3 className="font-semibold text-slate-900 text-sm">Recent Changes</h3>
          <div className="divide-y divide-slate-100">
            {recentChanges.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.reqId} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div className={`p-1.5 rounded-lg ${item.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900">{item.title}</div>
                      <div className="text-slate-500">
                        {item.reqId} · {item.client} · {item.owner}
                      </div>
                    </div>
                  </div>
                  <span className="text-slate-400">{item.time}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
          <h3 className="font-semibold text-slate-900 text-sm">Needs Attention</h3>
          <div className="divide-y divide-slate-100">
            {attentionItems.map((att) => {
              const Icon = att.icon;
              return (
                <div key={att.label} className="py-2.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-3">
                    <div className={`p-1.5 rounded-lg ${att.color}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-slate-900">{att.label}</div>
                      <div className="text-slate-500">{att.desc}</div>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-slate-900">{att.count}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Full Summary Request Table */}
      {mode === 'full' && (
        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-900 text-sm">Request Overview</h3>
            <div className="flex flex-wrap gap-1.5">
              {(['All', 'New', 'Overdue', 'Unassigned', 'Waiting on Client'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setTableFilter(f)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium ${
                    tableFilter === f
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2.5">Request ID</th>
                  <th className="px-4 py-2.5">Client</th>
                  <th className="px-4 py-2.5">Request Type</th>
                  <th className="px-4 py-2.5">Assigned To</th>
                  <th className="px-4 py-2.5">Age</th>
                  <th className="px-4 py-2.5">Due Date</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-blue-600">{t.jiraKey}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{t.client}</td>
                    <td className="px-4 py-3 text-slate-600">{t.taxType}</td>
                    <td className="px-4 py-3 text-slate-700">{t.owner}</td>
                    <td className="px-4 py-3 text-slate-500">{t.ageDays}d</td>
                    <td className="px-4 py-3 text-slate-600">{t.dueDate}</td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium">
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex items-center gap-1 text-blue-600 font-medium cursor-pointer">
                        Open <ArrowUpRight className="w-3 h-3" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
