import { useState } from 'react';
import { EmployeeItem, TaskItem, isDueDateOverdue } from '../../types';
import { PriorityBadge, StatusBadge } from '../StatusBadge';
import { AlertCircle, CheckCircle2, UserPlus, Users } from 'lucide-react';

interface TeamTasksScreenProps {
  tasks: TaskItem[];
  employees: EmployeeItem[];
  onReassign: (taskId: string, newOwner: string) => void;
  onApproveTask: (taskId: string) => void;
  onSelectTask: (task: TaskItem) => void;
}

export function TeamTasksScreen({
  tasks,
  employees,
  onReassign,
  onApproveTask,
  onSelectTask,
}: TeamTasksScreenProps) {
  const [selectedEmployee, setSelectedEmployee] = useState<string>('All');
  const [onlyOverdue, setOnlyOverdue] = useState(false);

  const unassignedTasks = tasks.filter((t) => !t.owner || t.owner === 'Unassigned');
  const reviewQueue = tasks.filter(
    (t) => t.status === 'Needs Review' || t.status === 'Replied'
  );
  const overdueTasks = tasks.filter(
    (t) => t.overdue || isDueDateOverdue(t.dueDate, t.status)
  );

  const [page, setPage] = useState(1);
  const pageSize = 10;

  const filteredTasks = tasks.filter((t) => {
    const matchesEmp = selectedEmployee === 'All' || t.owner === selectedEmployee;
    const matchesOverdue =
      !onlyOverdue || t.overdue || isDueDateOverdue(t.dueDate, t.status);
    return matchesEmp && matchesOverdue;
  });

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedTasks = filteredTasks.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <div className="space-y-6">
      {/* Team Workload Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Unassigned Queue</span>
            <UserPlus className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{unassignedTasks.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Overdue Monitoring</span>
            <AlertCircle className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-bold text-red-600 mt-1">{overdueTasks.length}</div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200/80 p-4">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Manager Review Queue</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-2xl font-bold text-blue-600 mt-1">{reviewQueue.length}</div>
        </div>
      </div>

      {/* Employee Workload Table */}
      <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-900">
          Employee Workload
        </div>
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-500 uppercase">
            <tr>
              <th className="px-5 py-2.5">Employee</th>
              <th className="px-5 py-2.5">Open Tasks</th>
              <th className="px-5 py-2.5">Overdue</th>
              <th className="px-5 py-2.5">Workload</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {employees.map((emp) => (
              <tr key={emp.id} className="hover:bg-slate-50/70">
                <td className="px-5 py-3 font-medium text-slate-900">
                  {emp.name}{' '}
                  <span className="text-slate-400 font-normal">· {emp.role}</span>
                </td>
                <td className="px-5 py-3 font-semibold text-slate-800">{emp.openTasks}</td>
                <td className="px-5 py-3">
                  {emp.overdueTasks > 0 ? (
                    <span className="text-red-600 font-semibold">{emp.overdueTasks}</span>
                  ) : (
                    <span className="text-slate-400">0</span>
                  )}
                </td>
                <td className="px-5 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-600"
                        style={{ width: `${emp.workload}%` }}
                      />
                    </div>
                    <span className="text-slate-600">{emp.workload}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Manager Review Queue */}
      {reviewQueue.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 font-semibold text-sm text-slate-900">
            Manager Review Queue
          </div>
          <div className="divide-y divide-slate-100">
            {reviewQueue.map((task) => (
              <div
                key={task.id}
                className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50/70"
              >
                <div
                  onClick={() => onSelectTask(task)}
                  className="cursor-pointer"
                >
                  <div className="text-xs font-semibold text-slate-900">
                    {task.jiraKey} · {task.subject}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {task.client} · Owner: {task.owner}
                  </div>
                </div>
                <button
                  onClick={() => onApproveTask(task.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* All Team Tasks + Assign / Reassign */}
      <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="font-semibold text-sm text-slate-900">
            All Team Tasks (Assign &amp; Reassign)
          </div>
          <div className="flex items-center gap-2">
            <select
              value={selectedEmployee}
              onChange={(e) => setSelectedEmployee(e.target.value)}
              className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
            >
              <option value="All">All Employees</option>
              {employees.map((e) => (
                <option key={e.id} value={e.name}>
                  {e.name}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyOverdue}
                onChange={(e) => setOnlyOverdue(e.target.checked)}
                className="accent-blue-600 rounded"
              />
              Overdue only
            </label>
          </div>
        </div>

        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 text-slate-500 uppercase">
            <tr>
              <th className="px-5 py-2.5">Task</th>
              <th className="px-5 py-2.5">Client</th>
              <th className="px-5 py-2.5">Priority</th>
              <th className="px-5 py-2.5">Status</th>
              <th className="px-5 py-2.5">Assignee</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {paginatedTasks.map((task) => (
              <tr
                key={task.id}
                onClick={() => onSelectTask(task)}
                className="hover:bg-slate-50/70 cursor-pointer"
              >
                <td className="px-5 py-3">
                  <div className="font-semibold text-slate-900">{task.subject}</div>
                  <div className="text-[11px] text-slate-500">{task.jiraKey}</div>
                </td>
                <td className="px-5 py-3 text-slate-700">{task.client}</td>
                <td className="px-5 py-3">
                  <PriorityBadge priority={task.priority} />
                </td>
                <td className="px-5 py-3">
                  <StatusBadge
                    status={task.status}
                    overdue={task.overdue || isDueDateOverdue(task.dueDate, task.status)}
                  />
                </td>
                <td
                  className="px-5 py-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <select
                    value={task.owner}
                    onChange={(e) => onReassign(task.id, e.target.value)}
                    className="border border-slate-200 rounded-lg px-2 py-1 text-xs text-slate-800 bg-white"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.name}>
                        {e.name}
                      </option>
                    ))}
                    <option value="Unassigned">Unassigned</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing {filteredTasks.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredTasks.length)} of {filteredTasks.length} requests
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
    </div>
  );
}
