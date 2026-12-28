import { useState, useEffect, useRef } from 'react';
import {
  LayoutDashboard,
  Mail,
  ListChecks,
  AlertTriangle,
  Users,
  FolderOpen,
  Bell,
  FileBarChart,
  Settings,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Check,
  LogOut,
} from 'lucide-react';
import { ScreenId } from '../types';

interface SidebarProps {
  activeScreen: ScreenId;
  onSelectScreen: (screen: ScreenId) => void;
  role: 'Employee' | 'Manager';
  currentUserName: string;
  onSelectAccount: (name: string, role: 'Employee' | 'Manager') => void;
  onLogout: () => void;
  needsReviewCount: number;
  unreadMailCount: number;
}

const DEMO_ACCOUNTS: { name: string; role: 'Manager' | 'Employee'; email: string }[] = [
  { name: 'Vikashini', role: 'Manager', email: 'aarav.mehta@nexora.test' },
  { name: 'Priya Srinivasan', role: 'Employee', email: 'sarah.lin@nexora.test' },
  { name: 'Arun Kumar', role: 'Employee', email: 'rohan.kapoor@nexora.test' },
  { name: 'Divya Nair', role: 'Employee', email: 'emily.chen@nexora.test' },
  { name: 'Naveen Reddy', role: 'Employee', email: 'daniel.osei@nexora.test' },
];

const sections: {
  title: string;
  items: { id: ScreenId; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    title: 'WORKSPACE',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'inbox', label: 'Mail Inbox', icon: Mail },
      { id: 'all-requests', label: 'All Requests', icon: ListChecks },
      { id: 'needs-review', label: 'Needs Review', icon: AlertTriangle },
    ],
  },
  {
    title: 'MANAGEMENT',
    items: [
      { id: 'clients', label: 'Clients', icon: Users },
      { id: 'documents', label: 'Documents', icon: FolderOpen },
      { id: 'reminders', label: 'Reminders', icon: Bell },
      { id: 'daily-summary', label: 'Daily Summary', icon: FileBarChart },
    ],
  },
  {
    title: 'ADMINISTRATION',
    items: [{ id: 'settings', label: 'Settings', icon: Settings }],
  },
];

export function Sidebar({
  activeScreen,
  onSelectScreen,
  role,
  currentUserName,
  onSelectAccount,
  onLogout,
  needsReviewCount,
  unreadMailCount,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  return (
    <aside
      className={`${
        collapsed ? 'w-16' : 'w-60'
      } shrink-0 sticky top-0 h-screen bg-[#f8faff] border-r border-blue-100/80 flex flex-col justify-between select-none transition-all duration-200`}
    >
      <div>
        {/* Brand */}
        <div className="h-16 px-3.5 flex items-center justify-between border-b border-slate-100">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-base shrink-0 shadow-sm">
              N
            </div>
            {!collapsed && (
              <div>
                <div className="font-bold text-slate-900 leading-none text-[15px]">Nexora</div>
                <div className="text-[10px] font-semibold tracking-wider text-slate-400 mt-1">
                  ENTERPRISE
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Navigation Menus */}
        <nav className="p-2.5 space-y-4">
          {sections
            .filter((sec) => role === 'Manager' || sec.title !== 'ADMINISTRATION')
            .map((section) => (
            <div key={section.title} className="space-y-0.5">
              {!collapsed && (
                <div className="px-3 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                  {section.title}
                </div>
              )}
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeScreen === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectScreen(item.id)}
                    title={collapsed ? item.label : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center' : 'justify-between'
                    } px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 shadow-2xs'
                        : 'text-slate-600 hover:bg-white/80 hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-blue-600' : 'text-slate-400'
                        }`}
                      />
                      {!collapsed && <span>{item.label}</span>}
                    </span>
                    {!collapsed && item.id === 'inbox' && unreadMailCount > 0 && (
                      <span className="text-[11px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full font-semibold">
                        {unreadMailCount}
                      </span>
                    )}
                    {!collapsed && item.id === 'needs-review' && needsReviewCount > 0 && (
                      <span className="text-[11px] bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-semibold">
                        {needsReviewCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </div>

      {/* Bottom Profile + Switch Account Dropdown */}
      <div className="p-3 border-t border-slate-100 relative" ref={menuRef}>
        {menuOpen && (
          <div className="absolute left-3 right-3 bottom-full mb-2 bg-white rounded-xl border border-slate-200 shadow-lg p-1.5 z-30">
            <div className="px-2.5 py-1 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Switch Account
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-medium">
                Demo Mode
              </span>
            </div>
            <div className="space-y-0.5 mt-1">
              {DEMO_ACCOUNTS.map((acc) => {
                const isSelected = acc.name === currentUserName;
                const initials = acc.name
                  .split(' ')
                  .map((n) => n[0])
                  .join('');
                return (
                  <button
                    key={acc.name}
                    title={acc.email}
                    onClick={() => {
                      onSelectAccount(acc.name, acc.role);
                      setMenuOpen(false);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                      isSelected ? 'bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold flex items-center justify-center shrink-0">
                        {initials}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {acc.name}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {acc.role}
                        </div>
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </button>
                );
              })}
            </div>
            <div className="border-t border-slate-100 mt-1.5 pt-1.5">
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onLogout();
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 flex items-center gap-2"
              >
                <LogOut className="w-3.5 h-3.5" /> Log out
              </button>
            </div>
          </div>
        )}

        <button
          onClick={() => setMenuOpen((o) => !o)}
          className={`w-full flex items-center ${collapsed ? 'justify-center' : 'justify-between'} px-1 py-1 rounded-lg hover:bg-slate-100/70 transition-colors`}
          aria-label="Switch account"
        >
          <div className="flex items-center gap-2.5 text-left">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {currentUserName
                .split(' ')
                .map((n) => n[0])
                .join('')}
            </div>
            {!collapsed && (
              <div>
                <div className="text-xs font-semibold text-slate-900">{currentUserName}</div>
                <div className="text-[11px] text-slate-500">{role}</div>
              </div>
            )}
          </div>
          {!collapsed && <MoreHorizontal className="w-4 h-4 text-slate-500" />}
        </button>
      </div>
    </aside>
  );
}
