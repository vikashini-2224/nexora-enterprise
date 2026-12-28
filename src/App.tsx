import { useState, useEffect } from 'react';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { ScreenId, TaskItem, TaskStatus, WorkflowStatus } from './types';
import {
  mockClients,
  mockDocuments,
  mockEmails,
  mockEmployees,
  mockNeedsReview,
  mockReminders,
  mockTasks,
} from './data/mockData';
import { Sidebar } from './components/Sidebar';
import { LoginPage } from './components/auth/LoginPage';
import { SignedOutPage } from './components/auth/SignedOutPage';
import { TaskDetailDrawer } from './components/TaskDetailDrawer';
import { DashboardScreen } from './components/screens/DashboardScreen';
import { MailInboxScreen } from './components/screens/MailInboxScreen';
import { MyTasksScreen } from './components/screens/MyTasksScreen';
import { TasksScreen } from './components/screens/TasksScreen';
import { NeedsReviewScreen } from './components/screens/NeedsReviewScreen';
import { DailySummaryScreen } from './components/screens/DailySummaryScreen';
import { ClientsScreen } from './components/screens/ClientsScreen';
import { EmployeesScreen } from './components/screens/EmployeesScreen';
import { DocumentsScreen } from './components/screens/DocumentsScreen';
import { RemindersScreen } from './components/screens/RemindersScreen';
import { SettingsScreen } from './components/screens/OtherScreens';
import { Bell, Plus, Search } from 'lucide-react';

const screenMeta: Record<ScreenId, { title: string; subtitle: string; cta?: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: "Good morning, Aarav — here's what's happening across your firm today",
    cta: 'New Request',
  },
  inbox: {
    title: 'Mail Inbox',
    subtitle: 'Client and internal emails',
  },
  tasks: {
    title: 'Tasks',
    subtitle: 'My Tasks & Manager Team Tasks workspace',
    cta: 'New Request',
  },
  'all-requests': {
    title: 'All Requests',
    subtitle: 'All client email requests across the firm',
  },
  reports: {
    title: 'Reports & Analytics',
    subtitle: 'Firm-wide SLA, turnaround time, and workload metrics',
  },
  'needs-review': {
    title: 'Needs Review',
    subtitle: 'Uncertain emails that need a quick human check before action',
  },
  'daily-summary': {
    title: 'Daily Summary',
    subtitle: '8:00 AM digest & live incremental changes',
  },
  clients: {
    title: 'Clients',
    subtitle: 'All accounting clients and their engagement status',
    cta: 'New Client',
  },
  employees: {
    title: 'Employees',
    subtitle: 'All staff across roles, clients and workload',
    cta: 'New Employee',
  },
  documents: {
    title: 'Documents',
    subtitle: 'Accounting firm · Client folders, PDFs and year-end files across clients',
  },
  reminders: {
    title: 'Reminders',
    subtitle: 'Automated follow-ups for missing documents, reviews and client deadlines',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Manage workspace, integrations and AI preferences',
  },
};

export function App() {
  const [authView, setAuthView] = useState<'authenticated' | 'login' | 'signed-out'>('authenticated');
  const [activeScreen, setActiveScreen] = useState<ScreenId>('dashboard');
  const [activeUser, setActiveUser] = useState<{ name: string; role: 'Employee' | 'Manager' }>(() => {
    const saved = localStorage.getItem('nexora_active_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return { name: 'Vikashini', role: 'Manager' };
  });
  const role = activeUser.role;
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [emails] = useState<any[]>([]);
  const [needsReview, setNeedsReview] = useState<any[]>([]);
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    let active = true;
    const loadLiveRequests = async () => {
      const { data: sessionData } = await client.auth.getSession();
      if (!active || !sessionData?.session) return;
      const [{ data: reqRows }, { data: clientRows }, { data: empRows }] = await Promise.all([
        client
          .from('requests')
          .select('id, request_code, request_type, subject, status, due_date, created_at, owner_id, client_id, jira_issue_key')
          .order('created_at', { ascending: false }),
        client.from('clients').select('id, name'),
        client.from('employees').select('id, full_name'),
      ]);
      if (!active || !reqRows) return;
      const cMap: Record<string, string> = {};
      (clientRows ?? []).forEach((c: any) => { cMap[c.id] = c.name; });
      const eMap: Record<string, string> = {};
      (empRows ?? []).forEach((e: any) => { eMap[e.id] = e.full_name; });
      const realReqRows = reqRows.filter(
        (r: any) =>
          !String(r.request_code ?? '').startsWith('DEMO-') &&
          !String(r.subject ?? '').trim().startsWith('[DEMO]')
      );
      setTasks(
        realReqRows.map((r: any) => ({
          id: r.request_code || r.id,
          client: (r.client_id && cMap[r.client_id]) || 'Unknown Client',
          owner: (r.owner_id && eMap[r.owner_id]) || 'Unassigned',
          type: r.request_type || 'General',
          taxType: r.request_type || 'Income Tax',
          priority: 'Medium',
          subject: r.subject || 'Client Request',
          status: r.status || 'New',
          ageDays: Math.max(0, Math.floor((Date.now() - new Date(r.created_at).getTime()) / 86400000)),
          dueDate: r.due_date ?? '',
          jiraKey: r.jira_issue_key || r.request_code,
          progress: r.status === 'Closed' ? 100 : r.status === 'Replied' ? 80 : 40,
        }))
      );
    };
    void loadLiveRequests();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) return;
    let active = true;
    const prefetchGmail = async () => {
      const { data: sessionData } = await client.auth.getSession();
      if (!active || !sessionData?.session) return;
      await client.functions.invoke('sync-gmail');
    };
    void prefetchGmail();
    return () => {
      active = false;
    };
  }, []);

  const visibleTasks =
    role === 'Manager' ? tasks : tasks.filter((t) => t.owner === 'Priya Srinivasan');

  const handleUpdateTaskStatus = (taskId: string, status: TaskStatus) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, status, progress: status === 'Closed' ? 100 : t.progress } : t
      )
    );
  };

  const handleReassignTask = (taskId: string, newOwner: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, owner: newOwner } : t))
    );
    if (selectedTask?.id === taskId) {
      setSelectedTask((prev) => (prev ? { ...prev, owner: newOwner } : null));
    }
    showToast(`Task reassigned to ${newOwner}`);
  };

  const handleTransitionWorkflow = (taskId: string, next: WorkflowStatus) => {
    const mapBack: Record<WorkflowStatus, TaskStatus> = {
      'To Do': 'Assigned',
      'In Progress': 'In Progress',
      'Waiting for Client': 'Waiting on Client',
      'Internal Review': 'Needs Review',
      Completed: 'Closed',
    };
    const nextStatus = mapBack[next];
    handleUpdateTaskStatus(taskId, nextStatus);
    const targetTask = tasks.find((t) => t.id === taskId) ?? (selectedTask?.id === taskId ? selectedTask : null);
    if (selectedTask?.id === taskId) {
      setSelectedTask((prev) => (prev ? { ...prev, status: nextStatus } : null));
    }
    if (isSupabaseConfigured && supabase) {
      const client = supabase;
      void (async () => {
        const patch: Record<string, unknown> = {
          status: nextStatus,
          last_activity_at: new Date().toISOString(),
        };
        if (nextStatus === 'Closed') patch.closed_at = new Date().toISOString();
        const { error: updErr } = await client.from('requests').update(patch).eq('id', taskId);
        if (updErr) {
          showToast(`Failed to persist status: ${updErr.message}`);
          return;
        }
        if (targetTask?.jiraKey) {
          const { error: jiraErr } = await client.functions.invoke('jira-sync', {
            body: {
              action: 'sync-status',
              requestId: taskId,
              issueKey: targetTask.jiraKey,
              status: nextStatus,
            },
          });
          if (jiraErr) {
            showToast(`Status saved locally; Jira sync failed: ${jiraErr.message}`);
          }
        }
      })();
    }
  };

  const handleResolveNeedsReview = (id: string) => {
    setNeedsReview((prev) => prev.filter((item) => item.id !== id));
  };

  const meta = screenMeta[activeScreen];

  if (authView === 'login') {
    return (
      <LoginPage
        onDemoLogin={(name, nextRole) => {
          const next = { name, role: nextRole };
          setActiveUser(next);
          localStorage.setItem('nexora_active_user', JSON.stringify(next));
          setAuthView('authenticated');
        }}
      />
    );
  }

  if (authView === 'signed-out') {
    return (
      <SignedOutPage
        lastUser={{
          name: activeUser.name,
          role: activeUser.role,
          email: `${activeUser.name.toLowerCase().replace(/\s+/g, '.')}@nexora.test`,
        }}
        onContinueAs={() => setAuthView('authenticated')}
        onUseAnother={() => setAuthView('login')}
      />
    );
  }

  return (
    <div className="flex min-h-screen bg-gradient-to-br from-[#f4f7fe] via-[#f6f9ff] to-[#eaf0ff]">
      <Sidebar
        activeScreen={activeScreen}
        onSelectScreen={setActiveScreen}
        role={role}
        currentUserName={activeUser.name}
        onSelectAccount={(name, nextRole) => {
          const next = { name, role: nextRole };
          setActiveUser(next);
          localStorage.setItem('nexora_active_user', JSON.stringify(next));
          if (nextRole === 'Employee' && activeScreen === 'settings') {
            setActiveScreen('dashboard');
          }
        }}
        onLogout={() => {
          localStorage.removeItem('nexora_active_user');
          setAuthView('signed-out');
        }}
        needsReviewCount={needsReview.length}
        unreadMailCount={emails.filter((e) => e.unread).length}
      />

      <main className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white/70 backdrop-blur-md border-b border-blue-100/80 px-6 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-900 truncate">{meta.title}</h1>
            <p className="text-xs text-slate-500 truncate">
              {activeScreen === 'dashboard'
                ? `Good morning, ${activeUser.name.split(' ')[0]} — here's what's happening across your firm today`
                : meta.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="relative hidden md:block">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search requests, clients, employees..."
                className="w-64 pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {meta.cta && (
              <button
                onClick={() => setActiveScreen('tasks')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" /> {meta.cta}
              </button>
            )}

            <button
              onClick={() => setActiveScreen('reminders')}
              className="relative p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              <span className="w-2 h-2 rounded-full bg-red-500 absolute top-1.5 right-1.5" />
            </button>
          </div>
        </header>

        <div className="p-6 flex-1 overflow-y-auto">
          {activeScreen === 'dashboard' && (
            <DashboardScreen
              tasks={visibleTasks}
              onOpenTask={() => setActiveScreen('tasks')}
            />
          )}
          {activeScreen === 'inbox' && (
            <MailInboxScreen
              emails={emails}
              onReviewSender={() => setActiveScreen('needs-review')}
              role={role}
              currentUserName={role === 'Manager' ? 'Vikashini' : 'Priya Srinivasan'}
              onCreateTaskFromEmail={() => setActiveScreen('all-requests')}
              onApproveReply={() => {}}
            />
          )}
          {activeScreen === 'tasks' && (
            <TasksScreen
              role={role}
              currentUserName={role === 'Manager' ? 'Vikashini' : 'Priya Srinivasan'}
              tasks={tasks}
              employees={mockEmployees}
              onUpdateStatus={handleUpdateTaskStatus}
              onReassign={handleReassignTask}
              onApproveTask={(id) => {
                handleUpdateTaskStatus(id, 'Closed');
                showToast('Task approved and completed');
              }}
              onSelectTask={setSelectedTask}
            />
          )}
          {activeScreen === 'all-requests' && (
            <TasksScreen
              role={role}
              currentUserName={role === 'Manager' ? 'Vikashini' : 'Priya Srinivasan'}
              tasks={tasks}
              employees={mockEmployees}
              onUpdateStatus={handleUpdateTaskStatus}
              onReassign={handleReassignTask}
              onApproveTask={(id) => {
                handleUpdateTaskStatus(id, 'Closed');
                showToast('Task approved and completed');
              }}
              onSelectTask={setSelectedTask}
            />
          )}
          {activeScreen === 'reports' && <DailySummaryScreen />}
          {activeScreen === 'needs-review' && (
            <NeedsReviewScreen
              items={needsReview}
              tasks={tasks}
              onApproveCreateTask={(reviewId, payload) => {
                const newTask: TaskItem = {
                  id: String(Date.now()),
                  jiraKey: `NEX-${1043 + tasks.length}`,
                  client: payload.client,
                  subject: payload.subject,
                  taxType: payload.category,
                  owner: payload.owner,
                  dueDate: payload.dueDate,
                  priority: payload.priority,
                  status: 'Assigned',
                  progress: 10,
                  ageDays: 0,
                };
                setTasks((prev) => [newTask, ...prev]);
                handleResolveNeedsReview(reviewId);
                showToast('Request successfully created.');
              }}
              onLinkExistingTask={(reviewId) => {
                handleResolveNeedsReview(reviewId);
                showToast('Email successfully linked to existing request.');
              }}
              onDismiss={(reviewId) => {
                handleResolveNeedsReview(reviewId);
                showToast('Email dismissed successfully.');
              }}
              onNotify={showToast}
            />
          )}
          {activeScreen === 'daily-summary' && <DailySummaryScreen />}
          {activeScreen === 'clients' && <ClientsScreen clients={mockClients} />}
          {activeScreen === 'employees' && (
            <EmployeesScreen
              employees={mockEmployees}
              onNavigateToClients={() => setActiveScreen('clients')}
              onNavigateToTasks={() => setActiveScreen('tasks')}
            />
          )}
          {activeScreen === 'documents' && <DocumentsScreen documents={mockDocuments} />}
          {activeScreen === 'reminders' && (
            <RemindersScreen
              reminders={mockReminders}
              onSelectTask={(taskId) => {
                const found = tasks.find((t) => t.id === taskId);
                if (found) setSelectedTask(found);
              }}
            />
          )}
          {activeScreen === 'settings' && (
            <SettingsScreen
              onNavigateToClients={() => setActiveScreen('clients')}
              onNavigateToRequests={() => setActiveScreen('all-requests')}
            />
          )}
        </div>
      </main>

      <TaskDetailDrawer
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onReassign={handleReassignTask}
        onTransitionStatus={handleTransitionWorkflow}
        onNotify={showToast}
      />

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
