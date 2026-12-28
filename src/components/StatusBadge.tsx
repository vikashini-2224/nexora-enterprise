import { Priority, TaskStatus } from '../types';

export function StatusBadge({ status, overdue }: { status: TaskStatus; overdue?: boolean }) {
  const styles: Record<TaskStatus, string> = {
    New: 'bg-sky-50 text-sky-700',
    Assigned: 'bg-indigo-50 text-indigo-700',
    'In Progress': 'bg-blue-50 text-blue-700',
    'Needs Review': 'bg-amber-50 text-amber-700',
    'Waiting on Client': 'bg-purple-50 text-purple-700',
    Replied: 'bg-teal-50 text-teal-700',
    Closed: 'bg-emerald-50 text-emerald-700',
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <span className={`text-xs font-medium px-2.5 py-1 rounded-md ${styles[status]}`}>
        {status}
      </span>
      {overdue && status !== 'Closed' && (
        <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-red-50 text-red-700">
          Overdue
        </span>
      )}
    </div>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const styles: Record<Priority, { pill: string; dot: string }> = {
    High: { pill: 'text-red-700 bg-red-50', dot: 'bg-red-500' },
    Medium: { pill: 'text-amber-700 bg-amber-50', dot: 'bg-amber-500' },
    Low: { pill: 'text-slate-600 bg-slate-100', dot: 'bg-slate-400' },
  };
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md ${styles[priority].pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${styles[priority].dot}`} />
      {priority}
    </span>
  );
}
