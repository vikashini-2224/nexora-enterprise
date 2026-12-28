import { useState } from 'react';
import { EmployeeItem, isDueDateOverdue } from '../../types';
import { mockClients, mockTasks } from '../../data/mockData';
import {
  ArrowLeft,
  Plus,
  Search,
  MoreHorizontal,
  FileText,
  Pencil,
  UserCheck,
  UserX,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';

type EmpStatus = 'Active' | 'Inactive';
type EmpRole =
  | 'Super Admin'
  | 'Admin'
  | 'Manager'
  | 'Accountant'
  | 'Senior Accountant'
  | 'Reviewer'
  | 'Support Staff';

interface ExtendedEmployee {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: EmpRole;
  department: string;
  reportingManager: string;
  joiningDate: string;
  status: EmpStatus;
}

const ROLES: EmpRole[] = [
  'Super Admin',
  'Admin',
  'Manager',
  'Accountant',
  'Senior Accountant',
  'Reviewer',
  'Support Staff',
];

const INITIAL_EMPLOYEES: ExtendedEmployee[] = [
  { id: 'EMP-101', name: 'Priya Srinivasan', email: 'sarah.lin@nexora.test', phone: '+1 555-301-1001', role: 'Senior Accountant', department: 'Accounting', reportingManager: 'Vikashini', joiningDate: '2024-03-15', status: 'Active' },
  { id: 'EMP-102', name: 'Arun Kumar', email: 'rohan.kapoor@nexora.test', phone: '+1 555-301-1002', role: 'Accountant', department: 'Tax', reportingManager: 'Vikashini', joiningDate: '2024-06-01', status: 'Active' },
  { id: 'EMP-103', name: 'Divya Nair', email: 'emily.chen@nexora.test', phone: '+1 555-301-1003', role: 'Reviewer', department: 'Audit', reportingManager: 'Vikashini', joiningDate: '2024-08-12', status: 'Active' },
  { id: 'EMP-104', name: 'Naveen Reddy', email: 'daniel.osei@nexora.test', phone: '+1 555-301-1004', role: 'Accountant', department: 'Accounting', reportingManager: 'Priya Srinivasan', joiningDate: '2025-01-20', status: 'Active' },
  { id: 'EMP-105', name: 'Vikashini', email: 'aarav.mehta@nexora.test', phone: '+1 555-301-1005', role: 'Manager', department: 'Operations', reportingManager: '—', joiningDate: '2023-11-05', status: 'Active' },
];

export function EmployeesScreen({
  employees: _unused,
  onNavigateToClients,
  onNavigateToTasks,
}: {
  employees: EmployeeItem[];
  onNavigateToClients?: () => void;
  onNavigateToTasks?: () => void;
}) {
  const [employees, setEmployees] = useState<ExtendedEmployee[]>(INITIAL_EMPLOYEES);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedEmp, setSelectedEmp] = useState<ExtendedEmployee | null>(null);
  const [detailTab, setDetailTab] = useState<
    'Overview' | 'Assigned Clients' | 'Tasks & Requests' | 'Activity History'
  >('Overview');

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<ExtendedEmployee | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState<EmpRole>('Accountant');
  const [formDept, setFormDept] = useState('Accounting');
  const [formManager, setFormManager] = useState('Vikashini');
  const [formStatus, setFormStatus] = useState<EmpStatus>('Active');
  const [formError, setFormError] = useState<string | null>(null);

  const [reassignTarget, setReassignTarget] = useState<ExtendedEmployee | null>(null);
  const [reassignTo, setReassignTo] = useState('Priya Srinivasan');
  const [moveClients, setMoveClients] = useState(true);
  const [moveTasks, setMoveTasks] = useState(true);
  const [activityLog, setActivityLog] = useState<{ text: string; time: string }[]>([]);
  const [deactivateTarget, setDeactivateTarget] = useState<ExtendedEmployee | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const getEmpMetrics = (name: string) => {
    const assignedClients = mockClients.filter((c) => c.assignedEmployee === name).length;
    const empTasks = mockTasks.filter((t) => t.owner === name);
    const activeTasks = empTasks.filter((t) => t.status !== 'Closed').length;
    const overdueTasks = empTasks.filter(
      (t) => t.overdue || isDueDateOverdue(t.dueDate, t.status)
    ).length;
    const completedTasks = empTasks.filter((t) => t.status === 'Closed').length;
    return { assignedClients, activeTasks, overdueTasks, completedTasks, empTasks };
  };

  const filtered = employees.filter((e) => {
    const matchesSearch =
      e.name.toLowerCase().includes(search.toLowerCase()) ||
      e.id.toLowerCase().includes(search.toLowerCase()) ||
      e.email.toLowerCase().includes(search.toLowerCase());
    const matchesRole = roleFilter === 'All' || e.role === roleFilter;
    const matchesStatus = statusFilter === 'All' || e.status === statusFilter;
    return matchesSearch && matchesRole && matchesStatus;
  });

  const openNewModal = () => {
    setEditingEmp(null);
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormRole('Accountant');
    setFormDept('Accounting');
    setFormManager('Vikashini');
    setFormStatus('Active');
    setFormError(null);
    setShowFormModal(true);
  };

  const openEditModal = (emp: ExtendedEmployee) => {
    setEditingEmp(emp);
    setFormName(emp.name);
    setFormEmail(emp.email);
    setFormPhone(emp.phone);
    setFormRole(emp.role);
    setFormDept(emp.department);
    setFormManager(emp.reportingManager);
    setFormStatus(emp.status);
    setFormError(null);
    setShowFormModal(true);
  };

  const handleSaveEmployee = () => {
    setFormError(null);
    if (!formName.trim() || !formEmail.trim() || !formPhone.trim()) {
      setFormError('Full Name, Official Email, and Phone Number are required.');
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(formEmail.trim())) {
      setFormError('Invalid email format.');
      return;
    }
    const conflict = employees.find(
      (e) =>
        e.id !== editingEmp?.id &&
        e.email.toLowerCase() === formEmail.trim().toLowerCase()
    );
    if (conflict) {
      setFormError(`Email "${formEmail.trim()}" is already used by ${conflict.name}.`);
      return;
    }

    if (editingEmp) {
      const updated: ExtendedEmployee = {
        ...editingEmp,
        name: formName.trim(),
        email: formEmail.trim(),
        phone: formPhone.trim(),
        role: formRole,
        department: formDept,
        reportingManager: formManager,
        status: formStatus,
      };
      setEmployees((prev) => prev.map((e) => (e.id === editingEmp.id ? updated : e)));
      if (selectedEmp?.id === editingEmp.id) setSelectedEmp(updated);
      showToast(`Updated ${updated.name}`);
    } else {
      const newEmp: ExtendedEmployee = {
        id: `EMP-${101 + employees.length}`,
        name: formName.trim(),
        email: formEmail.trim(),
        phone: formPhone.trim(),
        role: formRole,
        department: formDept,
        reportingManager: formManager,
        joiningDate: '2026-12-27',
        status: formStatus,
      };
      setEmployees((prev) => [newEmp, ...prev]);
      showToast(`Created ${newEmp.name} (${newEmp.id})`);
    }
    setShowFormModal(false);
  };

  return (
    <>
      {selectedEmp ? (() => {
        const metrics = getEmpMetrics(selectedEmp.name);
        const empClients = mockClients.filter((c) => c.assignedEmployee === selectedEmp.name);

        return (
          <div className="space-y-4">
            <button
              onClick={() => setSelectedEmp(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Employees
            </button>

            <div className="bg-white rounded-xl border border-slate-200/80 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500">
                  {selectedEmp.id} · {selectedEmp.department} · Reports to: {selectedEmp.reportingManager}
                </div>
                <h2 className="text-lg font-bold text-slate-900">{selectedEmp.name}</h2>
                <div className="text-xs text-slate-600 mt-1">
                  {selectedEmp.email} · {selectedEmp.role}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium ${
                    selectedEmp.status === 'Active'
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      selectedEmp.status === 'Active' ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {selectedEmp.status}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
              {(
                ['Overview', 'Assigned Clients', 'Tasks & Requests', 'Activity History'] as const
              ).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setDetailTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                    detailTab === tab
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {detailTab === 'Overview' && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                    <div className="text-slate-500">Assigned Clients</div>
                    <div className="text-xl font-bold text-slate-900 mt-1">{metrics.assignedClients}</div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                    <div className="text-slate-500">Active Tasks</div>
                    <div className="text-xl font-bold text-blue-600 mt-1">{metrics.activeTasks}</div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                    <div className="text-slate-500">Completed Tasks</div>
                    <div className="text-xl font-bold text-emerald-600 mt-1">{metrics.completedTasks}</div>
                  </div>
                  <div className="bg-white rounded-xl border border-slate-200/80 p-4">
                    <div className="text-slate-500">Overdue Tasks</div>
                    <div className="text-xl font-bold text-red-600 mt-1">{metrics.overdueTasks}</div>
                  </div>
                </div>

                {/* Open & Overdue Tasks list under the cards */}
                <div className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-2.5">
                  <div className="font-semibold text-slate-900 text-sm border-b border-slate-100 pb-2">
                    Open &amp; Overdue Tasks
                  </div>
                  {metrics.empTasks.filter((t) => t.status !== 'Closed').length > 0 ? (
                    <div className="divide-y divide-slate-100">
                      {metrics.empTasks
                        .filter((t) => t.status !== 'Closed')
                        .map((t) => (
                          <div
                            key={t.id}
                            onClick={() => onNavigateToTasks?.()}
                            className="py-2 flex items-center justify-between cursor-pointer hover:bg-slate-50 rounded px-2 -mx-2"
                          >
                            <div>
                              <span className="font-semibold text-blue-600 mr-1.5">{t.jiraKey}</span>
                              <span className="font-medium text-slate-900">{t.subject}</span>
                              <div className="text-slate-500">{t.client} · Due: {t.dueDate}</div>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                              {t.status}
                            </span>
                          </div>
                        ))}
                    </div>
                  ) : (
                    <div className="text-slate-500">No open or overdue tasks.</div>
                  )}
                </div>
              </div>
            )}

            {detailTab === 'Assigned Clients' && (
              <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Client ID</th>
                      <th className="px-4 py-2.5">Client Name</th>
                      <th className="px-4 py-2.5">Email</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {empClients.map((c) => (
                      <tr
                        key={c.id}
                        onClick={() => onNavigateToClients?.()}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-semibold text-blue-600">{c.id}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                        <td className="px-4 py-3 text-slate-600">{c.email}</td>
                        <td className="px-4 py-3">{c.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {detailTab === 'Tasks & Requests' && (
              <div className="bg-white rounded-xl border border-slate-200/80 overflow-hidden text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 text-slate-500 uppercase">
                    <tr>
                      <th className="px-4 py-2.5">Task ID</th>
                      <th className="px-4 py-2.5">Client</th>
                      <th className="px-4 py-2.5">Subject</th>
                      <th className="px-4 py-2.5">Due Date</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {metrics.empTasks.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => onNavigateToTasks?.()}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-4 py-3 font-semibold text-blue-600">{t.jiraKey}</td>
                        <td className="px-4 py-3 text-slate-700">{t.client}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{t.subject}</td>
                        <td className="px-4 py-3 text-slate-600">{t.dueDate}</td>
                        <td className="px-4 py-3">{t.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {detailTab === 'Activity History' && (
              <div className="bg-white rounded-xl border border-slate-200/80 p-5 text-xs space-y-2 text-slate-600">
                {activityLog.map((a, i) => (
                  <div key={i}>• {a.text} ({a.time})</div>
                ))}
                <div>• Joined Nexora Enterprise ({selectedEmp.joiningDate})</div>
                <div>• Assigned {metrics.assignedClients} clients and {metrics.activeTasks} active tasks</div>
              </div>
            )}
          </div>
        );
      })() : (
        <div className="space-y-4">
          {/* Heading + Add Employee */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900">Employees &amp; Roles</h2>
              <p className="text-xs text-slate-500">
                Manage staff roles, client ownership, and active workload.
              </p>
            </div>
            <button
              onClick={openNewModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 self-start"
            >
              <Plus className="w-3.5 h-3.5" /> Add Employee
            </button>
          </div>

          {/* 3 Compact Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
              <div className="text-slate-500">Total Employees</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{employees.length}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
              <div className="text-slate-500">Active Employees</div>
              <div className="text-xl font-bold text-emerald-600 mt-1">
                {employees.filter((e) => e.status === 'Active').length}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200/80 p-3.5">
              <div className="text-slate-500">Assigned Clients</div>
              <div className="text-xl font-bold text-blue-600 mt-1">{mockClients.length}</div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, ID, email..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
              >
                <option value="All">All Roles</option>
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5"
              >
                <option value="All">All Employees</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200/80 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Employee ID</th>
                  <th className="px-4 py-3">Employee Name</th>
                  <th className="px-4 py-3">Email Address</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Assigned Clients</th>
                  <th className="px-4 py-3">Active Tasks</th>
                  <th className="px-4 py-3">Overdue Tasks</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((emp) => {
                  const m = getEmpMetrics(emp.name);
                  const initials = emp.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('');
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-blue-600">{emp.id}</td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => setSelectedEmp(emp)}
                          className="flex items-center gap-2 font-semibold text-slate-900 hover:text-blue-600"
                        >
                          <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold flex items-center justify-center">
                            {initials}
                          </span>
                          {emp.name}
                        </button>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{emp.email}</td>
                      <td className="px-4 py-3 text-slate-700">{emp.role}</td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => {
                            setSelectedEmp(emp);
                            setDetailTab('Assigned Clients');
                          }}
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          {m.assignedClients}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => onNavigateToTasks?.()}
                          className="font-semibold text-blue-600 hover:underline"
                        >
                          {m.activeTasks}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        {m.overdueTasks > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 text-red-700 font-semibold">
                            <AlertTriangle className="w-3 h-3" /> {m.overdueTasks}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-medium ${
                            emp.status === 'Active'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              emp.status === 'Active' ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                          {emp.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right relative">
                        <button
                          onClick={() => setOpenMenuId(openMenuId === emp.id ? null : emp.id)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                        {openMenuId === emp.id && (
                          <div className="absolute right-4 mt-1 w-44 bg-white rounded-xl border border-slate-200 shadow-lg p-1 z-30 text-left">
                            <button
                              onClick={() => {
                                setSelectedEmp(emp);
                                setOpenMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                            >
                              <FileText className="w-3.5 h-3.5 text-slate-400" /> View Details
                            </button>
                            <button
                              onClick={() => {
                                openEditModal(emp);
                                setOpenMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                            >
                              <Pencil className="w-3.5 h-3.5 text-slate-400" /> Edit Employee
                            </button>
                            <button
                              onClick={() => {
                                setReassignTarget(emp);
                                setOpenMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                            >
                              <UserCheck className="w-3.5 h-3.5 text-slate-400" /> Reassign Tasks
                            </button>
                            <button
                              onClick={() => {
                                setDeactivateTarget(emp);
                                setOpenMenuId(null);
                              }}
                              className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-amber-700 hover:bg-amber-50 flex items-center gap-2"
                            >
                              {emp.status === 'Active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" /> Deactivate
                                </>
                              ) : (
                                <>
                                  <RotateCcw className="w-3.5 h-3.5" /> Reactivate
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
        </div>
      )}

      {/* New / Edit Employee Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-slate-900">
              {editingEmp ? `Edit Employee (${editingEmp.id})` : 'New Employee'}
            </h3>
            {formError && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700">
                {formError}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Full Name *" value={formName} onChange={(e) => setFormName(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 col-span-2" />
              <input placeholder="Official Email *" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2 col-span-2" />
              <input placeholder="Phone Number *" value={formPhone} onChange={(e) => setFormPhone(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <select value={formRole} onChange={(e) => setFormRole(e.target.value as EmpRole)} className="border border-slate-200 rounded-lg px-3 py-2">
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
              <input placeholder="Department" value={formDept} onChange={(e) => setFormDept(e.target.value)} className="border border-slate-200 rounded-lg px-3 py-2" />
              <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as EmpStatus)} className="border border-slate-200 rounded-lg px-3 py-2">
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={() => setShowFormModal(false)} className="px-3 py-1.5 rounded-lg border border-slate-200">Cancel</button>
              <button onClick={handleSaveEmployee} className="px-4 py-1.5 rounded-lg bg-blue-600 text-white font-semibold">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Reassign Tasks Modal */}
      {reassignTarget && (() => {
        const m = getEmpMetrics(reassignTarget.name);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4 text-xs">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Reassign Work from {reassignTarget.name}
                </h3>
                <p className="text-slate-500 mt-0.5">
                  {m.assignedClients} assigned clients · {m.activeTasks} open tasks
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={moveClients}
                    onChange={(e) => setMoveClients(e.target.checked)}
                    className="accent-blue-600"
                  />
                  Move assigned clients ({m.assignedClients})
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={moveTasks}
                    onChange={(e) => setMoveTasks(e.target.checked)}
                    className="accent-blue-600"
                  />
                  Move open tasks ({m.activeTasks})
                </label>
              </div>

              <select
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2"
              >
                {employees
                  .filter((e) => e.status === 'Active' && e.id !== reassignTarget.id)
                  .map((e) => (
                    <option key={e.id} value={e.name}>
                      {e.name}
                    </option>
                  ))}
              </select>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setReassignTarget(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200"
                >
                  Cancel
                </button>
                <button
                  disabled={!moveClients && !moveTasks}
                  onClick={() => {
                    setActivityLog((prev) => [
                      {
                        text: `Reassigned ${moveClients ? `${m.assignedClients} clients` : ''}${
                          moveClients && moveTasks ? ' and ' : ''
                        }${moveTasks ? `${m.activeTasks} open tasks` : ''} from ${
                          reassignTarget.name
                        } to ${reassignTo}`,
                        time: 'Just now',
                      },
                      ...prev,
                    ]);
                    showToast(`Reassigned work from ${reassignTarget.name} to ${reassignTo}`);
                    setReassignTarget(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white font-semibold"
                >
                  Confirm Reassign
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Deactivate / Reactivate Modal */}
      {deactivateTarget && (() => {
        const m = getEmpMetrics(deactivateTarget.name);
        const isBlocked =
          deactivateTarget.status === 'Active' && (m.assignedClients > 0 || m.activeTasks > 0);
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/30 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-4 text-xs">
              <h3 className="text-sm font-bold text-slate-900">
                {deactivateTarget.status === 'Active' ? 'Deactivate Employee?' : 'Reactivate Employee?'}
              </h3>
              {isBlocked ? (
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800">
                  Cannot deactivate {deactivateTarget.name} while they have{' '}
                  <strong>{m.assignedClients} assigned clients</strong> and{' '}
                  <strong>{m.activeTasks} open tasks</strong>. Reassign them first.
                </div>
              ) : (
                <p className="text-slate-600">
                  {deactivateTarget.status === 'Active'
                    ? `Deactivate ${deactivateTarget.name}? Historical records will be preserved.`
                    : `Reactivate ${deactivateTarget.name}?`}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <button onClick={() => setDeactivateTarget(null)} className="px-3 py-1.5 rounded-lg border border-slate-200">Cancel</button>
                <button
                  disabled={isBlocked}
                  onClick={() => {
                    setEmployees((prev) =>
                      prev.map((e) =>
                        e.id === deactivateTarget.id
                          ? { ...e, status: e.status === 'Active' ? 'Inactive' : 'Active' }
                          : e
                      )
                    );
                    setDeactivateTarget(null);
                  }}
                  className="px-3.5 py-1.5 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white font-semibold"
                >
                  Confirm
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}
