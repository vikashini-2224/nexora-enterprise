import { useState, useEffect } from 'react';
import { TaskItem } from '../../types';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import {
  Mail,
  Clock,
  UserPlus,
  Hourglass,
  Sparkles,
  ChevronRight,
  ArrowRight,
  Filter,
  Columns3,
  Search,
  Lightbulb,
} from 'lucide-react';

interface DashboardScreenProps {
  tasks: TaskItem[];
  onOpenTask: (task: TaskItem) => void;
}

const DEFAULT_EMPLOYEES = [
  { name: 'Priya Srinivasan', role: 'Employee', color: 'bg-indigo-100 text-indigo-700' },
  { name: 'Arun Kumar', role: 'Employee', color: 'bg-blue-100 text-blue-700' },
  { name: 'Divya Nair', role: 'Employee', color: 'bg-amber-100 text-amber-700' },
  { name: 'Naveen Reddy', role: 'Employee', color: 'bg-emerald-100 text-emerald-700' },
];

export function DashboardScreen({ tasks, onOpenTask }: DashboardScreenProps) {
  const [liveEmployees, setLiveEmployees] = useState(DEFAULT_EMPLOYEES);
  const [requests, setRequests] = useState(() =>
    tasks.map((t) => ({
      id: t.id,
      client: t.client,
      email: '',
      initials: t.client.slice(0, 2).toUpperCase(),
      monoBg: 'bg-blue-100 text-blue-700',
      type: (t as any).requestType ?? 'General',
      typeBg: 'bg-indigo-50 text-indigo-700',
      owner: t.owner || 'Unassigned',
      age: `${t.ageDays}d`,
      status: t.status,
      statusBg:
        t.status === 'Closed'
          ? 'bg-emerald-50 text-emerald-700'
          : t.status === 'Waiting on Client'
          ? 'bg-blue-50 text-blue-700'
          : 'bg-amber-50 text-amber-700',
    }))
  );

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    let active = true;
    const loadDashboard = async () => {
      const { data: sessionData } = await client.auth.getSession();
      if (!active || !sessionData?.session) return;
      const [{ data: empRows }, { data: clientRows }, { data: reqRows, error: reqErr }] = await Promise.all([
        client.from('employees').select('id, full_name, role, status').eq('status', 'Active').eq('role', 'Employee'),
        client.from('clients').select('id, name'),
        client
          .from('requests')
          .select('id, request_code, request_type, status, created_at, owner_id, client_id')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      if (!active) return;
      const empNameById: Record<string, string> = {};
      if (empRows && empRows.length > 0) {
        const colors = ['bg-indigo-100 text-indigo-700', 'bg-blue-100 text-blue-700', 'bg-amber-100 text-amber-700', 'bg-emerald-100 text-emerald-700'];
        empRows.forEach((e: any) => {
          empNameById[e.id] = e.full_name;
        });
        setLiveEmployees(
          empRows.map((e: any, idx: number) => ({
            name: e.full_name,
            role: e.role,
            color: colors[idx % colors.length],
          }))
        );
      }
      const clientNameById: Record<string, string> = {};
      (clientRows ?? []).forEach((c: any) => {
        clientNameById[c.id] = c.name;
      });
      if (!reqErr && reqRows) {
        const realReqRows = reqRows.filter(
          (r: any) => !String(r.request_code ?? '').startsWith('DEMO-')
        );
        setRequests(
          realReqRows.map((r: any) => {
            const clientName = (r.client_id && clientNameById[r.client_id]) || 'Unknown Client';
            const ownerName = (r.owner_id && empNameById[r.owner_id]) || 'Unassigned';
            const ageDays = Math.max(0, Math.floor((Date.now() - new Date(r.created_at).getTime()) / 86400000));
            return {
              id: r.id,
              client: clientName,
              email: r.clients?.company_name ?? '',
              initials: clientName.slice(0, 2).toUpperCase(),
              monoBg: 'bg-blue-100 text-blue-700',
              type: r.request_type ?? 'General',
              typeBg: 'bg-indigo-50 text-indigo-700',
              owner: ownerName,
              age: `${ageDays}d`,
              status: r.status ?? 'New',
              statusBg: r.status === 'Closed' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700',
            };
          })
        );
      }
    };
    void loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const activeTasksList = requests.filter((r) => r.status !== 'Closed');
  const workloadData = liveEmployees.map((emp) => {
    const empTasks = activeTasksList.filter((r) => r.owner === emp.name);
    const overdue = empTasks.filter((r) => String(r.status) === 'Overdue').length;
    const pct = activeTasksList.length > 0 ? Math.round((empTasks.length / activeTasksList.length) * 100) : 0;
    const initials = emp.name
      .split(' ')
      .map((p) => p[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    return { ...emp, assigned: empTasks.length, overdue, pct, initials };
  });

  const [assigningId, setAssigningId] = useState<string | null>(null);
  const [selectedOwner, setSelectedOwner] = useState<string>('Priya Srinivasan');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState({
    type: true,
    owner: true,
    age: true,
    status: true,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 4;

  const filteredRequests = requests.filter((r) => {
    const matchesSearch =
      r.client.toLowerCase().includes(search.toLowerCase()) ||
      r.type.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRequests.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRequests = filteredRequests.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const newCount = requests.filter((r) => r.status === 'New').length;
  const overdueCount = requests.filter((r) => String(r.status) === 'Overdue').length;
  const unassignedCount = requests.filter((r) => r.owner === 'Unassigned').length;
  const waitingCount = requests.filter((r) => r.status === 'Waiting on Client').length;

  const kpis = [
    {
      label: 'New Requests',
      value: newCount,
      badge: 'Live',
      badgeColor: 'bg-emerald-50 text-emerald-700',
      sub: 'from email & portal',
      icon: Mail,
      iconBg: 'bg-indigo-50 text-indigo-600',
      sparkColor: '#6366f1',
      sparkPath: 'M0 18 L14 14 L28 16 L42 9 L56 12 L70 4 L84 8',
    },
    {
      label: 'Overdue',
      value: 7,
      badge: '-30% vs last week ↓',
      badgeColor: 'bg-rose-50 text-rose-700',
      sub: 'needs attention now',
      icon: Clock,
      iconBg: 'bg-rose-50 text-rose-600',
      sparkColor: '#f43f5e',
      sparkPath: 'M0 10 L14 14 L28 8 L42 16 L56 12 L70 18 L84 13',
    },
    {
      label: 'Unassigned',
      value: 9,
      badge: '4 new today',
      badgeColor: 'bg-amber-50 text-amber-700',
      sub: 'awaiting owner',
      icon: UserPlus,
      iconBg: 'bg-amber-50 text-amber-600',
      sparkColor: '#f59e0b',
      sparkPath: 'M0 16 L14 15 L28 12 L42 14 L56 8 L70 11 L84 6',
    },
    {
      label: 'Waiting on Client',
      value: 13,
      badge: '+2 today',
      badgeColor: 'bg-blue-50 text-blue-700',
      sub: 'follow-up scheduled',
      icon: Hourglass,
      iconBg: 'bg-blue-50 text-blue-600',
      sparkColor: '#3b82f6',
      sparkPath: 'M0 14 L14 12 L28 15 L42 8 L56 10 L70 6 L84 9',
    },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs flex flex-col justify-between"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className="text-2xl font-bold text-slate-900">{kpi.value}</span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${kpi.badgeColor}`}>
                      {kpi.badge}
                    </span>
                  </div>
                </div>
                <div className={`p-2 rounded-xl ${kpi.iconBg}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>

              <div className="flex items-end justify-between mt-3">
                <span className="text-[11px] text-slate-500">{kpi.sub}</span>
                <svg width="84" height="22" viewBox="0 0 84 22" fill="none">
                  <path
                    d={kpi.sparkPath}
                    stroke={kpi.sparkColor}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
            </div>
          );
        })}
      </div>

      {/* Middle Row: Employee Workload + Quick Insight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Employee Workload */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-semibold text-slate-900 text-sm">Employee Workload</h2>
              <p className="text-xs text-slate-500">Distribution of active requests</p>
            </div>
            <button
              onClick={() => tasks[0] && onOpenTask(tasks[0])}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              View all <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3.5">
            {workloadData.map((emp) => (
              <div key={emp.name} className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-full font-semibold text-xs flex items-center justify-center shrink-0 ${emp.color}`}>
                  {emp.initials}
                </div>
                <div className="w-36 shrink-0">
                  <div className="text-xs font-semibold text-slate-900 truncate">{emp.name}</div>
                  <div className="text-[11px] text-slate-500 truncate">{emp.role}</div>
                </div>
                <div className="text-xs text-slate-700 w-20 shrink-0">
                  <span className="font-semibold">{emp.assigned}</span>{' '}
                  <span className="text-slate-400">Assigned</span>
                </div>
                <div className="text-xs w-20 shrink-0 flex items-center gap-1.5">
                  <span className={`w-1.5 h-1.5 rounded-full ${emp.overdue > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                  <span className="font-semibold text-slate-800">{emp.overdue}</span>
                  <span className="text-slate-400">Overdue</span>
                </div>
                <div className="flex-1 flex items-center gap-2.5">
                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${emp.pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-semibold text-slate-700 w-8 text-right">{emp.pct}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Insight */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 text-sm mb-2">
            <Sparkles className="w-4 h-4 text-blue-600" />
            Quick Insight
          </div>

          <div className="flex-1 flex items-center justify-between gap-6 py-2">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 36 36" className="w-40 h-40 -rotate-90">
                <circle cx="18" cy="18" r="15.915" fill="none" stroke="#e2e8f0" strokeWidth="3.8" />
                <circle cx="18" cy="18" r="15.915" fill="none" stroke="#2563eb" strokeWidth="3.8" strokeDasharray="43 57" />
                <circle cx="18" cy="18" r="15.915" fill="none" stroke="#60a5fa" strokeWidth="3.8" strokeDasharray="26 74" strokeDashoffset="-43" />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-3xl font-bold text-slate-900 leading-none">51</span>
                <span className="text-[11px] text-slate-500 mt-1.5">Active Requests</span>
              </div>
            </div>

            <div className="flex-1 space-y-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-600" /> In Progress
                </span>
                <span className="font-semibold text-slate-900 text-sm">22</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-blue-400" /> Waiting on Client
                </span>
                <span className="font-semibold text-slate-900 text-sm">13</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-600">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300" /> Completed
                </span>
                <span className="font-semibold text-slate-900 text-sm">16</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Requests */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900 text-sm">Recent Requests</h2>
            <p className="text-xs text-slate-500">Latest emails converted to tasks</p>
          </div>
          <div className="flex items-center gap-2 relative">
            {/* Filter Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowFilterMenu((v) => !v);
                  setShowColumnsMenu(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium ${
                  statusFilter !== 'All'
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Filter className="w-3.5 h-3.5" />
                {statusFilter === 'All' ? 'Filter' : statusFilter}
              </button>
              {showFilterMenu && (
                <div className="absolute right-0 mt-1.5 w-44 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-20">
                  {['All', 'New', 'In Progress', 'Waiting on Client', 'Overdue'].map((st) => (
                    <button
                      key={st}
                      onClick={() => {
                        setStatusFilter(st);
                        setCurrentPage(1);
                        setShowFilterMenu(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium ${
                        statusFilter === st
                          ? 'bg-blue-50 text-blue-700'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Columns Dropdown */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowColumnsMenu((v) => !v);
                  setShowFilterMenu(false);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                <Columns3 className="w-3.5 h-3.5" /> Columns
              </button>
              {showColumnsMenu && (
                <div className="absolute right-0 mt-1.5 w-44 bg-white rounded-xl border border-slate-200 shadow-lg p-2 z-20 space-y-1">
                  {(
                    [
                      ['type', 'Type'],
                      ['owner', 'Employee Owner'],
                      ['age', 'Age'],
                      ['status', 'Status'],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 px-2 py-1 rounded-md text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={visibleCols[key]}
                        onChange={() =>
                          setVisibleCols((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                        className="accent-blue-600 rounded"
                      />
                      {label}
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search client or type..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50/70 text-slate-500 text-[11px] uppercase">
              <tr>
                <th className="px-5 py-2.5">Client</th>
                {visibleCols.type && <th className="px-5 py-2.5">Type</th>}
                {visibleCols.owner && <th className="px-5 py-2.5">Employee Owner</th>}
                {visibleCols.age && <th className="px-5 py-2.5">Age</th>}
                {visibleCols.status && <th className="px-5 py-2.5">Status</th>}
                <th className="px-5 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRequests.map((req) => (
                <tr key={req.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-7 h-7 rounded-full font-bold text-[11px] flex items-center justify-center shrink-0 ${req.monoBg}`}>
                        {req.initials}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 text-xs">{req.client}</div>
                        <div className="text-[11px] text-slate-400">{req.email}</div>
                      </div>
                    </div>
                  </td>
                  {visibleCols.type && (
                    <td className="px-5 py-3">
                      <span className={`text-[11px] font-medium px-2.5 py-1 rounded-md ${req.typeBg}`}>
                        {req.type}
                      </span>
                    </td>
                  )}
                  {visibleCols.owner && (
                    <td className="px-5 py-3 text-xs font-medium text-slate-700">{req.owner}</td>
                  )}
                  {visibleCols.age && (
                    <td className="px-5 py-3 text-xs text-slate-500">{req.age}</td>
                  )}
                  {visibleCols.status && (
                    <td className="px-5 py-3">
                      <span className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full ${req.statusBg}`}>
                        {req.status}
                      </span>
                    </td>
                  )}
                  <td className="px-5 py-3 text-right">
                    {req.owner === 'Unassigned' ? (
                      <button
                        onClick={() => {
                          setAssigningId(req.id);
                          setSelectedOwner('S. Ramirez');
                        }}
                        className="px-3.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                      >
                        Assign
                      </button>
                    ) : (
                      <button
                        onClick={() => tasks[0] && onOpenTask(tasks[0])}
                        className="px-3.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                      >
                        View
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {filteredRequests.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredRequests.length)} of {filteredRequests.length} requests
          </span>
          <div className="flex items-center gap-1">
            <button
              disabled={safePage === 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              Prev
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <button
                key={p}
                onClick={() => setCurrentPage(p)}
                className={`w-7 h-7 rounded-md font-medium ${
                  safePage === p
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {p}
              </button>
            ))}
            <button
              disabled={safePage === totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="px-2.5 py-1 rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Assign Employee Modal */}
      {assigningId && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 backdrop-blur-2xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Assign Employee</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Select an employee to own{' '}
                <span className="font-semibold text-slate-700">
                  {requests.find((r) => r.id === assigningId)?.client}
                </span>
              </p>
            </div>

            <div className="space-y-1.5">
              {['S. Ramirez', 'J. Chen', 'P. Patel', "L. O'Connor"].map((emp) => (
                <label
                  key={emp}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    selectedOwner === emp
                      ? 'border-blue-500 bg-blue-50 text-blue-800'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{emp}</span>
                  <input
                    type="radio"
                    name="assign-owner"
                    checked={selectedOwner === emp}
                    onChange={() => setSelectedOwner(emp)}
                    className="accent-blue-600"
                  />
                </label>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => setAssigningId(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setRequests((prev) =>
                    prev.map((r) =>
                      r.id === assigningId
                        ? {
                            ...r,
                            owner: selectedOwner,
                            status: 'In Progress',
                            statusBg: 'bg-amber-50 text-amber-700',
                          }
                        : r
                    )
                  );
                  setAssigningId(null);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
              >
                Confirm Assign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
