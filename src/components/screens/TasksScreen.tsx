import { useState } from 'react';
import { EmployeeItem, TaskItem, TaskStatus } from '../../types';
import { MyTasksScreen } from './MyTasksScreen';
import { TeamTasksScreen } from './TeamTasksScreen';

interface TasksScreenProps {
  role: 'Employee' | 'Manager' | 'Admin' | 'Super Admin';
  currentUserName: string;
  tasks: TaskItem[];
  employees: EmployeeItem[];
  onUpdateStatus: (taskId: string, status: TaskStatus) => void;
  onReassign: (taskId: string, newOwner: string) => void;
  onApproveTask: (taskId: string) => void;
  onSelectTask: (task: TaskItem) => void;
}

export function TasksScreen({
  role,
  currentUserName,
  tasks,
  employees,
  onUpdateStatus,
  onReassign,
  onApproveTask,
  onSelectTask,
}: TasksScreenProps) {
  const canViewTeamTasks = role === 'Manager' || role === 'Admin' || role === 'Super Admin';
  const [activeTab, setActiveTab] = useState<'my' | 'team'>(canViewTeamTasks ? 'team' : 'my');

  const myTasks = tasks.filter((t) => t.owner === currentUserName);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          onClick={() => setActiveTab('my')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
            activeTab === 'my'
              ? 'bg-blue-600 text-white'
              : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          My Tasks ({myTasks.length})
        </button>

        {canViewTeamTasks && (
          <button
            onClick={() => setActiveTab('team')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              activeTab === 'team'
                ? 'bg-blue-600 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            Team Tasks ({tasks.length})
          </button>
        )}
      </div>

      {activeTab === 'my' || !canViewTeamTasks ? (
        <MyTasksScreen
          tasks={myTasks}
          onUpdateStatus={onUpdateStatus}
          onSelectTask={onSelectTask}
        />
      ) : (
        <TeamTasksScreen
          tasks={tasks}
          employees={employees}
          onReassign={onReassign}
          onApproveTask={onApproveTask}
          onSelectTask={onSelectTask}
        />
      )}
    </div>
  );
}
