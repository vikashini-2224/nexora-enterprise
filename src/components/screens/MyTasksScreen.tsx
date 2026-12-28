import { useState } from 'react';
import { TaskItem, TaskStatus, isDueDateOverdue } from '../../types';
import { PriorityBadge, StatusBadge } from '../StatusBadge';
import {
  Search,
  CheckCircle2,
  MoreHorizontal,
  LayoutList,
  Columns,
  Calendar,
  AlertCircle,
  Clock,
  CheckSquare,
} from 'lucide-react';

interface MyTasksScreenProps {
  tasks: TaskItem[];
  onUpdateStatus: (taskId: string, status: TaskStatus) => void;
  onSelectTask: (task: TaskItem) => void;
}

export function MyTasksScreen({ tasks, onUpdateStatus, onSelectTask }: MyTasksScreenProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'calendar'>('list');

  const totalCount = tasks.length;
  const inProgressCount = tasks.filter((t) => t.status === 'In Progress').length;
  const overdueCount = tasks.filter(
    (t) => t.overdue || isDueDateOverdue(t.dueDate, t.status)
  ).length;
  const completedCount = tasks.filter((t) => t.status === 'Closed').length;

  const [page, setPage] = useState(1);
  const pageSize = 10;

  const filtered = tasks.filter((t) => {
    const matchesSearch =
      t.subject.toLowerCase().includes(search.toLowerCase()) ||
      t.client.toLowerCase().includes(search.toLowerCase()) ||
      t.jiraKey.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'All' || t.status === statusFilter;
    const matchesPriority = priorityFilter === 'All' || t.priority === priorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const tabs = ['All', 'Assigned', 'In Progress', 'Waiting on Client', 'Replied', 'Closed'];
  const kanbanColumns: { title: string; statuses: TaskStatus[] }[] = [
    { title: 'To Do', statuses: ['New', 'Assigned'] },
    { title: 'In Progress', statuses: ['In Progress'] },
    { title: 'Waiting for Client', statuses: ['Waiting on Client'] },
    { title: 'Internal Review', statuses: ['Needs Review', 'Replied'] },
    { title: 'Completed', statuses: ['Closed'] },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Total Tasks</span>
            <CheckSquare className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{totalCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>In Progress</span>
            <Clock className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{inProgressCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Overdue</span>
            <AlertCircle className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-bold text-red-600 mt-1">{overdueCount}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Completed</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{completedCount}</div>
        </div>
      </div>

      {/* Filters + View Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((tab) => {
            const count =
              tab === 'All'
                ? tasks.length
                : tasks.filter((t) => t.status === tab).length;
            return (
              <button
                key={tab}
                onClick={() => setStatusFilter(tab)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  statusFilter === tab
                    ? 'bg-blue-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>{tab}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-semibold ${
                    statusFilter === tab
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

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
          >
            <option value="All">All Priorities</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search client or task..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-md ${
                viewMode === 'list' ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
              }`}
              title="List View"
            >
              <LayoutList className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('kanban')}
              className={`p-1.5 rounded-md ${
                viewMode === 'kanban' ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
              }`}
              title="Kanban View"
            >
              <Columns className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('calendar')}
              className={`p-1.5 rounded-md ${
                viewMode === 'calendar' ? 'bg-blue-50 text-blue-600' : 'text-slate-500'
              }`}
              title="Calendar View"
            >
              <Calendar className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* LIST VIEW */}
      {viewMode === 'list' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
              <tr>
                <th className="px-5 py-3">Task</th>
                <th className="px-5 py-3">Client</th>
                <th className="px-5 py-3">Due Date</th>
                <th className="px-5 py-3">Priority</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginated.map((task) => (
                <tr
                  key={task.id}
                  onClick={() => onSelectTask(task)}
                  className="hover:bg-slate-50/70 cursor-pointer"
                >
                  <td className="px-5 py-3.5">
                    <div className="font-medium text-slate-900">{task.subject}</div>
                    <div className="text-xs text-slate-500">
                      {task.jiraKey} · {task.taxType}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 font-medium text-slate-700">{task.client}</td>
                  <td className="px-5 py-3.5 text-slate-600">{task.dueDate}</td>
                  <td className="px-5 py-3.5">
                    <PriorityBadge priority={task.priority} />
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge
                      status={task.status}
                      overdue={task.overdue || isDueDateOverdue(task.dueDate, task.status)}
                    />
                  </td>
                  <td
                    className="px-5 py-3.5 text-right"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {task.status !== 'Closed' ? (
                      <div className="relative inline-block group">
                        <button
                          className="p-1.5 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                          aria-label="Task actions"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        <div className="hidden group-hover:block absolute right-0 top-full pt-1 z-20">
                          <div className="w-36 bg-white rounded-xl border border-slate-200 shadow-lg p-1">
                            <button
                              onClick={() => onUpdateStatus(task.id, 'Closed')}
                              className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Close Task
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Locked</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>
              Showing {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filtered.length)} of {filtered.length} requests
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  className={`px-2.5 py-1 rounded border text-xs font-medium ${
                    p === safePage
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KANBAN VIEW */}
      {viewMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {kanbanColumns.map((col) => {
            const colTasks = filtered.filter((t) => col.statuses.includes(t.status));
            return (
              <div
                key={col.title}
                className="bg-slate-100/70 rounded-xl p-3 border border-slate-200/70 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>{col.title}</span>
                  <span className="bg-white px-2 py-0.5 rounded-full text-[11px] text-slate-600">
                    {colTasks.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {colTasks.map((task) => (
                    <div
                      key={task.id}
                      onClick={() => onSelectTask(task)}
                      className="bg-white p-3 rounded-lg border border-slate-200/80 shadow-2xs space-y-2 cursor-pointer hover:border-blue-300"
                    >
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-blue-600">{task.jiraKey}</span>
                        <span>{task.dueDate}</span>
                      </div>
                      <div className="text-xs font-semibold text-slate-900">{task.subject}</div>
                      <div className="text-[11px] text-slate-500">{task.client}</div>
                      <div className="flex items-center justify-between pt-1">
                        <PriorityBadge priority={task.priority} />
                        <span className="text-[11px] text-slate-500">{task.owner}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CALENDAR VIEW */}
      {viewMode === 'calendar' && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="text-sm font-semibold text-slate-900">
            Upcoming Deadlines (April – May 2026)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((task) => (
              <div
                key={task.id}
                onClick={() => onSelectTask(task)}
                className="p-3.5 rounded-xl border border-slate-200 hover:border-blue-300 cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-blue-600">{task.dueDate}</span>
                  <PriorityBadge priority={task.priority} />
                </div>
                <div className="text-xs font-semibold text-slate-900">{task.subject}</div>
                <div className="text-[11px] text-slate-500">
                  {task.client} · {task.owner}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
