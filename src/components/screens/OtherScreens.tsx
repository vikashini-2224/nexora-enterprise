import { useState } from 'react';
import { isSupabaseConfigured } from '../../lib/supabase';
import { mockEmployees } from '../../data/mockData';
import { EmployeesScreen } from './EmployeesScreen';
import {
  Settings,
  Users,
  Plug,
  Sparkles,
  BellRing,
  Mail,
  ShieldCheck,
  Database,
  CheckCircle2,
  Clock,
  Lock,
  Shield,
} from 'lucide-react';

type SettingsSection =
  | 'general'
  | 'employees'
  | 'integrations'
  | 'ai'
  | 'reminders'
  | 'digest'
  | 'safety';

const SECTIONS: {
  id: SettingsSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'general', label: 'General', icon: Settings },
  { id: 'employees', label: 'Employees & Roles', icon: Users },
  { id: 'integrations', label: 'Integrations', icon: Plug },
  { id: 'ai', label: 'AI Configuration', icon: Sparkles },
  { id: 'reminders', label: 'Reminders & Escalations', icon: BellRing },
  { id: 'digest', label: 'Notifications & Daily Digest', icon: Mail },
  { id: 'safety', label: 'Safety & Approvals', icon: ShieldCheck },
];

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function SettingsScreen({
  onNavigateToClients,
  onNavigateToRequests,
}: {
  onNavigateToClients?: () => void;
  onNavigateToRequests?: () => void;
}) {
  const [section, setSection] = useState<SettingsSection>('general');
  const [workspaceName, setWorkspaceName] = useState('Nexora Accounting LLP');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [workingDays, setWorkingDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
  const [generalDirty, setGeneralDirty] = useState(false);

  const [threshold, setThreshold] = useState<number>(() => {
    const saved = localStorage.getItem('nexora_ai_threshold');
    return saved ? Number(saved) : 85;
  });
  const [aiDirty, setAiDirty] = useState(false);

  const [digestChannel, setDigestChannel] = useState<'Email' | 'Teams' | 'Slack'>('Email');
  const [digestDirty, setDigestDirty] = useState(false);

  const [autoSendTestOnly, setAutoSendTestOnly] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const notifySaved = (msg: string) => {
    setSavedMsg(msg);
    setTimeout(() => setSavedMsg(null), 2500);
  };

  const toggleDay = (day: string) => {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
    setGeneralDirty(true);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: 7-Section Secondary Navigation */}
      <div className="lg:col-span-3 bg-white rounded-xl border border-slate-200/80 p-2.5 space-y-1 self-start">
        {SECTIONS.map((s) => {
          const Icon = s.icon;
          const active = section === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setSection(s.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-600' : 'text-slate-400'}`} />
              <span className="truncate">{s.label}</span>
            </button>
          );
        })}
      </div>

      {/* Right: Section Content */}
      <div className="lg:col-span-9 space-y-4">
        {savedMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
            {savedMsg}
          </div>
        )}

        {/* 1. GENERAL */}
        {section === 'general' && (
          <div className="bg-white rounded-xl border border-slate-200/80 p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">General Settings</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure workspace identity, timezone, and working days for the 8:00 AM digest.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Workspace Name</label>
                <input
                  value={workspaceName}
                  onChange={(e) => {
                    setWorkspaceName(e.target.value);
                    setGeneralDirty(true);
                  }}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => {
                    setTimezone(e.target.value);
                    setGeneralDirty(true);
                  }}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1.5">Working Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((day) => {
                    const active = workingDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleDay(day)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                          active
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'bg-white text-slate-600 border-slate-200'
                        }`}
                      >
                        {day}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              <button
                disabled={!generalDirty}
                onClick={() => {
                  setGeneralDirty(false);
                  notifySaved('General settings saved.');
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white text-xs font-semibold"
              >
                Save Changes
              </button>
              {generalDirty && (
                <button
                  onClick={() => {
                    setWorkspaceName('Nexora Accounting LLP');
                    setTimezone('Asia/Kolkata');
                    setWorkingDays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri']);
                    setGeneralDirty(false);
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-600"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* 2. EMPLOYEES & ROLES */}
        {section === 'employees' && (
          <EmployeesScreen
            employees={mockEmployees}
            onNavigateToClients={onNavigateToClients}
            onNavigateToTasks={onNavigateToRequests}
          />
        )}

        {/* 3. INTEGRATIONS */}
        {section === 'integrations' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { name: 'Email Provider (Gmail / Outlook)', detail: 'info@nexora.test · Provider-independent', status: 'Mock Mode' },
              { name: 'Jira Test Project', detail: 'NEX Project · Two-way sync', status: 'Mock Mode' },
              { name: 'Google Drive / OneDrive', detail: 'Client & Year Folders', status: 'Mock Mode' },
              {
                name: 'Supabase / Postgres',
                detail: 'Database & Row Level Security',
                status: isSupabaseConfigured ? 'Connected' : 'Mock Mode',
              },
            ].map((item) => (
              <div key={item.name} className="bg-white rounded-xl border border-slate-200/80 p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2 font-semibold text-sm text-slate-900">
                    <Database className="w-4 h-4 text-blue-600" />
                    {item.name}
                  </div>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                      item.status === 'Connected'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <div className="text-xs text-slate-500">{item.detail}</div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    disabled
                    title="Configure via server environment variables"
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-400 cursor-not-allowed"
                  >
                    Configure
                  </button>
                  <button
                    disabled={item.status !== 'Connected'}
                    title={item.status === 'Connected' ? 'Test connection' : 'Unavailable in Mock Mode'}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-400 disabled:cursor-not-allowed"
                  >
                    Test Connection
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* 4. AI CONFIGURATION */}
        {section === 'ai' && (
          <div className="bg-white rounded-xl border border-slate-200/80 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">AI Configuration (Claude API)</h2>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-amber-50 text-amber-700">
                Mock Mode
              </span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-700 font-medium">Confidence Threshold</span>
              <span className="text-lg font-bold text-blue-600">{threshold}%</span>
            </div>
            <input
              type="range"
              min={50}
              max={95}
              value={threshold}
              onChange={(e) => {
                setThreshold(Number(e.target.value));
                setAiDirty(true);
              }}
              className="w-full accent-blue-600"
            />
            <p className="text-xs text-slate-500">
              Emails below <strong>{threshold}%</strong> confidence—and all unknown senders regardless
              of score—are routed to <strong>Needs Review</strong>. AI never guesses client identity.
            </p>
            <div className="flex items-center gap-2">
              <button
                disabled={!aiDirty}
                onClick={() => {
                  localStorage.setItem('nexora_ai_threshold', String(threshold));
                  setAiDirty(false);
                  notifySaved(`AI threshold saved (${threshold}%).`);
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white text-xs font-semibold"
              >
                Save Changes
              </button>
              {aiDirty && (
                <button
                  onClick={() => {
                    const saved = localStorage.getItem('nexora_ai_threshold');
                    setThreshold(saved ? Number(saved) : 85);
                    setAiDirty(false);
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-600"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* 5. REMINDERS & ESCALATIONS */}
        {section === 'reminders' && (
          <div className="bg-white rounded-xl border border-slate-200/80 p-6 space-y-4 text-sm">
            <div>
              <h2 className="text-base font-bold text-slate-900">Reminders &amp; Escalations</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Mandatory calendar-day escalation policy. Manage active reminders in the Reminders module.
              </p>
            </div>
            <div className="space-y-2.5 border-l-2 border-blue-200 pl-4 ml-1 text-xs">
              <div>
                <div className="font-semibold text-slate-900">Day 0 — Request Received &amp; Created</div>
                <div className="text-slate-500">Inactivity timer starts from request receipt/creation time.</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">Day 2 — Automatic Owner Reminder</div>
                <div className="text-slate-500">Pings assigned employee if request remains open.</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900">Day 4 — Manager Escalation</div>
                <div className="text-slate-500">Alerts Vikashini if no action has been taken.</div>
              </div>
            </div>
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Scheduler Status: <strong>Not Configured</strong> (Requires backend cron job)
            </div>
          </div>
        )}

        {/* 6. NOTIFICATIONS & DAILY DIGEST */}
        {section === 'digest' && (
          <div className="bg-white rounded-xl border border-slate-200/80 p-6 space-y-4 text-sm">
            <h2 className="text-base font-bold text-slate-900">Notifications &amp; Daily Digest</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Scheduled Time</label>
                <div className="flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-600 text-xs">
                  <Clock className="w-3.5 h-3.5" /> 8:00 AM ({workingDays.join(', ')}) · {timezone}
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Notification Channel</label>
                <select
                  value={digestChannel}
                  onChange={(e) => {
                    setDigestChannel(e.target.value as 'Email' | 'Teams' | 'Slack');
                    setDigestDirty(true);
                  }}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs"
                >
                  <option value="Email">Email (aarav.mehta@nexora.test)</option>
                  <option value="Teams">Microsoft Teams</option>
                  <option value="Slack">Slack</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Manager Recipient</label>
                <input readOnly value="aarav.mehta@nexora.test" className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-slate-50 text-slate-600 text-xs" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Scheduler Status</label>
                <input readOnly value="Not Configured (Backend cron required)" className="w-full border border-slate-200 rounded-lg px-3 py-2 bg-amber-50 text-amber-800 text-xs font-medium" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                disabled={!digestDirty}
                onClick={() => {
                  setDigestDirty(false);
                  notifySaved(`Digest channel saved (${digestChannel}).`);
                }}
                className="px-4 py-2 rounded-lg bg-blue-600 disabled:bg-slate-200 text-white text-xs font-semibold"
              >
                Save Changes
              </button>
              {digestDirty && (
                <button
                  onClick={() => {
                    setDigestChannel('Email');
                    setDigestDirty(false);
                  }}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-600"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {/* 7. SAFETY & APPROVALS */}
        {section === 'safety' && (
          <div className="space-y-4 text-sm">
            <div className="bg-white rounded-xl border border-slate-200/80 p-6 space-y-2">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <Lock className="w-4 h-4 text-blue-600" /> Human Approval Policy
              </div>
              <p className="text-xs text-slate-600">
                No client-facing email or document is sent without explicit human approval, except
                UC13 on verified test accounts.
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/80 p-6 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="font-semibold text-slate-900">
                    UC13: Auto-Send Document Requests (Test Accounts Only)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Disabled by default. Requires all 6 backend safety checks to pass.
                  </div>
                </div>
                <input
                  type="checkbox"
                  disabled
                  checked={autoSendTestOnly}
                  onChange={(e) => setAutoSendTestOnly(e.target.checked)}
                  className="accent-blue-600 w-4 h-4 opacity-50 cursor-not-allowed"
                  title="Disabled until backend safety checks are implemented"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
                {[
                  'Verified test account & recipient',
                  'Sender matches client email',
                  'Exactly one matching document',
                  'Document belongs to identified client',
                  'No unresolved classification uncertainty',
                  'Audit history recorded',
                ].map((chk) => (
                  <div key={chk} className="flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>{chk}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
