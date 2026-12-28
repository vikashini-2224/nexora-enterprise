export type ScreenId =
  | 'dashboard'
  | 'inbox'
  | 'tasks'
  | 'all-requests'
  | 'needs-review'
  | 'daily-summary'
  | 'clients'
  | 'employees'
  | 'documents'
  | 'reminders'
  | 'reports'
  | 'settings';

export type TaskStatus =
  | 'New'
  | 'Assigned'
  | 'In Progress'
  | 'Needs Review'
  | 'Waiting on Client'
  | 'Replied'
  | 'Closed';

export type WorkflowStatus =
  | 'To Do'
  | 'In Progress'
  | 'Waiting for Client'
  | 'Internal Review'
  | 'Completed';

export const VALID_WORKFLOW_TRANSITIONS: Record<WorkflowStatus, WorkflowStatus[]> = {
  'To Do': ['In Progress', 'Waiting for Client', 'Internal Review'],
  'In Progress': ['Waiting for Client', 'Internal Review', 'Completed'],
  'Waiting for Client': ['In Progress', 'Internal Review', 'Completed'],
  'Internal Review': ['In Progress', 'Completed'],
  Completed: ['In Progress'],
};

export function isDueDateOverdue(dueDateStr: string, status: string): boolean {
  if (status === 'Completed' || status === 'Closed') return false;
  const parsed = Date.parse(dueDateStr);
  if (Number.isNaN(parsed)) return false;
  const today = new Date('2026-12-27T00:00:00');
  return parsed < today.getTime();
}

export type Priority = 'High' | 'Medium' | 'Low';

export interface TaskItem {
  id: string;
  jiraKey: string;
  client: string;
  subject: string;
  taxType: string;
  owner: string;
  dueDate: string;
  priority: Priority;
  status: TaskStatus;
  overdue?: boolean;
  progress: number;
  ageDays: number;
}

export interface EmailThread {
  id: string;
  senderName: string;
  senderEmail: string;
  client: string;
  subject: string;
  preview: string;
  body: string;
  receivedAt: string;
  unread: boolean;
  attachments: { name: string; size: string }[];
  aiSummary: string[];
  linkedTaskKey?: string;
}

export type ReviewStatus =
  | 'Pending Review'
  | 'In Review'
  | 'Waiting for Information'
  | 'Approved'
  | 'Linked to Existing Request'
  | 'Dismissed';

export type ReviewReason =
  | 'Unknown Client'
  | 'Multiple Client Matches'
  | 'Low AI Confidence'
  | 'Unclear Request'
  | 'Missing Information'
  | 'Duplicate Email'
  | 'Attachment Issues';

export interface NeedsReviewItem {
  id: string;
  emailSubject: string;
  sender: string;
  clientGuess: string;
  aiSummary: string;
  confidence: number;
  uncertaintyReason: string;
  receivedAt: string;
}

export interface ClientItem {
  id: string;
  name: string;
  industry: string;
  contact: string;
  email: string;
  phone: string;
  assignedEmployee: string;
  openRequests: number;
  lastEmail: string;
  createdDate: string;
  status: 'Active' | 'Onboarding' | 'At Risk';
}

export interface EmployeeItem {
  id: string;
  name: string;
  role: string;
  department: 'Accounting' | 'Tax' | 'Audit' | 'Advisory';
  clientsAssigned: number;
  openTasks: number;
  overdueTasks: number;
  workload: number;
  status: 'Active' | 'On Leave';
}

export interface DocumentItem {
  id: string;
  client: string;
  year: string;
  name: string;
  type: string;
  status: 'Approved' | 'Pending' | 'Missing';
  updatedAt: string;
  size: string;
}

export interface ReminderItem {
  id: string;
  client: string;
  missingDoc: string;
  dueDate: string;
  daysPending: number;
  status: 'Day 2 Sent' | 'Day 4 Escalated' | 'Pending';
  nextAction: string;
}
