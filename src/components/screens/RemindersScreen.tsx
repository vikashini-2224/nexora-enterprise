import { useState, useEffect } from 'react';
import { ReminderItem } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  BellRing,
  AlertTriangle,
  Clock,
  Pause,
  Play,
  FastForward,
  Send,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';

interface TaskReminderRow {
  id: string;
  taskId: string;
  client: string;
  type: string;
  owner: string;
  ageDays: number;
  lastSent: string;
  status: 'Scheduled' | 'Day 2 Sent' | 'Day 4 Escalated';
  paused: boolean;
  sentDay2: boolean;
  sentDay4: boolean;
}

function calcNextDue(ageDays: number, owner: string, paused: boolean): string {
  if (paused || ageDays >= 4) return '—';
  const base = new Date('2026-12-27T00:00:00');
  const daysToAdd = ageDays < 2 ? 2 - ageDays : 4 - ageDays;
  base.setDate(base.getDate() + daysToAdd);
  const dateLabel = base.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
  const recipient = ageDays < 2 ? owner : 'Vikashini (Manager)';
  return `${dateLabel} · ${recipient}`;
}

export function RemindersScreen({
  reminders: initialReminders,
  onSelectTask,
}: {
  reminders: ReminderItem[];
  onSelectTask?: (taskId: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<'tasks' | 'missing' | 'history'>('tasks');
  const [ownerFilter, setOwnerFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);

  const [taskReminders, setTaskReminders] = useState<TaskReminderRow[]>(() =>
    !isSupabaseConfigured
      ? initialReminders.map((r) => ({
          id: r.id,
          taskId: (r as any).taskKey ?? r.id,
          client: r.client,
          type: 'General',
          owner: (r as any).assignee ?? 'Priya Srinivasan',
          ageDays: r.status === 'Day 4 Escalated' ? 4 : r.status === 'Day 2 Sent' ? 2 : 1,
          lastSent: '—',
          status: r.status === 'Day 4 Escalated' ? 'Day 4 Escalated' : r.status === 'Day 2 Sent' ? 'Day 2 Sent' : 'Scheduled',
          paused: false,
          sentDay2: r.status === 'Day 2 Sent' || r.status === 'Day 4 Escalated',
          sentDay4: r.status === 'Day 4 Escalated',
        }))
      : []
  );

  const [missingDocs, setMissingDocs] = useState<any[]>([]);

  const [history, setHistory] = useState<{ event: string; time: string }[]>([]);

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    let active = true;
    const loadReminders = async () => {
      const { data: sessionData } = await client.auth.getSession();
      if (!active || !sessionData?.session) return;
      const [{ data: remRows }, { data: reqRows }, { data: clientRows }, { data: empRows }, { data: docRows }] = await Promise.all([
        client
          .from('reminders')
          .select('id, request_id, stage, paused, scheduled_for, status')
          .order('scheduled_for', { ascending: true }),
        client.from('requests').select('id, request_code, request_type, status, created_at, client_id, owner_id'),
        client.from('clients').select('id, name'),
        client.from('employees').select('id, full_name'),
        client.from('documents').select('id, file_name, status, client_id').eq('status', 'Missing'),
      ]);
      if (!active) return;
      const clientNameById: Record<string, string> = {};
      (clientRows ?? []).forEach((c: any) => { clientNameById[c.id] = c.name; });
      const empNameById: Record<string, string> = {};
      (empRows ?? []).forEach((e: any) => { empNameById[e.id] = e.full_name; });
      const reqById: Record<string, any> = {};
      (reqRows ?? []).forEach((rq: any) => { reqById[rq.id] = rq; });
      if (remRows) {
        setTaskReminders(
          remRows.map((r: any) => {
            const req = reqById[r.request_id] ?? {};
            const ageDays = req.created_at
              ? Math.max(0, Math.floor((Date.now() - new Date(req.created_at).getTime()) / 86400000))
              : 0;
            const stageNum = Number(r.stage ?? 2);
            return {
              id: r.id,
              taskId: req.request_code ?? r.request_id?.slice(0, 8) ?? 'REQ',
              client: (req.client_id && clientNameById[req.client_id]) || 'Unknown Client',
              type: req.request_type ?? 'General',
              owner: (req.owner_id && empNameById[req.owner_id]) || 'Unassigned',
              ageDays,
              lastSent: r.scheduled_for ? new Date(r.scheduled_for).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—',
              status: stageNum >= 4 ? 'Day 4 Escalated' : r.status === 'Sent' ? 'Day 2 Sent' : 'Scheduled',
              paused: Boolean(r.paused),
              sentDay2: stageNum >= 2 && r.status === 'Sent',
              sentDay4: stageNum >= 4 && r.status === 'Sent',
            };
          })
        );
      }
      if (docRows) {
        setMissingDocs(
          docRows.map((d: any) => ({
            id: d.id,
            name: d.file_name,
            client: d.clients?.name ?? 'Unknown Client',
            status: d.status,
            paused: false,
          }))
        );
      }
    };
    void loadReminders();
    return () => {
      active = false;
    };
  }, []);

  const [draftDocId, setDraftDocId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [draftApproved, setDraftApproved] = useState(false);

  const handleSimulateNextDay = () => {
    const newEvents: { event: string; time: string }[] = [];
    setTaskReminders((prev) =>
      prev.map((r) => {
        if (r.paused) return r;
        const nextAge = r.ageDays + 1;
        let nextStatus = r.status;
        let nextLastSent = r.lastSent;
        let sentDay2 = r.sentDay2;
        let sentDay4 = r.sentDay4;

        if (nextAge >= 2 && !sentDay2) {
          sentDay2 = true;
          nextStatus = 'Day 2 Sent';
          nextLastSent = 'Day 2 Reminder (Simulated)';
          newEvents.push({
            event: `${r.taskId}: Day 2 Owner Reminder sent to ${r.owner} (Simulated)`,
            time: 'Simulated +1d',
          });
        } else if (nextAge >= 4 && !sentDay4) {
          sentDay4 = true;
          nextStatus = 'Day 4 Escalated';
          nextLastSent = 'Day 4 Alert (Simulated)';
          newEvents.push({
            event: `${r.taskId}: Day 4 Manager Alert sent to Vikashini (Simulated)`,
            time: 'Simulated +1d',
          });
        }
        return { ...r, ageDays: nextAge, status: nextStatus, lastSent: nextLastSent, sentDay2, sentDay4 };
      })
    );
    if (newEvents.length > 0) {
      setHistory((prev) => [...newEvents, ...prev]);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
            <BellRing className="w-4 h-4 text-blue-600" /> Day 2: Remind Owner (Auto)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
            <AlertTriangle className="w-4 h-4 text-amber-600" /> Day 4: Alert Vikashini (Auto)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Clock className="w-4 h-4 text-slate-400" /> Calendar days · Test Mode (Simulated)
          </span>
        </div>

        <button
          onClick={handleSimulateNextDay}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 self-start"
        >
          <FastForward className="w-3.5 h-3.5" /> Simulate next day
        </button>
      </div>

      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('tasks')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            activeTab === 'tasks' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Task Reminders ({taskReminders.length})
        </button>
        <button
          onClick={() => setActiveTab('missing')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            activeTab === 'missing' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          Missing Documents ({missingDocs.length})
        </button>
        <button
          onClick={() => setActiveTab('history')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            activeTab === 'history' ? 'bg-blue-600 text-white' : 'bg-white border border-slate-200 text-slate-600'
          }`}
        >
          History ({history.length})
        </button>
      </div>

      {activeTab === 'tasks' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter by Owner"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
            >
              <option value="All">All Owners</option>
              <option value="Priya Srinivasan">Priya Srinivasan</option>
              <option value="Arun Kumar">Arun Kumar</option>
              <option value="Divya Nair">Divya Nair</option>
              <option value="Naveen Reddy">Naveen Reddy</option>
            </select>
            <select
              aria-label="Filter by Status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
            >
              <option value="All">All Statuses</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Day 2 Sent">Day 2 Sent</option>
              <option value="Day 4 Escalated">Day 4 Escalated</option>
              <option value="Paused">Paused</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/80 overflow-x-auto">
            <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-3">Task ID</th>
                <th className="px-4 py-3">Client</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Age</th>
                <th className="px-4 py-3">Last Sent</th>
                <th className="px-4 py-3">Next Due</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {taskReminders
                .filter((r) => {
                  const effStatus = r.paused ? 'Paused' : r.status;
                  return (
                    (ownerFilter === 'All' || r.owner === ownerFilter) &&
                    (statusFilter === 'All' || effStatus === statusFilter)
                  );
                })
                .sort((a, b) => (a.status === 'Day 4 Escalated' ? -1 : b.status === 'Day 4 Escalated' ? 1 : 0))
                .map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      onClick={() => onSelectTask?.(r.id)}
                      className="font-semibold text-blue-600 hover:underline"
                    >
                      {r.taskId}
                    </button>
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{r.client}</td>
                  <td className="px-4 py-3 text-slate-600">{r.type}</td>
                  <td className="px-4 py-3 text-slate-700">{r.owner}</td>
                  <td className="px-4 py-3 text-slate-600">{r.ageDays}d</td>
                  <td className="px-4 py-3 text-slate-500">{r.lastSent}</td>
                  <td className="px-4 py-3 text-slate-700 font-medium">
                    {calcNextDue(r.ageDays, r.owner, r.paused)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md font-medium whitespace-nowrap ${
                        r.paused
                          ? 'bg-slate-100 text-slate-500'
                          : r.status === 'Day 4 Escalated'
                          ? 'bg-red-50 text-red-700'
                          : r.status === 'Day 2 Sent'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {r.paused ? 'Paused' : r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                    <button
                      disabled={!r.paused && r.ageDays >= 4}
                      onClick={() => {
                        setTaskReminders((prev) =>
                          prev.map((item) =>
                            item.id === r.id ? { ...item, paused: !item.paused } : item
                          )
                        );
                        setHistory((prev) => [
                          { event: `${r.taskId}: Reminder ${r.paused ? 'Resumed' : 'Paused'} by Vikashini`, time: 'Just now' },
                          ...prev,
                        ]);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      {r.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                      {r.paused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      onClick={() => setConfirmResetId(r.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                      title="Reset Timer"
                    >
                      <RotateCcw className="w-3 h-3" /> Reset Timer
                    </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {activeTab === 'missing' && (
        <div className="bg-white rounded-xl border border-slate-200/80 divide-y divide-slate-100 text-xs">
          {missingDocs.map((doc) => (
            <div key={doc.id} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-semibold text-slate-900">{doc.name}</div>
                <div className="text-slate-500">
                  {doc.client} · FY {doc.year} {doc.paused ? '· Paused' : ''}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setDraftDocId(doc.id);
                    setDraftText(
                      `Hi ${doc.client},\n\nPlease upload ${doc.name} for FY ${doc.year} at your earliest convenience.\n\nThanks,\nNexora Accounting`
                    );
                    setDraftApproved(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
                >
                  Draft Reminder
                </button>
                <button
                  onClick={() =>
                    setMissingDocs((prev) =>
                      prev.map((d) => (d.id === doc.id ? { ...d, paused: !d.paused } : d))
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700"
                >
                  {doc.paused ? 'Resume' : 'Pause'}
                </button>
                <button
                  onClick={() => {
                    setMissingDocs((prev) => prev.filter((d) => d.id !== doc.id));
                    setHistory((prev) => [
                      { event: `${doc.client}: ${doc.name} marked received (Reminders stopped)`, time: 'Just now' },
                      ...prev,
                    ]);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Mark Received
                </button>
              </div>
            </div>
          ))}
          {missingDocs.length === 0 && (
            <div className="p-8 text-center text-slate-400">No missing documents.</div>
          )}
        </div>
      )}

      {activeTab === 'history' && (
        <div className="bg-white rounded-xl border border-slate-200/80 divide-y divide-slate-100 text-xs">
          {history.map((h, i) => (
            <div key={i} className="px-4 py-3 flex justify-between">
              <span className="text-slate-800">{h.event}</span>
              <span className="text-slate-400">{h.time}</span>
            </div>
          ))}
        </div>
      )}

      {draftDocId && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Client Reminder Draft (Simulated)</h3>
            <textarea
              rows={5}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              className="w-full border border-slate-200 rounded-lg p-3"
            />
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draftApproved}
                onChange={(e) => setDraftApproved(e.target.checked)}
                className="accent-blue-600"
              />
              I approve sending this reminder
            </label>
            <div className="flex justify-end gap-2">
              <button onClick={() => setDraftDocId(null)} className="px-3 py-1.5 rounded-lg border border-slate-200">
                Cancel
              </button>
              <button
                disabled={!draftApproved}
                onClick={() => {
                  setHistory((prev) => [
                    { event: `Client reminder approved & sent (Simulated)`, time: 'Just now' },
                    ...prev,
                  ]);
                  setDraftDocId(null);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white font-semibold"
              >
                <Send className="w-3.5 h-3.5" /> Approve &amp; Send
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmResetId && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4 text-xs">
            <h3 className="text-sm font-bold text-slate-900">Reset Reminder Timer?</h3>
            <p className="text-slate-600">This will reset the inactivity counter to Day 0.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setConfirmResetId(null)} className="px-3 py-1.5 rounded-lg border border-slate-200">
                Cancel
              </button>
              <button
                onClick={() => {
                  setTaskReminders((prev) =>
                    prev.map((item) =>
                      item.id === confirmResetId
                        ? { ...item, ageDays: 0, status: 'Scheduled', sentDay2: false, sentDay4: false }
                        : item
                    )
                  );
                  setHistory((prev) => [
                    { event: `Inactivity timer reset by Vikashini`, time: 'Just now' },
                    ...prev,
                  ]);
                  setConfirmResetId(null);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 text-white font-semibold"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
